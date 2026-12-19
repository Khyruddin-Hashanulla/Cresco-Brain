alter table public.sale_documents
  add column if not exists stock_return_date date,
  add column if not exists refund_date date;

alter table public.orders
  add column if not exists refund_date date,
  add column if not exists refund_amount numeric(12,2) check (refund_amount is null or refund_amount > 0);
