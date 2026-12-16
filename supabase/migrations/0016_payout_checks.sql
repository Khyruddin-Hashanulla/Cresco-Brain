create table public.payout_checks (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces(id) on delete cascade,
 platform public.platform not null, period_start date not null, period_end date not null,
 expected_total numeric(12,2) not null, actual_total numeric(12,2) not null, difference numeric(12,2) not null,
 order_ids uuid[] not null default '{}', note text, created_at timestamptz not null default now(), created_by uuid references auth.users(id) on delete set null default auth.uid(),
 constraint payout_period_valid check(period_end>=period_start)
);
alter table public.payout_checks enable row level security;
create policy "payout checks read" on public.payout_checks for select to authenticated using(public.can_read_workspace(workspace_id));
create policy "payout checks insert" on public.payout_checks for insert to authenticated with check(public.can_write_workspace(workspace_id));
