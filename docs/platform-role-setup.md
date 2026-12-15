# Platform roles

`customer` and `admin` are platform roles stored in `public.profiles.platform_role`. `owner`, `staff`, and `ca` are workspace membership roles stored in `public.workspace_members.role`.

Create an administrator identity in Supabase Auth, then assign the platform role in the Supabase SQL Editor:

```sql
update public.profiles
set platform_role = 'admin'
where email = 'admin@example.com';
```

The profile is created from the Auth user automatically. Supabase Auth owns the password; never insert a password into `profiles` or another application table. New accounts receive the `customer` platform role by default, and clients cannot promote themselves.

Apply `supabase/migrations/0002_platform_roles_and_business_profile.sql` before enabling the new registration flow, then apply `0003_platform_admin_operations.sql` for the Admin dashboard, subscription records, and in-app notifications.

Billing tables are writable only by Supabase `service_role`, so browser clients cannot create or change payment totals. Connect a payment provider webhook that verifies the provider signature and upserts subscriptions and payments using their provider IDs. Payment totals currently report successful INR payments; other currencies are retained as records and are not converted.

The customer total counts registered customer accounts, not anonymous website visits. Visitor analytics require a separate analytics provider.

Admin notifications are in-app only. The send operation records its audience and recipient count in the platform audit log. Email or SMS delivery needs a separately configured provider.
