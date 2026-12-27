import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { DemoState } from "../src/lib/types.ts";
import { buildPersistLiveChanges, persistLiveChanges } from "../src/lib/supabase/persist-live-changes.ts";

function makeState(overrides: Record<string, unknown> = {}) {
  return {
    workspace: { id: "workspace-1", capital: 1000, settings: {}, periodStart: "2026-04-01" },
    products: [],
    suppliers: [],
    purchases: [],
    purchasePayments: [],
    saleDocuments: [],
    payoutChecks: [],
    orders: [],
    expenses: [],
    importRows: [],
    inventoryAdjustments: [],
    ...overrides,
  } as unknown as DemoState;
}

function keys(value: Record<string, unknown>) {
  return Object.keys(value).sort();
}

test("buildPersistLiveChanges emits an empty delta for unchanged state", () => {
  const state = makeState();
  const payload = buildPersistLiveChanges(state, state);
  assert.equal(payload.workspace, null);
  assert.deepEqual(payload.products, []);
  assert.deepEqual(payload.listings, []);
  assert.deepEqual(payload.suppliers, []);
  assert.deepEqual(payload.createdPurchases, []);
  assert.deepEqual(payload.purchaseInvoiceUpdates, []);
  assert.deepEqual(payload.purchasePayments, []);
  assert.deepEqual(payload.existingSaleDocuments, []);
  assert.deepEqual(payload.orderActivity.orders, []);
  assert.deepEqual(payload.orderActivity.documents, []);
  assert.deepEqual(payload.orderActivity.lines, []);
  assert.deepEqual(payload.orderActivity.charges, []);
  assert.deepEqual(payload.orderActivity.events, []);
  assert.deepEqual(payload.orderActivity.checks, []);
  assert.deepEqual(payload.orderActivity.removedEventIds, []);
  assert.deepEqual(payload.expenses, []);
  assert.deepEqual(payload.importBatches, []);
  assert.deepEqual(payload.importRows, []);
  assert.deepEqual(payload.inventoryAdjustments, []);
});

test("buildPersistLiveChanges maps every live write group to RPC field names", () => {
  const oldProduct = {
    id: "product-old",
    sku: "SKU-OLD",
    name: "Old Product",
    category: "Kitchen",
    hsn: "850940",
    gstRate: 0.18,
    purchasePrice: 100,
    sellingPrice: 200,
    minStock: 2,
    status: "active",
    listings: [],
  };
  const oldSupplier = { id: "supplier-old", name: "Old Supplier", area: "Pune", contact: "", supplyType: "Product", status: "active" };
  const oldPurchase = {
    id: "purchase-old",
    supplierId: "supplier-old",
    date: "2026-04-02",
    invoiceNo: "TEMP",
    paymentMode: "Cash",
    lines: [],
    payments: [],
  };
  const oldPayment = {
    id: "payment-old",
    purchaseId: "purchase-old",
    amount: 50,
    paymentDate: "2026-04-03",
    method: "Cash",
    status: "posted",
    reference: "",
    notes: "",
  };
  const oldDocument = {
    id: "doc-old",
    type: "invoice",
    documentNumber: "INV-OLD",
    documentDate: "2026-04-04",
    orderId: "order-old",
    orderDate: "2026-04-04",
    platform: "Meesho",
    customerState: "Karnataka",
    buyerType: "b2b",
    buyerGstin: "29abcde1234f1z5",
    placeOfSupplyCode: "29",
    taxType: "igst",
    status: "draft",
    paymentStatus: "unpaid",
    settlementStatus: "not_settled",
    stockReturnStatus: "not_applicable",
    stockReturnDate: "2026-04-05",
    refundDate: "2026-04-06",
    lines: [],
    charges: [],
    notes: "old note",
  };
  const oldOrder = {
    id: "order-old",
    orderReference: "ORDER-OLD",
    platform: "Meesho",
    productId: "product-old",
    quantity: 1,
    grossUnitPrice: 200,
    discount: 0,
    orderDate: "2026-04-04",
    customerState: "Karnataka",
    placeOfSupplyCode: "29",
    status: "shipped",
    platformAdjustment: 0,
    events: [{ id: "event-old", status: "shipped", eventDate: "2026-04-04", createdAt: "2026-04-04T10:00:00Z" }],
  };
  const oldExpense = {
    id: "expense-old",
    date: "2026-04-05",
    type: "Rent",
    description: "Shop rent",
    amount: 500,
    paymentMode: "Cash",
    paymentStatus: "unpaid",
    includeInCashFlow: false,
  };
  const before = makeState({
    workspace: { id: "workspace-1", capital: 1000, settings: {}, periodStart: "2026-04-01" },
    products: [oldProduct],
    suppliers: [oldSupplier],
    purchases: [oldPurchase],
    purchasePayments: [oldPayment],
    saleDocuments: [oldDocument],
    orders: [oldOrder],
    expenses: [oldExpense],
  });

  const newPurchase = {
    id: "purchase-new",
    supplierId: "supplier-new",
    date: "2026-04-06",
    invoiceNo: "INV-NEW",
    paymentMode: "UPI",
    lines: [{
      id: "purchase-line-new",
      productId: "product-new",
      description: "New product",
      qty: 2,
      unitCost: 100,
      taxable: 200,
      gstRate: 0.18,
      gstAmount: 36,
      total: 236,
      gstTreatment: "added",
    }],
    payments: [],
  };
  const newDocument = {
    ...oldDocument,
    id: "doc-new",
    documentNumber: "INV-NEW",
    orderId: "order-new",
    status: "issued",
    paymentStatus: "paid",
    buyerType: "b2b",
    buyerGstin: "29abcde1234f1z5",
    lines: [{
      id: "sale-line-new",
      productId: "product-new",
      description: "New product",
      hsn: "850940",
      qty: 1,
      gross: 236,
      discount: 0,
      taxable: 200,
      taxRate: 0.18,
      cgst: 0,
      sgst: 0,
      igst: 36,
      total: 236,
    }],
    charges: [{
      id: "sale-charge-new",
      label: "Shipping",
      hsn: "996812",
      gross: 50,
      taxable: 50,
      taxRate: 0.18,
      cgst: 4.5,
      sgst: 4.5,
      igst: 0,
      total: 59,
    }],
  };
  const newOrder = {
    ...oldOrder,
    orderReference: "ORDER-NEW",
    status: "delivered",
    events: [
      { id: "event-new", status: "delivered", eventDate: "2026-04-07", createdAt: "2026-04-07T10:00:00Z" },
    ],
  };
  const newExpense = {
    id: "expense-new",
    date: "2026-04-08",
    type: "Packing",
    description: "Packing material",
    amount: 250,
    paymentMode: "UPI",
  };
  const newImport = {
    id: "import-row-new",
    batchId: "import-batch-new",
    platform: "Meesho",
    sourceLineNo: 1,
    platformOrderId: "MARKET-1",
    platformSku: "MSKU-1",
    description: "Imported product",
    hsn: "850940",
    qty: 1,
    gross: 200,
    discount: 0,
    taxable: 169.49,
    tax: 30.51,
    total: 200,
    mappedProductId: "product-new",
    confidence: 0.9,
    status: "ready",
    issues: [],
    documentDate: "2026-04-08",
    orderDate: "2026-04-08",
    customerState: "Karnataka",
    placeOfSupplyCode: "29",
    taxType: "igst",
  };
  const newAdjustment = {
    id: "adjustment-new",
    productId: "product-new",
    date: "2026-04-08",
    quantityDelta: 1,
    unitCost: 100,
    reason: "Stock count",
    notes: "Found one",
  };
  const after = makeState({
    workspace: { id: "workspace-1", capital: 2500, settings: { gstin: "29abcde1234f1z5" }, periodStart: "2026-04-01" },
    products: [
      { ...oldProduct, sellingPrice: 225, listings: [{ platform: "Meesho", platformSku: "MSKU-OLD", platformDescription: "Old listing", status: "active" }] },
      {
        id: "product-new",
        sku: "SKU-NEW",
        name: "New Product",
        category: "Kitchen",
        hsn: "850940",
        gstRate: 0.18,
        purchasePrice: 100,
        sellingPrice: 236,
        minStock: 2,
        status: "active",
        listings: [{ platform: "Meesho", platformSku: "MSKU-1", platformDescription: "Imported product", status: "active" }],
      },
    ],
    suppliers: [
      oldSupplier,
      { id: "supplier-new", name: "New Supplier", area: "Pune", contact: "", supplyType: "Product", status: "active" },
    ],
    purchases: [
      { ...oldPurchase, invoiceNo: "INV-1" },
      newPurchase,
    ],
    purchasePayments: [
      { ...oldPayment, status: "reversed", reversalReason: "Duplicate payment" },
      { id: "payment-new", purchaseId: "purchase-new", amount: 100, paymentDate: "2026-04-06", method: "UPI", status: "posted", reference: "", notes: "" },
      { id: "payment-extra", purchaseId: "purchase-old", amount: 25, paymentDate: "2026-04-09", method: "NEFT / RTGS / IMPS", status: "posted", reference: "REF", notes: "Extra" },
    ],
    saleDocuments: [
      { ...oldDocument, notes: "updated note" },
      newDocument,
    ],
    payoutChecks: [{
      id: "check-new",
      platform: "Meesho",
      periodStart: "2026-04-01",
      periodEnd: "2026-04-30",
      expectedTotal: 100,
      actualTotal: 100,
      difference: 0,
      orderIds: ["order-new"],
      note: "Matched",
      createdAt: "2026-04-30T10:00:00Z",
    }],
    orders: [newOrder],
    expenses: [
      { ...oldExpense, paymentStatus: "paid", paymentDate: "2026-04-05", includeInCashFlow: true },
      newExpense,
    ],
    importRows: [newImport],
    inventoryAdjustments: [newAdjustment],
  });

  const payload = buildPersistLiveChanges(before, after);

  assert.deepEqual(payload.workspace, { capital: 2500, settings: { gstin: "29abcde1234f1z5" }, periodStart: "2026-04-01" });
  assert.deepEqual(payload.products.map((row) => row.id), ["product-old", "product-new"]);
  assert.deepEqual(keys(payload.products[0] as unknown as Record<string, unknown>), [
    "category", "gst_rate", "hsn", "id", "min_stock", "name", "purchase_price", "selling_price", "sku", "status", "workspace_id",
  ]);
  assert.equal(payload.listings.length, 2);
  assert.deepEqual(keys(payload.listings[0] as unknown as Record<string, unknown>), [
    "platform", "platform_description", "platform_sku", "product_id", "status",
  ]);
  assert.equal(payload.suppliers.length, 1);
  assert.deepEqual(keys(payload.suppliers[0] as unknown as Record<string, unknown>), [
    "area", "contact", "id", "name", "status", "supply_type", "workspace_id",
  ]);
  assert.equal(payload.createdPurchases.length, 1);
  assert.equal(payload.createdPurchases[0].id, "purchase-new");
  assert.equal(payload.createdPurchases[0].initialPayment?.id, "payment-new");
  assert.equal(payload.createdPurchases[0].lines[0].gstTreatment, "added");
  assert.deepEqual(payload.purchaseInvoiceUpdates, [{ id: "purchase-old", invoiceNo: "INV-1" }]);
  assert.deepEqual(payload.purchasePayments, [
    { action: "reverse", id: "payment-old", reason: "Duplicate payment" },
    { action: "record", id: "payment-extra", purchaseId: "purchase-old", amount: 25, paymentDate: "2026-04-09", method: "neft_rtgs_imps", reference: "REF", notes: "Extra", idempotencyKey: "payment-extra" },
  ]);
  assert.equal(payload.existingSaleDocuments.length, 1);
  assert.equal(payload.existingSaleDocuments[0].id, "doc-old");
  assert.deepEqual(keys(payload.existingSaleDocuments[0] as unknown as Record<string, unknown>), [
    "buyer_gstin", "buyer_type", "customer_state", "document_date", "document_number", "id", "notes", "order_date", "order_id",
    "original_document_id", "original_document_number", "payment_status", "place_of_supply_code", "platform", "refund_date",
    "settlement_status", "status", "stock_return_date", "stock_return_status", "tax_type", "type", "workspace_id",
  ]);
  assert.deepEqual(payload.orderActivity.documents.map((row) => row.id), ["doc-new"]);
  assert.deepEqual(payload.orderActivity.documents[0].buyer_gstin, "29ABCDE1234F1Z5");
  assert.equal(payload.orderActivity.lines.length, 1);
  assert.equal(payload.orderActivity.charges.length, 1);
  assert.deepEqual(payload.orderActivity.orders.map((row) => row.id), ["order-old"]);
  assert.deepEqual(payload.orderActivity.events.map((row) => row.id), ["event-new"]);
  assert.deepEqual(payload.orderActivity.removedEventIds, ["event-old"]);
  assert.equal(payload.orderActivity.checks.length, 1);
  assert.equal(payload.orderActivity.checks[0].id, "check-new");
  assert.deepEqual(payload.expenses.map((row) => row.id), ["expense-old", "expense-new"]);
  assert.equal(payload.expenses[0].payment_status, "paid");
  assert.equal(payload.expenses[0].payment_date, "2026-04-05");
  assert.equal(payload.expenses[1].payment_status, undefined);
  assert.deepEqual(payload.importBatches, [{
    id: "import-batch-new",
    workspace_id: "workspace-1",
    platform: "meesho",
    source_type: "manual",
    status: "mapping",
    row_count: 1,
  }]);
  assert.equal(payload.importRows.length, 1);
  assert.deepEqual(payload.importRows[0].raw_payload, {
    documentDate: "2026-04-08",
    orderDate: "2026-04-08",
    customerState: "Karnataka",
    placeOfSupplyCode: "29",
    taxType: "igst",
  });
  assert.deepEqual(payload.inventoryAdjustments, [{
    id: "adjustment-new",
    productId: "product-new",
    date: "2026-04-08",
    quantityDelta: 1,
    unitCost: 100,
    reason: "Stock count",
    notes: "Found one",
  }]);
});

test("persistLiveChanges sends one RPC with the workspace and payload", async () => {
  const before = makeState();
  const after = makeState({
    workspace: { id: "workspace-1", capital: 2000, settings: {}, periodStart: "2026-04-01" },
  });
  const calls: Array<{ name: string; args: unknown }> = [];
  const client = {
    rpc: async (name: string, args: unknown) => {
      calls.push({ name, args });
      return { error: null };
    },
  } as unknown as SupabaseClient;

  await persistLiveChanges(client, before, after);

  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, "persist_workspace_changes");
  assert.equal((calls[0].args as { p_workspace_id: string }).p_workspace_id, "workspace-1");
  assert.deepEqual((calls[0].args as { p_changes: { workspace: unknown } }).p_changes.workspace, {
    capital: 2000,
    settings: {},
    periodStart: "2026-04-01",
  });
});

test("persistLiveChanges surfaces the RPC error", async () => {
  const state = makeState();
  const failure = new Error("database unavailable");
  const client = {
    rpc: async () => ({ error: failure }),
  } as unknown as SupabaseClient;

  await assert.rejects(() => persistLiveChanges(client, state, state), failure);
});
