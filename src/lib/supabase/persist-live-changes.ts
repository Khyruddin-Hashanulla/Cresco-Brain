import type { SupabaseClient } from "@supabase/supabase-js";
import type { DemoState, ImportRow, Platform, SaleDocument } from "@/lib/types";

function changed<T extends { id: string }>(before: T[], after: T[]) {
  const previous = new Map(before.map((item) => [item.id, JSON.stringify(item)]));
  return after.filter((item) => previous.get(item.id) !== JSON.stringify(item));
}

function platformValue(value: Platform) {
  return value.toLowerCase();
}

function paymentModeValue(value: string) {
  const normalized = value.toLowerCase();
  if (normalized === "neft / rtgs / imps") return "neft_rtgs_imps";
  return normalized.replaceAll(" ", "_");
}

async function upsert(
  client: SupabaseClient,
  table: string,
  records: Record<string, unknown>[],
  onConflict = "id",
) {
  if (!records.length) return;
  const { error } = await client.from(table).upsert(records as never, { onConflict });
  if (error) throw error;
}

function saleDocumentRow(document: SaleDocument, workspaceId: string) {
  return {
    id: document.id,
    workspace_id: workspaceId,
    type: document.type,
    document_number: document.documentNumber,
    document_date: document.documentDate,
    order_id: document.orderId || null,
    order_date: document.orderDate || document.documentDate,
    platform: platformValue(document.platform),
    customer_state: document.customerState || null,
    place_of_supply_code: document.placeOfSupplyCode || null,
    tax_type: document.taxType,
    status: document.status,
    payment_status: document.paymentStatus,
    settlement_status: document.settlementStatus,
    stock_return_status: document.stockReturnStatus,
    ...(document.stockReturnDate ? { stock_return_date: document.stockReturnDate } : {}),
    ...(document.refundDate ? { refund_date: document.refundDate } : {}),
    original_document_id: document.originalDocumentId ?? null,
    original_document_number: document.originalDocumentNumber ?? null,
    notes: document.notes ?? null,
  };
}

function saleLineRows(document: SaleDocument, workspaceId: string) {
  return document.lines.map((line) => ({
    id: line.id,
    workspace_id: workspaceId,
    sale_document_id: document.id,
    product_id: line.productId,
    description: line.description,
    hsn: line.hsn,
    qty: line.qty,
    gross: line.gross,
    discount: line.discount,
    taxable: line.taxable,
    tax_rate: line.taxRate,
    cgst: line.cgst,
    sgst: line.sgst,
    igst: line.igst,
    total: line.total,
  }));
}

function saleChargeRows(document: SaleDocument, workspaceId: string) {
  return document.charges.map((charge) => ({
    id: charge.id,
    workspace_id: workspaceId,
    sale_document_id: document.id,
    label: charge.label,
    hsn: charge.hsn || null,
    gross: charge.gross,
    taxable: charge.taxable,
    tax_rate: charge.taxRate,
    cgst: charge.cgst,
    sgst: charge.sgst,
    igst: charge.igst,
    total: charge.total,
  }));
}

function importRowRecord(row: ImportRow, workspaceId: string) {
  return {
    id: row.id,
    workspace_id: workspaceId,
    batch_id: row.batchId,
    platform: platformValue(row.platform),
    source_line_no: row.sourceLineNo ?? 1,
    platform_order_id: row.platformOrderId,
    platform_sku: row.platformSku,
    description: row.description || null,
    hsn: row.hsn || null,
    qty: row.qty,
    gross: row.gross,
    discount: row.discount,
    taxable: row.taxable,
    tax: row.tax,
    total: row.total,
    suggested_product_id: row.suggestedProductId || null,
    mapped_product_id: row.mappedProductId ?? null,
    confidence: row.confidence,
    status: row.status,
    issues: row.issues,
    raw_payload: {
      documentDate: row.documentDate,
      orderDate: row.orderDate,
      customerState: row.customerState,
      placeOfSupplyCode: row.placeOfSupplyCode,
      taxType: row.taxType,
    },
  };
}

export async function persistLiveChanges(
  client: SupabaseClient,
  before: DemoState,
  after: DemoState,
) {
  const workspaceId = after.workspace.id;
  if (!workspaceId) throw new Error("No active Supabase workspace is loaded.");

  if (JSON.stringify(before.workspace) !== JSON.stringify(after.workspace)) {
    const { error } = await client
      .from("workspaces")
      .update({
        capital: after.workspace.capital,
        settings: after.workspace.settings ?? {},
        period_start: after.workspace.periodStart,
      })
      .eq("id", workspaceId);
    if (error) throw error;
  }

  const products = changed(before.products, after.products);
  await upsert(
    client,
    "products",
    products.map((product) => ({
      id: product.id,
      workspace_id: workspaceId,
      sku: product.sku,
      name: product.name,
      category: product.category,
      hsn: product.hsn,
      gst_rate: product.gstRate,
      purchase_price: product.purchasePrice,
      selling_price: product.sellingPrice,
      min_stock: product.minStock,
      status: product.status,
    })),
  );
  await upsert(
    client,
    "platform_listings",
    products.flatMap((product) =>
      product.listings.map((listing) => ({
        id: crypto.randomUUID(),
        workspace_id: workspaceId,
        product_id: product.id,
        platform: platformValue(listing.platform),
        platform_sku: listing.platformSku,
        platform_description: listing.platformDescription,
        status: listing.status,
      })),
    ),
    "workspace_id,platform,platform_sku",
  );

  const suppliers = changed(before.suppliers, after.suppliers);
  await upsert(
    client,
    "suppliers",
    suppliers.map((supplier) => ({
      id: supplier.id,
      workspace_id: workspaceId,
      name: supplier.name,
      area: supplier.area || null,
      contact: supplier.contact || null,
      supply_type: supplier.supplyType.toLowerCase(),
      status: supplier.status,
    })),
  );

  const purchases = changed(before.purchases, after.purchases);
  const previousPurchases = new Set(before.purchases.map((purchase) => purchase.id));
  const createdPurchases = purchases.filter((purchase) => !previousPurchases.has(purchase.id));
  const initialPaymentByPurchase = new Map(
    changed(before.purchasePayments, after.purchasePayments)
      .filter((payment) => payment.status === "posted")
      .map((payment) => [payment.purchaseId, payment]),
  );
  for (const purchase of createdPurchases) {
    const payment = initialPaymentByPurchase.get(purchase.id);
    const { error } = await client.rpc("create_purchase_with_lines", {
      p_purchase_id: purchase.id,
      p_workspace_id: workspaceId,
      p_supplier_id: purchase.supplierId,
      p_purchase_date: purchase.date,
      p_invoice_no: purchase.invoiceNo,
      p_payment_mode: paymentModeValue(purchase.paymentMode),
      p_lines: purchase.lines.map((line) => ({
        id: line.id,
        productId: line.productId,
        description: line.description,
        qty: line.qty,
        unitCost: line.unitCost,
        taxable: line.taxable ?? line.qty * line.unitCost,
        gstRate: line.gstRate ?? 0,
        gstAmount: line.gstAmount ?? 0,
        total: line.total,
        gstTreatment: line.gstTreatment ?? "added",
      })),
      p_initial_payment: payment ? {
        id: payment.id,
        amount: payment.amount,
        paymentDate: payment.paymentDate,
        method: paymentModeValue(payment.method),
        reference: payment.reference ?? null,
        notes: payment.notes ?? null,
        idempotencyKey: payment.idempotencyKey ?? payment.id,
      } : null,
    } as never);
    if (error) throw error;
  }

  const changedExistingPurchases = purchases.filter((purchase) => previousPurchases.has(purchase.id));
  const previousPurchaseById = new Map(before.purchases.map((purchase) => [purchase.id, purchase]));
  for (const purchase of changedExistingPurchases) {
    const previousPurchase = previousPurchaseById.get(purchase.id);
    if (!previousPurchase || previousPurchase.invoiceNo === purchase.invoiceNo) continue;
    const { error } = await client.rpc("update_purchase_invoice_reference", {
      p_purchase_id: purchase.id,
      p_invoice_no: purchase.invoiceNo,
    } as never);
    if (error) throw error;
  }

  const createdPurchaseIds = new Set(createdPurchases.map((purchase) => purchase.id));
  const purchasePayments = changed(before.purchasePayments, after.purchasePayments)
    .filter((payment) => !createdPurchaseIds.has(payment.purchaseId));
  const previousPayments = new Map(before.purchasePayments.map((payment) => [payment.id, payment]));
  for (const payment of purchasePayments) {
    const previous = previousPayments.get(payment.id);
    if (!previous && payment.status === "posted") {
      const { error } = await client.rpc("record_purchase_payment", {
        p_payment_id: payment.id,
        p_purchase_id: payment.purchaseId,
        p_amount: payment.amount,
        p_payment_date: payment.paymentDate,
        p_payment_method: paymentModeValue(payment.method),
        p_reference: payment.reference || null,
        p_notes: payment.notes || null,
        p_idempotency_key: payment.idempotencyKey ?? payment.id,
      } as never);
      if (error) throw error;
    } else if (previous?.status === "posted" && payment.status === "reversed") {
      const { error } = await client.rpc("reverse_purchase_payment", {
        p_payment_id: payment.id,
        p_reason: payment.reversalReason || "Reversed",
      } as never);
      if (error) throw error;
    }
  }

  const documents = changed(before.saleDocuments, after.saleDocuments);
  const previousDocumentIds = new Set(before.saleDocuments.map(document => document.id));
  const linkedDocuments = documents.filter(document => !previousDocumentIds.has(document.id) &&
    after.orders.some(order => order.platform === document.platform &&
      order.orderReference.trim().toLowerCase() === document.orderId.trim().toLowerCase()));
  const linkedIds = new Set(linkedDocuments.map(document => document.id));
  const otherDocuments = documents.filter(document => !linkedIds.has(document.id));
  await upsert(client, "sale_documents", otherDocuments.map(document => saleDocumentRow(document, workspaceId)));
  const newOtherDocuments = otherDocuments.filter(document => !previousDocumentIds.has(document.id));
  await upsert(client, "sale_lines", newOtherDocuments.flatMap(document => saleLineRows(document, workspaceId)));
  await upsert(client, "sale_charges", newOtherDocuments.flatMap(document => saleChargeRows(document, workspaceId)));

  const newChecks = after.payoutChecks.filter(c => !before.payoutChecks.some(b => b.id === c.id));
  const orders = changed(before.orders, after.orders);
  const events = orders.flatMap(o => o.events
    .filter(e => !before.orders.find(b => b.id === o.id)?.events.some(be => be.id === e.id))
    .map(e => ({ id: e.id, workspace_id: workspaceId, order_id: o.id, status: e.status,
      event_date: e.eventDate, amount: e.amount ?? null, note: e.note ?? null, created_at: e.createdAt })));
  const removedEventIds = before.orders.flatMap(order => {
    const remaining = after.orders.find(item => item.id === order.id)?.events ?? [];
    return order.events.filter(event => !remaining.some(item => item.id === event.id)).map(event => event.id);
  });
  if (orders.length || events.length || newChecks.length || removedEventIds.length || linkedDocuments.length) {
    const { error } = await client.rpc("save_order_activity", {
      p_workspace_id: workspaceId,
      p_orders: orders.map(o => ({
        id: o.id, order_reference: o.orderReference, platform: platformValue(o.platform),
        product_id: o.productId, quantity: o.quantity, gross_unit_price: o.grossUnitPrice,
        discount: o.discount, order_date: o.orderDate, customer_state: o.customerState || null,
        place_of_supply_code: o.placeOfSupplyCode || null, status: o.status,
        shipped_date: o.shippedDate ?? null, delivered_date: o.deliveredDate ?? null,
        paid_date: o.paidDate ?? null, received_amount: o.receivedAmount ?? null,
        platform_adjustment: o.platformAdjustment, return_fee: o.returnFee ?? null,
        return_received_date: o.returnReceivedDate ?? null, return_resellable: o.returnResellable ?? null,
        return_writeoff_cost: o.returnWriteoffCost ?? null, credit_note_document_id: o.creditNoteId ?? null,
        refund_date: o.refundDate ?? null, refund_amount: o.refundAmount ?? null,
      })),
      p_documents: linkedDocuments.map(document => saleDocumentRow(document, workspaceId)),
      p_lines: linkedDocuments.flatMap(document => saleLineRows(document, workspaceId)),
      p_charges: linkedDocuments.flatMap(document => saleChargeRows(document, workspaceId)),
      p_events: events,
      p_checks: newChecks.map(c => ({ id: c.id, platform: platformValue(c.platform),
        period_start: c.periodStart, period_end: c.periodEnd, expected_total: c.expectedTotal,
        actual_total: c.actualTotal, difference: c.difference, order_ids: c.orderIds,
        note: c.note ?? null, created_at: c.createdAt })),
      p_removed_event_ids: removedEventIds,
    } as never);
    if (error) throw error;
  }

  const expenses = changed(before.expenses, after.expenses);
  await upsert(
    client,
    "expenses",
    expenses.map((expense) => ({
      id: expense.id,
      workspace_id: workspaceId,
      expense_date: expense.date,
      expense_type: expense.type,
      description: expense.description,
      amount: expense.amount,
      payment_mode: paymentModeValue(expense.paymentMode),
      include_in_cash_flow: expense.includeInCashFlow,
      ...(expense.paymentStatus ? { payment_status: expense.paymentStatus, payment_date: expense.paymentDate ?? null } : {}),
    })),
  );

  const imports = changed(before.importRows, after.importRows);
  const batches = new Map<string, ImportRow>();
  for (const row of imports) if (!batches.has(row.batchId)) batches.set(row.batchId, row);
  await upsert(
    client,
    "import_batches",
    [...batches.entries()].map(([id, row]) => ({
      id,
      workspace_id: workspaceId,
      platform: platformValue(row.platform),
      source_type: "manual",
      status: "mapping",
      row_count: after.importRows.filter((item) => item.batchId === id).length,
    })),
  );
  await upsert(client, "import_rows", imports.map((row) => importRowRecord(row, workspaceId)));

  const adjustments = changed(before.inventoryAdjustments, after.inventoryAdjustments)
    .filter((adjustment) => !before.inventoryAdjustments.some((existing) => existing.id === adjustment.id));
  for (const adjustment of adjustments) {
    const { error } = await client.rpc("record_inventory_adjustment", {
      p_adjustment_id: adjustment.id,
      p_workspace_id: workspaceId,
      p_product_id: adjustment.productId,
      p_effective_date: adjustment.date,
      p_quantity_delta: adjustment.quantityDelta,
      p_unit_cost: adjustment.unitCost,
      p_reason: adjustment.reason,
      p_notes: adjustment.notes ?? null,
    } as never);
    if (error) throw error;
  }
}
