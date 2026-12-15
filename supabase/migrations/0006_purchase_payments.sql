-- Supplier payment ledger.
--
-- A purchase bill can receive many payments. The purchase's payment_status and
-- payment_amount are derived columns maintained by triggers from:
--   legacy_paid_amount (historical paid balance, migrated once) + posted payments.
-- Reversals keep the original payment row and flip status to 'reversed'.

alter type public.payment_mode add value if not exists 'cheque';
alter type public.payment_mode add value if not exists 'other';

alter table public.purchases
  add column if not exists legacy_paid_amount numeric(14, 2) not null default 0
    check (legacy_paid_amount >= 0);

-- Preserve historical paid balances without inventing payment rows. 0005 already
-- backfilled payment_amount for bills marked paid.
update public.purchases
  set legacy_paid_amount = payment_amount
  where legacy_paid_amount = 0 and payment_amount > 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'purchases_id_workspace_key'
  ) then
    alter table public.purchases
      add constraint purchases_id_workspace_key unique (id, workspace_id);
  end if;
end $$;

create index if not exists purchases_workspace_supplier_idx
  on public.purchases (workspace_id, supplier_id);

create table if not exists public.purchase_payments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  purchase_id uuid not null,
  amount numeric(14, 2) not null check (amount > 0),
  payment_date date not null default current_date,
  payment_method public.payment_mode not null default 'cash',
  reference text,
  notes text,
  status text not null default 'posted' check (status in ('posted', 'reversed')),
  idempotency_key text not null,
  reversed_at timestamptz,
  reversed_by uuid references auth.users (id) on delete set null,
  reversal_reason text,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint purchase_payments_purchase_workspace_fkey
    foreign key (purchase_id, workspace_id)
    references public.purchases (id, workspace_id)
    on delete restrict
);

create unique index if not exists purchase_payments_idempotency_idx
  on public.purchase_payments (workspace_id, idempotency_key);
create index if not exists purchase_payments_purchase_idx
  on public.purchase_payments (workspace_id, purchase_id, payment_date);

create or replace function public.recalc_purchase_payment_state(p_purchase_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  bill_total numeric := 0;
  legacy_paid numeric := 0;
  posted_paid numeric := 0;
  total_paid numeric := 0;
begin
  select coalesce(sum(total), 0) into bill_total
    from public.purchase_lines
    where purchase_id = p_purchase_id;

  select coalesce(legacy_paid_amount, 0) into legacy_paid
    from public.purchases
    where id = p_purchase_id;

  if legacy_paid is null then
    return;
  end if;

  select coalesce(sum(amount), 0) into posted_paid
    from public.purchase_payments
    where purchase_id = p_purchase_id and status = 'posted';

  total_paid := round(legacy_paid + posted_paid, 2);

  if total_paid > round(bill_total, 2) + 0.001 then
    raise exception
      'Payments (%) exceed the bill total (%) for purchase %',
      total_paid, bill_total, p_purchase_id
      using errcode = '23514';
  end if;

  update public.purchases
    set payment_amount = total_paid,
        payment_status = case
          when total_paid <= 0 then 'pending'::public.payment_status
          when total_paid >= round(bill_total, 2) then 'paid'::public.payment_status
          else 'partial'::public.payment_status
        end
    where id = p_purchase_id;
end;
$$;

revoke all on function public.recalc_purchase_payment_state(uuid) from public;
revoke all on function public.recalc_purchase_payment_state(uuid) from anon;
revoke all on function public.recalc_purchase_payment_state(uuid) from authenticated;

create or replace function public.sync_purchase_payments_state()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.recalc_purchase_payment_state(coalesce(new.purchase_id, old.purchase_id));
  return null;
end;
$$;

create or replace function public.sync_purchase_lines_payment_state()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.recalc_purchase_payment_state(coalesce(new.purchase_id, old.purchase_id));
  return null;
end;
$$;

drop trigger if exists purchase_payments_set_updated_at on public.purchase_payments;
create trigger purchase_payments_set_updated_at
  before update on public.purchase_payments
  for each row execute function public.set_updated_at();

drop trigger if exists purchase_payments_audit on public.purchase_payments;
create trigger purchase_payments_audit
  after insert or update or delete on public.purchase_payments
  for each row execute function public.write_audit_log();

drop trigger if exists purchase_payments_sync_state on public.purchase_payments;
create trigger purchase_payments_sync_state
  after insert or update or delete on public.purchase_payments
  for each row execute function public.sync_purchase_payments_state();

drop trigger if exists purchase_lines_sync_payment_state on public.purchase_lines;
create trigger purchase_lines_sync_payment_state
  after insert or update or delete on public.purchase_lines
  for each row execute function public.sync_purchase_lines_payment_state();

do $$
declare
  target record;
begin
  for target in select id from public.purchases loop
    perform public.recalc_purchase_payment_state(target.id);
  end loop;
end $$;

alter table public.purchase_payments enable row level security;

drop policy if exists "purchase payments read" on public.purchase_payments;
create policy "purchase payments read"
  on public.purchase_payments for select to authenticated
  using (public.can_read_workspace(workspace_id));

drop policy if exists "purchase payments insert" on public.purchase_payments;
create policy "purchase payments insert"
  on public.purchase_payments for insert to authenticated
  with check (public.can_write_workspace(workspace_id));

drop policy if exists "purchase payments update" on public.purchase_payments;
create policy "purchase payments update"
  on public.purchase_payments for update to authenticated
  using (public.can_write_workspace(workspace_id))
  with check (public.can_write_workspace(workspace_id));
