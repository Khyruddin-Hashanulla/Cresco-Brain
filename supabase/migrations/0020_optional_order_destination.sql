-- An order may be tracked before its destination is available.
alter table public.orders
  alter column customer_state drop not null,
  alter column place_of_supply_code drop not null;
