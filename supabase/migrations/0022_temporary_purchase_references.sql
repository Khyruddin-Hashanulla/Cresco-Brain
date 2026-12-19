create or replace function public.update_purchase_invoice_reference(
  p_purchase_id uuid,
  p_invoice_no text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  bill_workspace uuid;
  bill_supplier uuid;
  old_invoice_no text;
  new_invoice_no text := trim(coalesce(p_invoice_no, ''));
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.' using errcode = '28000';
  end if;
  select workspace_id, supplier_id, invoice_no into bill_workspace, bill_supplier, old_invoice_no
    from public.purchases where id = p_purchase_id for update;
  if bill_workspace is null or not public.can_write_workspace(bill_workspace) then
    raise exception 'You cannot update this bill reference.' using errcode = '42501';
  end if;
  if lower(trim(old_invoice_no)) <> 'nil' and trim(old_invoice_no) <> ''
    and trim(old_invoice_no) !~* '^internal-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'Only bills with a temporary reference can be corrected here.' using errcode = '23514';
  end if;
  if new_invoice_no = '' or lower(new_invoice_no) = 'nil' then
    raise exception 'Enter a real invoice number or a unique internal bill reference.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(bill_workspace::text || ':' || coalesce(bill_supplier::text, '') || ':' || lower(new_invoice_no), 0));
  if exists (
    select 1 from public.purchases p
    where p.workspace_id = bill_workspace
      and p.supplier_id is not distinct from bill_supplier
      and lower(trim(p.invoice_no)) = lower(new_invoice_no) and p.id <> p_purchase_id
  ) then
    raise exception 'This supplier invoice number is already recorded.' using errcode = '23505';
  end if;
  update public.purchases set invoice_no = new_invoice_no where id = p_purchase_id;
end;
$$;
revoke all on function public.update_purchase_invoice_reference(uuid, text) from public, anon;
grant execute on function public.update_purchase_invoice_reference(uuid, text) to authenticated;
