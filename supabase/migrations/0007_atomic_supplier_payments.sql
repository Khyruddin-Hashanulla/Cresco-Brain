-- Route supplier payment writes through parent-row locking functions so the
-- outstanding balance remains valid when two users pay the same bill at once.

alter type public.payment_mode add value if not exists 'neft_rtgs_imps';

create temporary table purchase_legacy_payments_0007 on commit drop as
select id, workspace_id, legacy_paid_amount, purchase_date, payment_mode, created_by
from public.purchases
where legacy_paid_amount > 0;

update public.purchases
  set legacy_paid_amount = 0
  where id in (select id from purchase_legacy_payments_0007);

insert into public.purchase_payments (
  workspace_id, purchase_id, amount, payment_date, payment_method, notes,
  idempotency_key, created_by
)
select
  p.workspace_id,
  p.id,
  p.legacy_paid_amount,
  p.purchase_date,
  p.payment_mode,
  'Migrated from the previous purchase amount field; the original transaction details were not stored.',
  'legacy-purchase-' || p.id::text,
  p.created_by
from purchase_legacy_payments_0007 p
where p.legacy_paid_amount > 0
  and not exists (
    select 1 from public.purchase_payments pp
    where pp.purchase_id = p.id and pp.idempotency_key = 'legacy-purchase-' || p.id::text
  );

alter table public.purchases
  add column if not exists purchase_status text not null default 'active'
    check (purchase_status in ('active', 'cancelled'));

create or replace function public.record_purchase_payment(
  p_payment_id uuid,
  p_purchase_id uuid,
  p_amount numeric,
  p_payment_date date,
  p_payment_method public.payment_mode,
  p_reference text,
  p_notes text,
  p_idempotency_key text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  bill_workspace_id uuid;
  bill_status text;
  bill_total numeric(14, 2);
  paid_total numeric(14, 2);
  existing public.purchase_payments%rowtype;
  created_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.' using errcode = '28000';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then
    raise exception 'Payment amount must be greater than zero and use two decimal places.' using errcode = '22023';
  end if;
  if p_payment_date is null or nullif(trim(p_idempotency_key), '') is null then
    raise exception 'Payment date and idempotency key are required.' using errcode = '22023';
  end if;

  select workspace_id, purchase_status into bill_workspace_id, bill_status
    from public.purchases
    where id = p_purchase_id
    for update;
  if bill_workspace_id is null then
    raise exception 'Purchase bill was not found.' using errcode = 'P0002';
  end if;
  if bill_status = 'cancelled' then
    raise exception 'Payments cannot be recorded against a cancelled purchase.' using errcode = '23514';
  end if;
  if not public.can_write_workspace(bill_workspace_id) then
    raise exception 'You cannot record payments in this workspace.' using errcode = '42501';
  end if;

  select * into existing
    from public.purchase_payments
    where workspace_id = bill_workspace_id and idempotency_key = trim(p_idempotency_key);
  if found then
    if existing.purchase_id = p_purchase_id
      and existing.amount = p_amount
      and existing.payment_date = p_payment_date
      and existing.payment_method = p_payment_method
      and existing.status = 'posted' then
      return existing.id;
    end if;
    raise exception 'Idempotency key was already used for a different payment.' using errcode = '23505';
  end if;

  select round(coalesce(sum(total), 0), 2) into bill_total
    from public.purchase_lines where purchase_id = p_purchase_id;
  select round(coalesce(p.legacy_paid_amount, 0) + coalesce(sum(pp.amount), 0), 2)
    into paid_total
    from public.purchases p
    left join public.purchase_payments pp
      on pp.purchase_id = p.id and pp.status = 'posted'
    where p.id = p_purchase_id
    group by p.legacy_paid_amount;

  if p_amount > bill_total - paid_total then
    raise exception 'Payment exceeds the outstanding balance of %.', greatest(0, bill_total - paid_total)
      using errcode = '23514';
  end if;

  insert into public.purchase_payments (
    id, workspace_id, purchase_id, amount, payment_date, payment_method,
    reference, notes, idempotency_key, created_by
  ) values (
    p_payment_id, bill_workspace_id, p_purchase_id, p_amount, p_payment_date, p_payment_method,
    nullif(trim(p_reference), ''), nullif(trim(p_notes), ''), trim(p_idempotency_key), auth.uid()
  ) returning id into created_id;
  return created_id;
end;
$$;

create or replace function public.reverse_purchase_payment(
  p_payment_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  payment_row public.purchase_payments%rowtype;
  bill_workspace_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.' using errcode = '28000';
  end if;
  select p.workspace_id into bill_workspace_id
    from public.purchase_payments pp
    join public.purchases p on p.id = pp.purchase_id
    where pp.id = p_payment_id;
  if bill_workspace_id is null then
    raise exception 'Payment was not found.' using errcode = 'P0002';
  end if;
  if not public.can_write_workspace(bill_workspace_id) then
    raise exception 'You cannot reverse payments in this workspace.' using errcode = '42501';
  end if;

  perform 1 from public.purchases where id = (
    select purchase_id from public.purchase_payments where id = p_payment_id
  ) for update;
  select * into payment_row from public.purchase_payments where id = p_payment_id for update;
  if payment_row.status <> 'posted' then
    raise exception 'Only posted payments can be reversed.' using errcode = '23514';
  end if;
  update public.purchase_payments
    set status = 'reversed',
        reversed_at = now(),
        reversed_by = auth.uid(),
        reversal_reason = coalesce(nullif(trim(p_reason), ''), 'Reversed')
    where id = p_payment_id;
end;
$$;

create or replace function public.create_purchase_with_lines(
  p_purchase_id uuid,
  p_workspace_id uuid,
  p_supplier_id uuid,
  p_purchase_date date,
  p_invoice_no text,
  p_payment_mode public.payment_mode,
  p_lines jsonb,
  p_initial_payment jsonb
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  line jsonb;
  product_workspace_id uuid;
  product_state public.product_status;
  line_qty numeric;
  line_cost numeric;
  line_rate numeric;
  line_taxable numeric;
  line_gst numeric;
  line_total numeric;
begin
  if auth.uid() is null or not public.can_write_workspace(p_workspace_id) then
    raise exception 'You cannot record purchases in this workspace.' using errcode = '42501';
  end if;
  if p_purchase_date is null or p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Purchase date and at least one product line are required.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.suppliers where id = p_supplier_id and workspace_id = p_workspace_id and status = 'active'
  ) then
    raise exception 'Supplier was not found in this workspace.' using errcode = '23503';
  end if;
  if exists (select 1 from public.purchases where id = p_purchase_id and workspace_id = p_workspace_id) then
    return;
  elsif exists (select 1 from public.purchases where id = p_purchase_id) then
    raise exception 'Purchase ID already exists in another workspace.' using errcode = '23505';
  end if;

  insert into public.purchases (id, workspace_id, supplier_id, purchase_date, invoice_no, payment_mode, payment_status, payment_amount, legacy_paid_amount)
  values (p_purchase_id, p_workspace_id, p_supplier_id, p_purchase_date, coalesce(nullif(trim(p_invoice_no), ''), 'Nil'), p_payment_mode, 'pending', 0, 0);

  for line in select value from jsonb_array_elements(p_lines)
  loop
    select workspace_id, status into product_workspace_id, product_state from public.products where id = (line->>'productId')::uuid;
    line_qty := (line->>'qty')::numeric;
    line_cost := (line->>'unitCost')::numeric;
    line_rate := (line->>'gstRate')::numeric;
    line_taxable := (line->>'taxable')::numeric;
    line_gst := (line->>'gstAmount')::numeric;
    line_total := (line->>'total')::numeric;
    if product_workspace_id is distinct from p_workspace_id
      or product_state is distinct from 'active'::public.product_status
      or line_qty is null or line_cost is null or line_rate is null
      or line_taxable is null or line_gst is null or line_total is null
      or line_qty <= 0
      or line_cost < 0
      or line_rate < 0 or line_rate > 1
      or line_taxable <> round(line_qty * line_cost, 2)
      or line_gst <> round(line_taxable * line_rate, 2)
      or line_total <> round(line_taxable + line_gst, 2) then
      raise exception 'A purchase line is invalid or references another workspace.' using errcode = '22023';
    end if;
    insert into public.purchase_lines (
      id, workspace_id, purchase_id, product_id, description, qty, unit_cost,
      taxable, gst_rate, gst_amount, total
    ) values (
      (line->>'id')::uuid, p_workspace_id, p_purchase_id, (line->>'productId')::uuid,
      coalesce(line->>'description', ''), (line->>'qty')::numeric, (line->>'unitCost')::numeric,
      (line->>'taxable')::numeric, (line->>'gstRate')::numeric,
      (line->>'gstAmount')::numeric, (line->>'total')::numeric
    );
  end loop;

  if p_initial_payment is not null then
    perform public.record_purchase_payment(
      (p_initial_payment->>'id')::uuid,
      p_purchase_id,
      (p_initial_payment->>'amount')::numeric,
      (p_initial_payment->>'paymentDate')::date,
      (p_initial_payment->>'method')::public.payment_mode,
      p_initial_payment->>'reference',
      p_initial_payment->>'notes',
      p_initial_payment->>'idempotencyKey'
    );
  end if;
end;
$$;

revoke all on function public.record_purchase_payment(uuid, uuid, numeric, date, public.payment_mode, text, text, text) from public, anon;
revoke all on function public.reverse_purchase_payment(uuid, text) from public, anon;
revoke all on function public.create_purchase_with_lines(uuid, uuid, uuid, date, text, public.payment_mode, jsonb, jsonb) from public, anon;
grant execute on function public.record_purchase_payment(uuid, uuid, numeric, date, public.payment_mode, text, text, text) to authenticated;
grant execute on function public.reverse_purchase_payment(uuid, text) to authenticated;
grant execute on function public.create_purchase_with_lines(uuid, uuid, uuid, date, text, public.payment_mode, jsonb, jsonb) to authenticated;

drop policy if exists "purchase payments insert" on public.purchase_payments;
drop policy if exists "purchase payments update" on public.purchase_payments;
drop policy if exists "purchase payments delete" on public.purchase_payments;

revoke insert, update, delete on public.purchase_payments from authenticated;
revoke update on public.purchases from authenticated;
grant update (id, workspace_id, supplier_id, purchase_date, invoice_no, payment_mode) on public.purchases to authenticated;
