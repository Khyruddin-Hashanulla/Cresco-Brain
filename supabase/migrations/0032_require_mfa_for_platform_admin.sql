create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    (select p.platform_role = 'admin' from public.profiles p where p.id = auth.uid()),
    false
  ) and coalesce(auth.jwt()->>'aal' = 'aal2', false);
$$;
