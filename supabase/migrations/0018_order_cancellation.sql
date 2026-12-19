-- Marketplace orders can be cancelled before dispatch. Cancellation does not
-- create a tax invoice or move inventory.
alter type public.order_status add value if not exists 'cancelled';
