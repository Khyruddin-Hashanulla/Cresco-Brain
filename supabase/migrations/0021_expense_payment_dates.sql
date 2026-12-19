alter table public.expenses
  add column payment_status text check (payment_status in ('paid', 'unpaid', 'settlement')),
  add column payment_date date;
