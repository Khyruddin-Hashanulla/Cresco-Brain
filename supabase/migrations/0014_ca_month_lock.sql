-- Immutable, exportable CA month snapshots. Unlocking requires a reason and writes an audit event.
create table public.ca_month_locks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  month_start date not null check (extract(day from month_start)=1),
  snapshot jsonb not null,
  snapshot_md5 text not null check (snapshot_md5 ~ '^[a-f0-9]{32}$'),
  locked_by uuid not null default auth.uid() references auth.users(id),
  locked_at timestamptz not null default now(),
  unique(workspace_id,month_start)
);
alter table public.ca_month_locks enable row level security;
revoke all on public.ca_month_locks from anon,authenticated;
grant select on public.ca_month_locks to authenticated;
create policy "CA month locks owner read" on public.ca_month_locks for select to authenticated using(public.is_workspace_owner(workspace_id));

create or replace function public.ca_month_snapshot(p_workspace_id uuid,p_month_start date)
returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  select jsonb_build_object(
    'month',p_month_start,
    'sales',coalesce((select jsonb_agg(jsonb_build_object('document',to_jsonb(sd)-'notes','lines',coalesce((select jsonb_agg(to_jsonb(sl)) from public.sale_lines sl where sl.workspace_id=sd.workspace_id and sl.sale_document_id=sd.id),'[]'::jsonb),'charges',coalesce((select jsonb_agg(to_jsonb(sc)) from public.sale_charges sc where sc.workspace_id=sd.workspace_id and sc.sale_document_id=sd.id),'[]'::jsonb)) order by sd.document_date,sd.document_number) from public.sale_documents sd where sd.workspace_id=p_workspace_id and sd.document_date>=p_month_start and sd.document_date<(p_month_start+interval '1 month')::date),'[]'::jsonb),
    'purchases',coalesce((select jsonb_agg(jsonb_build_object('purchase',to_jsonb(pu)-'notes','lines',coalesce((select jsonb_agg(to_jsonb(pl)) from public.purchase_lines pl where pl.workspace_id=pu.workspace_id and pl.purchase_id=pu.id),'[]'::jsonb)) order by pu.purchase_date,pu.invoice_no) from public.purchases pu where pu.workspace_id=p_workspace_id and pu.purchase_date>=p_month_start and pu.purchase_date<(p_month_start+interval '1 month')::date),'[]'::jsonb),
    'expenses',coalesce((select jsonb_agg(to_jsonb(e) order by e.expense_date,e.id) from public.expenses e where e.workspace_id=p_workspace_id and e.expense_date>=p_month_start and e.expense_date<(p_month_start+interval '1 month')::date),'[]'::jsonb),
    'meesho_orders',coalesce((select jsonb_agg(jsonb_build_object('reference',r.order_reference,'row_number',r.row_number,'data',r.safe_data,'flags',r.flags) order by r.order_reference,r.row_number) from public.meesho_import_rows r where r.workspace_id=p_workspace_id and r.import_kind='orders' and nullif(r.safe_data->>'orderDate','')::date>=p_month_start and nullif(r.safe_data->>'orderDate','')::date<(p_month_start+interval '1 month')::date),'[]'::jsonb),
    'meesho_payments',coalesce((select jsonb_agg(jsonb_build_object('reference',r.order_reference,'row_number',r.row_number,'data',r.safe_data,'flags',r.flags) order by r.order_reference,r.row_number) from public.meesho_import_rows r where r.workspace_id=p_workspace_id and r.import_kind='payments' and nullif(r.safe_data->>'paymentDate','')::date>=p_month_start and nullif(r.safe_data->>'paymentDate','')::date<(p_month_start+interval '1 month')::date),'[]'::jsonb),
    'returns',coalesce((select jsonb_agg(to_jsonb(i) order by i.received_date,i.order_reference) from public.meesho_return_inspections i where i.workspace_id=p_workspace_id and i.received_date>=p_month_start and i.received_date<(p_month_start+interval '1 month')::date),'[]'::jsonb)
  );
$$;

create or replace function public.get_ca_month_pack(p_workspace_id uuid,p_month_start date)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare l public.ca_month_locks%rowtype; snap jsonb;
begin
  if auth.uid() is null or not public.is_workspace_owner(p_workspace_id) then raise exception 'Workspace owner access required' using errcode='42501'; end if;
  if p_month_start is null or extract(day from p_month_start)<>1 then raise exception 'Month must be the first calendar day.' using errcode='22023'; end if;
  select * into l from public.ca_month_locks where workspace_id=p_workspace_id and month_start=p_month_start;
  if found then return jsonb_build_object('locked',true,'lockedAt',l.locked_at,'snapshotHash',l.snapshot_md5,'snapshot',l.snapshot); end if;
  snap:=public.ca_month_snapshot(p_workspace_id,p_month_start);
  return jsonb_build_object('locked',false,'snapshotHash',md5(snap::text),'snapshot',snap);
end $$;

create or replace function public.lock_ca_month(p_workspace_id uuid,p_month_start date)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare snap jsonb; l public.ca_month_locks%rowtype;
begin
  if auth.uid() is null or not public.is_workspace_owner(p_workspace_id) then raise exception 'Workspace owner access required' using errcode='42501'; end if;
  if p_month_start is null or extract(day from p_month_start)<>1 then raise exception 'Month must be the first calendar day.' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('ca-month:'||p_workspace_id::text||':'||p_month_start::text,0));
  select * into l from public.ca_month_locks where workspace_id=p_workspace_id and month_start=p_month_start;
  if found then return jsonb_build_object('locked',true,'lockedAt',l.locked_at,'snapshotHash',l.snapshot_md5,'snapshot',l.snapshot,'alreadyLocked',true); end if;
  snap:=public.ca_month_snapshot(p_workspace_id,p_month_start);
  insert into public.ca_month_locks(workspace_id,month_start,snapshot,snapshot_md5,locked_by) values(p_workspace_id,p_month_start,snap,md5(snap::text),auth.uid()) returning * into l;
  insert into public.audit_logs(workspace_id,actor_id,actor_email,action,entity_type,entity_id,detail) values(p_workspace_id,auth.uid(),auth.jwt()->>'email','CA month locked','ca_month_lock',l.id,jsonb_build_object('month',p_month_start,'snapshot_md5',l.snapshot_md5));
  return jsonb_build_object('locked',true,'lockedAt',l.locked_at,'snapshotHash',l.snapshot_md5,'snapshot',l.snapshot,'alreadyLocked',false);
end $$;

create or replace function public.unlock_ca_month(p_workspace_id uuid,p_month_start date,p_reason text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare l public.ca_month_locks%rowtype;
begin
  if auth.uid() is null or not public.is_workspace_owner(p_workspace_id) then raise exception 'Workspace owner access required' using errcode='42501'; end if;
  if char_length(trim(coalesce(p_reason,'')))<5 then raise exception 'Enter a reason of at least five characters.' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('ca-month:'||p_workspace_id::text||':'||p_month_start::text,0));
  delete from public.ca_month_locks where workspace_id=p_workspace_id and month_start=p_month_start returning * into l;
  if not found then return jsonb_build_object('unlocked',false,'reason','Month was not locked.'); end if;
  insert into public.audit_logs(workspace_id,actor_id,actor_email,action,entity_type,entity_id,detail) values(p_workspace_id,auth.uid(),auth.jwt()->>'email','CA month unlocked','ca_month_lock',l.id,jsonb_build_object('month',p_month_start,'reason',trim(p_reason),'snapshot_md5',l.snapshot_md5));
  return jsonb_build_object('unlocked',true,'month',p_month_start);
end $$;

create or replace function public.assert_ca_month_unlocked(p_workspace_id uuid,p_event_date date)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if p_workspace_id is not null and p_event_date is not null then
    perform pg_advisory_xact_lock(hashtextextended('ca-month:'||p_workspace_id::text||':'||date_trunc('month',p_event_date)::date::text,0));
  end if;
  if p_workspace_id is not null and p_event_date is not null and exists(select 1 from public.ca_month_locks l where l.workspace_id=p_workspace_id and l.month_start=date_trunc('month',p_event_date)::date) then
    raise exception 'Record belongs to a locked CA month. Unlock the month with an audit reason before editing.' using errcode='55000';
  end if;
end $$;

create or replace function public.guard_ca_month_mutation()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare w uuid; d date; rid uuid;
begin
  if tg_op<>'INSERT' then
    if tg_table_name='sale_documents' then perform public.assert_ca_month_unlocked(old.workspace_id,old.document_date);
    elsif tg_table_name='expenses' then perform public.assert_ca_month_unlocked(old.workspace_id,old.expense_date);
    elsif tg_table_name='purchases' then perform public.assert_ca_month_unlocked(old.workspace_id,old.purchase_date);
    elsif tg_table_name='purchase_lines' then select workspace_id,purchase_date into w,d from public.purchases where id=old.purchase_id; perform public.assert_ca_month_unlocked(w,d);
    elsif tg_table_name in ('sale_lines','sale_charges') then rid:=old.sale_document_id; select workspace_id,document_date into w,d from public.sale_documents where id=rid; perform public.assert_ca_month_unlocked(w,d);
    elsif tg_table_name='inventory_adjustments' then perform public.assert_ca_month_unlocked(old.workspace_id,old.effective_date);
    elsif tg_table_name='meesho_return_inspections' then perform public.assert_ca_month_unlocked(old.workspace_id,old.received_date);
    elsif tg_table_name='meesho_import_rows' then perform public.assert_ca_month_unlocked(old.workspace_id,nullif(old.safe_data->>'orderDate','')::date); perform public.assert_ca_month_unlocked(old.workspace_id,nullif(old.safe_data->>'paymentDate','')::date);
    end if;
  end if;
  if tg_op<>'DELETE' then
    if tg_table_name='sale_documents' then perform public.assert_ca_month_unlocked(new.workspace_id,new.document_date);
    elsif tg_table_name='expenses' then perform public.assert_ca_month_unlocked(new.workspace_id,new.expense_date);
    elsif tg_table_name='purchases' then perform public.assert_ca_month_unlocked(new.workspace_id,new.purchase_date);
    elsif tg_table_name='purchase_lines' then select workspace_id,purchase_date into w,d from public.purchases where id=new.purchase_id; perform public.assert_ca_month_unlocked(w,d);
    elsif tg_table_name in ('sale_lines','sale_charges') then rid:=new.sale_document_id; select workspace_id,document_date into w,d from public.sale_documents where id=rid; perform public.assert_ca_month_unlocked(w,d);
    elsif tg_table_name='inventory_adjustments' then perform public.assert_ca_month_unlocked(new.workspace_id,new.effective_date);
    elsif tg_table_name='meesho_return_inspections' then perform public.assert_ca_month_unlocked(new.workspace_id,new.received_date);
    elsif tg_table_name='meesho_import_rows' then perform public.assert_ca_month_unlocked(new.workspace_id,nullif(new.safe_data->>'orderDate','')::date); perform public.assert_ca_month_unlocked(new.workspace_id,nullif(new.safe_data->>'paymentDate','')::date);
    end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;

create trigger ca_month_guard_sales before insert or update or delete on public.sale_documents for each row execute function public.guard_ca_month_mutation();
create trigger ca_month_guard_sale_lines before insert or update or delete on public.sale_lines for each row execute function public.guard_ca_month_mutation();
create trigger ca_month_guard_sale_charges before insert or update or delete on public.sale_charges for each row execute function public.guard_ca_month_mutation();
create trigger ca_month_guard_purchases before insert or update or delete on public.purchases for each row execute function public.guard_ca_month_mutation();
create trigger ca_month_guard_purchase_lines before insert or update or delete on public.purchase_lines for each row execute function public.guard_ca_month_mutation();
create trigger ca_month_guard_expenses before insert or update or delete on public.expenses for each row execute function public.guard_ca_month_mutation();
create trigger ca_month_guard_inventory before insert or update or delete on public.inventory_adjustments for each row execute function public.guard_ca_month_mutation();
create trigger ca_month_guard_meesho_rows before insert or update or delete on public.meesho_import_rows for each row execute function public.guard_ca_month_mutation();
create trigger ca_month_guard_returns before insert or update or delete on public.meesho_return_inspections for each row execute function public.guard_ca_month_mutation();

revoke all on function public.ca_month_snapshot(uuid,date),public.get_ca_month_pack(uuid,date),public.lock_ca_month(uuid,date),public.unlock_ca_month(uuid,date,text),public.assert_ca_month_unlocked(uuid,date),public.guard_ca_month_mutation() from public,anon;
grant execute on function public.get_ca_month_pack(uuid,date),public.lock_ca_month(uuid,date),public.unlock_ca_month(uuid,date,text) to authenticated;
