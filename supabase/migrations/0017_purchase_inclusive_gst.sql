alter table public.purchase_lines
  alter column unit_cost type numeric(14, 6),
  add column gst_treatment text not null default 'added'
    check (gst_treatment in ('added', 'included', 'none'));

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
  line_treatment text;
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
    line_treatment := coalesce(line->>'gstTreatment', 'added');
    if product_workspace_id is distinct from p_workspace_id
      or product_state is distinct from 'active'::public.product_status
      or line_qty is null or line_cost is null or line_rate is null
      or line_taxable is null or line_gst is null or line_total is null
      or line_qty <= 0
      or line_cost < 0
      or line_rate < 0 or line_rate > 1
      or line_treatment not in ('added', 'included', 'none')
      or line_taxable <> round(line_qty * line_cost, 2)
      or line_total <> round(line_taxable + line_gst, 2)
      or (line_treatment = 'added' and line_gst <> round(line_taxable * line_rate, 2))
      or (line_treatment = 'included' and (line_rate = 0 or line_taxable <> round(line_total / (1 + line_rate), 2) or line_gst <> round(line_total - line_taxable, 2)))
      or (line_treatment = 'none' and (line_rate <> 0 or line_gst <> 0)) then
      raise exception 'A purchase line is invalid or references another workspace.' using errcode = '22023';
    end if;
    insert into public.purchase_lines (
      id, workspace_id, purchase_id, product_id, description, qty, unit_cost,
      taxable, gst_rate, gst_amount, gst_treatment, total
    ) values (
      (line->>'id')::uuid, p_workspace_id, p_purchase_id, (line->>'productId')::uuid,
      coalesce(line->>'description', ''), (line->>'qty')::numeric, (line->>'unitCost')::numeric,
      (line->>'taxable')::numeric, (line->>'gstRate')::numeric,
      (line->>'gstAmount')::numeric, line_treatment, (line->>'total')::numeric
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

revoke all on function public.create_purchase_with_lines(uuid, uuid, uuid, date, text, public.payment_mode, jsonb, jsonb) from public, anon;
grant execute on function public.create_purchase_with_lines(uuid, uuid, uuid, date, text, public.payment_mode, jsonb, jsonb) to authenticated;
