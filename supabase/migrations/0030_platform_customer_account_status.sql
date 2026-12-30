alter table public.profiles
  add column account_status text not null default 'active'
    check (account_status in ('active', 'suspended'));

create or replace function public.is_account_active(target_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    (select p.account_status = 'active' from public.profiles p where p.id = target_user),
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
  select public.is_account_active(auth.uid()) and exists (
    select 1 from public.workspace_members m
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
  select public.is_account_active(auth.uid()) and exists (
    select 1 from public.workspace_members m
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
  select public.is_account_active(auth.uid()) and exists (
    select 1 from public.workspace_members m
    where m.workspace_id = target_workspace
      and m.user_id = auth.uid()
      and m.role = 'staff'
      and m.status = 'active'
  );
$$;

revoke all on function public.is_account_active(uuid) from public;

drop policy if exists "workspaces insert owner" on public.workspaces;
create policy "workspaces insert owner"
  on public.workspaces for insert to authenticated
  with check (created_by = auth.uid() and public.is_account_active(auth.uid()));

drop policy if exists "members insert first owner" on public.workspace_members;
create policy "members insert first owner"
  on public.workspace_members for insert to authenticated
  with check (
    user_id = auth.uid()
    and role = 'owner'
    and public.is_account_active(auth.uid())
    and exists (
      select 1 from public.workspaces w
      where w.id = workspace_id and w.created_by = auth.uid()
    )
  );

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
  if not public.is_account_active(current_user_id) then
    raise exception 'This account is suspended';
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

create or replace function public.set_platform_customer_status(p_user_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  customer_email text;
begin
  if not public.is_platform_admin() then
    raise exception 'Platform administrator access required';
  end if;
  if p_status not in ('active', 'suspended') then
    raise exception 'Unsupported account status';
  end if;

  update public.profiles
  set account_status = p_status, updated_at = now()
  where id = p_user_id and platform_role = 'customer'
  returning email into customer_email;

  if not found then
    raise exception 'Customer account was not found';
  end if;

  insert into public.audit_logs (actor_id, actor_email, action, entity_type, entity_id, detail)
  select auth.uid(), actor.email, 'customer_account_' || p_status, 'profile', p_user_id,
    jsonb_build_object('customer_email', customer_email, 'account_status', p_status)
  from public.profiles actor
  where actor.id = auth.uid();
end;
$$;

revoke all on function public.set_platform_customer_status(uuid, text) from public;
grant execute on function public.set_platform_customer_status(uuid, text) to authenticated;
