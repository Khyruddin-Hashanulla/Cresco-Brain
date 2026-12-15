create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null,
  provider_subscription_id text not null,
  plan_name text not null,
  status text not null check (status in ('active', 'trialing', 'past_due', 'canceled', 'incomplete')),
  currency text not null default 'INR' check (currency = upper(currency) and currency ~ '^[A-Z]{3}$'),
  amount numeric(14, 2) not null check (amount >= 0),
  current_period_start timestamptz,
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, provider_subscription_id)
);

create index subscriptions_user_status_idx on public.subscriptions (user_id, status);
create index subscriptions_paid_status_idx on public.subscriptions (status, amount, user_id);
alter table public.subscriptions enable row level security;
grant select on public.profiles to authenticated;
revoke all on public.subscriptions from anon, authenticated;
grant select on public.subscriptions to authenticated;
grant all on public.subscriptions to service_role;

create policy "subscriptions read own or platform admin"
  on public.subscriptions for select to authenticated
  using (user_id = auth.uid() or public.is_platform_admin());

create table public.subscription_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  subscription_id uuid references public.subscriptions (id) on delete set null,
  provider text not null,
  provider_payment_id text not null,
  currency text not null default 'INR' check (currency = upper(currency) and currency ~ '^[A-Z]{3}$'),
  amount numeric(14, 2) not null check (amount >= 0),
  status text not null check (status in ('succeeded', 'refunded', 'pending', 'failed')),
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  unique (provider, provider_payment_id)
);

create index subscription_payments_user_paid_idx on public.subscription_payments (user_id, status, paid_at desc);
create index subscription_payments_success_currency_idx on public.subscription_payments (status, currency);
alter table public.subscription_payments enable row level security;
revoke all on public.subscription_payments from anon, authenticated;
grant select on public.subscription_payments to authenticated;
grant all on public.subscription_payments to service_role;

create policy "subscription payments read own or platform admin"
  on public.subscription_payments for select to authenticated
  using (user_id = auth.uid() or public.is_platform_admin());

create table public.user_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users (id) on delete cascade,
  created_by uuid references auth.users (id) on delete set null,
  title text not null check (char_length(title) between 1 and 120),
  message text not null check (char_length(message) between 1 and 2000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index user_notifications_recipient_time_idx on public.user_notifications (recipient_id, created_at desc);
create index profiles_platform_role_created_at_idx on public.profiles (platform_role, created_at desc);
alter table public.user_notifications enable row level security;
revoke all on public.user_notifications from anon, authenticated;
grant select on public.user_notifications to authenticated;
grant update (read_at) on public.user_notifications to authenticated;

create policy "notifications read own or platform admin"
  on public.user_notifications for select to authenticated
  using (recipient_id = auth.uid() or public.is_platform_admin());
create policy "customers mark own notifications read"
  on public.user_notifications for update to authenticated
  using (recipient_id = auth.uid())
  with check (recipient_id = auth.uid());

create or replace function public.get_platform_admin_metrics()
returns table (
  customer_count bigint,
  paid_subscriber_count bigint,
  payment_record_count bigint,
  successful_payment_total numeric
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
    (select count(*) from public.profiles p where p.platform_role = 'customer'),
    (select count(distinct s.user_id)
      from public.subscriptions s
      join public.profiles p on p.id = s.user_id and p.platform_role = 'customer'
      where s.status in ('active', 'trialing') and s.amount > 0),
    (select count(*) from public.subscription_payments),
    coalesce((select sum(sp.amount) from public.subscription_payments sp where sp.status = 'succeeded' and sp.currency = 'INR'), 0);
end;
$$;

revoke all on function public.get_platform_admin_metrics() from public;
grant execute on function public.get_platform_admin_metrics() to authenticated;

create or replace function public.send_platform_notification(
  p_title text,
  p_message text,
  p_audience text,
  p_user_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  recipient_count integer;
  sender_email text;
begin
  if not public.is_platform_admin() then
    raise exception 'Platform administrator access required';
  end if;
  if p_title is null or char_length(trim(p_title)) not between 1 and 120 then
    raise exception 'Title must contain 1 to 120 characters';
  end if;
  if p_message is null or char_length(trim(p_message)) not between 1 and 2000 then
    raise exception 'Message must contain 1 to 2000 characters';
  end if;
  if p_audience is null or p_audience not in ('all', 'free', 'paid', 'user') then
    raise exception 'Unsupported notification audience';
  end if;
  if p_audience = 'user' and p_user_id is null then
    raise exception 'Choose a customer for an individual notification';
  end if;
  if p_audience = 'user' and not exists (
    select 1 from public.profiles p where p.id = p_user_id and p.platform_role = 'customer'
  ) then
    raise exception 'The selected customer account was not found';
  end if;

  insert into public.user_notifications (recipient_id, created_by, title, message)
  select p.id, auth.uid(), trim(p_title), trim(p_message)
  from public.profiles p
  where p.platform_role = 'customer'
    and (
      p_audience = 'all'
      or (p_audience = 'user' and p.id = p_user_id)
      or (p_audience = 'paid' and exists (
        select 1 from public.subscriptions s
        where s.user_id = p.id and s.status in ('active', 'trialing') and s.amount > 0
      ))
      or (p_audience = 'free' and not exists (
        select 1 from public.subscriptions s
        where s.user_id = p.id and s.status in ('active', 'trialing') and s.amount > 0
      ))
    );

  get diagnostics recipient_count = row_count;

  select email into sender_email from public.profiles where id = auth.uid();
  insert into public.audit_logs (actor_id, actor_email, action, entity_type, detail)
  values (
    auth.uid(), sender_email, 'platform_notification_sent', 'user_notifications',
    jsonb_build_object('audience', p_audience, 'recipient_count', recipient_count, 'title', trim(p_title), 'user_id', p_user_id)
  );

  return recipient_count;
end;
$$;

revoke all on function public.send_platform_notification(text, text, text, uuid) from public;
grant execute on function public.send_platform_notification(text, text, text, uuid) to authenticated;

create policy "platform admins read audit logs"
  on public.audit_logs for select to authenticated
  using (public.is_platform_admin());
