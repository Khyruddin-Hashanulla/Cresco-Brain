-- Treat a retry with the same adjustment ID and payload as the original
-- successful request. This prevents a lost network response from creating a
-- false failure after the ledger has already committed the adjustment.
create or replace function public.record_inventory_adjustment(
  p_adjustment_id uuid,
  p_workspace_id uuid,
  p_product_id uuid,
  p_effective_date date,
  p_quantity_delta numeric,
  p_unit_cost numeric,
  p_reason text,
  p_notes text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  product_workspace uuid;
  current_qty numeric(14, 3);
  created_id uuid;
  existing public.inventory_adjustments%rowtype;
  normalized_reason text := trim(coalesce(p_reason, ''));
  normalized_notes text := nullif(trim(coalesce(p_notes, '')), '');
begin
  if auth.uid() is null or not public.can_write_workspace(p_workspace_id) then
    raise exception 'You cannot adjust stock in this workspace.' using errcode = '42501';
  end if;
  if p_adjustment_id is null or p_effective_date is null or p_quantity_delta is null or p_quantity_delta = 0
    or p_quantity_delta <> round(p_quantity_delta, 3)
    or p_unit_cost is null or p_unit_cost < 0 or p_unit_cost <> round(p_unit_cost, 2)
    or char_length(normalized_reason) < 3 then
    raise exception 'Adjustment ID, date, non-zero quantity, valid cost, and reason are required.' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('inventory-adjustment:' || p_adjustment_id::text, 0));
  select * into existing from public.inventory_adjustments where id = p_adjustment_id;
  if found then
    if existing.workspace_id = p_workspace_id
      and existing.product_id = p_product_id
      and existing.effective_date = p_effective_date
      and existing.quantity_delta = p_quantity_delta
      and existing.unit_cost = p_unit_cost
      and existing.reason = normalized_reason
      and existing.notes is not distinct from normalized_notes then
      return existing.id;
    end if;
    raise exception 'Adjustment ID was already used for a different stock change.' using errcode = '23505';
  end if;

  select workspace_id into product_workspace from public.products
    where id = p_product_id and status = 'active' for update;
  if product_workspace is distinct from p_workspace_id then
    raise exception 'Active product was not found in this workspace.' using errcode = '23503';
  end if;

  select
    coalesce((select sum(pl.qty) from public.purchase_lines pl where pl.workspace_id = p_workspace_id and pl.product_id = p_product_id), 0)
    - coalesce((select sum(sl.qty) from public.sale_lines sl join public.sale_documents sd on sd.id = sl.sale_document_id and sd.workspace_id = sl.workspace_id where sl.workspace_id = p_workspace_id and sl.product_id = p_product_id and sd.type = 'invoice' and sd.status = 'issued'), 0)
    + coalesce((select sum(sl.qty) from public.sale_lines sl join public.sale_documents sd on sd.id = sl.sale_document_id and sd.workspace_id = sl.workspace_id where sl.workspace_id = p_workspace_id and sl.product_id = p_product_id and sd.type = 'credit_note' and sd.status = 'issued' and sd.stock_return_status = 'received'), 0)
    + coalesce((select sum(ia.quantity_delta) from public.inventory_adjustments ia where ia.workspace_id = p_workspace_id and ia.product_id = p_product_id), 0)
  into current_qty;
  if current_qty + p_quantity_delta < 0 then
    raise exception 'Adjustment would reduce stock below zero. Current stock: %.', current_qty using errcode = '23514';
  end if;

  insert into public.inventory_adjustments (
    id, workspace_id, product_id, effective_date, quantity_delta, unit_cost, reason, notes, created_by
  ) values (
    p_adjustment_id, p_workspace_id, p_product_id, p_effective_date,
    p_quantity_delta, p_unit_cost, normalized_reason, normalized_notes, auth.uid()
  ) returning id into created_id;
  return created_id;
end;
$$;

revoke all on function public.record_inventory_adjustment(uuid, uuid, uuid, date, numeric, numeric, text, text) from public, anon;
grant execute on function public.record_inventory_adjustment(uuid, uuid, uuid, date, numeric, numeric, text, text) to authenticated;
