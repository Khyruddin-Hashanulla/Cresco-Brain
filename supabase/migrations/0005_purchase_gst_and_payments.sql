-- Purchase lines carry input GST separately from the taxable value, and
-- purchases carry the amount actually paid so outstanding balances can be
-- reported without recomputing from payment status alone.
--
-- Existing rows are backfilled so historical purchase totals stay unchanged:
-- taxable = total, gst_amount = 0, gst_rate = 0.

alter table public.purchases
  add column if not exists payment_amount numeric(14, 2) not null default 0
    check (payment_amount >= 0);

alter table public.purchase_lines
  add column if not exists taxable numeric(14, 2),
  add column if not exists gst_rate numeric(5, 4) not null default 0
    check (gst_rate >= 0 and gst_rate <= 1),
  add column if not exists gst_amount numeric(14, 2) not null default 0
    check (gst_amount >= 0);

update public.purchase_lines
  set taxable = total
  where taxable is null;

update public.purchase_lines
  set gst_amount = greatest(0, total - taxable)
  where gst_amount = 0 and taxable is not null and total > taxable;

alter table public.purchase_lines
  alter column taxable set not null;

update public.purchases p
  set payment_amount = coalesce(
    (select sum(pl.total) from public.purchase_lines pl where pl.purchase_id = p.id),
    0
  )
  where p.payment_status = 'paid' and p.payment_amount = 0;
