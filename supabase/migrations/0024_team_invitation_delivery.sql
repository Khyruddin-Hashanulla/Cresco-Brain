alter table public.workspace_members
  add column if not exists invited_by uuid references auth.users (id) on delete set null,
  add column if not exists invitation_sent_at timestamptz,
  add column if not exists invitation_error text,
  add column if not exists accepted_at timestamptz;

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
  set status = 'active',
      accepted_at = now(),
      invitation_error = null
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

  insert into public.workspace_members (
    workspace_id, user_id, email, role, status, invited_by, accepted_at, invitation_sent_at, invitation_error
  )
  values (target_workspace_id, target_user_id, target_email, p_role, 'active', current_user_id, now(), null, null)
  on conflict (workspace_id, user_id) do update
    set email = excluded.email,
        role = excluded.role,
        status = 'active',
        invited_by = excluded.invited_by,
        accepted_at = now(),
        invitation_sent_at = null,
        invitation_error = null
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

  insert into public.workspace_members (
    workspace_id, user_id, email, role, status, invited_by, accepted_at, invitation_sent_at, invitation_error
  )
  values (target_workspace_id, p_user_id, target_email, p_role, 'invited', current_user_id, null, null, null)
  on conflict (workspace_id, user_id) do update
    set email = excluded.email,
        role = excluded.role,
        status = 'invited',
        invited_by = excluded.invited_by,
        accepted_at = null,
        invitation_sent_at = null,
        invitation_error = null
  returning id into target_member_id;

  return target_member_id;
end;
$$;

revoke all on function public.create_workspace_member_invitation(uuid, uuid, text, public.workspace_member_role) from public;
grant execute on function public.create_workspace_member_invitation(uuid, uuid, text, public.workspace_member_role) to authenticated;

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
  update public.workspace_members
  set status = 'removed',
      invitation_error = null
  where id = p_member_id;
  return p_member_id;
end;
$$;

revoke all on function public.remove_workspace_member(uuid) from public;
grant execute on function public.remove_workspace_member(uuid) to authenticated;

create or replace function public.get_invitation_account_state(p_email text)
returns table (
  user_id uuid,
  email_confirmed boolean,
  has_password boolean
)
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $$
  select u.id,
         (u.email_confirmed_at is not null) as email_confirmed,
         (u.encrypted_password is not null and u.encrypted_password <> '') as has_password
  from auth.users u
  where lower(u.email) = lower(trim(coalesce(p_email, '')))
  limit 1;
$$;

revoke all on function public.get_invitation_account_state(text) from public;
revoke all on function public.get_invitation_account_state(text) from anon;
revoke all on function public.get_invitation_account_state(text) from authenticated;
grant execute on function public.get_invitation_account_state(text) to service_role;
