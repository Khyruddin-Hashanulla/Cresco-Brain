-- Cresco Seller Ledger — initial schema, RLS and audit foundation.
-- Target: Supabase Postgres. No demo data is inserted here.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------

create type public.workspace_member_role as enum ('owner', 'staff', 'ca');
create type public.member_status as enum ('active', 'invited', 'removed');
create type public.product_status as enum ('active', 'inactive', 'discontinued');
create type public.supply_type as enum ('product', 'packaging', 'other');
create type public.payment_mode as enum ('cash', 'upi', 'bank_transfer');
create type public.payment_status as enum ('pending', 'paid', 'partial', 'refunded');
create type public.document_type as enum ('invoice', 'credit_note');
create type public.document_status as enum ('draft', 'issued', 'cancelled');
create type public.tax_type as enum ('igst', 'cgst_sgst', 'exempt');
create type public.settlement_status as enum ('not_settled', 'pending', 'settled', 'partial');
create type public.stock_return_status as enum ('not_applicable', 'pending', 'received', 'not_returned');
create type public.platform as enum ('meesho', 'amazon', 'flipkart', 'website', 'offline');
create type public.import_status as enum ('needs_review', 'ready', 'imported', 'ignored');
create type public.import_batch_status as enum ('uploaded', 'mapping', 'ready', 'posted', 'failed');

-- ---------------------------------------------------------------------------
-- Identity and tenancy
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  full_name text,
  is_platform_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  legal_name text not null,
  trade_name text not null,
  gstin text,
  state text not null default 'West Bengal',
  state_code text not null default '19',
  period_start date not null default current_date,
  capital numeric(14, 2) not null default 0 check (capital >= 0),
  is_demo boolean not null default false,
  settings jsonb not null default '{}'::jsonb,
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint workspaces_gstin_length check (gstin is null or char_length(gstin) = 15),
  constraint workspaces_state_code_length check (char_length(state_code) = 2)
);

create table public.workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.workspace_member_role not null,
  status public.member_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, user_id)
);

create index workspace_members_user_idx on public.workspace_members (user_id, status);
create index workspace_members_workspace_idx on public.workspace_members (workspace_id, status);

-- ---------------------------------------------------------------------------
-- Catalog and suppliers
-- ---------------------------------------------------------------------------

create table public.products (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  sku text not null,
  name text not null,
  category text not null default 'Other',
  hsn text not null,
  gst_rate numeric(5, 4) not null check (gst_rate >= 0 and gst_rate <= 1),
  purchase_price numeric(14, 2) not null default 0 check (purchase_price >= 0),
  selling_price numeric(14, 2) not null default 0 check (selling_price >= 0),
  min_stock numeric(12, 3) not null default 0 check (min_stock >= 0),
  status public.product_status not null default 'active',
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, sku)
);

create table public.platform_listings (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  platform public.platform not null,
  platform_sku text not null,
  platform_description text,
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, platform, platform_sku)
);

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null,
  area text,
  contact text,
  supply_type public.supply_type not null default 'product',
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  supplier_id uuid references public.suppliers (id) on delete restrict,
  purchase_date date not null,
  invoice_no text not null default 'Nil',
  payment_mode public.payment_mode not null default 'cash',
  payment_status public.payment_status not null default 'paid',
  notes text,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index purchases_workspace_date_idx on public.purchases (workspace_id, purchase_date);

create table public.purchase_lines (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  purchase_id uuid not null references public.purchases (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete restrict,
  description text not null,
  qty numeric(12, 3) not null check (qty > 0),
  unit_cost numeric(14, 2) not null check (unit_cost >= 0),
  total numeric(14, 2) not null check (total >= 0),
  created_at timestamptz not null default now()
);

create index purchase_lines_purchase_idx on public.purchase_lines (purchase_id);
create index purchase_lines_product_idx on public.purchase_lines (workspace_id, product_id);

-- ---------------------------------------------------------------------------
-- Sales documents
-- ---------------------------------------------------------------------------

create table public.sale_documents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  type public.document_type not null,
  document_number text not null,
  document_date date not null,
  order_id text,
  order_date date,
  platform public.platform not null,
  customer_state text,
  place_of_supply_code text,
  tax_type public.tax_type not null default 'igst',
  status public.document_status not null default 'issued',
  payment_status public.payment_status not null default 'pending',
  settlement_status public.settlement_status not null default 'not_settled',
  stock_return_status public.stock_return_status not null default 'not_applicable',
  original_document_id uuid references public.sale_documents (id) on delete restrict,
  original_document_number text,
  external_key text,
  notes text,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, document_number),
  constraint credit_note_requires_original check (
    type <> 'credit_note'
    or original_document_id is not null
    or original_document_number is not null
  )
);

create unique index sale_documents_external_key_idx
  on public.sale_documents (workspace_id, external_key)
  where external_key is not null;

create index sale_documents_workspace_date_idx
  on public.sale_documents (workspace_id, document_date);
create index sale_documents_order_idx
  on public.sale_documents (workspace_id, order_id);

create table public.sale_lines (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  sale_document_id uuid not null references public.sale_documents (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete restrict,
  description text not null,
  hsn text not null,
  qty numeric(12, 3) not null check (qty > 0),
  gross numeric(14, 2) not null check (gross >= 0),
  discount numeric(14, 2) not null default 0 check (discount >= 0),
  taxable numeric(14, 2) not null check (taxable >= 0),
  tax_rate numeric(5, 4) not null check (tax_rate >= 0 and tax_rate <= 1),
  cgst numeric(14, 2) not null default 0 check (cgst >= 0),
  sgst numeric(14, 2) not null default 0 check (sgst >= 0),
  igst numeric(14, 2) not null default 0 check (igst >= 0),
  total numeric(14, 2) not null check (total >= 0),
  created_at timestamptz not null default now()
);

create index sale_lines_document_idx on public.sale_lines (sale_document_id);
create index sale_lines_product_idx on public.sale_lines (workspace_id, product_id);

create table public.sale_charges (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  sale_document_id uuid not null references public.sale_documents (id) on delete cascade,
  label text not null,
  hsn text,
  gross numeric(14, 2) not null check (gross >= 0),
  taxable numeric(14, 2) not null check (taxable >= 0),
  tax_rate numeric(5, 4) not null check (tax_rate >= 0 and tax_rate <= 1),
  cgst numeric(14, 2) not null default 0 check (cgst >= 0),
  sgst numeric(14, 2) not null default 0 check (sgst >= 0),
  igst numeric(14, 2) not null default 0 check (igst >= 0),
  total numeric(14, 2) not null check (total >= 0),
  created_at timestamptz not null default now()
);

create index sale_charges_document_idx on public.sale_charges (sale_document_id);

-- ---------------------------------------------------------------------------
-- Cash, imports and private documents
-- ---------------------------------------------------------------------------

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  expense_date date not null,
  expense_type text not null,
  description text not null,
  amount numeric(14, 2) not null check (amount >= 0),
  payment_mode public.payment_mode not null default 'cash',
  include_in_cash_flow boolean not null default true,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index expenses_workspace_date_idx on public.expenses (workspace_id, expense_date);

create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  platform public.platform not null,
  source_type text not null check (source_type in ('csv', 'xlsx', 'pdf', 'manual')),
  source_file_name text,
  source_file_path text,
  status public.import_batch_status not null default 'uploaded',
  row_count integer not null default 0 check (row_count >= 0),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index import_batches_workspace_idx on public.import_batches (workspace_id, created_at desc);

create table public.import_rows (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  batch_id uuid not null references public.import_batches (id) on delete cascade,
  platform public.platform not null,
  platform_order_id text not null,
  platform_sku text not null default '',
  description text,
  hsn text,
  qty numeric(12, 3) not null default 1 check (qty > 0),
  gross numeric(14, 2) not null default 0 check (gross >= 0),
  discount numeric(14, 2) not null default 0 check (discount >= 0),
  taxable numeric(14, 2) not null default 0 check (taxable >= 0),
  tax numeric(14, 2) not null default 0 check (tax >= 0),
  total numeric(14, 2) not null default 0 check (total >= 0),
  suggested_product_id uuid references public.products (id) on delete set null,
  mapped_product_id uuid references public.products (id) on delete set null,
  confidence numeric(5, 4) not null default 0 check (confidence >= 0 and confidence <= 1),
  status public.import_status not null default 'needs_review',
  issues jsonb not null default '[]'::jsonb,
  raw_payload jsonb not null default '{}'::jsonb,
  source_line_no integer not null default 1 check (source_line_no > 0),
  posted_document_id uuid references public.sale_documents (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (workspace_id, batch_id, platform, platform_order_id, platform_sku, source_line_no)
);

create index import_rows_workspace_status_idx on public.import_rows (workspace_id, status);
create index import_rows_order_idx on public.import_rows (workspace_id, platform_order_id);

create table public.document_files (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  kind text not null check (kind in ('invoice', 'credit_note', 'purchase_bill', 'settlement', 'other')),
  file_name text not null,
  storage_path text not null,
  mime_type text,
  size_bytes bigint check (size_bytes is null or size_bytes >= 0),
  uploaded_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (workspace_id, storage_path)
);

create index document_files_workspace_idx on public.document_files (workspace_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Audit
-- ---------------------------------------------------------------------------

create table public.audit_logs (
  id bigint generated always as identity primary key,
  workspace_id uuid references public.workspaces (id) on delete set null,
  actor_id uuid references auth.users (id) on delete set null,
  actor_email text,
  action text not null,
  entity_type text,
  entity_id uuid,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index audit_logs_workspace_time_idx on public.audit_logs (workspace_id, created_at desc);
create index audit_logs_entity_idx on public.audit_logs (workspace_id, entity_type, entity_id);

-- ---------------------------------------------------------------------------
-- Security-definer helpers (avoid recursive RLS lookups)
-- ---------------------------------------------------------------------------

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    (select p.is_platform_admin from public.profiles p where p.id = auth.uid()),
    false
  );
$$;

create or replace function public.is_workspace_member(target_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.workspace_members m
    where m.workspace_id = target_workspace
      and m.user_id = auth.uid()
      and m.status = 'active'
  );
$$;

create or replace function public.is_workspace_owner(target_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.workspace_members m
    where m.workspace_id = target_workspace
      and m.user_id = auth.uid()
      and m.role = 'owner'
      and m.status = 'active'
  );
$$;

create or replace function public.is_workspace_staff(target_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.workspace_members m
    where m.workspace_id = target_workspace
      and m.user_id = auth.uid()
      and m.role = 'staff'
      and m.status = 'active'
  );
$$;

create or replace function public.can_read_workspace(target_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.is_workspace_member(target_workspace)
    or public.is_platform_admin();
$$;

create or replace function public.can_write_workspace(target_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.is_workspace_owner(target_workspace)
    or public.is_workspace_staff(target_workspace);
$$;

revoke all on function public.is_platform_admin() from public;
revoke all on function public.is_workspace_member(uuid) from public;
revoke all on function public.is_workspace_owner(uuid) from public;
revoke all on function public.is_workspace_staff(uuid) from public;
revoke all on function public.can_read_workspace(uuid) from public;
revoke all on function public.can_write_workspace(uuid) from public;

grant execute on function public.is_platform_admin() to authenticated;
grant execute on function public.is_workspace_member(uuid) to authenticated;
grant execute on function public.is_workspace_owner(uuid) to authenticated;
grant execute on function public.is_workspace_staff(uuid) to authenticated;
grant execute on function public.can_read_workspace(uuid) to authenticated;
grant execute on function public.can_write_workspace(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Updated-at, immutability and audit triggers
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.enforce_issued_document_immutability()
returns trigger
language plpgsql
as $$
begin
  if old.status = 'issued' then
    if new.type is distinct from old.type
      or new.document_number is distinct from old.document_number
      or new.document_date is distinct from old.document_date
      or new.order_id is distinct from old.order_id
      or new.order_date is distinct from old.order_date
      or new.platform is distinct from old.platform
      or new.customer_state is distinct from old.customer_state
      or new.place_of_supply_code is distinct from old.place_of_supply_code
      or new.tax_type is distinct from old.tax_type
      or new.status is distinct from old.status
      or new.original_document_id is distinct from old.original_document_id
      or new.original_document_number is distinct from old.original_document_number
      or new.external_key is distinct from old.external_key
    then
      raise exception 'Issued sales documents are immutable; issue a credit note instead.';
    end if;
  end if;

  if old.status <> 'draft' and new.status = 'draft' then
    raise exception 'A non-draft document cannot be moved back to draft.';
  end if;

  return new;
end;
$$;

create or replace function public.write_audit_log()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  row_data jsonb;
  target_workspace uuid;
  target_entity uuid;
  actor_email text;
begin
  row_data := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  target_entity := nullif(row_data ->> 'id', '')::uuid;

  if tg_table_name = 'workspaces' then
    target_workspace := target_entity;
  else
    target_workspace := nullif(row_data ->> 'workspace_id', '')::uuid;
  end if;

  if target_workspace is not null and not exists (
    select 1 from public.workspaces w where w.id = target_workspace
  ) then
    target_workspace := null;
  end if;

  select p.email into actor_email
  from public.profiles p
  where p.id = auth.uid();

  insert into public.audit_logs (
    workspace_id, actor_id, actor_email, action, entity_type, entity_id, detail
  ) values (
    target_workspace,
    auth.uid(),
    actor_email,
    tg_op,
    tg_table_name,
    target_entity,
    jsonb_build_object('operation', tg_op)
  );

  return null;
end;
$$;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger workspaces_set_updated_at
  before update on public.workspaces
  for each row execute function public.set_updated_at();
create trigger workspace_members_set_updated_at
  before update on public.workspace_members
  for each row execute function public.set_updated_at();
create trigger products_set_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();
create trigger platform_listings_set_updated_at
  before update on public.platform_listings
  for each row execute function public.set_updated_at();
create trigger suppliers_set_updated_at
  before update on public.suppliers
  for each row execute function public.set_updated_at();
create trigger purchases_set_updated_at
  before update on public.purchases
  for each row execute function public.set_updated_at();
create trigger sale_documents_set_updated_at
  before update on public.sale_documents
  for each row execute function public.set_updated_at();
create trigger expenses_set_updated_at
  before update on public.expenses
  for each row execute function public.set_updated_at();
create trigger import_batches_set_updated_at
  before update on public.import_batches
  for each row execute function public.set_updated_at();

create trigger sale_documents_immutable
  before update on public.sale_documents
  for each row execute function public.enforce_issued_document_immutability();

create trigger workspaces_audit
  after insert or update or delete on public.workspaces
  for each row execute function public.write_audit_log();
create trigger workspace_members_audit
  after insert or update or delete on public.workspace_members
  for each row execute function public.write_audit_log();
create trigger products_audit
  after insert or update or delete on public.products
  for each row execute function public.write_audit_log();
create trigger suppliers_audit
  after insert or update or delete on public.suppliers
  for each row execute function public.write_audit_log();
create trigger purchases_audit
  after insert or update or delete on public.purchases
  for each row execute function public.write_audit_log();
create trigger sale_documents_audit
  after insert or update or delete on public.sale_documents
  for each row execute function public.write_audit_log();
create trigger expenses_audit
  after insert or update or delete on public.expenses
  for each row execute function public.write_audit_log();
create trigger import_rows_audit
  after insert or update or delete on public.import_rows
  for each row execute function public.write_audit_log();
create trigger document_files_audit
  after insert or update or delete on public.document_files
  for each row execute function public.write_audit_log();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.products enable row level security;
alter table public.platform_listings enable row level security;
alter table public.suppliers enable row level security;
alter table public.purchases enable row level security;
alter table public.purchase_lines enable row level security;
alter table public.sale_documents enable row level security;
alter table public.sale_lines enable row level security;
alter table public.sale_charges enable row level security;
alter table public.expenses enable row level security;
alter table public.import_batches enable row level security;
alter table public.import_rows enable row level security;
alter table public.document_files enable row level security;
alter table public.audit_logs enable row level security;

-- Profiles -----------------------------------------------------------------
create policy "profiles read own or admin"
  on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_platform_admin());
create policy "profiles insert own"
  on public.profiles for insert to authenticated
  with check (id = auth.uid());
create policy "profiles update own"
  on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- Workspaces ---------------------------------------------------------------
create policy "workspaces read members"
  on public.workspaces for select to authenticated
  using (public.is_workspace_member(id) or public.is_platform_admin());
create policy "workspaces insert owner"
  on public.workspaces for insert to authenticated
  with check (created_by = auth.uid());
create policy "workspaces update owner"
  on public.workspaces for update to authenticated
  using (public.is_workspace_owner(id))
  with check (public.is_workspace_owner(id));

-- Workspace members --------------------------------------------------------
create policy "members read teammates"
  on public.workspace_members for select to authenticated
  using (
    user_id = auth.uid()
    or public.is_workspace_member(workspace_id)
    or public.is_platform_admin()
  );
create policy "members insert by owner"
  on public.workspace_members for insert to authenticated
  with check (public.is_workspace_owner(workspace_id));
create policy "members insert first owner"
  on public.workspace_members for insert to authenticated
  with check (
    user_id = auth.uid()
    and role = 'owner'
    and exists (
      select 1 from public.workspaces w
      where w.id = workspace_id
        and w.created_by = auth.uid()
    )
  );
create policy "members update by owner"
  on public.workspace_members for update to authenticated
  using (public.is_workspace_owner(workspace_id))
  with check (public.is_workspace_owner(workspace_id));
create policy "members delete by owner"
  on public.workspace_members for delete to authenticated
  using (public.is_workspace_owner(workspace_id) and user_id <> auth.uid());

-- Catalog, suppliers, purchases, expenses ----------------------------------
create policy "products read"
  on public.products for select to authenticated
  using (public.can_read_workspace(workspace_id));
create policy "products insert"
  on public.products for insert to authenticated
  with check (public.can_write_workspace(workspace_id));
create policy "products update"
  on public.products for update to authenticated
  using (public.can_write_workspace(workspace_id))
  with check (public.can_write_workspace(workspace_id));
create policy "products delete"
  on public.products for delete to authenticated
  using (public.can_write_workspace(workspace_id));

create policy "listings read"
  on public.platform_listings for select to authenticated
  using (public.can_read_workspace(workspace_id));
create policy "listings insert"
  on public.platform_listings for insert to authenticated
  with check (public.can_write_workspace(workspace_id));
create policy "listings update"
  on public.platform_listings for update to authenticated
  using (public.can_write_workspace(workspace_id))
  with check (public.can_write_workspace(workspace_id));
create policy "listings delete"
  on public.platform_listings for delete to authenticated
  using (public.can_write_workspace(workspace_id));

create policy "suppliers read"
  on public.suppliers for select to authenticated
  using (public.can_read_workspace(workspace_id));
create policy "suppliers insert"
  on public.suppliers for insert to authenticated
  with check (public.can_write_workspace(workspace_id));
create policy "suppliers update"
  on public.suppliers for update to authenticated
  using (public.can_write_workspace(workspace_id))
  with check (public.can_write_workspace(workspace_id));
create policy "suppliers delete"
  on public.suppliers for delete to authenticated
  using (public.can_write_workspace(workspace_id));

create policy "purchases read"
  on public.purchases for select to authenticated
  using (public.can_read_workspace(workspace_id));
create policy "purchases insert"
  on public.purchases for insert to authenticated
  with check (public.can_write_workspace(workspace_id));
create policy "purchases update"
  on public.purchases for update to authenticated
  using (public.can_write_workspace(workspace_id))
  with check (public.can_write_workspace(workspace_id));
create policy "purchases delete"
  on public.purchases for delete to authenticated
  using (public.can_write_workspace(workspace_id));

create policy "purchase lines read"
  on public.purchase_lines for select to authenticated
  using (public.can_read_workspace(workspace_id));
create policy "purchase lines insert"
  on public.purchase_lines for insert to authenticated
  with check (public.can_write_workspace(workspace_id));
create policy "purchase lines update"
  on public.purchase_lines for update to authenticated
  using (public.can_write_workspace(workspace_id))
  with check (public.can_write_workspace(workspace_id));
create policy "purchase lines delete"
  on public.purchase_lines for delete to authenticated
  using (public.can_write_workspace(workspace_id));

create policy "expenses read"
  on public.expenses for select to authenticated
  using (public.can_read_workspace(workspace_id));
create policy "expenses insert"
  on public.expenses for insert to authenticated
  with check (public.can_write_workspace(workspace_id));
create policy "expenses update"
  on public.expenses for update to authenticated
  using (public.can_write_workspace(workspace_id))
  with check (public.can_write_workspace(workspace_id));
create policy "expenses delete"
  on public.expenses for delete to authenticated
  using (public.can_write_workspace(workspace_id));

-- Sales --------------------------------------------------------------------
create policy "sales read"
  on public.sale_documents for select to authenticated
  using (public.can_read_workspace(workspace_id));
create policy "sales insert"
  on public.sale_documents for insert to authenticated
  with check (public.can_write_workspace(workspace_id));
create policy "sales update"
  on public.sale_documents for update to authenticated
  using (public.can_write_workspace(workspace_id))
  with check (public.can_write_workspace(workspace_id));
create policy "sales delete drafts"
  on public.sale_documents for delete to authenticated
  using (public.can_write_workspace(workspace_id) and status = 'draft');

create policy "sale lines read"
  on public.sale_lines for select to authenticated
  using (public.can_read_workspace(workspace_id));
create policy "sale lines insert"
  on public.sale_lines for insert to authenticated
  with check (public.can_write_workspace(workspace_id));
create policy "sale lines update drafts"
  on public.sale_lines for update to authenticated
  using (
    public.can_write_workspace(workspace_id)
    and exists (
      select 1 from public.sale_documents d
      where d.id = sale_document_id and d.status = 'draft'
    )
  )
  with check (public.can_write_workspace(workspace_id));
create policy "sale lines delete drafts"
  on public.sale_lines for delete to authenticated
  using (
    public.can_write_workspace(workspace_id)
    and exists (
      select 1 from public.sale_documents d
      where d.id = sale_document_id and d.status = 'draft'
    )
  );

create policy "sale charges read"
  on public.sale_charges for select to authenticated
  using (public.can_read_workspace(workspace_id));
create policy "sale charges insert"
  on public.sale_charges for insert to authenticated
  with check (public.can_write_workspace(workspace_id));
create policy "sale charges update drafts"
  on public.sale_charges for update to authenticated
  using (
    public.can_write_workspace(workspace_id)
    and exists (
      select 1 from public.sale_documents d
      where d.id = sale_document_id and d.status = 'draft'
    )
  )
  with check (public.can_write_workspace(workspace_id));
create policy "sale charges delete drafts"
  on public.sale_charges for delete to authenticated
  using (
    public.can_write_workspace(workspace_id)
    and exists (
      select 1 from public.sale_documents d
      where d.id = sale_document_id and d.status = 'draft'
    )
  );

-- Imports (owner-managed; platform admin read-only) ------------------------
create policy "import batches read"
  on public.import_batches for select to authenticated
  using (public.is_workspace_owner(workspace_id) or public.is_platform_admin());
create policy "import batches insert"
  on public.import_batches for insert to authenticated
  with check (public.is_workspace_owner(workspace_id));
create policy "import batches update"
  on public.import_batches for update to authenticated
  using (public.is_workspace_owner(workspace_id))
  with check (public.is_workspace_owner(workspace_id));
create policy "import batches delete"
  on public.import_batches for delete to authenticated
  using (public.is_workspace_owner(workspace_id));

create policy "import rows read"
  on public.import_rows for select to authenticated
  using (public.is_workspace_owner(workspace_id) or public.is_platform_admin());
create policy "import rows insert"
  on public.import_rows for insert to authenticated
  with check (public.is_workspace_owner(workspace_id));
create policy "import rows update"
  on public.import_rows for update to authenticated
  using (public.is_workspace_owner(workspace_id))
  with check (public.is_workspace_owner(workspace_id));
create policy "import rows delete"
  on public.import_rows for delete to authenticated
  using (public.is_workspace_owner(workspace_id));

-- Private documents --------------------------------------------------------
create policy "documents read"
  on public.document_files for select to authenticated
  using (public.can_read_workspace(workspace_id));
create policy "documents insert"
  on public.document_files for insert to authenticated
  with check (public.can_write_workspace(workspace_id));
create policy "documents update"
  on public.document_files for update to authenticated
  using (public.can_write_workspace(workspace_id))
  with check (public.can_write_workspace(workspace_id));
create policy "documents delete"
  on public.document_files for delete to authenticated
  using (public.can_write_workspace(workspace_id));

-- Audit: owner and platform admin read only. Triggers write as definer. -----
create policy "audit read owners and admins"
  on public.audit_logs for select to authenticated
  using (public.is_workspace_owner(workspace_id) or public.is_platform_admin());

-- ---------------------------------------------------------------------------
-- Workspace bootstrap RPC
-- ---------------------------------------------------------------------------

create or replace function public.create_workspace(
  p_name text,
  p_legal_name text,
  p_trade_name text,
  p_gstin text default null,
  p_state text default 'West Bengal',
  p_state_code text default '19',
  p_period_start date default current_date,
  p_capital numeric default 0
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  new_workspace_id uuid;
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Not authenticated';
  end if;

  insert into public.workspaces (
    name, legal_name, trade_name, gstin, state, state_code, period_start, capital, created_by
  ) values (
    p_name, p_legal_name, p_trade_name, p_gstin, p_state, p_state_code, p_period_start, p_capital, current_user_id
  ) returning id into new_workspace_id;

  insert into public.workspace_members (workspace_id, user_id, role, status)
  values (new_workspace_id, current_user_id, 'owner', 'active');

  return new_workspace_id;
end;
$$;

revoke all on function public.create_workspace(text, text, text, text, text, text, date, numeric) from public;
grant execute on function public.create_workspace(text, text, text, text, text, text, date, numeric) to authenticated;

-- ---------------------------------------------------------------------------
-- Profile bootstrap for new auth users
-- ---------------------------------------------------------------------------
-- Platform admin promotion is intentionally NOT automatic by email. Migration
-- 0002 adds the platform_role field used for protected promotion by user id.
--
--   update public.profiles
--   set platform_role = 'admin'
--   where id = '<auth-user-uuid>';

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1))
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Private Storage bucket for invoices, bills and settlement files
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('workspace-documents', 'workspace-documents', false)
on conflict (id) do nothing;

create policy "workspace documents read"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'workspace-documents'
    and public.can_read_workspace(((storage.foldername(name))[1])::uuid)
  );

create policy "workspace documents insert"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'workspace-documents'
    and public.can_write_workspace(((storage.foldername(name))[1])::uuid)
  );

create policy "workspace documents update"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'workspace-documents'
    and public.can_write_workspace(((storage.foldername(name))[1])::uuid)
  )
  with check (
    bucket_id = 'workspace-documents'
    and public.can_write_workspace(((storage.foldername(name))[1])::uuid)
  );

create policy "workspace documents delete"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'workspace-documents'
    and public.can_write_workspace(((storage.foldername(name))[1])::uuid)
  );
