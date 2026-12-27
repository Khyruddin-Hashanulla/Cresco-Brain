alter table public.sale_documents
  add column buyer_type text not null default 'unknown',
  add column buyer_gstin text,
  add constraint sale_documents_buyer_classification_check check (
    (buyer_type in ('unknown', 'b2c') and buyer_gstin is null) or
    (buyer_type = 'b2b' and buyer_gstin is not null and buyer_gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]$')
  );

create or replace function public.save_order_activity(
  p_workspace_id uuid,
  p_orders jsonb,
  p_documents jsonb,
  p_lines jsonb,
  p_charges jsonb,
  p_events jsonb,
  p_checks jsonb,
  p_removed_event_ids uuid[]
)
returns void
language plpgsql
as $$
declare
  d public.sale_documents%rowtype;
  l public.sale_lines%rowtype;
  ch public.sale_charges%rowtype;
  o public.orders%rowtype;
  e public.order_events%rowtype;
  c public.payout_checks%rowtype;
  item jsonb;
begin
  for item in select value from jsonb_array_elements(p_documents)
  loop
    d := jsonb_populate_record(null::public.sale_documents, item);
    insert into public.sale_documents (
      id, workspace_id, type, document_number, document_date, order_id, order_date, platform,
      customer_state, buyer_type, buyer_gstin, place_of_supply_code, tax_type, status, payment_status, settlement_status,
      stock_return_status, stock_return_date, refund_date, original_document_id, original_document_number, notes
    ) values (
      d.id, p_workspace_id, d.type, d.document_number, d.document_date, d.order_id, d.order_date, d.platform,
      d.customer_state, coalesce(d.buyer_type, 'unknown'), d.buyer_gstin, d.place_of_supply_code, d.tax_type, d.status, d.payment_status, d.settlement_status,
      d.stock_return_status, d.stock_return_date, d.refund_date, d.original_document_id, d.original_document_number, d.notes
    ) on conflict (id) do nothing;
  end loop;

  for item in select value from jsonb_array_elements(p_lines)
  loop
    l := jsonb_populate_record(null::public.sale_lines, item);
    insert into public.sale_lines (
      id, workspace_id, sale_document_id, product_id, description, hsn, qty, gross, discount,
      taxable, tax_rate, cgst, sgst, igst, total
    ) values (
      l.id, p_workspace_id, l.sale_document_id, l.product_id, l.description, l.hsn, l.qty, l.gross,
      l.discount, l.taxable, l.tax_rate, l.cgst, l.sgst, l.igst, l.total
    ) on conflict (id) do nothing;
  end loop;

  for item in select value from jsonb_array_elements(p_charges)
  loop
    ch := jsonb_populate_record(null::public.sale_charges, item);
    insert into public.sale_charges (
      id, workspace_id, sale_document_id, label, hsn, gross, taxable, tax_rate, cgst, sgst, igst, total
    ) values (
      ch.id, p_workspace_id, ch.sale_document_id, ch.label, ch.hsn, ch.gross, ch.taxable,
      ch.tax_rate, ch.cgst, ch.sgst, ch.igst, ch.total
    ) on conflict (id) do nothing;
  end loop;

  for item in select value from jsonb_array_elements(p_orders)
  loop
    o := jsonb_populate_record(null::public.orders, item);
    insert into public.orders (
      id, workspace_id, order_reference, platform, product_id, quantity, gross_unit_price,
      discount, order_date, customer_state, place_of_supply_code, status, shipped_date,
      delivered_date, paid_date, received_amount, platform_adjustment, return_fee,
      return_received_date, return_resellable, return_writeoff_cost, credit_note_document_id,
      refund_date, refund_amount
    ) values (
      o.id, p_workspace_id, o.order_reference, o.platform, o.product_id, o.quantity, o.gross_unit_price,
      o.discount, o.order_date, o.customer_state, o.place_of_supply_code, o.status, o.shipped_date,
      o.delivered_date, o.paid_date, o.received_amount, o.platform_adjustment, o.return_fee,
      o.return_received_date, o.return_resellable, o.return_writeoff_cost, o.credit_note_document_id,
      o.refund_date, o.refund_amount
    )
    on conflict (id) do update set
      order_reference = excluded.order_reference, platform = excluded.platform,
      product_id = excluded.product_id, quantity = excluded.quantity,
      gross_unit_price = excluded.gross_unit_price, discount = excluded.discount,
      order_date = excluded.order_date, customer_state = excluded.customer_state,
      place_of_supply_code = excluded.place_of_supply_code, status = excluded.status,
      shipped_date = excluded.shipped_date, delivered_date = excluded.delivered_date,
      paid_date = excluded.paid_date, received_amount = excluded.received_amount,
      platform_adjustment = excluded.platform_adjustment, return_fee = excluded.return_fee,
      return_received_date = excluded.return_received_date, return_resellable = excluded.return_resellable,
      return_writeoff_cost = excluded.return_writeoff_cost,
      credit_note_document_id = excluded.credit_note_document_id,
      refund_date = excluded.refund_date, refund_amount = excluded.refund_amount
    where orders.workspace_id = p_workspace_id;
  end loop;

  for item in select value from jsonb_array_elements(p_events)
  loop
    e := jsonb_populate_record(null::public.order_events, item);
    insert into public.order_events (id, workspace_id, order_id, status, event_date, amount, note, created_at)
    values (e.id, p_workspace_id, e.order_id, e.status, e.event_date, e.amount, e.note, e.created_at)
    on conflict (id) do nothing;
  end loop;

  for item in select value from jsonb_array_elements(p_checks)
  loop
    c := jsonb_populate_record(null::public.payout_checks, item);
    insert into public.payout_checks (
      id, workspace_id, platform, period_start, period_end, expected_total, actual_total,
      difference, order_ids, note, created_at
    ) values (
      c.id, p_workspace_id, c.platform, c.period_start, c.period_end, c.expected_total,
      c.actual_total, c.difference, c.order_ids, c.note, c.created_at
    ) on conflict (id) do nothing;
  end loop;

  delete from public.order_events
  where workspace_id = p_workspace_id and id = any(coalesce(p_removed_event_ids, '{}'::uuid[]));
end;
$$;
