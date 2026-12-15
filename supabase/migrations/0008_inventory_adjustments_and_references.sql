-- Auditable stock corrections and stronger references for new supplier records.

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'products_id_workspace_key') then
    alter table public.products add constraint products_id_workspace_key unique (id, workspace_id);
  end if;
end $$;

create table if not exists public.inventory_adjustments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  product_id uuid not null,
  effective_date date not null,
  quantity_delta numeric(12, 3) not null check (quantity_delta <> 0),
  unit_cost numeric(14, 2) not null check (unit_cost >= 0),
  reason text not null check (char_length(trim(reason)) >= 3),
  notes text,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  constraint inventory_adjustments_product_workspace_fkey
    foreign key (product_id, workspace_id)
    references public.products (id, workspace_id) on delete restrict
);

create index if not exists inventory_adjustments_workspace_date_idx
  on public.inventory_adjustments (workspace_id, effective_date desc, id desc);
create index if not exists inventory_adjustments_product_date_idx
  on public.inventory_adjustments (workspace_id, product_id, effective_date, id);

alter table public.inventory_adjustments enable row level security;
revoke insert, update, delete on public.inventory_adjustments from authenticated;
grant select on public.inventory_adjustments to authenticated;
drop policy if exists "inventory adjustments read" on public.inventory_adjustments;
create policy "inventory adjustments read"
  on public.inventory_adjustments for select to authenticated
  using (public.can_read_workspace(workspace_id));
drop policy if exists "inventory adjustments insert" on public.inventory_adjustments;
create policy "inventory adjustments insert"
  on public.inventory_adjustments for insert to authenticated
  with check (public.can_write_workspace(workspace_id));
drop trigger if exists inventory_adjustments_audit on public.inventory_adjustments;
create trigger inventory_adjustments_audit
  after insert on public.inventory_adjustments
  for each row execute function public.write_audit_log();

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
begin
  if auth.uid() is null or not public.can_write_workspace(p_workspace_id) then
    raise exception 'You cannot adjust stock in this workspace.' using errcode = '42501';
  end if;
  if p_effective_date is null or p_quantity_delta is null or p_quantity_delta = 0
    or p_quantity_delta <> round(p_quantity_delta, 3)
    or p_unit_cost is null or p_unit_cost < 0 or p_unit_cost <> round(p_unit_cost, 2)
    or char_length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Date, non-zero quantity, valid cost, and reason are required.' using errcode = '22023';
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
    coalesce(p_adjustment_id, gen_random_uuid()), p_workspace_id, p_product_id,
    p_effective_date, p_quantity_delta, p_unit_cost, trim(p_reason), nullif(trim(p_notes), ''), auth.uid()
  ) returning id into created_id;
  return created_id;
end;
$$;

revoke all on function public.record_inventory_adjustment(uuid, uuid, uuid, date, numeric, numeric, text, text) from public, anon;
grant execute on function public.record_inventory_adjustment(uuid, uuid, uuid, date, numeric, numeric, text, text) to authenticated;

create index if not exists purchases_supplier_invoice_lookup_idx
  on public.purchases (workspace_id, supplier_id, lower(trim(invoice_no)));

revoke all on public.purchases from authenticated;
grant select on public.purchases to authenticated;
revoke all on public.purchase_lines from authenticated;
grant select on public.purchase_lines to authenticated;

create or replace function public.validate_new_purchase_invoice_reference()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' and new.invoice_no is not distinct from old.invoice_no then
    return new;
  end if;
  if nullif(trim(new.invoice_no), '') is null or lower(trim(new.invoice_no)) = 'nil' then
    raise exception 'Supplier invoice number is required.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.workspace_id::text || ':' || coalesce(new.supplier_id::text, '') || ':' || lower(trim(new.invoice_no)), 0));
  if exists (
    select 1 from public.purchases p
    where p.workspace_id = new.workspace_id and p.supplier_id is not distinct from new.supplier_id
      and lower(trim(p.invoice_no)) = lower(trim(new.invoice_no)) and p.id <> new.id
  ) then
    raise exception 'This supplier invoice number is already recorded.' using errcode = '23505';
  end if;
  return new;
end;
$$;
drop trigger if exists purchases_invoice_reference_required on public.purchases;
create trigger purchases_invoice_reference_required
  before insert or update of invoice_no on public.purchases
  for each row execute function public.validate_new_purchase_invoice_reference();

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
  if lower(trim(old_invoice_no)) <> 'nil' and trim(old_invoice_no) <> '' then
    raise exception 'Only legacy bills without a reference can be corrected here.' using errcode = '23514';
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

create or replace function public.validate_non_cash_payment_reference()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.status = 'posted' and new.payment_method <> 'cash'::public.payment_mode
    and nullif(trim(new.reference), '') is null then
    raise exception 'A transaction or cheque reference is required for this payment method.' using errcode = '22023';
  end if;
  return new;
end;
$$;
drop trigger if exists purchase_payment_reference_required on public.purchase_payments;
create trigger purchase_payment_reference_required
  before insert on public.purchase_payments
  for each row execute function public.validate_non_cash_payment_reference();
