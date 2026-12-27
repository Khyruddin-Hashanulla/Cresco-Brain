-- Fix sanitized Meesho payload allow-list parsing and enforce same-workspace
-- references for records that point at parent rows from another table.

create or replace function public.commit_meesho_import(
  p_workspace_id uuid, p_kind text, p_file_name text, p_file_hash text, p_rows jsonb
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_batch_id uuid; added integer := 0; skipped integer := 0; flagged integer := 0; item jsonb; flags jsonb;
begin
  if not public.is_workspace_owner(p_workspace_id) then raise exception 'Owner access required'; end if;
  if p_kind not in ('orders','payments') or p_file_hash !~ '^[a-f0-9]{64}$' or jsonb_typeof(p_rows) <> 'array' then raise exception 'Invalid import payload'; end if;
  insert into public.meesho_import_batches(workspace_id,import_kind,file_name,file_sha256)
  values(p_workspace_id,p_kind,left(p_file_name,255),p_file_hash)
  on conflict(workspace_id,import_kind,file_sha256) do nothing returning id into v_batch_id;
  if v_batch_id is null then
    select id into v_batch_id from public.meesho_import_batches where workspace_id=p_workspace_id and import_kind=p_kind and file_sha256=p_file_hash;
    select count(*) into skipped from jsonb_array_elements(p_rows);
    return jsonb_build_object('batchId',v_batch_id,'added',0,'skipped',skipped,'flagged',0,'alreadyImported',true);
  end if;
  for item in select value from jsonb_array_elements(p_rows) loop
    if coalesce(item->>'orderReference','') = '' or coalesce(item->>'rowHash','') !~ '^[a-f0-9]{64}$' or jsonb_typeof(item->'data') <> 'object' then raise exception 'Invalid row payload'; end if;
    if (p_kind='orders' and ((item->'data') - array['sku','product','orderDate','status','quantity','listedAmount','discountedAmount','customerState']) <> '{}'::jsonb)
      or (p_kind='payments' and ((item->'data') - array['transactionReference','status','orderDate','paymentDate','estimatedSettlement','saleAmount','returnAmount','returnShippingFee','shippingCharge','commission','fixedFee','warehousingFee','tcs','tds','otherSupportServiceCharges','isFinal']) <> '{}'::jsonb) then raise exception 'Unexpected fields in sanitized row'; end if;
    if exists(select 1 from public.meesho_import_rows r where r.workspace_id=p_workspace_id and r.import_kind=p_kind and r.row_sha256=item->>'rowHash') then
      skipped := skipped+1; continue;
    end if;
    flags := coalesce(item->'flags','[]'::jsonb);
    if exists(select 1 from public.meesho_import_rows r where r.workspace_id=p_workspace_id and r.import_kind=p_kind and r.order_reference=item->>'orderReference' and r.row_sha256<>item->>'rowHash') then
      flags := flags || jsonb_build_array('Existing order reference has a different source row');
    end if;
    if exists(select 1 from jsonb_array_elements(p_rows) x where x->>'orderReference'=item->>'orderReference' and x->>'rowHash'<>item->>'rowHash') then
      flags := flags || jsonb_build_array('Conflicting rows for the same order reference in this file');
    end if;
    insert into public.meesho_import_rows(workspace_id,batch_id,import_kind,row_number,row_sha256,order_reference,safe_data,flags)
    values(p_workspace_id,v_batch_id,p_kind,(item->>'rowNumber')::integer,item->>'rowHash',item->>'orderReference',item->'data',flags);
    added := added+1; if flags <> '[]'::jsonb then flagged := flagged+1; end if;
  end loop;
  update public.meesho_import_batches set rows_added=added,rows_skipped=skipped,rows_flagged=flagged where id=v_batch_id;
  return jsonb_build_object('batchId',v_batch_id,'added',added,'skipped',skipped,'flagged',flagged,'alreadyImported',false);
end $$;
revoke all on function public.commit_meesho_import(uuid,text,text,text,jsonb) from public, anon;
grant execute on function public.commit_meesho_import(uuid,text,text,text,jsonb) to authenticated;

create or replace function public.enforce_workspace_references()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_table_name = 'sale_documents' then
    if new.original_document_id is not null and not exists (
      select 1 from public.sale_documents d where d.id = new.original_document_id and d.workspace_id = new.workspace_id
    ) then
      raise exception 'Referenced sale document belongs to another workspace.' using errcode = '23503';
    end if;
  elsif tg_table_name = 'sale_lines' then
    if not exists (select 1 from public.sale_documents d where d.id = new.sale_document_id and d.workspace_id = new.workspace_id)
      or not exists (select 1 from public.products p where p.id = new.product_id and p.workspace_id = new.workspace_id) then
      raise exception 'Sale line must reference a document and product in the same workspace.' using errcode = '23503';
    end if;
  elsif tg_table_name = 'sale_charges' then
    if not exists (select 1 from public.sale_documents d where d.id = new.sale_document_id and d.workspace_id = new.workspace_id) then
      raise exception 'Sale charge must reference a document in the same workspace.' using errcode = '23503';
    end if;
  elsif tg_table_name = 'purchases' then
    if new.supplier_id is not null and not exists (
      select 1 from public.suppliers s where s.id = new.supplier_id and s.workspace_id = new.workspace_id
    ) then
      raise exception 'Purchase must reference a supplier in the same workspace.' using errcode = '23503';
    end if;
  elsif tg_table_name = 'purchase_lines' then
    if not exists (select 1 from public.purchases p where p.id = new.purchase_id and p.workspace_id = new.workspace_id)
      or not exists (select 1 from public.products p where p.id = new.product_id and p.workspace_id = new.workspace_id) then
      raise exception 'Purchase line must reference a purchase and product in the same workspace.' using errcode = '23503';
    end if;
  elsif tg_table_name = 'purchase_payments' then
    if not exists (select 1 from public.purchases p where p.id = new.purchase_id and p.workspace_id = new.workspace_id) then
      raise exception 'Purchase payment must reference a purchase in the same workspace.' using errcode = '23503';
    end if;
  elsif tg_table_name = 'platform_listings' then
    if not exists (select 1 from public.products p where p.id = new.product_id and p.workspace_id = new.workspace_id) then
      raise exception 'Listing must reference a product in the same workspace.' using errcode = '23503';
    end if;
  elsif tg_table_name = 'inventory_adjustments' then
    if not exists (select 1 from public.products p where p.id = new.product_id and p.workspace_id = new.workspace_id) then
      raise exception 'Stock adjustment must reference a product in the same workspace.' using errcode = '23503';
    end if;
  elsif tg_table_name = 'orders' then
    if not exists (select 1 from public.products p where p.id = new.product_id and p.workspace_id = new.workspace_id) then
      raise exception 'Order must reference a product in the same workspace.' using errcode = '23503';
    end if;
    if new.invoice_document_id is not null and not exists (
      select 1 from public.sale_documents d where d.id = new.invoice_document_id and d.workspace_id = new.workspace_id
    ) then
      raise exception 'Order invoice must belong to the same workspace.' using errcode = '23503';
    end if;
    if new.credit_note_document_id is not null and not exists (
      select 1 from public.sale_documents d where d.id = new.credit_note_document_id and d.workspace_id = new.workspace_id
    ) then
      raise exception 'Order credit note must belong to the same workspace.' using errcode = '23503';
    end if;
  elsif tg_table_name = 'order_events' then
    if not exists (select 1 from public.orders o where o.id = new.order_id and o.workspace_id = new.workspace_id) then
      raise exception 'Order event must reference an order in the same workspace.' using errcode = '23503';
    end if;
  elsif tg_table_name = 'import_rows' then
    if not exists (select 1 from public.import_batches b where b.id = new.batch_id and b.workspace_id = new.workspace_id) then
      raise exception 'Import row must reference a batch in the same workspace.' using errcode = '23503';
    end if;
    if new.mapped_product_id is not null and not exists (
      select 1 from public.products p where p.id = new.mapped_product_id and p.workspace_id = new.workspace_id
    ) then
      raise exception 'Import mapping must reference a product in the same workspace.' using errcode = '23503';
    end if;
    if new.suggested_product_id is not null and not exists (
      select 1 from public.products p where p.id = new.suggested_product_id and p.workspace_id = new.workspace_id
    ) then
      raise exception 'Suggested product must belong to the same workspace.' using errcode = '23503';
    end if;
  elsif tg_table_name = 'payout_checks' then
    if exists (
      select 1 from unnest(new.order_ids) as selected(order_id)
      where not exists (select 1 from public.orders o where o.id = selected.order_id and o.workspace_id = new.workspace_id)
    ) then
      raise exception 'Payout check must reference orders in the same workspace.' using errcode = '23503';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists sale_documents_workspace_refs on public.sale_documents;
create trigger sale_documents_workspace_refs before insert or update on public.sale_documents
  for each row execute function public.enforce_workspace_references();
drop trigger if exists sale_lines_workspace_refs on public.sale_lines;
create trigger sale_lines_workspace_refs before insert or update on public.sale_lines
  for each row execute function public.enforce_workspace_references();
drop trigger if exists sale_charges_workspace_refs on public.sale_charges;
create trigger sale_charges_workspace_refs before insert or update on public.sale_charges
  for each row execute function public.enforce_workspace_references();
drop trigger if exists purchases_workspace_refs on public.purchases;
create trigger purchases_workspace_refs before insert or update on public.purchases
  for each row execute function public.enforce_workspace_references();
drop trigger if exists purchase_lines_workspace_refs on public.purchase_lines;
create trigger purchase_lines_workspace_refs before insert or update on public.purchase_lines
  for each row execute function public.enforce_workspace_references();
drop trigger if exists purchase_payments_workspace_refs on public.purchase_payments;
create trigger purchase_payments_workspace_refs before insert or update on public.purchase_payments
  for each row execute function public.enforce_workspace_references();
drop trigger if exists platform_listings_workspace_refs on public.platform_listings;
create trigger platform_listings_workspace_refs before insert or update on public.platform_listings
  for each row execute function public.enforce_workspace_references();
drop trigger if exists inventory_adjustments_workspace_refs on public.inventory_adjustments;
create trigger inventory_adjustments_workspace_refs before insert or update on public.inventory_adjustments
  for each row execute function public.enforce_workspace_references();
drop trigger if exists orders_workspace_refs on public.orders;
create trigger orders_workspace_refs before insert or update on public.orders
  for each row execute function public.enforce_workspace_references();
drop trigger if exists order_events_workspace_refs on public.order_events;
create trigger order_events_workspace_refs before insert or update on public.order_events
  for each row execute function public.enforce_workspace_references();
drop trigger if exists import_rows_workspace_refs on public.import_rows;
create trigger import_rows_workspace_refs before insert or update on public.import_rows
  for each row execute function public.enforce_workspace_references();
drop trigger if exists payout_checks_workspace_refs on public.payout_checks;
create trigger payout_checks_workspace_refs before insert or update on public.payout_checks
  for each row execute function public.enforce_workspace_references();
