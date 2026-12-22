\set ON_ERROR_STOP on
begin;
create table public.ca_month_locks (workspace_id uuid, month_start date);
create table public.sale_documents (id uuid, workspace_id uuid, document_date date, document_number text);
create table public.sale_lines (workspace_id uuid, sale_document_id uuid);
create table public.sale_charges (workspace_id uuid, sale_document_id uuid);
create table public.purchases (id uuid, workspace_id uuid, purchase_date date, invoice_no text);
create table public.purchase_lines (workspace_id uuid, purchase_id uuid);
create table public.expenses (id uuid, workspace_id uuid, expense_date date);
create table public.inventory_adjustments (workspace_id uuid, effective_date date);
create table public.meesho_import_rows (workspace_id uuid, order_reference text, row_number int, import_kind text, safe_data jsonb, flags jsonb);
create table public.meesho_return_inspections (workspace_id uuid, received_date date, order_reference text);
create table public.orders (
  id uuid primary key, workspace_id uuid, order_date date, shipped_date date, delivered_date date,
  paid_date date, return_received_date date, refund_date date
);
create table public.order_events (id uuid primary key, workspace_id uuid, event_date date);
create table public.payout_checks (id uuid primary key, workspace_id uuid, period_start date, period_end date);

create or replace function public.assert_ca_month_unlocked(p_workspace_id uuid,p_event_date date)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if p_workspace_id is not null and p_event_date is not null then
    perform pg_advisory_xact_lock(hashtextextended('ca-month:'||p_workspace_id::text||':'||date_trunc('month',p_event_date)::date::text,0));
  end if;
  if p_workspace_id is not null and p_event_date is not null and exists(select 1 from public.ca_month_locks l where l.workspace_id=p_workspace_id and l.month_start=date_trunc('month',p_event_date)::date) then
    raise exception 'Record belongs to a locked CA month. Unlock the month with an audit reason before editing.' using errcode='55000';
  end if;
end $$;

\ir ../supabase/migrations/0026_ca_month_order_activity.sql

do $$
declare
  w uuid := '00000000-0000-0000-0000-000000000001';
  other_w uuid := '00000000-0000-0000-0000-000000000002';
  o uuid := '00000000-0000-0000-0000-000000000003';
  e uuid := '00000000-0000-0000-0000-000000000004';
  c uuid := '00000000-0000-0000-0000-000000000005';
  snap jsonb;
begin
  insert into public.orders(id,workspace_id,order_date) values(o,w,'2026-12-03');
  insert into public.order_events values(e,w,'2026-12-04');
  insert into public.payout_checks values(c,w,'2026-12-05','2026-12-10');
  snap := public.ca_month_snapshot(w,'2026-12-01');
  if jsonb_array_length(snap->'orders') <> 1 or jsonb_array_length(snap->'order_events') <> 1
    or jsonb_array_length(snap->'payout_checks') <> 1 then raise exception 'Snapshot missing activity'; end if;
  insert into public.ca_month_locks values(w,'2026-12-01');
  begin
    update public.orders set order_date='2027-01-03' where id=o;
    raise exception 'Expected locked order rejection';
  exception when sqlstate '55000' then null; end;
  begin
    delete from public.order_events where id=e;
    raise exception 'Expected locked event rejection';
  exception when sqlstate '55000' then null; end;
  begin
    update public.payout_checks set period_start='2027-01-01',period_end='2027-01-02' where id=c;
    raise exception 'Expected locked payout rejection';
  exception when sqlstate '55000' then null; end;
  begin
    insert into public.payout_checks values('00000000-0000-0000-0000-000000000006',w,'2026-11-30','2027-01-02');
    raise exception 'Expected spanning payout rejection';
  exception when sqlstate '55000' then null; end;
  begin
    insert into public.order_events values('00000000-0000-0000-0000-000000000007',w,'2026-12-20');
    raise exception 'Expected locked event insert rejection';
  exception when sqlstate '55000' then null; end;
  insert into public.orders(id,workspace_id,order_date) values('00000000-0000-0000-0000-000000000008',other_w,'2026-12-03');
  insert into public.orders(id,workspace_id,order_date) values('00000000-0000-0000-0000-000000000009',w,'2027-01-03');
end $$;
rollback;
