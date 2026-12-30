create or replace function public.get_platform_admin_billing_health()
returns table (
  active_subscriptions bigint,
  trialing_subscriptions bigint,
  past_due_subscriptions bigint,
  canceled_subscriptions bigint,
  incomplete_subscriptions bigint,
  successful_payments bigint,
  pending_payments bigint,
  failed_payments bigint,
  refunded_payments bigint,
  latest_payment_record_at timestamptz,
  latest_subscription_update_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Platform administrator access required';
  end if;

  return query
  select
    (select count(*) from public.subscriptions s join public.profiles p on p.id = s.user_id where p.platform_role = 'customer' and s.status = 'active'),
    (select count(*) from public.subscriptions s join public.profiles p on p.id = s.user_id where p.platform_role = 'customer' and s.status = 'trialing'),
    (select count(*) from public.subscriptions s join public.profiles p on p.id = s.user_id where p.platform_role = 'customer' and s.status = 'past_due'),
    (select count(*) from public.subscriptions s join public.profiles p on p.id = s.user_id where p.platform_role = 'customer' and s.status = 'canceled'),
    (select count(*) from public.subscriptions s join public.profiles p on p.id = s.user_id where p.platform_role = 'customer' and s.status = 'incomplete'),
    (select count(*) from public.subscription_payments sp join public.profiles p on p.id = sp.user_id where p.platform_role = 'customer' and sp.status = 'succeeded'),
    (select count(*) from public.subscription_payments sp join public.profiles p on p.id = sp.user_id where p.platform_role = 'customer' and sp.status = 'pending'),
    (select count(*) from public.subscription_payments sp join public.profiles p on p.id = sp.user_id where p.platform_role = 'customer' and sp.status = 'failed'),
    (select count(*) from public.subscription_payments sp join public.profiles p on p.id = sp.user_id where p.platform_role = 'customer' and sp.status = 'refunded'),
    (select max(sp.created_at) from public.subscription_payments sp join public.profiles p on p.id = sp.user_id where p.platform_role = 'customer'),
    (select max(s.updated_at) from public.subscriptions s join public.profiles p on p.id = s.user_id where p.platform_role = 'customer');
end;
$$;

revoke all on function public.get_platform_admin_billing_health() from public;
grant execute on function public.get_platform_admin_billing_health() to authenticated;
