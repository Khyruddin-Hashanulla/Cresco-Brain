create table public.meesho_return_inspections (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  source_import_row_id uuid not null references public.meesho_import_rows(id) on delete restrict,
  order_reference text not null,
  product_id uuid not null,
  return_type text not null check (return_type in ('customer_return','rto')),
  received_date date not null,
  received_qty numeric(12,3) not null check (received_qty > 0),
  resellable_qty numeric(12,3) not null check (resellable_qty >= 0),
  damaged_qty numeric(12,3) not null check (damaged_qty >= 0),
  other_unsellable_qty numeric(12,3) not null default 0 check (other_unsellable_qty >= 0),
  reason text not null,
  credit_note_needed boolean not null default true,
  receipt_adjustment_id uuid not null unique,
  writeoff_adjustment_id uuid unique,
  inspected_by uuid not null default auth.uid() references auth.users(id),
  inspected_at timestamptz not null default now(),
  unique(workspace_id, source_import_row_id),
  unique(workspace_id, order_reference, return_type),
  foreign key(product_id,workspace_id) references public.products(id,workspace_id) on delete restrict,
  check (resellable_qty + damaged_qty + other_unsellable_qty = received_qty),
  check ((damaged_qty + other_unsellable_qty = 0) = (writeoff_adjustment_id is null)),
  check (return_type <> 'rto' or char_length(trim(reason)) >= 3)
);
create index meesho_return_inspections_workspace_date_idx on public.meesho_return_inspections(workspace_id,received_date desc);
alter table public.meesho_return_inspections enable row level security;
revoke all on public.meesho_return_inspections from anon,authenticated;
grant select on public.meesho_return_inspections to authenticated;
create policy "meesho return inspections read" on public.meesho_return_inspections for select to authenticated using(public.can_read_workspace(workspace_id));

create or replace function public.meesho_return_queue(p_workspace_id uuid)
returns table(source_row_id uuid,order_reference text,return_type text,product_id uuid,sku text,product_name text,expected_qty numeric,return_fee numeric,order_date date)
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if auth.uid() is null or not public.can_read_workspace(p_workspace_id) then raise exception 'Workspace access required' using errcode='42501'; end if;
  return query
  select distinct on (pay.id) pay.id,pay.order_reference,
    case when lower(pay.safe_data->>'status') in ('rto','rto_complete','rto complete') then 'rto' else 'customer_return' end,
    prod.id,ord.safe_data->>'sku',prod.name,coalesce((ord.safe_data->>'quantity')::numeric,1),coalesce((pay.safe_data->>'returnShippingFee')::numeric,0),nullif(ord.safe_data->>'orderDate','')::date
  from public.meesho_import_rows pay
  join public.meesho_import_rows ord on ord.workspace_id=pay.workspace_id and ord.import_kind='orders' and ord.order_reference=pay.order_reference
  left join public.products prod on prod.workspace_id=pay.workspace_id and (lower(trim(prod.sku))=lower(trim(ord.safe_data->>'sku')) or exists(select 1 from public.platform_listings l where l.workspace_id=prod.workspace_id and l.product_id=prod.id and l.platform='meesho' and lower(trim(l.platform_sku))=lower(trim(ord.safe_data->>'sku'))))
  left join public.meesho_return_inspections ins on ins.workspace_id=pay.workspace_id and ins.source_import_row_id=pay.id
  where pay.workspace_id=p_workspace_id and pay.import_kind='payments' and lower(coalesce(pay.safe_data->>'status','')) in ('return','rto','rto_complete','rto complete') and ins.id is null
  order by pay.id,ord.row_number;
end $$;

create or replace function public.inspect_meesho_return(
  p_workspace_id uuid,p_source_row_id uuid,p_inspection_id uuid,p_receipt_adjustment_id uuid,p_writeoff_adjustment_id uuid,
  p_received_date date,p_received_qty numeric,p_resellable_qty numeric,p_damaged_qty numeric,p_other_unsellable_qty numeric,p_reason text
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare q record; existing public.meesho_return_inspections%rowtype; unit_cost numeric(14,2);
begin
  if auth.uid() is null or not public.can_write_workspace(p_workspace_id) then raise exception 'Workspace write access required' using errcode='42501'; end if;
  if p_received_date is null or p_received_qty<=0 or p_resellable_qty<0 or p_damaged_qty<0 or p_other_unsellable_qty<0 or p_resellable_qty+p_damaged_qty+p_other_unsellable_qty<>p_received_qty or char_length(trim(coalesce(p_reason,'')))<3 then raise exception 'Inspection quantities, date and reason are invalid' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('meesho-return:'||p_source_row_id::text,0));
  select * into existing from public.meesho_return_inspections where workspace_id=p_workspace_id and source_import_row_id=p_source_row_id for update;
  if found then
    if existing.received_date=p_received_date and existing.received_qty=p_received_qty and existing.resellable_qty=p_resellable_qty and existing.damaged_qty=p_damaged_qty and existing.other_unsellable_qty=p_other_unsellable_qty and existing.reason=trim(p_reason) then return jsonb_build_object('inspectionId',existing.id,'alreadyApplied',true,'restocked',existing.resellable_qty,'writtenOff',existing.damaged_qty+existing.other_unsellable_qty,'creditNoteNeeded',existing.credit_note_needed); end if;
    raise exception 'This return was already inspected with different quantities. Contact an owner to correct it.' using errcode='23505';
  end if;
  select pay.order_reference,case when lower(pay.safe_data->>'status') in ('rto','rto_complete','rto complete') then 'rto' else 'customer_return' end as return_type,
    prod.id as product_id,ord.safe_data->>'sku' as sku,coalesce((ord.safe_data->>'quantity')::numeric,1) as expected_qty
    into q from public.meesho_import_rows pay join public.meesho_import_rows ord on ord.workspace_id=pay.workspace_id and ord.import_kind='orders' and ord.order_reference=pay.order_reference
    join public.products prod on prod.workspace_id=pay.workspace_id and (lower(trim(prod.sku))=lower(trim(ord.safe_data->>'sku')) or exists(select 1 from public.platform_listings l where l.workspace_id=prod.workspace_id and l.product_id=prod.id and l.platform='meesho' and lower(trim(l.platform_sku))=lower(trim(ord.safe_data->>'sku'))))
    where pay.id=p_source_row_id and pay.workspace_id=p_workspace_id and pay.import_kind='payments' and lower(coalesce(pay.safe_data->>'status','')) in ('return','rto','rto_complete','rto complete') limit 1;
  if not found then raise exception 'Matching Meesho return, order and product were not found.' using errcode='23503'; end if;
  if p_received_qty>q.expected_qty then raise exception 'Received quantity cannot exceed the imported order quantity.' using errcode='22023'; end if;
  select coalesce(sum(pl.qty*pl.unit_cost)/nullif(sum(pl.qty),0),p.purchase_price,0)::numeric(14,2) into unit_cost from public.products p left join public.purchase_lines pl on pl.workspace_id=p.workspace_id and pl.product_id=p.id where p.id=q.product_id and p.workspace_id=p_workspace_id group by p.purchase_price;
  insert into public.meesho_return_inspections(id,workspace_id,source_import_row_id,order_reference,product_id,return_type,received_date,received_qty,resellable_qty,damaged_qty,other_unsellable_qty,reason,receipt_adjustment_id,writeoff_adjustment_id)
  values(p_inspection_id,p_workspace_id,p_source_row_id,q.order_reference,q.product_id,q.return_type,p_received_date,p_received_qty,p_resellable_qty,p_damaged_qty,p_other_unsellable_qty,trim(p_reason),p_receipt_adjustment_id,case when p_damaged_qty+p_other_unsellable_qty>0 then p_writeoff_adjustment_id else null end);
  perform public.record_inventory_adjustment(p_receipt_adjustment_id,p_workspace_id,q.product_id,p_received_date,p_received_qty,unit_cost,'Meesho return receipt','Order '||q.order_reference||'; inspection '||p_inspection_id::text);
  if p_damaged_qty+p_other_unsellable_qty>0 then perform public.record_inventory_adjustment(p_writeoff_adjustment_id,p_workspace_id,q.product_id,p_received_date,-(p_damaged_qty+p_other_unsellable_qty),unit_cost,'Meesho damaged return write-off',trim(p_reason)||'; inspection '||p_inspection_id::text); end if;
  return jsonb_build_object('inspectionId',p_inspection_id,'alreadyApplied',false,'restocked',p_resellable_qty,'writtenOff',p_damaged_qty+p_other_unsellable_qty,'creditNoteNeeded',true);
end $$;
revoke all on function public.meesho_return_queue(uuid) from public,anon;
revoke all on function public.inspect_meesho_return(uuid,uuid,uuid,uuid,uuid,date,numeric,numeric,numeric,numeric,text) from public,anon;
grant execute on function public.meesho_return_queue(uuid) to authenticated;
grant execute on function public.inspect_meesho_return(uuid,uuid,uuid,uuid,uuid,date,numeric,numeric,numeric,numeric,text) to authenticated;
