-- Order lifecycle foundation. Existing issued sales documents remain immutable
-- accounting records; marketplace fulfillment orders are stored separately.

create type public.order_status as enum (
  'ordered', 'shipped', 'delivered', 'paid',
  'return_customer', 'return_rto', 'return_received', 'resellable', 'not_resellable'
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  order_reference text not null,
  platform public.platform not null,
  product_id uuid not null references public.products(id) on delete restrict,
  quantity numeric(12,3) not null check (quantity > 0),
  gross_unit_price numeric(12,2) not null check (gross_unit_price >= 0),
  discount numeric(12,2) not null default 0 check (discount >= 0),
  order_date date not null,
  customer_state text not null,
  place_of_supply_code text not null check (char_length(place_of_supply_code) = 2),
  status public.order_status not null default 'ordered',
  shipped_date date,
  delivered_date date,
  paid_date date,
  received_amount numeric(12,2) check (received_amount is null or received_amount >= 0),
  platform_adjustment numeric(12,2) not null default 0,
  return_type text check (return_type is null or return_type in ('customer', 'rto')),
  return_fee numeric(12,2) check (return_fee is null or return_fee >= 0),
  return_received_date date,
  return_resellable boolean,
  return_writeoff_cost numeric(12,2) check (return_writeoff_cost is null or return_writeoff_cost >= 0),
  invoice_document_id uuid references public.sale_documents(id) on delete set null,
  credit_note_document_id uuid references public.sale_documents(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, platform, order_reference)
);

create index orders_workspace_order_date_idx on public.orders(workspace_id, order_date desc);
create index orders_workspace_status_idx on public.orders(workspace_id, status, order_date desc);

create table public.order_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  status public.order_status not null,
  event_date date not null,
  amount numeric(12,2),
  note text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null default auth.uid()
);
create index order_events_order_time_idx on public.order_events(workspace_id, order_id, created_at desc);

alter table public.orders enable row level security;
alter table public.order_events enable row level security;
create policy "orders read" on public.orders for select to authenticated
  using (public.can_read_workspace(workspace_id));
create policy "orders insert" on public.orders for insert to authenticated
  with check (public.can_write_workspace(workspace_id));
create policy "orders update" on public.orders for update to authenticated
  using (public.can_write_workspace(workspace_id)) with check (public.can_write_workspace(workspace_id));
create policy "orders delete" on public.orders for delete to authenticated
  using (public.can_write_workspace(workspace_id));
create policy "order events read" on public.order_events for select to authenticated
  using (public.can_read_workspace(workspace_id));
create policy "order events insert" on public.order_events for insert to authenticated
  with check (public.can_write_workspace(workspace_id) and exists (
    select 1 from public.orders o where o.id = order_id and o.workspace_id = order_events.workspace_id
  ));
create policy "order events delete" on public.order_events for delete to authenticated
  using (public.can_write_workspace(workspace_id));

-- Extend workspace settings with defaults while preserving all existing keys.
update public.workspaces
set settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object(
  'assumed_delivery_days', coalesce(settings->'assumed_delivery_days', '5'::jsonb),
  'payment_days_after_delivery', coalesce(settings->'payment_days_after_delivery', '7'::jsonb),
  'platform_deduction_percent', coalesce(settings->'platform_deduction_percent', '0'::jsonb),
  'platform_deduction_flat', coalesce(settings->'platform_deduction_flat', '0'::jsonb),
  'default_return_fee', coalesce(settings->'default_return_fee', '157'::jsonb)
);

-- No legacy orders are fabricated from invoices: invoice/order references may
-- be absent or non-unique, and issued documents are immutable. Existing
-- payment_status and settlement_status values remain untouched and queryable.
