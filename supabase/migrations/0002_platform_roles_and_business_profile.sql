create type public.platform_role as enum ('customer', 'admin');

alter table public.profiles
  add column platform_role public.platform_role not null default 'customer';

update public.profiles
set platform_role = 'admin'
where is_platform_admin = true;

alter table public.workspaces
  add column mobile_number text,
  add column business_started_on date,
  add column selling_platform text,
  add column business_category text,
  add column monthly_order_volume text,
  add column business_website text,
  add constraint workspaces_selling_platform_check
    check (selling_platform is null or selling_platform in ('Meesho', 'Amazon', 'Flipkart', 'Shopify', 'Own website', 'Other')),
  add constraint workspaces_business_category_check
    check (business_category is null or business_category in ('Home & Kitchen', 'Fashion & Apparel', 'Electronics', 'Beauty & Personal Care', 'Grocery', 'Other')),
  add constraint workspaces_monthly_order_volume_check
    check (monthly_order_volume is null or monthly_order_volume in ('0–50 orders', '51–200 orders', '201–500 orders', '501–1,000 orders', '1,000+ orders'));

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
  );
$$;

create or replace function public.guard_platform_role_changes()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is not null and not public.is_platform_admin() then
    if new.platform_role <> 'customer' then
      raise exception 'Platform roles are assigned by a platform administrator';
    end if;
    if tg_op = 'UPDATE' and (
      new.platform_role is distinct from old.platform_role
      or new.is_platform_admin is distinct from old.is_platform_admin
    ) then
      raise exception 'Platform roles are assigned by a platform administrator';
    end if;
    if tg_op = 'INSERT' and new.is_platform_admin then
      raise exception 'Platform roles are assigned by a platform administrator';
    end if;
  end if;
  return new;
end;
$$;

create trigger profiles_guard_platform_role
  before insert or update on public.profiles
  for each row execute function public.guard_platform_role_changes();

revoke update on public.profiles from authenticated;
grant update (email, full_name) on public.profiles to authenticated;

-- Platform admins are provisioned through the Supabase SQL editor after their
-- account is created in Supabase Auth; passwords are never stored in profiles.
-- The legacy is_platform_admin column remains for compatibility and is no
-- longer used for access checks after this migration.
