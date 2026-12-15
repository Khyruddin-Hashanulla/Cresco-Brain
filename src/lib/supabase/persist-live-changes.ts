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
  return value.toLowerCase().replaceAll(" ", "_");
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
  await upsert(
    client,
    "purchases",
    purchases.map((purchase) => ({
      id: purchase.id,
      workspace_id: workspaceId,
      supplier_id: purchase.supplierId || null,
      purchase_date: purchase.date,
      invoice_no: purchase.invoiceNo,
      payment_mode: paymentModeValue(purchase.paymentMode),
      payment_status: purchase.paymentStatus,
      payment_amount: purchase.paymentAmount ?? 0,
    })),
  );
  await upsert(
    client,
    "purchase_lines",
    purchases.flatMap((purchase) =>
      purchase.lines.map((line) => ({
        id: line.id,
        workspace_id: workspaceId,
        purchase_id: purchase.id,
        product_id: line.productId,
        description: line.description,
        qty: line.qty,
        unit_cost: line.unitCost,
        taxable: line.taxable ?? line.qty * line.unitCost,
        gst_rate: line.gstRate ?? 0,
        gst_amount: line.gstAmount ?? 0,
        total: line.total,
      })),
    ),
  );

  const documents = changed(before.saleDocuments, after.saleDocuments);
  await upsert(client, "sale_documents", documents.map((document) => saleDocumentRow(document, workspaceId)));
  const newDocuments = documents.filter((document) => !before.saleDocuments.some((existing) => existing.id === document.id));
  await upsert(client, "sale_lines", newDocuments.flatMap((document) => saleLineRows(document, workspaceId)));
  await upsert(client, "sale_charges", newDocuments.flatMap((document) => saleChargeRows(document, workspaceId)));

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
}
