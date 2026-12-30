import { makeExpense, markExpensePaid, validateExpense } from "../src/lib/expense-workflow.ts";
import { isProvisionalPurchaseReference } from "../src/lib/purchase-reference.ts";
import { test } from "node:test";
import { canApplySaleDate, makeSaleOrder, nextSaleAction, validateSaleOrder, type SaleOrderInput } from "../src/lib/sale-workflow.ts";
import { validateNewSale, validateCreditNote, matchingOrder, isMarketplacePlatform, initialCreditStockStatus, hasRecordedPayment } from "../src/lib/sale-invoices.ts";
import assert from "node:assert/strict";
import {
  splitInclusive,
  monthBounds,
  isDateInPeriod,
  documentTotals,
  getStockForProduct,
  getAverageRecordedUnitCost,
  latestPurchaseOrAdjustmentDate,
  isValidIsoDate,
  buildGstSummary,
  purchaseTotal,
  purchaseTaxable,
  purchaseGst,
  purchasePaid,
  purchaseOutstanding,
  purchaseBillStatus,
  purchasePaymentFits,
  computeCashPosition,
  computeDashboard,
  latestActivityMonth,
  marketplaceCashReceipts,
  makeSaleLine,
} from "../src/lib/accounting.ts";
import { toCsv } from "../src/lib/csv.ts";
import { classifyImportRows, parseMeeshoFile } from "../src/lib/meesho-import.ts";
import * as XLSX from "xlsx";
import { returnInspectionMovement, todayLocalDate } from "../src/lib/returns.ts";
import { canRecordUnbilledOrderRefund, canUndoLifecycleOrder, sortLifecycleEvents } from "../src/lib/order-lifecycle.ts";

function product(id, gstRate = 0.18, hsn = "850940") {
  return {
    id,
    sku: id,
    name: id,
    category: "Kitchen",
    hsn,
    gstRate,
    purchasePrice: 100,
    sellingPrice: 200,
    minStock: 1,
    status: "active",
    listings: [],
  };
}

function saleDoc(overrides) {
  return {
    id: overrides.id,
    type: overrides.type ?? "invoice",
    documentNumber: overrides.documentNumber ?? overrides.id,
    documentDate: overrides.documentDate,
    orderId: overrides.orderId ?? overrides.id,
    orderDate: overrides.documentDate,
    platform: "Offline",
    customerState: overrides.customerState ?? "Karnataka",
    placeOfSupplyCode: "29",
    taxType: "igst",
    status: overrides.status ?? "issued",
    paymentStatus: "paid",
    settlementStatus: "not_settled",
    stockReturnStatus: overrides.stockReturnStatus ?? "not_applicable",
    lines: overrides.lines,
    charges: [],
  };
}

function line(productId, qty, gross, gstRate = 0.18) {
  const split = splitInclusive(qty * gross, 0, gstRate, "igst");
  return {
    id: `${productId}_${qty}`,
    productId,
    description: productId,
    hsn: "850940",
    qty,
    gross: qty * gross,
    discount: 0,
    taxRate: gstRate,
    ...split,
    total: split.total,
  };
}

function workflowInput(overrides: Partial<SaleOrderInput> = {}): SaleOrderInput {
  return {
    orderReference: "order-1", platform: "Meesho", productId: "P01", quantity: 2,
    grossUnitPrice: 118, discount: 0, orderDate: "2026-12-01",
    customerState: "", placeOfSupplyCode: "", stage: "ordered", stageDate: "2026-12-03",
    ...overrides,
  };
}

test("sale workflow validates product, duplicate references, dates, amounts and invoice details", () => {
  const state = { products: [product("P01")], orders: [], saleDocuments: [] };
  const input = workflowInput();
  assert.equal(validateSaleOrder(input, state), null);
  assert.match(validateSaleOrder({ ...input, quantity: 0 }, state)!, /quantity/);
  assert.match(validateSaleOrder({ ...input, discount: 237 }, state)!, /discount/);
  assert.match(validateSaleOrder({ ...input, productId: "missing" }, state)!, /product/);
  assert.match(validateSaleOrder({ ...input, stage: "shipped", stageDate: "2026-11-30" }, state)!, /dates/);
  assert.match(validateSaleOrder({ ...input, stage: "paid" }, state)!, /actually received/);
  assert.equal(validateSaleOrder({ ...input, stage: "paid", receivedAmount: 0 }, state), null);
  assert.match(validateSaleOrder({ ...input, customerState: "Karnataka" }, state)!, /state/);
  const order = makeSaleOrder(input, (prefix) => prefix, "2026-12-01T10:00:00Z");
  assert.match(validateSaleOrder({ ...input, orderReference: " ORDER-1 " }, { ...state, orders: [order] })!, /already/);
  assert.equal(validateSaleOrder({ ...input, platform: "Amazon" }, { ...state, orders: [order] }), null);
  const invoice = { number: "INV-1", date: "2026-12-02", hsn: "850940", taxRate: 0.18 };
  assert.match(validateSaleOrder({ ...input, invoice }, state)!, /state/);
  assert.equal(validateSaleOrder({ ...input, invoice, customerState: "Karnataka", placeOfSupplyCode: "29" }, state), null);
  const existing = { ...saleDoc({ id: "inv", orderId: "order-1", documentDate: "2026-12-02", lines: [line("P01", 2, 118)] }), platform: "Meesho" as const };
  assert.match(validateSaleOrder(input, { ...state, saleDocuments: [existing] })!, /invoice already/);
});

test("sale workflow records actual payment and advances stock once", () => {
  let sequence = 0;
  const id = (prefix: string) => `${prefix}-${++sequence}`;
  const input = workflowInput({ stage: "paid", receivedAmount: 195 });
  const order = makeSaleOrder(input, id, "2026-12-03T10:00:00Z");
  assert.equal(order.paidDate, "2026-12-03");
  assert.equal(order.receivedAmount, 195);
  assert.deepEqual(order.events.map((event) => event.status), ["ordered", "paid"]);
  assert.equal(order.events[1].amount, 195);
  assert.equal(canApplySaleDate(order, "2026-12-02"), false);
  assert.equal(canApplySaleDate(order, "2026-12-03"), true);
  assert.equal(canApplySaleDate(order, "2026-02-30"), false);
  const state = {
    workspace: { id: "w", state: "Karnataka", stateCode: "29", capital: 0, periodStart: "2026-12-01" },
    role: "owner", products: [product("P01")], suppliers: [], purchases: [], purchasePayments: [],
    inventoryAdjustments: [], saleDocuments: [], expenses: [], importRows: [], audit: [], payoutChecks: [], orders: [order],
  } as unknown as DemoState;
  assert.equal(getStockForProduct(state, "P01"), -2);
  const invoice = { ...saleDoc({ id: "inv", orderId: "ORDER-1", documentDate: "2026-12-02", lines: [line("P01", 2, 118)] }), platform: "Meesho" as const };
  assert.equal(getStockForProduct({ ...state, saleDocuments: [invoice] }, "P01"), -2);
  assert.equal(computeCashPosition(state, "2026-12-31").cashIn, 195);
  assert.equal(computeDashboard(state, "2026-12-01", "2026-12-31").dashboardNetSales, 236);
  assert.equal(nextSaleAction("ordered")?.status, "shipped");
  assert.equal(nextSaleAction("shipped")?.status, "delivered");
  assert.equal(nextSaleAction("delivered")?.status, "paid");
  assert.equal(nextSaleAction("paid"), undefined);
});

test("paid orders on different platforms are independently counted and matched", () => {
  const orders = (["Meesho", "Amazon", "Offline"] as const).map((platform, index) =>
    makeSaleOrder(workflowInput({ platform, stage: "paid", receivedAmount: 200 }), (prefix) => `${prefix}-${index}`, "2026-12-03T10:00:00Z"));
  const invoice = { ...saleDoc({ id: "inv", orderId: "ORDER-1", documentDate: "2026-12-02", lines: [line("P01", 2, 118)] }), platform: "Amazon" as const };
  const state = {
    workspace: { id: "w", state: "Karnataka", stateCode: "29", capital: 0, periodStart: "2026-12-01" },
    role: "owner", products: [product("P01")], suppliers: [], purchases: [], purchasePayments: [],
    inventoryAdjustments: [], saleDocuments: [invoice], expenses: [], importRows: [], audit: [], payoutChecks: [], orders,
  } as unknown as DemoState;
  const dashboard = computeDashboard(state, "2026-12-01", "2026-12-31");
  assert.equal(dashboard.dashboardNetSales, 708);
  assert.equal(dashboard.paidOrdersSales, 472);
  assert.equal(dashboard.paidOrdersOrderCount, 2);
  assert.equal(dashboard.netTax, 36);
  assert.equal(computeCashPosition(state, "2026-12-31").cashIn, 600);
});

test("invoiced returns affect management once and restore inspected stock once", () => {
  const order = makeSaleOrder(workflowInput({ stage: "paid", receivedAmount: 200 }), (prefix) => prefix, "2026-12-03T10:00:00Z");
  order.status = "resellable";
  order.returnResellable = true;
  order.returnReceivedDate = "2027-01-07";
  order.events.push({ id: "r", status: "return_customer", eventDate: "2027-01-05", createdAt: "2027-01-05T10:00:00Z" });
  const invoice = { ...saleDoc({ id: "inv", orderId: "order-1", documentDate: "2026-12-02", lines: [line("P01", 2, 118)] }), platform: "Meesho" as const };
  const state = {
    workspace: { id: "w", state: "Karnataka", stateCode: "29", capital: 0, periodStart: "2026-12-01" },
    role: "owner", products: [product("P01")], suppliers: [], purchases: [], purchasePayments: [],
    inventoryAdjustments: [], saleDocuments: [invoice], expenses: [], importRows: [], audit: [], payoutChecks: [], orders: [order],
  } as unknown as DemoState;
  const beforeCredit = computeDashboard(state, "2027-01-01", "2027-01-31");
  assert.equal(beforeCredit.dashboardNetSales, -236);
  assert.equal(beforeCredit.managementTaxable, -200);
  assert.equal(beforeCredit.managementCogs, -200);
  assert.equal(beforeCredit.netTax, 0); // GST stays on issued documents.
  const credit = { ...saleDoc({ id: "cn", type: "credit_note", orderId: "order-1", documentDate: "2027-01-08",
    stockReturnStatus: "received", lines: [line("P01", 2, 118)] }), platform: "Meesho" as const,
    originalDocumentId: invoice.id, stockReturnDate: "2027-01-07" };
  const afterCredit = computeDashboard({ ...state, saleDocuments: [invoice, credit] }, "2027-01-01", "2027-01-31");
  assert.equal(afterCredit.dashboardNetSales, -236);
  assert.equal(afterCredit.managementCogs, -200);
  assert.equal(afterCredit.netTax, -36);
  const rto = { ...order, events: order.events.map((event) => event.status === "return_customer" ? { ...event, status: "return_rto" as const } : event) };
  assert.equal(computeDashboard({ ...state, orders: [rto] }, "2027-01-01", "2027-01-31").dashboardNetSales, -236);
});

test("inclusive extraction never adds tax on top", () => {
  const split = splitInclusive(499, 0, 0.18, "igst");
  assert.equal(split.taxable, 422.88);
  assert.equal(split.tax, 76.12);
  assert.equal(split.total, 499);
});

test("sale lines preserve raw marketplace description and HSN overrides", () => {
  const item = { ...product("P01", 0.18, "850940"), name: "Electric Grinder" };
  const raw = makeSaleLine({
    id: "line-raw", product: item, description: "  Raw marketplace title  ", hsn: " 761510 ",
    qty: 1, gross: 118, taxType: "igst",
  });
  assert.equal(raw.description, "Raw marketplace title");
  assert.equal(raw.hsn, "761510");
  assert.equal(raw.productId, "P01");
  assert.equal(raw.taxable, 100);
  assert.equal(raw.total, 118);
  const fallback = makeSaleLine({
    id: "line-fallback", product: item, description: "   ", hsn: "",
    qty: 1, gross: 118, taxType: "igst",
  });
  assert.equal(fallback.description, "Electric Grinder");
  assert.equal(fallback.hsn, "850940");
});

test("Meesho order parse is repeatable, idempotent by file hash, and allow-lists data", () => {
  const csv = 'Reason for Credit Entry,Sub Order No,Order Date,Customer State,Product Name,SKU,Quantity,"Supplier Listed Price (Incl. GST + Commission)","Supplier Discounted Price (Incl GST and Commision)",Customer Name,Phone,Address,Email\nDELIVERED,order-1,2026-10-25,West Bengal,Product,SKU-1,1,399,399,Private Name,9999999999,Street,private@example.com';
  const bytes = Buffer.from(csv);
  const first = parseMeeshoFile(bytes, "orders");
  const second = parseMeeshoFile(bytes, "orders");
  assert.equal(first.fileHash, second.fileHash);
  assert.equal(first.rows[0].rowHash, second.rows[0].rowHash);
  assert.deepEqual(Object.keys(first.rows[0].data).sort(), ["customerState","discountedAmount","listedAmount","orderDate","product","quantity","sku","status"].sort());
  assert.equal(first.rows[0].data.orderDate, "2026-10-25");
  assert.equal(first.rows[0].data.quantity, 1);
  assert.equal(first.errors.length, 0);
  const firstPreview = classifyImportRows(first.rows,"orders",false,new Set(),new Set());
  const secondPreview = classifyImportRows(second.rows,"orders",true,new Set([first.rows[0].rowHash]),new Set(["order-1"]));
  assert.equal(firstPreview.filter(x=>!x.skipped).length,1);
  assert.equal(secondPreview.filter(x=>!x.skipped).length,0);
  assert.equal(secondPreview.filter(x=>x.skipped).length,1);
});

test("Meesho payment parser reads the Order Payments sheet and excludes personal columns", () => {
  const wb = XLSX.utils.book_new();
  const rows = [["Order Related Details"], ["Sub Order No","Transaction ID","Live Order Status","Order Date","Payment Date","Final Settlement Amount","Total Sale Amount (Incl. Shipping & GST)","Total Sale Return Amount (Incl. Shipping & GST)","Return Shipping Charge (Incl. GST)","Customer Phone"], ["formulas"], ["order-1","tx-1","Return","2026-10-25","2026-11-04",-157,494,-494,-157,"secret"]];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "Order Payments");
  const bytes = XLSX.write(wb,{type:"buffer",bookType:"xlsx"}) as Buffer;
  const preview = parseMeeshoFile(bytes,"payments");
  assert.equal(preview.rows[0].rowNumber,4);
  assert.equal(preview.rows[0].data.returnShippingFee,-157);
  assert.equal(preview.rows[0].data.isFinal,false);
  assert.ok(!JSON.stringify(preview.rows[0].data).includes("secret"));
  assert.equal(preview.errors.length,0);
});

test("Meesho payment matching distinguishes unmatched references and known-row duplicates", () => {
  const row = { rowNumber:4, orderReference:"missing-order", rowHash:"a".repeat(64), data:{}, issues:[] };
  const unmatched = classifyImportRows([row],"payments",false,new Set(),new Set());
  assert.equal(unmatched[0].unmatched,true);
  const matched = classifyImportRows([row],"payments",false,new Set([row.rowHash]),new Set([row.orderReference]));
  assert.equal(matched[0].unmatched,false);
  assert.equal(matched[0].skipped,true);
  assert.equal(matched[0].conflict,false);
});

test("return inspection stock movements add receipt then write off unsellable units", () => {
  assert.deepEqual(returnInspectionMovement(3,2,1,0),{receiptDelta:3,writeoffDelta:-1,sellableDelta:2});
  assert.deepEqual(returnInspectionMovement(1,1,0,0),{receiptDelta:1,writeoffDelta:0,sellableDelta:1});
  assert.equal(returnInspectionMovement(2,1,0,0),null);
  assert.equal(returnInspectionMovement(0,0,0,0),null);
  assert.equal(returnInspectionMovement(1,-1,2,0),null);
});

test("return receipt date uses the local calendar date", () => {
  assert.equal(todayLocalDate(new Date("2026-12-16T00:30:00+05:30")),"2026-12-16");
});

test("discount reduces the inclusive base before extraction", () => {
  const split = splitInclusive(500, 100, 0.18, "cgst_sgst");
  assert.equal(split.total, 400);
  assert.equal(split.cgst + split.sgst, split.tax);
  assert.equal(split.taxable + split.tax, 400);
});

test("monthBounds returns the whole calendar month", () => {
  assert.deepEqual(monthBounds("2026-10"), {
    period: "2026-10",
    from: "2026-10-01",
    to: "2026-10-31",
  });
  assert.equal(monthBounds("2026-13"), null);
  assert.equal(monthBounds("bad"), null);
});

test("isDateInPeriod handles YYYY-MM ends and fails closed", () => {
  assert.equal(isDateInPeriod("2026-10-31", "2026-10-01", "2026-10"), true);
  assert.equal(isDateInPeriod("2026-11-01", "2026-10-01", "2026-10"), false);
  assert.equal(isDateInPeriod("2026-10-15", "", "2026-10"), false);
  assert.equal(isDateInPeriod("2026-10-15", "2026-11-01", "2026-10-31"), false);
  assert.equal(isDateInPeriod("not-a-date", "2026-10-01", "2026-10-31"), false);
});

test("credit notes stay in their own period", () => {
  const state = {
    workspace: {
      id: "w",
      state: "Karnataka",
      stateCode: "29",
      capital: 0,
      periodStart: "2026-10-01",
    },
    role: "owner",
    products: [product("P01")],
    suppliers: [],
    purchases: [],
    expenses: [],
    importRows: [],
    audit: [],
    saleDocuments: [
      saleDoc({
        id: "inv1",
        documentDate: "2026-10-10",
        lines: [line("P01", 1, 499)],
      }),
      saleDoc({
        id: "cn1",
        type: "credit_note",
        documentDate: "2026-11-02",
        stockReturnStatus: "Pending",
        lines: [line("P01", 1, 499)],
      }),
    ],
    inventoryAdjustments: [],
  };
  const oct = buildGstSummary(state, "2026-10-01", "2026-10");
  assert.equal(oct.monthly.length, 1);
  assert.equal(oct.monthly[0].period, "2026-10");
  assert.equal(oct.monthly[0].creditNotes, 0);
  const nov = buildGstSummary(state, "2026-11-01", "2026-11");
  assert.equal(nov.monthly[0].creditNotes, 1);
});

test("stock counts only issued invoices; received returns add back", () => {
  const base = {
    workspace: {
      id: "w",
      state: "Karnataka",
      stateCode: "29",
      capital: 0,
      periodStart: "2026-10-01",
    },
    role: "owner",
    products: [product("P01")],
    suppliers: [],
    expenses: [],
    importRows: [],
    audit: [],
    purchases: [
      {
        id: "pur1",
        date: "2026-10-01",
        invoiceNo: "Nil",
        supplierId: "s",
        paymentMode: "Cash",
        paymentStatus: "paid",
        lines: [
          {
            id: "pl1",
            productId: "P01",
            description: "P01",
            qty: 10,
            unitCost: 100,
            total: 1000,
          },
        ],
      },
    ],
    saleDocuments: [
      saleDoc({
        id: "issued",
        documentDate: "2026-10-02",
        lines: [line("P01", 3, 499)],
      }),
      saleDoc({
        id: "draft",
        documentDate: "2026-10-03",
        status: "draft",
        lines: [line("P01", 2, 499)],
      }),
      saleDoc({
        id: "cnrecv",
        type: "credit_note",
        documentDate: "2026-10-04",
        stockReturnStatus: "received",
        lines: [line("P01", 1, 499)],
      }),
      saleDoc({
        id: "cnpend",
        type: "credit_note",
        documentDate: "2026-10-05",
        stockReturnStatus: "Pending",
        lines: [line("P01", 1, 499)],
      }),
    ],
    orders: [],
  };
  assert.equal(getStockForProduct(base, "P01"), 10 - 3 + 1);
});

test("cash position includes supplier payments only on or before the as-of date", () => {
  const purchase = {
    id: "purchase-1",
    date: "2026-10-01",
    invoiceNo: "P-1",
    supplierId: "supplier-1",
    paymentMode: "UPI",
    legacyPaidAmount: 10,
    lines: [{ id: "line-1", productId: "P01", description: "P01", qty: 1, unitCost: 100, total: 100 }],
  };
  const state = {
    workspace: { id: "w", state: "Karnataka", stateCode: "29", capital: 500, periodStart: "2026-10-01" },
    role: "owner",
    products: [product("P01")],
    suppliers: [],
    purchases: [purchase],
    purchasePayments: [
      { id: "payment-1", purchaseId: purchase.id, amount: 40, paymentDate: "2026-10-20", method: "UPI", status: "posted" },
      { id: "payment-2", purchaseId: purchase.id, amount: 50, paymentDate: "2026-11-02", method: "UPI", status: "posted" },
      { id: "payment-3", purchaseId: purchase.id, amount: 25, paymentDate: "2026-10-15", method: "UPI", status: "reversed" },
    ],
    saleDocuments: [],
    expenses: [],
    inventoryAdjustments: [],
    orders: [],
  };
  assert.equal(computeCashPosition(state, "2026-10-31").cashPurchases, 50);
  assert.equal(computeCashPosition(state, "2026-11-30").cashPurchases, 100);
  assert.equal(computeCashPosition(state, "2026-10-31").closingCash, 450);
});

test("dashboard COGS restores only physically received return stock", () => {
  const purchase = {
    id: "purchase-1",
    date: "2026-10-01",
    invoiceNo: "P-1",
    supplierId: "supplier-1",
    paymentMode: "Cash",
    legacyPaidAmount: 0,
    lines: [{ id: "line-1", productId: "P01", description: "P01", qty: 10, unitCost: 100, taxable: 1000, total: 1000 }],
  };
  const state = {
    workspace: { id: "w", state: "Karnataka", stateCode: "29", capital: 0, periodStart: "2026-10-01" },
    role: "owner",
    products: [product("P01")],
    suppliers: [],
    purchases: [purchase],
    purchasePayments: [],
    expenses: [],
    importRows: [],
    audit: [],
    inventoryAdjustments: [],
    orders: [],
    saleDocuments: [
      saleDoc({ id: "invoice-1", documentDate: "2026-10-10", lines: [line("P01", 1, 200)] }),
      saleDoc({ id: "pending-return", type: "credit_note", documentDate: "2026-10-20", stockReturnStatus: "Pending", lines: [line("P01", 1, 200)] }),
    ],
  };
  assert.equal(computeDashboard(state, "2026-10-01", "2026-10-31").estimatedCogs, 100);
  state.saleDocuments[1].stockReturnStatus = "received";
  assert.equal(computeDashboard(state, "2026-10-01", "2026-10-31").estimatedCogs, 0);
});

test("dashboard period follows marketplace order dates when they are latest activity", () => {
  const state = {
    workspace: { id: "w", state: "Karnataka", stateCode: "29", capital: 0, periodStart: "2026-10-01" },
    saleDocuments: [], purchases: [], purchasePayments: [], expenses: [],
    orders: [{ orderDate: "2027-01-05" }],
  };
  assert.equal(latestActivityMonth(state), "2027-01");
});

test("purchase totals separate taxable and input GST, and derive payment balance from the ledger", () => {
  const purchase = {
    id: "pur-gst",
    date: "2026-10-10",
    invoiceNo: "INV-1",
    supplierId: "s",
    paymentMode: "UPI",
    legacyPaidAmount: 0,
    lines: [
      {
        id: "l1",
        productId: "P01",
        description: "P01",
        qty: 2,
        unitCost: 100,
        taxable: 200,
        gstRate: 0.18,
        gstAmount: 36,
        total: 236,
      },
      {
        id: "l2",
        productId: "P02",
        description: "P02",
        qty: 1,
        unitCost: 300,
        taxable: 300,
        gstRate: 0.05,
        gstAmount: 15,
        total: 315,
      },
    ],
  };
  const state = { purchasePayments: [{ id: "pay1", purchaseId: purchase.id, amount: 500, paymentDate: "2026-10-10", method: "UPI", status: "posted" }] };
  assert.equal(purchaseTaxable(purchase), 500);
  assert.equal(purchaseGst(purchase), 51);
  assert.equal(purchaseTotal(purchase), 551);
  assert.equal(purchasePaid(state, purchase), 500);
  assert.equal(purchaseOutstanding(state, purchase), 51);
  assert.equal(purchaseBillStatus(state, purchase), "partial");
  assert.equal(purchaseOutstanding({ purchasePayments: [] }, purchase), 551);
});

test("legacy purchase lines without GST keep their total as taxable", () => {
  const purchase = {
    id: "pur-legacy",
    date: "2026-10-10",
    invoiceNo: "Nil",
    supplierId: "s",
    paymentMode: "Cash",
    legacyPaidAmount: 200,
    lines: [
      {
        id: "l1",
        productId: "P01",
        description: "P01",
        qty: 2,
        unitCost: 100,
        total: 200,
      },
    ],
  };
  assert.equal(purchaseTaxable(purchase), 200);
  assert.equal(purchaseGst(purchase), 0);
  assert.equal(purchaseTotal(purchase), 200);
  assert.equal(purchasePaid({ purchasePayments: [] }, purchase), 200);
  assert.equal(purchaseOutstanding({ purchasePayments: [] }, purchase), 0);
});

test("supplier payment ledger handles full, partial, zero, final and overpayment scenarios", () => {
  const purchase = {
    id: "bill-1",
    date: "2026-12-10",
    invoiceNo: "INV-1",
    supplierId: "supplier-1",
    paymentMode: "Cash",
    legacyPaidAmount: 0,
    lines: [{ id: "line-1", productId: "P01", description: "Item", qty: 1, unitCost: 10000, total: 10000 }],
  };
  const payment = (id, amount) => ({ id, purchaseId: purchase.id, amount, paymentDate: "2026-12-10", method: "UPI", status: "posted" });
  const state = (...payments) => ({ purchasePayments: payments });

  assert.equal(purchaseBillStatus(state(payment("full", 5000)), { ...purchase, lines: [{ ...purchase.lines[0], total: 5000 }] }), "paid");
  assert.equal(purchaseBillStatus(state(), { ...purchase, lines: [{ ...purchase.lines[0], total: 8000 }] }), "pending");
  const partial = { ...purchase, lines: [{ ...purchase.lines[0], total: 20000 }] };
  const partState = state(payment("a", 5000), payment("b", 7000), payment("c", 3000));
  assert.equal(purchasePaid(partState, partial), 15000);
  assert.equal(purchaseOutstanding(partState, partial), 5000);
  assert.equal(purchaseBillStatus(partState, partial), "partial");

  const finalBill = { ...purchase, lines: [{ ...purchase.lines[0], total: 10000 }] };
  const previous = state(payment("previous", 6000));
  assert.equal(purchasePaymentFits(previous, finalBill, 4000), true);
  assert.equal(purchaseBillStatus(state(payment("previous", 6000), payment("final", 4000)), finalBill), "paid");
  assert.equal(purchasePaymentFits(state(payment("old", 8000)), finalBill, 3000), false);
});

test("stock balance, adjustment and average recorded acquisition cost reconcile", () => {
  const state = {
    products: [product("P01")],
    purchases: [
      { id: "b1", lines: [{ id: "l1", productId: "P01", qty: 2, unitCost: 100, total: 236 }] },
      { id: "b2", lines: [{ id: "l2", productId: "P01", qty: 1, unitCost: 160, total: 188 }] },
    ],
    saleDocuments: [saleDoc({ id: "sale", lines: [line("P01", 1, 200)] })],
    orders: [],
    inventoryAdjustments: [{ id: "a1", productId: "P01", quantityDelta: 2, unitCost: 130 }],
  };
  assert.equal(getStockForProduct(state, "P01"), 4);
  assert.equal(getAverageRecordedUnitCost(state, "P01"), 124);
});

test("ISO date validation rejects normalized invalid calendar days", () => {
  assert.equal(isValidIsoDate("2026-02-28"), true);
  assert.equal(isValidIsoDate("2026-02-31"), false);
  assert.equal(isValidIsoDate("2026-13-01"), false);
});

test("documentTotals sums lines plus charges", () => {
  const doc = saleDoc({
    id: "d",
    documentDate: "2026-10-10",
    lines: [line("P01", 2, 499)],
  });
  doc.charges = [
    {
      id: "c1",
      label: "Shipping",
      hsn: "9968",
      gross: 16,
      taxable: 13.56,
      taxRate: 0.18,
      cgst: 0,
      sgst: 0,
      igst: 2.44,
      total: 16,
    },
  ];
  const totals = documentTotals(doc);
  assert.equal(totals.total, 998 + 16);
  assert.equal(totals.taxable + totals.tax, totals.total);
});

test("CSV quoting, BOM, and formula-injection guard", () => {
  const csv = toCsv([["a,b", 'x"y', "=SUM(1)", "line\nnext", 42]]);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes('"a,b"'));
  assert.ok(csv.includes('"x""y"'));
  assert.ok(csv.includes("'=SUM(1)"));
  assert.ok(csv.includes('"line\nnext"'));
  assert.ok(csv.includes("42"));
});

import { assumedDeliveryDate, expectedPayoutDate, payoutDifference } from "../src/lib/order-lifecycle.ts";
import { buildOrderSalesReport, getDueMeeshoOrders } from "../src/lib/order-sales-report.ts";
import type { DemoState, LifecycleOrder, SaleDocument } from "../src/lib/types.ts";
import { filterMarketplaceOrders, filterSalesDocuments, isValidMonthRange } from "../src/lib/sales-filters.ts";
test("lifecycle assumed delivery and payout dates use configured day offsets", () => {
  assert.equal(assumedDeliveryDate("2026-12-03", 5), "2026-12-08");
  assert.equal(expectedPayoutDate("2026-12-08", 7), "2026-12-15");
  assert.equal(expectedPayoutDate("2026-12-10", 7), "2026-12-17");
});
test("payout check preserves the observed difference", () => {
  assert.equal(payoutDifference(4650, 4813.9), -163.9);
});

test("Sales table filters match order references and statuses, including whitespace input", () => {
  const orders = [
    { id: "1", orderReference: "Meesho-135245", status: "paid" },
    { id: "2", orderReference: "54768", status: "resellable" },
  ] as LifecycleOrder[];
  assert.deepEqual(filterMarketplaceOrders(orders, "  135245 ", "all").map((order) => order.id), ["1"]);
  assert.deepEqual(filterMarketplaceOrders(orders, "", "resellable").map((order) => order.id), ["2"]);
  assert.deepEqual(filterMarketplaceOrders(orders, "   ", "all").map((order) => order.id), ["1", "2"]);
  assert.deepEqual(filterSalesDocuments([{ type: "invoice" }, { type: "credit_note" }] as DemoState["saleDocuments"], "credit_note"), [{ type: "credit_note" }]);
  assert.equal(isValidMonthRange("2026-09", "2027-01"), true);
  assert.equal(isValidMonthRange("2027-02", "2027-01"), false);
  assert.equal(isValidMonthRange("2026-13", "2027-01"), false);
});

test("order month report handles returns, RTO, cancellation, future dates and missing fees", () => {
  const lifecycleOrder = (id: string, status: LifecycleOrder["status"], overrides: Partial<LifecycleOrder> = {}): LifecycleOrder => ({
    id, orderReference: id, platform: "Meesho", productId: "P01", quantity: 1,
    grossUnitPrice: 118, discount: 0, orderDate: "2026-12-01", customerState: "Karnataka",
    placeOfSupplyCode: "29", status, platformAdjustment: 0, events: [], ...overrides,
  });
  const state = {
    workspace: { id: "w", state: "Karnataka", stateCode: "29", capital: 0, periodStart: "2026-10-01", settings: { assumed_delivery_days: 5, payment_days_after_delivery: 7 } },
    role: "owner", products: [product("P01", 0.18)], suppliers: [], purchases: [], purchasePayments: [],
    inventoryAdjustments: [], saleDocuments: [], expenses: [], importRows: [], audit: [], payoutChecks: [],
    orders: [
      lifecycleOrder("paid", "paid", { deliveredDate: "2026-12-05", paidDate: "2026-12-12", receivedAmount: 100 }),
      lifecycleOrder("cancelled", "cancelled", { shippedDate: "2026-12-20", deliveredDate: "2026-12-22" }),
      lifecycleOrder("overdue", "shipped", { shippedDate: "2026-12-01" }),
      lifecycleOrder("future", "shipped", { shippedDate: "2026-12-15" }),
      lifecycleOrder("returned", "resellable", { paidDate: "2026-12-10", receivedAmount: 118, returnResellable: true, events: [{ id: "r1", status: "return_customer", eventDate: "2026-12-16", createdAt: "2026-12-16T12:00:00Z" }] }),
      lifecycleOrder("rto", "resellable", { deliveredDate: "2026-12-05", returnFee: 25, events: [{ id: "r2", status: "return_rto", eventDate: "2026-12-06", amount: 25, createdAt: "2026-12-06T12:00:00Z" }] }),
    ] as LifecycleOrder[],
  } as unknown as DemoState;
  const report = buildOrderSalesReport(state, "2026-12", "2026-12", "2026-12-17");
  assert.equal(report.placed, 6);
  assert.equal(report.placedValue, 708);
  assert.equal(report.cancelled, 1);
  assert.equal(report.delivered, 3); // paid, overdue assumed delivery, customer return; excludes RTO and future/cancelled dates
  assert.equal(report.assumedDelivered, 1);
  assert.equal(report.customerReturns, 1);
  assert.equal(report.customerReturnValue, 118);
  assert.equal(report.recordedCustomerReturnFees, 0);
  assert.equal(report.customerReturnsMissingFee, 1);
  assert.equal(report.rto, 1);
  assert.equal(report.rtoValue, 118);
  assert.equal(report.recordedRtoFees, 25);
  assert.equal(report.rtoMissingFee, 0);
  assert.equal(report.paid, 2);
  assert.equal(report.cashReceived, 218); // No refund amount is invented without an issued refund credit note.
  assert.equal(report.refunds, 0);
  assert.equal(report.refundsMissingRecord, 1);
  assert.equal(report.overdue, 1);
  assert.equal(report.awaitingPayout, 1);
  assert.equal(report.estimatedProfit, -25); // The paid sale breaks even here; recorded RTO fee is expensed.
  assert.equal(getDueMeeshoOrders(state, "2026-12-17").map((order) => order.id).join(","), "overdue");

  const returnedOrder = state.orders.find((order) => order.id === "returned")!;
  const refundCreditNote = saleDoc({ id: "cn-return", type: "credit_note", documentDate: "2026-12-16", orderId: returnedOrder.orderReference, lines: [line("P01", 1, 118)] });
  refundCreditNote.paymentStatus = "refunded";
  const withRefundRecord = {
    ...state,
    orders: state.orders.map((order) => order.id === "returned" ? { ...order, creditNoteId: refundCreditNote.id } : order),
    saleDocuments: [refundCreditNote],
  } as DemoState;
  const reconciled = buildOrderSalesReport(withRefundRecord, "2026-12", "2026-12", "2026-12-17");
  assert.equal(reconciled.refunds, 118);
  assert.equal(reconciled.refundsMissingRecord, 0);
  assert.equal(reconciled.cashReceived, 100);
});

test("dashboard, cash and Sales reconcile paid orders and checked payouts without counting invoices twice", () => {
  const order = (id: string, amount: number): LifecycleOrder => ({
    id, orderReference: id, platform: "Meesho", productId: "P01", quantity: 1,
    grossUnitPrice: 118, discount: 0, orderDate: "2026-11-30", customerState: "Karnataka",
    placeOfSupplyCode: "29", status: "paid", paidDate: "2026-12-10", receivedAmount: amount,
    platformAdjustment: 0, events: [],
  });
  const invoice = { ...saleDoc({ id: "inv", orderId: " SECOND ", documentDate: "2026-12-12", lines: [line("P01", 1, 118)] }), platform: "Meesho" };
  const state = {
    workspace: { id: "w", state: "Karnataka", stateCode: "29", capital: 500, periodStart: "2026-11-01" },
    role: "owner", products: [product("P01")], suppliers: [], purchases: [], purchasePayments: [],
    inventoryAdjustments: [], expenses: [], importRows: [], audit: [], saleDocuments: [invoice],
    orders: [order("first", 90), order("second", 118)],
    payoutChecks: [{ id: "check", platform: "Meesho", periodStart: "2026-12-01", periodEnd: "2026-12-15", expectedTotal: 208, actualTotal: 195, difference: -13, orderIds: ["first", "second"], createdAt: "2026-12-15T10:00:00Z" }],
  } as unknown as DemoState;
  assert.equal(computeCashPosition(state, "2026-12-14").cashIn, 0);
  const cash = computeCashPosition(state, "2026-12-31");
  assert.equal(cash.invoiceCash, 0);
  assert.equal(cash.marketplaceCash, 195);
  assert.equal(cash.closingCash, 695);
  assert.equal(buildOrderSalesReport(state, "2026-12", "2026-12", "2026-12-31").cashReceived, 195);
  const dashboard = computeDashboard(state, "2026-12-01", "2026-12-31");
  assert.equal(dashboard.dashboardNetSales, 236);
  assert.equal(dashboard.paidOrdersSales, 118);
  assert.equal(dashboard.managementTaxable, 200);
  assert.equal(dashboard.managementCogs, 200);
  assert.equal(dashboard.managementProfit, 0);
  assert.equal(dashboard.netTax, 18);
  assert.equal(dashboard.paidOrdersActivity.length, 1);
});

test("unbilled return and physical receipt affect the management estimate in their own periods", () => {
  const order: LifecycleOrder = {
    id: "o", orderReference: "o", platform: "Meesho", productId: "P01", quantity: 1,
    grossUnitPrice: 118, discount: 0, orderDate: "2026-12-01", customerState: "Karnataka",
    placeOfSupplyCode: "29", status: "resellable", paidDate: "2026-12-10", receivedAmount: 110,
    platformAdjustment: 0, returnResellable: true, returnReceivedDate: "2027-02-02",
    events: [{ id: "r", status: "return_customer", eventDate: "2027-01-30", createdAt: "2027-01-30T10:00:00Z" }],
  };
  const state = {
    workspace: { id: "w", state: "Karnataka", stateCode: "29", capital: 0, periodStart: "2026-12-01" },
    role: "owner", products: [product("P01")], suppliers: [], purchases: [], purchasePayments: [],
    inventoryAdjustments: [], expenses: [], importRows: [], audit: [], saleDocuments: [], orders: [order], payoutChecks: [],
  } as unknown as DemoState;
  const january = computeDashboard(state, "2027-01", "2027-01");
  const february = computeDashboard(state, "2027-02", "2027-02");
  assert.equal(january.dashboardNetSales, -118);
  assert.equal(january.managementTaxable, -100);
  assert.equal(january.managementCogs, 0);
  assert.equal(february.managementCogs, -100);
  assert.equal(latestActivityMonth(state), "2027-02");
  assert.equal(buildOrderSalesReport(state, "2026-12", "2026-12", "2027-02-03").customerReturns, 1);
  assert.equal(buildOrderSalesReport(state, "2026-12", "2027-02", "2027-02-03").cashReceived, 110);
});

test("overlapping payout checks and missing receipts are surfaced without duplicating cash", () => {
  const orders = ["a", "b"].map((id) => ({ id, platform: "Meesho", paidDate: "2027-02-10", receivedAmount: id === "a" ? 80 : undefined }));
  const checks = ["1", "2"].map((id) => ({ id, platform: "Meesho", periodEnd: "2027-02-12", actualTotal: 75, orderIds: ["a"], createdAt: `2027-02-12T10:00:0${id}Z` }));
  const state = { orders, payoutChecks: checks } as unknown as DemoState;
  const receipts = marketplaceCashReceipts(state, "2027-02", "2027-02");
  assert.equal(receipts.total, 75);
  assert.equal(receipts.incompleteChecks, 1);
  assert.equal(receipts.missingReceipts, 1);
});

test("credit note, refund and physical receipt use independent dates", () => {
  const invoice = saleDoc({ id: "inv", documentDate: "2026-12-01", lines: [line("P01", 1, 118)] });
  const credit = {
    ...saleDoc({ id: "cn", type: "credit_note", documentDate: "2027-01-05", stockReturnStatus: "received", lines: [line("P01", 1, 118)] }),
    originalDocumentId: "inv", paymentStatus: "refunded", stockReturnDate: "2027-02-02", refundDate: "2027-03-03",
  };
  const state = {
    workspace: { id: "w", state: "Karnataka", stateCode: "29", capital: 0, periodStart: "2026-12-01" },
    role: "owner", products: [product("P01")], suppliers: [], purchases: [], purchasePayments: [],
    inventoryAdjustments: [], expenses: [], importRows: [], audit: [], saleDocuments: [invoice, credit], orders: [], payoutChecks: [],
  } as unknown as DemoState;
  assert.equal(computeDashboard(state, "2027-01", "2027-01").netSales, -118);
  assert.equal(computeDashboard(state, "2027-01", "2027-01").estimatedCogs, 0);
  assert.equal(computeDashboard(state, "2027-02", "2027-02").estimatedCogs, -100);
  assert.equal(computeCashPosition(state, "2027-02-28").refunds, 0);
  assert.equal(computeCashPosition(state, "2027-03-31").refunds, 118);
  assert.equal(latestActivityMonth(state), "2027-03");
});

test("only reversible fulfillment changes can be undone and events load chronologically", () => {
  const events = [
    { id: "2", status: "shipped" as const, eventDate: "2026-12-01", createdAt: "2026-12-01T10:00:00Z" },
    { id: "1", status: "ordered" as const, eventDate: "2026-12-01", createdAt: "2026-12-01T10:00:00Z" },
  ];
  const order = { id: "o", status: "shipped", events } as LifecycleOrder;
  assert.deepEqual(sortLifecycleEvents(events).map((event) => event.status), ["ordered", "shipped"]);
  assert.equal(canUndoLifecycleOrder(order), true);
  assert.equal(canUndoLifecycleOrder({ ...order, status: "paid", paidDate: "2026-12-10" }), false);
  assert.equal(canUndoLifecycleOrder({ ...order, status: "return_customer" }), false);
});

test("unbilled order refunds affect cash on the refund date and do not duplicate credit-note refunds", () => {
  const order = {
    id: "o", orderReference: "o", platform: "Meesho", productId: "P01", quantity: 1, grossUnitPrice: 118,
    discount: 0, orderDate: "2026-12-01", status: "resellable", paidDate: "2026-12-10", receivedAmount: 110,
    refundDate: "2027-02-01", refundAmount: 100, platformAdjustment: 0,
    events: [{ id: "r", status: "return_customer", eventDate: "2027-01-01", createdAt: "2027-01-01T10:00:00Z" }],
  } as LifecycleOrder;
  const state = {
    workspace: { id: "w", state: "Karnataka", stateCode: "29", capital: 0, periodStart: "2026-12-01" },
    saleDocuments: [], orders: [order], payoutChecks: [], purchases: [], expenses: [],
  } as unknown as DemoState;
  assert.equal(canRecordUnbilledOrderRefund(order, []), true);
  assert.equal(computeCashPosition(state, "2027-01-31").refunds, 0);
  assert.equal(computeCashPosition(state, "2027-02-28").refunds, 100);
  assert.equal(buildOrderSalesReport(state, "2027-02", "2027-02", "2027-02-28").cashReceived, -100);
  const credit = { ...saleDoc({ id: "cn", type: "credit_note", documentDate: "2027-01-05", orderId: "o", lines: [line("P01", 1, 118)] }), platform: "Meesho", paymentStatus: "refunded", refundDate: "2027-03-01" };
  const withCredit = { ...state, saleDocuments: [credit] } as unknown as DemoState;
  assert.equal(canRecordUnbilledOrderRefund(order, withCredit.saleDocuments), false);
  assert.equal(computeCashPosition(withCredit, "2027-02-28").refunds, 0);
  assert.equal(computeCashPosition(withCredit, "2027-03-31").refunds, 118);
});

test("invoice recording validates references, linked quantities, dates and discounts", () => {
  const productRecord = product("P01");
  const order = {
    id: "o1", orderReference: "ABC", platform: "Meesho", productId: "P01", quantity: 2, orderDate: "2026-12-10",
  } as LifecycleOrder;
  const input = {
    productId: "P01", qty: 2, gross: 118, discount: 10, hsn: "761510", taxRate: 0.18, platform: "Meesho" as const,
    customerState: "West Bengal", placeOfSupplyCode: "19", taxType: "igst" as const,
    documentDate: "2026-12-17", documentNumber: "INV-1", orderId: " abc ", paymentStatus: "pending" as const,
  };
  const state = { products: [productRecord], orders: [order], saleDocuments: [] } as unknown as DemoState;
  assert.equal(validateNewSale(input, state), null);
  assert.match(validateNewSale({ ...input, qty: 1 }, state)!, /match/);
  assert.match(validateNewSale({ ...input, taxRate: 1.1 }, state)!, /GST/);
  assert.match(validateNewSale({ ...input, hsn: "" }, state)!, /HSN/);
  assert.match(validateNewSale({ ...input, discount: 300 }, state)!, /discount/);
  assert.match(validateNewSale({ ...input, documentDate: "2026-02-30" }, state)!, /date/);
  assert.match(validateNewSale({ ...input, documentDate: "2026-12-09" }, state)!, /order date/);
  assert.match(validateNewSale({ ...input, documentNumber: " " }, state)!, /invoice number/);
  const existing = { ...saleDoc({ id: "i1", documentNumber: "INV-1", orderId: "ABC", documentDate: "2026-12-17", lines: [] }), platform: "Meesho" as const };
  state.saleDocuments = [existing];
  assert.match(validateNewSale({ ...input, documentNumber: " inv-1 " }, state)!, /number/);
  assert.match(validateNewSale({ ...input, documentNumber: "INV-2" }, state)!, /already exists/);
  assert.equal(validateNewSale({ ...input, platform: "Offline", documentNumber: "INV-2" }, state), null);
  assert.equal(matchingOrder(state, "Meesho", " ABC ")?.id, "o1");
  assert.equal(matchingOrder(state, "Meesho", ""), undefined);
  assert.equal(isMarketplacePlatform("Meesho"), true);
  assert.equal(isMarketplacePlatform("Offline"), false);
});

test("credit notes require an original invoice, unique number and valid date", () => {
  const invoice = saleDoc({ id: "inv", documentDate: "2026-12-01", lines: [] }) as SaleDocument;
  assert.equal(validateCreditNote("CN-1", "2027-01-05", invoice, [invoice]), null);
  assert.match(validateCreditNote("CN-1", "2026-11-30", invoice, [invoice])!, /date/);
  assert.match(validateCreditNote(" INV ", "2027-01-05", invoice, [invoice])!, /number/);
  const credit = { ...invoice, id: "cn", type: "credit_note" as const, documentNumber: "CN-1", originalDocumentId: invoice.id };
  assert.match(validateCreditNote("CN-2", "2027-01-05", invoice, [invoice, credit])!, /already exists/);
  assert.match(validateCreditNote("CN-1", "2027-01-05", undefined, [] )!, /invoice/);
  assert.equal(initialCreditStockStatus(undefined), "pending");
  assert.equal(initialCreditStockStatus({ returnResellable: true } as LifecycleOrder), "not_applicable");
  assert.equal(initialCreditStockStatus({ returnResellable: false } as LifecycleOrder), "not_applicable");
});

test("marketplace invoice payment status follows the order payout", () => {
  const invoice = { ...saleDoc({ id: "i1", orderId: "abc", documentDate: "2026-12-17", lines: [] }), platform: "Meesho" as const } as SaleDocument;
  const order = { id: "o1", platform: "Meesho", orderReference: " ABC ", paidDate: "2026-12-20", receivedAmount: 95 } as LifecycleOrder;
  assert.equal(hasRecordedPayment(invoice, { orders: [] }), false);
  assert.equal(hasRecordedPayment(invoice, { orders: [{ ...order, receivedAmount: undefined }] }), false);
  assert.equal(hasRecordedPayment(invoice, { orders: [order] }), true);
  assert.equal(hasRecordedPayment({ ...invoice, platform: "Offline" }, { orders: [] }), true);
});

test("expense workflow validates inputs and separates expense and payment dates", () => {
  const input = { date: "2026-12-10", type: "Packaging", description: "", amount: 125.50,
    paymentMode: "Cash" as const, paymentStatus: "unpaid" as const };
  assert.equal(validateExpense(input), null);
  assert.match(validateExpense({ ...input, amount: NaN })!, /amount/);
  assert.match(validateExpense({ ...input, amount: -1 })!, /amount/);
  assert.match(validateExpense({ ...input, date: "2026-02-30" })!, /date/);
  assert.match(validateExpense({ ...input, paymentStatus: "paid", paymentDate: "invalid" })!, /payment date/);
  const unpaid = makeExpense(input, "expense-1");
  assert.equal(unpaid.includeInCashFlow, false);
  assert.equal(unpaid.description, "Packaging");
  const paid = markExpensePaid(unpaid, "2027-01-05", "UPI")!;
  assert.equal(paid.paymentDate, "2027-01-05");
  assert.equal(markExpensePaid(paid, "2027-01-06", "Cash"), null);
  assert.equal(markExpensePaid(unpaid, "2027-02-30", "Cash"), null);
  const settlement = makeExpense({ ...input, paymentStatus: "settlement" }, "expense-2");
  assert.equal(markExpensePaid(settlement, "2027-01-05", "Cash"), null);
  const state = {
    workspace: { id: "w", state: "Karnataka", stateCode: "29", capital: 500, periodStart: "2026-12-01" },
    role: "owner", products: [], suppliers: [], purchases: [], purchasePayments: [],
    saleDocuments: [], orders: [], expenses: [paid, settlement], inventoryAdjustments: [],
  } as unknown as DemoState;
  const december = computeCashPosition(state, "2026-12-31");
  assert.equal(december.expenses, 251);
  assert.equal(december.cashExpenses, 0);
  assert.equal(december.closingCash, 500);
  const january = computeCashPosition(state, "2027-01-31");
  assert.equal(january.cashExpenses, 125.5);
  assert.equal(january.closingCash, 374.5);
  const legacy = { id: "legacy", date: "2026-12-01", type: "Travel", description: "Travel",
    amount: 20, paymentMode: "Cash" as const, includeInCashFlow: true };
  assert.equal(computeCashPosition({ ...state, expenses: [legacy] }, "2026-12-31").cashExpenses, 20);
});

test("supplier prepayments affect cash on their payment date", () => {
  const purchase = { id: "purchase-1", date: "2027-01-03", invoiceNo: "P-1", supplierId: "s",
    paymentMode: "UPI" as const, legacyPaidAmount: 0,
    lines: [{ id: "l", productId: "P01", description: "P01", qty: 1, unitCost: 100, total: 100 }] };
  const state = {
    workspace: { id: "w", state: "Karnataka", stateCode: "29", capital: 500, periodStart: "2026-12-01" },
    role: "owner", products: [], suppliers: [], purchases: [purchase],
    purchasePayments: [{ id: "p", purchaseId: "purchase-1", amount: 40, paymentDate: "2026-12-30",
      method: "UPI", status: "posted" }],
    saleDocuments: [], orders: [], expenses: [], inventoryAdjustments: [],
  } as unknown as DemoState;
  assert.equal(computeCashPosition(state, "2026-12-29").cashPurchases, 0);
  assert.equal(computeCashPosition(state, "2026-12-31").cashPurchases, 40);
  assert.equal(computeCashPosition(state, "2027-01-31").closingCash, 460);
});

test("only temporary purchase references can be corrected", () => {
  assert.equal(isProvisionalPurchaseReference(" Nil "), true);
  assert.equal(isProvisionalPurchaseReference("INTERNAL-123E4567-E89B-12D3-A456-426614174000"), true);
  assert.equal(isProvisionalPurchaseReference("INV-123"), false);
  assert.equal(isProvisionalPurchaseReference("INTERNAL-ABC"), false);
});

import { ordersAwaitingInvoice } from "../src/lib/sale-invoices.ts";
import { getDueMarketplaceOrders } from "../src/lib/order-sales-report.ts";

test("invoice follow-up excludes linked invoices and cancelled orders", () => {
  const orders = [
    { id: "a", orderReference: " A ", platform: "Meesho", status: "paid" },
    { id: "b", orderReference: "B", platform: "Amazon", status: "delivered" },
    { id: "c", orderReference: "C", platform: "Meesho", status: "cancelled" },
    { id: "d", orderReference: "D", platform: "Flipkart", status: "ordered" },
  ] as LifecycleOrder[];
  const saleDocuments = [{ type: "invoice", status: "issued", platform: "Meesho", orderId: "a" }] as SaleDocument[];
  assert.deepEqual(ordersAwaitingInvoice({ orders, saleDocuments }).map(o => o.id), ["b"]);
});

test("payout candidates include each marketplace only after the expected date", () => {
  const orders = [
    { id: "a", platform: "Meesho", status: "shipped", shippedDate: "2026-12-01", events: [] },
    { id: "b", platform: "Amazon", status: "delivered", deliveredDate: "2026-12-08", events: [] },
    { id: "c", platform: "Flipkart", status: "shipped", shippedDate: "2026-12-15", events: [] },
    { id: "d", platform: "Offline", status: "delivered", deliveredDate: "2026-12-01", events: [] },
    { id: "e", platform: "Meesho", status: "delivered", deliveredDate: "2026-12-01", paidDate: "2026-12-10", events: [] },
  ] as unknown as LifecycleOrder[];
  const state = { orders, workspace: { settings: { assumed_delivery_days: 5, payment_days_after_delivery: 7 } } } as DemoState;
  assert.deepEqual(getDueMarketplaceOrders(state, "2026-12-17").map(o => o.id), ["a", "b"]);
});

import { buildCaWorkingPaper } from "../src/lib/ca-working-paper.ts";

test("CA review pack signs credit notes and keeps purchase GST separate", () => {
  const state = {
    workspace: { gstin: "19ABCDE1234F1Z5" },
    orders: [],
    suppliers: [{ id: "s1", name: "Supplier" }],
    saleDocuments: [
      { type: "invoice", status: "issued", documentDate: "2026-12-02", documentNumber: "INV",
        platform: "Meesho", orderId: "A", placeOfSupplyCode: "19", taxType: "cgst_sgst",
        lines: [{ description: "Item", hsn: "1234", qty: 1, taxRate: .18, taxable: 100, cgst: 9, sgst: 9, igst: 0, total: 118 }], charges: [] },
      { type: "credit_note", status: "issued", documentDate: "2026-12-03", documentNumber: "CN",
        originalDocumentNumber: "INV", platform: "Meesho", orderId: "A", placeOfSupplyCode: "19", taxType: "cgst_sgst",
        lines: [{ description: "Item", hsn: "1234", qty: 1, taxRate: .18, taxable: 100, cgst: 9, sgst: 9, igst: 0, total: 118 }], charges: [] },
    ],
    purchases: [{ id: "p", date: "2026-12-04", invoiceNo: "P1", supplierId: "s1",
      lines: [{ description: "Item", qty: 1, unitCost: 100, taxable: 100, gstRate: .18, gstAmount: 18, total: 118 }] }],
  } as unknown as DemoState;
  const pack = buildCaWorkingPaper(state, "2026-12-01", "2026-12-31");
  assert.equal(pack.documentCount, 2);
  assert.equal(pack.purchaseCount, 1);
  assert.equal(pack.rows[2][12], -100);
  assert.equal(pack.rows[3][16], 18);
  assert.equal(pack.rows[3][13], "");
  assert.deepEqual(pack.issues, []);
  assert.equal(buildCaWorkingPaper(state, "2027-01-01", "2027-01-31").documentCount, 0);
  assert.equal(toCsv([[-100]], { bom: false }), "-100");
});

import { parseGstr2b, reconcileGstr2b } from "../src/lib/gstr2b-reconciliation.ts";

test("GSTR-2B compares B2B invoices without deciding ITC", () => {
  const gstin = "19ABCDE1234F1Z5";
  const supplierGstin = "29ABCDE1234F1Z5";
  const raw = { gstin, fp: "122026", data: { docdata: {
    b2b: [{ ctin: supplierGstin, trdnm: "Supplier", inv: [
      { inum: "INV-1", dt: "03-12-2026", itcavl: "Y", rev: "N",
        items: [{ txval: 100, iamt: 18, camt: 0, samt: 0, csamt: 0 }] },
      { inum: "INV-2", dt: "04-12-2026", itcavl: "N", rev: "N",
        items: [{ txval: 200, iamt: 36, camt: 0, samt: 0, csamt: 0 }] },
    ] }], cdnr: [{ ctin: supplierGstin }],
  } } };
  const statement = parseGstr2b(raw, gstin);
  assert.equal(statement.month, "2026-12");
  assert.deepEqual(statement.unsupported, ["cdnr"]);
  assert.throws(() => parseGstr2b(raw, supplierGstin), /GSTIN/);
  const state = {
    suppliers: [{ id: "s", name: "Supplier" }],
    purchases: [
      { id: "p1", supplierId: "s", invoiceNo: "INV-1", date: "2026-12-03", lines: [{ qty: 1, unitCost: 100, taxable: 100, gstAmount: 18 }] },
      { id: "p2", supplierId: "s", invoiceNo: "INV-2", date: "2026-12-04", lines: [{ qty: 1, unitCost: 200, taxable: 200, gstAmount: 36 }] },
      { id: "p3", supplierId: "s", invoiceNo: "INV-3", date: "2026-12-05", lines: [{ qty: 1, unitCost: 10, gstAmount: 0 }] },
    ],
  } as unknown as DemoState;
  assert.deepEqual(reconcileGstr2b(statement, state, { [supplierGstin]: "s" }).map(r => r.status),
    ["amount match", "review", "books only"]);
  assert.equal(reconcileGstr2b(statement, state, {})[0].status, "unmapped supplier");
  const changed = { ...state, purchases: state.purchases.map(p => p.id === "p1" ? { ...p, date: "2026-12-02" } : p) };
  assert.equal(reconcileGstr2b(statement, changed, { [supplierGstin]: "s" })[0].status, "difference");
});

test("GSTR-2B duplicate and incomplete records stay in review", () => {
  const gstin = "19ABCDE1234F1Z5";
  const supplier = "29ABCDE1234F1Z5";
  const statement = parseGstr2b({ gstin, fp: "012027", docdata: { b2b: [
    { ctin: supplier, inv: [
      { inum: "A", dt: "01-01-2027", itcavl: "Y", rev: "N", items: [{ txval: 100 }] },
      { inum: "B", dt: "02-01-2027", itcavl: "Y", rev: "N", items: [{ txval: 100, iamt: 18, camt: 0, samt: 0, csamt: 0 }] },
      { inum: "B", dt: "02-01-2027", itcavl: "Y", rev: "N", items: [{ txval: 100, iamt: 18, camt: 0, samt: 0, csamt: 0 }] },
    ] },
  ] } }, gstin);
  const state = { suppliers: [{ id: "s", name: "Supplier" }], purchases: [
    { id: "a", supplierId: "s", invoiceNo: "A", date: "2027-01-01", lines: [{ qty: 1, unitCost: 100, gstAmount: 18 }] },
    { id: "b", supplierId: "s", invoiceNo: "B", date: "2027-01-02", lines: [{ qty: 1, unitCost: 100, gstAmount: 18 }] },
  ] } as unknown as DemoState;
  assert.deepEqual(reconcileGstr2b(statement, state, { [supplier]: "s" }).map(r => r.status),
    ["review", "duplicate", "duplicate"]);
  assert.throws(() => parseGstr2b({ gstin, fp: "132027", docdata: { b2b: [] } }, gstin), /period/);
});

import { buildGstr1B2csDraft } from "../src/lib/gstr1-b2cs-draft.ts";

test("GSTR-1 B2CS draft groups recorded tax and blocks unsupported documents", () => {
  const line = { description: "Item", hsn: "850940", qty: 1, gross: 118, discount: 0,
    taxable: 100, taxRate: .18, cgst: 9, sgst: 9, igst: 0, total: 118 };
  const doc = { type: "invoice", status: "issued", documentNumber: "I1", documentDate: "2026-12-02",
    platform: "Offline", placeOfSupplyCode: "19", taxType: "cgst_sgst", lines: [line], charges: [] };
  const state = { workspace: { gstin: "19ABCDE1234F1Z5", stateCode: "19" }, orders: [], saleDocuments: [
    doc, { ...doc, documentNumber: "I2" },
  ] } as unknown as DemoState;
  assert.equal(buildGstr1B2csDraft(state, "2026-12", false, { "850940": "NOS" }).draft, null);
  assert.equal(buildGstr1B2csDraft(state, "2026-12", true, {}).draft, null);
  const result = buildGstr1B2csDraft(state, "2026-12", true, { "850940": "NOS" });
  assert.deepEqual(result.issues, []);
  assert.equal(result.draft?.b2cs[0].txval, 200);
  assert.equal(result.draft?.hsn.hsn_b2c[0].qty, 2);
  const marketplace = { ...state, saleDocuments: [{ ...state.saleDocuments[0], platform: "Meesho" as const }] };
  assert.equal(buildGstr1B2csDraft(marketplace, "2026-12", true, { "850940": "NOS" }).draft, null);
});

import { buildMarketplaceGstReview } from "../src/lib/gstr1-marketplace-review.ts";

test("Marketplace review separates unresolved records and nets linked credit notes", () => {
  const line = { description: "Item", hsn: "850940", qty: 1, gross: 118, discount: 0,
    taxable: 100, taxRate: .18, cgst: 9, sgst: 9, igst: 0, total: 118 };
  const doc = { type: "invoice", status: "issued", documentDate: "2026-12-02",
    platform: "Meesho", lines: [line], charges: [] };
  const state = { orders: [], saleDocuments: [
    { ...doc, id: "i", documentNumber: "I1" },
    { ...doc, id: "c", documentNumber: "C1", type: "credit_note", originalDocumentNumber: "I1" },
    { ...doc, id: "u", documentNumber: "I2" },
    { ...doc, id: "old", documentNumber: "I3", documentDate: "2026-11-02" },
  ] } as unknown as DemoState;
  const decision = { treatment: "section52" as const, gstin: "29ABCDE1234F1Z5", reason: "" };
  const result = buildMarketplaceGstReview(state, "2026-12", { i: decision, c: decision });
  assert.equal(result.rows.length, 3);
  assert.equal(result.summary.length, 1);
  assert.equal(result.summary[0].taxable, 0);
  assert.equal(result.summary[0].cgst, 0);
  assert.equal(result.issues.length, 1);
  assert.equal(buildMarketplaceGstReview(state, "2026-12", { i: { ...decision, gstin: "" } }).summary.length, 0);
  assert.equal(buildMarketplaceGstReview(state, "2026-12", { i: { treatment: "outside", gstin: "", reason: "" } }).issues.length, 3);
  assert.equal(buildMarketplaceGstReview(state, "invalid", {}).rows.length, 0);
});

import { buildGstr1DocumentSeries } from "../src/lib/gstr1-document-series.ts";

test("Table 13 requires verified cancellations and separates credit notes", () => {
  const state = { saleDocuments: [
    { type: "invoice", status: "issued", documentNumber: "INV001", documentDate: "2026-12-01" },
    { type: "invoice", status: "cancelled", documentNumber: "INV002", documentDate: "2026-12-02" },
    { type: "invoice", status: "issued", documentNumber: "INV004", documentDate: "2026-12-03" },
    { type: "credit_note", status: "issued", documentNumber: "CN001", documentDate: "2026-12-04" },
    { type: "invoice", status: "draft", documentNumber: "INV005", documentDate: "2026-12-05" },
  ] } as unknown as DemoState;
  const initial = buildGstr1DocumentSeries(state, "2026-12", {});
  assert.equal(initial.ready, false);
  assert.equal(initial.rows[0].total, 4);
  assert.equal(initial.rows[0].gaps, 1);
  const answers = Object.fromEntries(initial.rows.map(r => [r.key, {
    cancelled: r.type === "invoice" ? "2" : "0", confirmed: true,
  }]));
  assert.equal(buildGstr1DocumentSeries(state, "2026-12", answers).ready, true);
  answers[initial.rows[0].key].cancelled = "1";
  assert.equal(buildGstr1DocumentSeries(state, "2026-12", answers).ready, false);
  const overlap = { ...state, saleDocuments: [...state.saleDocuments,
    { ...state.saleDocuments[0], documentNumber: "INV003", documentDate: "2027-01-01" }] };
  answers[initial.rows[0].key].cancelled = "2";
  assert.equal(buildGstr1DocumentSeries(overlap, "2026-12", answers).ready, false);
});

import { toggleVisibleOrders } from "../src/lib/sales-filters.ts";

test("Order search accepts multiple IDs and selection preserves hidden orders", () => {
  const orders = [
    { id: "a", orderReference: "ABC123", status: "ordered" },
    { id: "b", orderReference: "XYZ456", status: "shipped" },
    { id: "c", orderReference: "OTHER", status: "ordered" },
  ] as unknown as LifecycleOrder[];
  assert.deepEqual(filterMarketplaceOrders(orders, "abc123, XYZ456\n", "all").map(o => o.id), ["a", "b"]);
  assert.deepEqual(filterMarketplaceOrders(orders, "abc123 XYZ456", "ordered").map(o => o.id), ["a"]);
  assert.deepEqual(toggleVisibleOrders(["c"], ["a", "b"]), ["c", "a", "b"]);
  assert.deepEqual(toggleVisibleOrders(["c", "a", "b"], ["a", "b"]), ["c"]);
  assert.deepEqual(toggleVisibleOrders(["c", "a"], ["a", "b"]), ["c", "a", "b"]);
});

import { orderRegisterDetails, summarizeOrderSelection } from "../src/lib/order-register-details.ts";

test("Order detail summaries distinguish unpaid values and missing payout amounts", () => {
  const base = { productId: "p", platform: "Meesho", orderDate: "2026-12-01", quantity: 2,
    grossUnitPrice: 118, discount: 0, events: [], platformAdjustment: 0 };
  const orders = [
    { ...base, id: "a", orderReference: "A", status: "paid", paidDate: "2026-12-03", receivedAmount: 200 },
    { ...base, id: "b", orderReference: "B", status: "delivered" },
    { ...base, id: "c", orderReference: "C", status: "cancelled" },
    { ...base, id: "d", orderReference: "D", status: "paid", paidDate: "2026-12-03" },
  ] as unknown as LifecycleOrder[];
  const state = { orders, saleDocuments: [], purchases: [], inventoryAdjustments: [],
    products: [{ id: "p", gstRate: .18, purchasePrice: 50 }] } as unknown as DemoState;
  assert.deepEqual(summarizeOrderSelection(state, orders), { value: 944, received: 200, unpaidValue: 236, missingPayout: 1 });
  const detail = orderRegisterDetails(state, orders[0]);
  assert.equal(detail.taxable, 200);
  assert.equal(detail.tax, 36);
  assert.equal(detail.cost, 100);
  assert.equal(detail.margin, 100);
  assert.equal(orderRegisterDetails(state, orders[2]).margin, null);
  const missing = { ...state, products: [] };
  assert.equal(orderRegisterDetails(missing, orders[0]).margin, null);
});
