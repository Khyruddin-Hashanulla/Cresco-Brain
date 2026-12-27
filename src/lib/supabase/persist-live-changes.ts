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
    ...(document.buyerType && document.buyerType !== "unknown" ? {
      buyer_type: document.buyerType,
      buyer_gstin: document.buyerGstin?.trim().toUpperCase() || null,
    } : {}),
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

export function buildPersistLiveChanges(before: DemoState, after: DemoState) {
  const workspaceId = after.workspace.id;

  const products = changed(before.products, after.products);
  const productRows = products.map((product) => ({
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
  }));
  const listingRows = products.flatMap((product) =>
    product.listings.map((listing) => ({
      product_id: product.id,
      platform: platformValue(listing.platform),
      platform_sku: listing.platformSku,
      platform_description: listing.platformDescription,
      status: listing.status,
    })),
  );

  const suppliers = changed(before.suppliers, after.suppliers);
  const supplierRows = suppliers.map((supplier) => ({
    id: supplier.id,
    workspace_id: workspaceId,
    name: supplier.name,
    area: supplier.area || null,
    contact: supplier.contact || null,
    supply_type: supplier.supplyType.toLowerCase(),
    status: supplier.status,
  }));

  const purchases = changed(before.purchases, after.purchases);
  const previousPurchaseIds = new Set(before.purchases.map((purchase) => purchase.id));
  const previousPurchaseById = new Map(before.purchases.map((purchase) => [purchase.id, purchase]));
  const changedPayments = changed(before.purchasePayments, after.purchasePayments);
  const initialPaymentByPurchase = new Map(
    changedPayments
      .filter((payment) => payment.status === "posted")
      .map((payment) => [payment.purchaseId, payment]),
  );
  const createdPurchases = purchases
    .filter((purchase) => !previousPurchaseIds.has(purchase.id))
    .map((purchase) => {
      const payment = initialPaymentByPurchase.get(purchase.id);
      return {
        id: purchase.id,
        supplierId: purchase.supplierId,
        date: purchase.date,
        invoiceNo: purchase.invoiceNo,
        paymentMode: paymentModeValue(purchase.paymentMode),
        lines: purchase.lines.map((line) => ({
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
        initialPayment: payment ? {
          id: payment.id,
          amount: payment.amount,
          paymentDate: payment.paymentDate,
          method: paymentModeValue(payment.method),
          reference: payment.reference ?? null,
          notes: payment.notes ?? null,
          idempotencyKey: payment.idempotencyKey ?? payment.id,
        } : null,
      };
    });
  const purchaseInvoiceUpdates = purchases
    .filter((purchase) => previousPurchaseIds.has(purchase.id))
    .filter((purchase) => previousPurchaseById.get(purchase.id)?.invoiceNo !== purchase.invoiceNo)
    .map((purchase) => ({ id: purchase.id, invoiceNo: purchase.invoiceNo }));

  const createdPurchaseIds = new Set(createdPurchases.map((purchase) => purchase.id));
  const previousPayments = new Map(before.purchasePayments.map((payment) => [payment.id, payment]));
  const purchasePayments: Array<
    | {
        action: "record";
        id: string;
        purchaseId: string;
        amount: number;
        paymentDate: string;
        method: string;
        reference: string | null;
        notes: string | null;
        idempotencyKey: string;
      }
    | { action: "reverse"; id: string; reason: string }
  > = [];
  for (const payment of changedPayments) {
    if (createdPurchaseIds.has(payment.purchaseId)) continue;
    const previous = previousPayments.get(payment.id);
    if (!previous && payment.status === "posted") {
      purchasePayments.push({
        action: "record",
        id: payment.id,
        purchaseId: payment.purchaseId,
        amount: payment.amount,
        paymentDate: payment.paymentDate,
        method: paymentModeValue(payment.method),
        reference: payment.reference || null,
        notes: payment.notes || null,
        idempotencyKey: payment.idempotencyKey ?? payment.id,
      });
    } else if (previous?.status === "posted" && payment.status === "reversed") {
      purchasePayments.push({ action: "reverse", id: payment.id, reason: payment.reversalReason || "Reversed" });
    }
  }

  const documents = changed(before.saleDocuments, after.saleDocuments);
  const previousDocumentIds = new Set(before.saleDocuments.map((document) => document.id));
  const newDocuments = documents.filter((document) => !previousDocumentIds.has(document.id));
  const existingDocuments = documents.filter((document) => previousDocumentIds.has(document.id));

  const newChecks = after.payoutChecks.filter((check) => !before.payoutChecks.some((existing) => existing.id === check.id));
  const orders = changed(before.orders, after.orders);
  const events = orders.flatMap((order) => order.events
    .filter((event) => !before.orders.find((existing) => existing.id === order.id)?.events.some((previous) => previous.id === event.id))
    .map((event) => ({
      id: event.id,
      workspace_id: workspaceId,
      order_id: order.id,
      status: event.status,
      event_date: event.eventDate,
      amount: event.amount ?? null,
      note: event.note ?? null,
      created_at: event.createdAt,
    })));
  const removedEventIds = before.orders.flatMap((order) => {
    const remaining = after.orders.find((item) => item.id === order.id)?.events ?? [];
    return order.events.filter((event) => !remaining.some((item) => item.id === event.id)).map((event) => event.id);
  });

  const expenses = changed(before.expenses, after.expenses).map((expense) => {
    const row: Record<string, unknown> = {
      id: expense.id,
      workspace_id: workspaceId,
      expense_date: expense.date,
      expense_type: expense.type,
      description: expense.description,
      amount: expense.amount,
      payment_mode: paymentModeValue(expense.paymentMode),
      include_in_cash_flow: expense.includeInCashFlow,
    };
    if (expense.paymentStatus) {
      row.payment_status = expense.paymentStatus;
      row.payment_date = expense.paymentDate ?? null;
    }
    return row;
  });

  const imports = changed(before.importRows, after.importRows);
  const batches = new Map<string, ImportRow>();
  for (const row of imports) if (!batches.has(row.batchId)) batches.set(row.batchId, row);
  const importBatches = [...batches.entries()].map(([id, row]) => ({
    id,
    workspace_id: workspaceId,
    platform: platformValue(row.platform),
    source_type: "manual",
    status: "mapping",
    row_count: after.importRows.filter((item) => item.batchId === id).length,
  }));
  const importRows = imports.map((row) => importRowRecord(row, workspaceId));

  const inventoryAdjustments = changed(before.inventoryAdjustments, after.inventoryAdjustments)
    .filter((adjustment) => !before.inventoryAdjustments.some((existing) => existing.id === adjustment.id))
    .map((adjustment) => ({
      id: adjustment.id,
      productId: adjustment.productId,
      date: adjustment.date,
      quantityDelta: adjustment.quantityDelta,
      unitCost: adjustment.unitCost,
      reason: adjustment.reason,
      notes: adjustment.notes ?? null,
    }));

  return {
    workspace: JSON.stringify(before.workspace) !== JSON.stringify(after.workspace) ? {
      capital: after.workspace.capital,
      settings: after.workspace.settings ?? {},
      periodStart: after.workspace.periodStart,
    } : null,
    products: productRows,
    listings: listingRows,
    suppliers: supplierRows,
    createdPurchases,
    purchaseInvoiceUpdates,
    purchasePayments,
    existingSaleDocuments: existingDocuments.map((document) => saleDocumentRow(document, workspaceId)),
    orderActivity: {
      orders: orders.map((order) => ({
        id: order.id,
        order_reference: order.orderReference,
        platform: platformValue(order.platform),
        product_id: order.productId,
        quantity: order.quantity,
        gross_unit_price: order.grossUnitPrice,
        discount: order.discount,
        order_date: order.orderDate,
        customer_state: order.customerState || null,
        place_of_supply_code: order.placeOfSupplyCode || null,
        status: order.status,
        shipped_date: order.shippedDate ?? null,
        delivered_date: order.deliveredDate ?? null,
        paid_date: order.paidDate ?? null,
        received_amount: order.receivedAmount ?? null,
        platform_adjustment: order.platformAdjustment,
        return_fee: order.returnFee ?? null,
        return_received_date: order.returnReceivedDate ?? null,
        return_resellable: order.returnResellable ?? null,
        return_writeoff_cost: order.returnWriteoffCost ?? null,
        credit_note_document_id: order.creditNoteId ?? null,
        refund_date: order.refundDate ?? null,
        refund_amount: order.refundAmount ?? null,
      })),
      documents: newDocuments.map((document) => saleDocumentRow(document, workspaceId)),
      lines: newDocuments.flatMap((document) => saleLineRows(document, workspaceId)),
      charges: newDocuments.flatMap((document) => saleChargeRows(document, workspaceId)),
      events,
      checks: newChecks.map((check) => ({
        id: check.id,
        workspace_id: workspaceId,
        platform: platformValue(check.platform),
        period_start: check.periodStart,
        period_end: check.periodEnd,
        expected_total: check.expectedTotal,
        actual_total: check.actualTotal,
        difference: check.difference,
        order_ids: check.orderIds,
        note: check.note ?? null,
        created_at: check.createdAt,
      })),
      removedEventIds,
    },
    expenses,
    importBatches,
    importRows,
    inventoryAdjustments,
  };
}

export async function persistLiveChanges(
  client: SupabaseClient,
  before: DemoState,
  after: DemoState,
) {
  const workspaceId = after.workspace.id;
  if (!workspaceId) throw new Error("No active Supabase workspace is loaded.");
  const changes = buildPersistLiveChanges(before, after);
  const { error } = await client.rpc("persist_workspace_changes", {
    p_workspace_id: workspaceId,
    p_changes: changes,
  } as never);
  if (error) throw error;
}
