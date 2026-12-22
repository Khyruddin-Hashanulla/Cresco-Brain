alter table public.workspace_members
  add column if not exists email text;

update public.workspace_members m
set email = lower(p.email)
from public.profiles p
where p.id = m.user_id
  and m.email is null
  and p.email is not null;

create index if not exists workspace_members_email_idx
  on public.workspace_members (workspace_id, lower(email));

drop policy if exists "members read teammates" on public.workspace_members;
create policy "members read self or owner"
  on public.workspace_members for select to authenticated
  using (
    user_id = auth.uid()
    or public.is_workspace_owner(workspace_id)
    or public.is_platform_admin()
  );

revoke insert, update, delete on public.workspace_members from authenticated;

create or replace function public.accept_workspace_invitation()
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
  current_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  invitation public.workspace_members%rowtype;
begin
  if current_user_id is null or current_email = '' then
    raise exception 'Sign in with the invited email address to accept this invitation.';
  end if;

  select * into invitation
  from public.workspace_members
  where user_id = current_user_id and status = 'invited'
  order by created_at
  limit 1
  for update;

  if not found then
    return null;
  end if;

  if lower(coalesce(invitation.email, '')) <> current_email then
    raise exception 'This invitation was sent to a different email address.';
  end if;

  if exists (
    select 1 from public.workspace_members
    where user_id = current_user_id
      and status = 'active'
      and workspace_id <> invitation.workspace_id
  ) then
    return null;
  end if;

  update public.workspace_members
  set status = 'active'
  where id = invitation.id;

  return invitation.workspace_id;
end;
$$;

revoke all on function public.accept_workspace_invitation() from public;
grant execute on function public.accept_workspace_invitation() to authenticated;

create or replace function public.add_existing_workspace_member(p_workspace_id uuid, p_email text, p_role public.workspace_member_role)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
  target_email text := lower(trim(coalesce(p_email, '')));
  target_user_id uuid;
  target_workspace_id uuid;
  target_member_id uuid;
begin
  if current_user_id is null then
    raise exception 'Sign in to add a workspace member.';
  end if;
  if p_role not in ('staff', 'ca') then
    raise exception 'Choose Staff or CA reviewer.';
  end if;

  select p_workspace_id into target_workspace_id
  where exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_workspace_id and m.user_id = current_user_id
      and m.role = 'owner' and m.status = 'active'
  );
  if target_workspace_id is null then
    raise exception 'Only the workspace Owner can add members.';
  end if;

  select u.id into target_user_id
  from auth.users u
  where lower(u.email) = target_email
  limit 1;
  if target_user_id is null then
    raise exception 'No account exists for this email. Send a new invitation instead.';
  end if;
  if target_user_id = current_user_id then
    raise exception 'You are already the workspace Owner.';
  end if;
  if exists (
    select 1 from public.workspace_members m
    where m.user_id = target_user_id
      and m.status = 'active'
      and m.workspace_id <> target_workspace_id
  ) then
    raise exception 'This account already belongs to another active workspace.';
  end if;

  insert into public.workspace_members (workspace_id, user_id, email, role, status)
  values (target_workspace_id, target_user_id, target_email, p_role, 'active')
  on conflict (workspace_id, user_id) do update
    set email = excluded.email, role = excluded.role, status = 'active'
  returning id into target_member_id;

  return target_member_id;
end;
$$;

revoke all on function public.add_existing_workspace_member(uuid, text, public.workspace_member_role) from public;
grant execute on function public.add_existing_workspace_member(uuid, text, public.workspace_member_role) to authenticated;

create or replace function public.create_workspace_member_invitation(
  p_workspace_id uuid,
  p_user_id uuid,
  p_email text,
  p_role public.workspace_member_role
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
  target_email text := lower(trim(coalesce(p_email, '')));
  target_workspace_id uuid;
  target_member_id uuid;
begin
  if current_user_id is null then raise exception 'Sign in to invite a workspace member.'; end if;
  if p_role not in ('staff', 'ca') then raise exception 'Choose Staff or CA reviewer.'; end if;
  select p_workspace_id into target_workspace_id
  where exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_workspace_id and m.user_id = current_user_id
      and m.role = 'owner' and m.status = 'active'
  );
  if target_workspace_id is null then raise exception 'Only the workspace Owner can invite members.'; end if;
  if p_user_id = current_user_id then raise exception 'You are already the workspace Owner.'; end if;
  if not exists (
    select 1 from auth.users u
    where u.id = p_user_id and lower(u.email) = target_email
  ) then raise exception 'The invited email does not match the account.'; end if;
  if exists (
    select 1 from public.workspace_members m
    where m.user_id = p_user_id and m.status = 'active'
      and m.workspace_id <> target_workspace_id
  ) then raise exception 'This account already belongs to another active workspace.'; end if;
  if exists (
    select 1 from public.workspace_members m
    where m.workspace_id = target_workspace_id and m.user_id = p_user_id
      and m.status = 'active'
  ) then raise exception 'That email already has access to this workspace.'; end if;

  insert into public.workspace_members (workspace_id, user_id, email, role, status)
  values (target_workspace_id, p_user_id, target_email, p_role, 'invited')
  on conflict (workspace_id, user_id) do update
    set email = excluded.email, role = excluded.role, status = 'invited'
  returning id into target_member_id;
  return target_member_id;
end;
$$;

revoke all on function public.create_workspace_member_invitation(uuid, uuid, text, public.workspace_member_role) from public;
grant execute on function public.create_workspace_member_invitation(uuid, uuid, text, public.workspace_member_role) to authenticated;

create or replace function public.set_workspace_member_role(p_member_id uuid, p_role public.workspace_member_role)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
  target_workspace_id uuid;
begin
  if current_user_id is null or p_role not in ('staff', 'ca') then raise exception 'Choose Staff or CA reviewer.'; end if;
  select m.workspace_id into target_workspace_id
  from public.workspace_members m
  where m.id = p_member_id and m.role <> 'owner'
    and exists (
      select 1 from public.workspace_members own
      where own.workspace_id = m.workspace_id and own.user_id = current_user_id
        and own.role = 'owner' and own.status = 'active'
    );
  if target_workspace_id is null then raise exception 'Only the workspace Owner can update a teammate role.'; end if;
  update public.workspace_members set role = p_role where id = p_member_id;
  return p_member_id;
end;
$$;

revoke all on function public.set_workspace_member_role(uuid, public.workspace_member_role) from public;
grant execute on function public.set_workspace_member_role(uuid, public.workspace_member_role) to authenticated;

create or replace function public.remove_workspace_member(p_member_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
  target_workspace_id uuid;
begin
  if current_user_id is null then raise exception 'Sign in to remove a workspace member.'; end if;
  select m.workspace_id into target_workspace_id
  from public.workspace_members m
  where m.id = p_member_id and m.role <> 'owner'
    and exists (
      select 1 from public.workspace_members own
      where own.workspace_id = m.workspace_id and own.user_id = current_user_id
        and own.role = 'owner' and own.status = 'active'
    );
  if target_workspace_id is null then raise exception 'Only the workspace Owner can remove a teammate.'; end if;
  update public.workspace_members set status = 'removed' where id = p_member_id;
  return p_member_id;
end;
$$;

revoke all on function public.remove_workspace_member(uuid) from public;
grant execute on function public.remove_workspace_member(uuid) to authenticated;
