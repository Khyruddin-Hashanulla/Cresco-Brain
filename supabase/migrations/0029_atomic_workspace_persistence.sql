-- Persist an entire workspace state delta in one transaction so a later
-- failure cannot leave earlier writes committed while the UI reverts.

create or replace function public.persist_workspace_changes(
  p_workspace_id uuid,
  p_changes jsonb
)
returns void
language plpgsql
set search_path = public, pg_temp
as $$
declare
  item jsonb;
  sale_doc public.sale_documents%rowtype;
  import_row public.import_rows%rowtype;
begin
  if p_workspace_id is null or p_changes is null or jsonb_typeof(p_changes) <> 'object' then
    raise exception 'Workspace and change payload are required.' using errcode = '22023';
  end if;
  if auth.uid() is null or not public.can_write_workspace(p_workspace_id) then
    raise exception 'You cannot save changes in this workspace.' using errcode = '42501';
  end if;

  if p_changes ? 'workspace' and p_changes->'workspace' <> 'null'::jsonb then
    update public.workspaces
      set capital = (p_changes#>>'{workspace,capital}')::numeric,
          settings = coalesce(p_changes#>'{workspace,settings}', '{}'::jsonb),
          period_start = (p_changes#>>'{workspace,periodStart}')::date
      where id = p_workspace_id;
    if not found then
      raise exception 'Workspace was not found or cannot be updated.' using errcode = '42501';
    end if;
  end if;

  for item in select value from jsonb_array_elements(coalesce(p_changes->'products', '[]'::jsonb))
  loop
    insert into public.products (
      id, workspace_id, sku, name, category, hsn, gst_rate,
      purchase_price, selling_price, min_stock, status
    ) values (
      (item->>'id')::uuid, p_workspace_id, item->>'sku', item->>'name',
      coalesce(nullif(item->>'category', ''), 'Other'), item->>'hsn',
      (item->>'gst_rate')::numeric, (item->>'purchase_price')::numeric,
      (item->>'selling_price')::numeric, (item->>'min_stock')::numeric,
      coalesce(nullif(item->>'status', ''), 'active')::public.product_status
    )
    on conflict (id) do update set
      sku = excluded.sku,
      name = excluded.name,
      category = excluded.category,
      hsn = excluded.hsn,
      gst_rate = excluded.gst_rate,
      purchase_price = excluded.purchase_price,
      selling_price = excluded.selling_price,
      min_stock = excluded.min_stock,
      status = excluded.status
    where products.workspace_id = p_workspace_id;
  end loop;
  if jsonb_array_length(coalesce(p_changes->'products', '[]'::jsonb)) > 0
    and (
      select count(*) from public.products
      where workspace_id = p_workspace_id
        and id in (select (value->>'id')::uuid from jsonb_array_elements(p_changes->'products'))
    ) <> jsonb_array_length(p_changes->'products') then
    raise exception 'A product could not be saved in this workspace.' using errcode = '42501';
  end if;

  for item in select value from jsonb_array_elements(coalesce(p_changes->'listings', '[]'::jsonb))
  loop
    insert into public.platform_listings (
      workspace_id, product_id, platform, platform_sku, platform_description, status
    ) values (
      p_workspace_id, (item->>'product_id')::uuid,
      (item->>'platform')::public.platform, item->>'platform_sku',
      nullif(item->>'platform_description', ''),
      coalesce(nullif(item->>'status', ''), 'active')
    )
    on conflict (workspace_id, platform, platform_sku) do update set
      product_id = excluded.product_id,
      platform_description = excluded.platform_description,
      status = excluded.status;
  end loop;

  for item in select value from jsonb_array_elements(coalesce(p_changes->'suppliers', '[]'::jsonb))
  loop
    insert into public.suppliers (
      id, workspace_id, name, area, contact, supply_type, status
    ) values (
      (item->>'id')::uuid, p_workspace_id, item->>'name',
      nullif(item->>'area', ''), nullif(item->>'contact', ''),
      (item->>'supply_type')::public.supply_type,
      coalesce(nullif(item->>'status', ''), 'active')
    )
    on conflict (id) do update set
      name = excluded.name,
      area = excluded.area,
      contact = excluded.contact,
      supply_type = excluded.supply_type,
      status = excluded.status
    where suppliers.workspace_id = p_workspace_id;
  end loop;
  if jsonb_array_length(coalesce(p_changes->'suppliers', '[]'::jsonb)) > 0
    and (
      select count(*) from public.suppliers
      where workspace_id = p_workspace_id
        and id in (select (value->>'id')::uuid from jsonb_array_elements(p_changes->'suppliers'))
    ) <> jsonb_array_length(p_changes->'suppliers') then
    raise exception 'A supplier could not be saved in this workspace.' using errcode = '42501';
  end if;

  for item in select value from jsonb_array_elements(coalesce(p_changes->'createdPurchases', '[]'::jsonb))
  loop
    perform public.create_purchase_with_lines(
      (item->>'id')::uuid,
      p_workspace_id,
      (item->>'supplierId')::uuid,
      (item->>'date')::date,
      item->>'invoiceNo',
      (item->>'paymentMode')::public.payment_mode,
      coalesce(item->'lines', '[]'::jsonb),
      case
        when item->'initialPayment' is null or item->'initialPayment' = 'null'::jsonb then null
        else item->'initialPayment'
      end
    );
  end loop;

  for item in select value from jsonb_array_elements(coalesce(p_changes->'purchaseInvoiceUpdates', '[]'::jsonb))
  loop
    perform public.update_purchase_invoice_reference(
      (item->>'id')::uuid,
      item->>'invoiceNo'
    );
  end loop;

  for item in select value from jsonb_array_elements(coalesce(p_changes->'purchasePayments', '[]'::jsonb))
  loop
    if item->>'action' = 'record' then
      perform public.record_purchase_payment(
        (item->>'id')::uuid,
        (item->>'purchaseId')::uuid,
        (item->>'amount')::numeric,
        (item->>'paymentDate')::date,
        (item->>'method')::public.payment_mode,
        item->>'reference',
        item->>'notes',
        item->>'idempotencyKey'
      );
    elsif item->>'action' = 'reverse' then
      perform public.reverse_purchase_payment(
        (item->>'id')::uuid,
        coalesce(nullif(item->>'reason', ''), 'Reversed')
      );
    else
      raise exception 'Unknown purchase payment action.' using errcode = '22023';
    end if;
  end loop;

  for item in select value from jsonb_array_elements(coalesce(p_changes->'existingSaleDocuments', '[]'::jsonb))
  loop
    sale_doc := jsonb_populate_record(null::public.sale_documents, item);
    insert into public.sale_documents (
      id, workspace_id, type, document_number, document_date, order_id, order_date, platform,
      customer_state, buyer_type, buyer_gstin, place_of_supply_code, tax_type, status,
      payment_status, settlement_status, stock_return_status, stock_return_date, refund_date,
      original_document_id, original_document_number, notes
    ) values (
      sale_doc.id, p_workspace_id, sale_doc.type, sale_doc.document_number, sale_doc.document_date,
      sale_doc.order_id, sale_doc.order_date, sale_doc.platform, sale_doc.customer_state,
      coalesce(sale_doc.buyer_type, 'unknown'), sale_doc.buyer_gstin, sale_doc.place_of_supply_code,
      sale_doc.tax_type, sale_doc.status, sale_doc.payment_status, sale_doc.settlement_status,
      sale_doc.stock_return_status, sale_doc.stock_return_date, sale_doc.refund_date,
      sale_doc.original_document_id, sale_doc.original_document_number, sale_doc.notes
    )
    on conflict (id) do update set
      type = excluded.type,
      document_number = excluded.document_number,
      document_date = excluded.document_date,
      order_id = excluded.order_id,
      order_date = excluded.order_date,
      platform = excluded.platform,
      customer_state = excluded.customer_state,
      buyer_type = excluded.buyer_type,
      buyer_gstin = excluded.buyer_gstin,
      place_of_supply_code = excluded.place_of_supply_code,
      tax_type = excluded.tax_type,
      status = excluded.status,
      payment_status = excluded.payment_status,
      settlement_status = excluded.settlement_status,
      stock_return_status = excluded.stock_return_status,
      stock_return_date = excluded.stock_return_date,
      refund_date = excluded.refund_date,
      original_document_id = excluded.original_document_id,
      original_document_number = excluded.original_document_number,
      notes = excluded.notes
    where sale_documents.workspace_id = p_workspace_id;
  end loop;
  if jsonb_array_length(coalesce(p_changes->'existingSaleDocuments', '[]'::jsonb)) > 0
    and (
      select count(*) from public.sale_documents
      where workspace_id = p_workspace_id
        and id in (select (value->>'id')::uuid from jsonb_array_elements(p_changes->'existingSaleDocuments'))
    ) <> jsonb_array_length(p_changes->'existingSaleDocuments') then
    raise exception 'A sales document could not be saved in this workspace.' using errcode = '42501';
  end if;

  perform public.save_order_activity(
    p_workspace_id,
    coalesce(p_changes#>'{orderActivity,orders}', '[]'::jsonb),
    coalesce(p_changes#>'{orderActivity,documents}', '[]'::jsonb),
    coalesce(p_changes#>'{orderActivity,lines}', '[]'::jsonb),
    coalesce(p_changes#>'{orderActivity,charges}', '[]'::jsonb),
    coalesce(p_changes#>'{orderActivity,events}', '[]'::jsonb),
    coalesce(p_changes#>'{orderActivity,checks}', '[]'::jsonb),
    array(
      select (value #>> '{}')::uuid
      from jsonb_array_elements(coalesce(p_changes#>'{orderActivity,removedEventIds}', '[]'::jsonb))
    )
  );

  if jsonb_array_length(coalesce(p_changes#>'{orderActivity,documents}', '[]'::jsonb)) > 0
    and (
      select count(*) from public.sale_documents
      where workspace_id = p_workspace_id
        and id in (select (value->>'id')::uuid from jsonb_array_elements(p_changes#>'{orderActivity,documents}'))
    ) <> jsonb_array_length(p_changes#>'{orderActivity,documents}') then
    raise exception 'A sales document could not be saved in this workspace.' using errcode = '42501';
  end if;
  if jsonb_array_length(coalesce(p_changes#>'{orderActivity,lines}', '[]'::jsonb)) > 0
    and (
      select count(*) from public.sale_lines
      where workspace_id = p_workspace_id
        and id in (select (value->>'id')::uuid from jsonb_array_elements(p_changes#>'{orderActivity,lines}'))
    ) <> jsonb_array_length(p_changes#>'{orderActivity,lines}') then
    raise exception 'A sales line could not be saved in this workspace.' using errcode = '42501';
  end if;
  if jsonb_array_length(coalesce(p_changes#>'{orderActivity,charges}', '[]'::jsonb)) > 0
    and (
      select count(*) from public.sale_charges
      where workspace_id = p_workspace_id
        and id in (select (value->>'id')::uuid from jsonb_array_elements(p_changes#>'{orderActivity,charges}'))
    ) <> jsonb_array_length(p_changes#>'{orderActivity,charges}') then
    raise exception 'A sales charge could not be saved in this workspace.' using errcode = '42501';
  end if;
  if jsonb_array_length(coalesce(p_changes#>'{orderActivity,orders}', '[]'::jsonb)) > 0
    and (
      select count(*) from public.orders
      where workspace_id = p_workspace_id
        and id in (select (value->>'id')::uuid from jsonb_array_elements(p_changes#>'{orderActivity,orders}'))
    ) <> jsonb_array_length(p_changes#>'{orderActivity,orders}') then
    raise exception 'An order could not be saved in this workspace.' using errcode = '42501';
  end if;
  if jsonb_array_length(coalesce(p_changes#>'{orderActivity,events}', '[]'::jsonb)) > 0
    and (
      select count(*) from public.order_events
      where workspace_id = p_workspace_id
        and id in (select (value->>'id')::uuid from jsonb_array_elements(p_changes#>'{orderActivity,events}'))
    ) <> jsonb_array_length(p_changes#>'{orderActivity,events}') then
    raise exception 'An order event could not be saved in this workspace.' using errcode = '42501';
  end if;
  if jsonb_array_length(coalesce(p_changes#>'{orderActivity,checks}', '[]'::jsonb)) > 0
    and (
      select count(*) from public.payout_checks
      where workspace_id = p_workspace_id
        and id in (select (value->>'id')::uuid from jsonb_array_elements(p_changes#>'{orderActivity,checks}'))
    ) <> jsonb_array_length(p_changes#>'{orderActivity,checks}') then
    raise exception 'A payout check could not be saved in this workspace.' using errcode = '42501';
  end if;

  for item in select value from jsonb_array_elements(coalesce(p_changes->'expenses', '[]'::jsonb))
  loop
    insert into public.expenses (
      id, workspace_id, expense_date, expense_type, description, amount,
      payment_mode, include_in_cash_flow, payment_status, payment_date
    ) values (
      (item->>'id')::uuid, p_workspace_id, (item->>'expense_date')::date,
      item->>'expense_type', item->>'description', (item->>'amount')::numeric,
      (item->>'payment_mode')::public.payment_mode,
      coalesce((item->>'include_in_cash_flow')::boolean, true),
      item->>'payment_status', (item->>'payment_date')::date
    )
    on conflict (id) do update set
      expense_date = excluded.expense_date,
      expense_type = excluded.expense_type,
      description = excluded.description,
      amount = excluded.amount,
      payment_mode = excluded.payment_mode,
      include_in_cash_flow = excluded.include_in_cash_flow,
      payment_status = case
        when item ? 'payment_status' then item->>'payment_status'
        else expenses.payment_status
      end,
      payment_date = case
        when item ? 'payment_date' then (item->>'payment_date')::date
        else expenses.payment_date
      end
    where expenses.workspace_id = p_workspace_id;
  end loop;
  if jsonb_array_length(coalesce(p_changes->'expenses', '[]'::jsonb)) > 0
    and (
      select count(*) from public.expenses
      where workspace_id = p_workspace_id
        and id in (select (value->>'id')::uuid from jsonb_array_elements(p_changes->'expenses'))
    ) <> jsonb_array_length(p_changes->'expenses') then
    raise exception 'An expense could not be saved in this workspace.' using errcode = '42501';
  end if;

  for item in select value from jsonb_array_elements(coalesce(p_changes->'importBatches', '[]'::jsonb))
  loop
    insert into public.import_batches (
      id, workspace_id, platform, source_type, status, row_count
    ) values (
      (item->>'id')::uuid, p_workspace_id, (item->>'platform')::public.platform,
      coalesce(nullif(item->>'source_type', ''), 'manual'),
      coalesce(nullif(item->>'status', ''), 'mapping')::public.import_batch_status,
      coalesce((item->>'row_count')::integer, 0)
    )
    on conflict (id) do update set
      platform = excluded.platform,
      source_type = excluded.source_type,
      status = excluded.status,
      row_count = excluded.row_count
    where import_batches.workspace_id = p_workspace_id;
  end loop;
  if jsonb_array_length(coalesce(p_changes->'importBatches', '[]'::jsonb)) > 0
    and (
      select count(*) from public.import_batches
      where workspace_id = p_workspace_id
        and id in (select (value->>'id')::uuid from jsonb_array_elements(p_changes->'importBatches'))
    ) <> jsonb_array_length(p_changes->'importBatches') then
    raise exception 'An import batch could not be saved in this workspace.' using errcode = '42501';
  end if;

  for item in select value from jsonb_array_elements(coalesce(p_changes->'importRows', '[]'::jsonb))
  loop
    import_row := jsonb_populate_record(null::public.import_rows, item);
    insert into public.import_rows (
      id, workspace_id, batch_id, platform, source_line_no, platform_order_id, platform_sku,
      description, hsn, qty, gross, discount, taxable, tax, total, suggested_product_id,
      mapped_product_id, confidence, status, issues, raw_payload
    ) values (
      import_row.id, p_workspace_id, import_row.batch_id, import_row.platform,
      coalesce(import_row.source_line_no, 1), import_row.platform_order_id,
      coalesce(import_row.platform_sku, ''), import_row.description, import_row.hsn,
      import_row.qty, import_row.gross, import_row.discount, import_row.taxable,
      import_row.tax, import_row.total, import_row.suggested_product_id,
      import_row.mapped_product_id, coalesce(import_row.confidence, 0),
      coalesce(import_row.status, 'needs_review'), coalesce(import_row.issues, '[]'::jsonb),
      coalesce(import_row.raw_payload, '{}'::jsonb)
    )
    on conflict (id) do update set
      batch_id = excluded.batch_id,
      platform = excluded.platform,
      source_line_no = excluded.source_line_no,
      platform_order_id = excluded.platform_order_id,
      platform_sku = excluded.platform_sku,
      description = excluded.description,
      hsn = excluded.hsn,
      qty = excluded.qty,
      gross = excluded.gross,
      discount = excluded.discount,
      taxable = excluded.taxable,
      tax = excluded.tax,
      total = excluded.total,
      suggested_product_id = excluded.suggested_product_id,
      mapped_product_id = excluded.mapped_product_id,
      confidence = excluded.confidence,
      status = excluded.status,
      issues = excluded.issues,
      raw_payload = excluded.raw_payload
    where import_rows.workspace_id = p_workspace_id;
  end loop;
  if jsonb_array_length(coalesce(p_changes->'importRows', '[]'::jsonb)) > 0
    and (
      select count(*) from public.import_rows
      where workspace_id = p_workspace_id
        and id in (select (value->>'id')::uuid from jsonb_array_elements(p_changes->'importRows'))
    ) <> jsonb_array_length(p_changes->'importRows') then
    raise exception 'An import row could not be saved in this workspace.' using errcode = '42501';
  end if;

  for item in select value from jsonb_array_elements(coalesce(p_changes->'inventoryAdjustments', '[]'::jsonb))
  loop
    perform public.record_inventory_adjustment(
      (item->>'id')::uuid,
      p_workspace_id,
      (item->>'productId')::uuid,
      (item->>'date')::date,
      (item->>'quantityDelta')::numeric,
      (item->>'unitCost')::numeric,
      item->>'reason',
      item->>'notes'
    );
  end loop;
end;
$$;

revoke all on function public.persist_workspace_changes(uuid, jsonb) from public, anon;
grant execute on function public.persist_workspace_changes(uuid, jsonb) to authenticated;
