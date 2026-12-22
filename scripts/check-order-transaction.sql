\set ON_ERROR_STOP on
begin;
create type public.platform as enum ('meesho', 'amazon', 'flipkart', 'website', 'offline');
create type public.order_status as enum ('ordered', 'shipped', 'delivered', 'paid', 'cancelled');
create table public.sale_documents (
  id uuid primary key, workspace_id uuid, type text, document_number text, document_date date,
  order_id text, order_date date, platform public.platform, customer_state text, place_of_supply_code text,
  tax_type text, status text, payment_status text, settlement_status text, stock_return_status text,
  stock_return_date date, refund_date date, original_document_id uuid, original_document_number text, notes text
);
create table public.sale_lines (
  id uuid primary key, workspace_id uuid, sale_document_id uuid references public.sale_documents(id),
  product_id uuid, description text, hsn text, qty numeric check (qty > 0), gross numeric, discount numeric,
  taxable numeric, tax_rate numeric, cgst numeric, sgst numeric, igst numeric, total numeric
);
create table public.sale_charges (
  id uuid primary key, workspace_id uuid, sale_document_id uuid references public.sale_documents(id),
  label text, hsn text, gross numeric, taxable numeric, tax_rate numeric, cgst numeric, sgst numeric, igst numeric, total numeric
);
create table public.orders (
  id uuid primary key, workspace_id uuid not null, order_reference text not null,
  platform public.platform not null, product_id uuid not null, quantity numeric not null check (quantity > 0),
  gross_unit_price numeric not null, discount numeric not null, order_date date not null,
  customer_state text, place_of_supply_code text, status public.order_status not null,
  shipped_date date, delivered_date date, paid_date date, received_amount numeric,
  platform_adjustment numeric not null, return_fee numeric, return_received_date date,
  return_resellable boolean, return_writeoff_cost numeric, credit_note_document_id uuid,
  refund_date date, refund_amount numeric
);
create table public.order_events (
  id uuid primary key, workspace_id uuid not null, order_id uuid not null references public.orders(id),
  status public.order_status not null, event_date date not null, amount numeric, note text, created_at timestamptz not null
);
create table public.payout_checks (
  id uuid primary key, workspace_id uuid not null, platform public.platform not null,
  period_start date not null, period_end date not null check (period_end >= period_start),
  expected_total numeric not null, actual_total numeric not null, difference numeric not null,
  order_ids uuid[] not null, note text, created_at timestamptz not null
);
\ir ../supabase/migrations/0025_atomic_order_activity.sql

do $$
declare
  w uuid := '00000000-0000-0000-0000-000000000001';
  o uuid := '00000000-0000-0000-0000-000000000002';
  e uuid := '00000000-0000-0000-0000-000000000003';
  p uuid := '00000000-0000-0000-0000-000000000004';
  order_data jsonb;
  event_data jsonb;
  check_data jsonb;
  document_data jsonb;
  line_data jsonb;
  doc_id uuid := '00000000-0000-0000-0000-000000000005';
  line_id uuid := '00000000-0000-0000-0000-000000000006';
begin
  order_data := jsonb_build_object('id', o, 'order_reference', 'TEST-1', 'platform', 'meesho',
    'product_id', p, 'quantity', 1, 'gross_unit_price', 118, 'discount', 0,
    'order_date', '2026-12-01', 'status', 'paid', 'platform_adjustment', 0);
  event_data := jsonb_build_object('id', e, 'order_id', o, 'status', 'paid',
    'event_date', '2026-12-10', 'created_at', '2026-12-10T00:00:00Z');
  check_data := jsonb_build_object('id', p, 'platform', 'meesho', 'period_start', '2026-12-10',
    'period_end', '2026-12-09', 'expected_total', 118, 'actual_total', 110, 'difference', -8,
    'order_ids', jsonb_build_array(o), 'created_at', '2026-12-10T00:00:00Z');

  document_data := jsonb_build_object('id', doc_id, 'type', 'invoice', 'document_number', 'INV-1',
    'document_date', '2026-12-02', 'order_id', 'TEST-1', 'order_date', '2026-12-01', 'platform', 'meesho');
  line_data := jsonb_build_object('id', line_id, 'sale_document_id', doc_id, 'product_id', p, 'qty', 1);

  begin
    perform public.save_order_activity(w, jsonb_build_array(order_data), jsonb_build_array(document_data),
      jsonb_build_array(line_data), '[]', jsonb_build_array(event_data),
      jsonb_build_array(check_data), '{}'::uuid[]);
    raise exception 'Expected payout failure';
  exception when check_violation then
    null;
  end;
  if exists (select 1 from public.sale_documents) or exists (select 1 from public.sale_lines)
    or exists (select 1 from public.orders) or exists (select 1 from public.order_events)
    or exists (select 1 from public.payout_checks) then
    raise exception 'Failed transaction left partial records';
  end if;

  check_data := jsonb_set(check_data, '{period_end}', '"2026-12-10"');
  perform public.save_order_activity(w, jsonb_build_array(order_data), jsonb_build_array(document_data), jsonb_build_array(line_data), '[]', jsonb_build_array(event_data),
    jsonb_build_array(check_data), '{}'::uuid[]);
  perform public.save_order_activity(w, jsonb_build_array(order_data), jsonb_build_array(document_data), jsonb_build_array(line_data), '[]', jsonb_build_array(event_data),
    jsonb_build_array(check_data), '{}'::uuid[]);
  if (select count(*) from public.sale_documents) <> 1 or (select count(*) from public.sale_lines) <> 1
    or (select count(*) from public.orders) <> 1 or (select count(*) from public.order_events) <> 1
    or (select count(*) from public.payout_checks) <> 1 then
    raise exception 'Successful save or retry produced unexpected records';
  end if;
end;
$$;
rollback;
