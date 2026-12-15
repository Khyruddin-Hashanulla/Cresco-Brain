import { test } from "node:test";
import assert from "node:assert/strict";
import {
  splitInclusive,
  monthBounds,
  isDateInPeriod,
  documentTotals,
  getStockForProduct,
  buildGstSummary,
  purchaseTotal,
  purchaseTaxable,
  purchaseGst,
  purchasePaid,
  purchaseOutstanding,
} from "../src/lib/accounting.ts";
import { toCsv } from "../src/lib/csv.ts";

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

test("inclusive extraction never adds tax on top", () => {
  const split = splitInclusive(499, 0, 0.18, "igst");
  assert.equal(split.taxable, 422.88);
  assert.equal(split.tax, 76.12);
  assert.equal(split.total, 499);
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
    workspace: { id: "w", state: "Karnataka", stateCode: "29", capital: 0, periodStart: "2026-10-01" },
    role: "owner",
    products: [product("P01")],
    suppliers: [],
    purchases: [],
    expenses: [],
    importRows: [],
    audit: [],
    saleDocuments: [
      saleDoc({ id: "inv1", documentDate: "2026-10-10", lines: [line("P01", 1, 499)] }),
      saleDoc({
        id: "cn1",
        type: "credit_note",
        documentDate: "2026-11-02",
        stockReturnStatus: "pending",
        lines: [line("P01", 1, 499)],
      }),
    ],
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
    workspace: { id: "w", state: "Karnataka", stateCode: "29", capital: 0, periodStart: "2026-10-01" },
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
        lines: [{ id: "pl1", productId: "P01", description: "P01", qty: 10, unitCost: 100, total: 1000 }],
      },
    ],
    saleDocuments: [
      saleDoc({ id: "issued", documentDate: "2026-10-02", lines: [line("P01", 3, 499)] }),
      saleDoc({ id: "draft", documentDate: "2026-10-03", status: "draft", lines: [line("P01", 2, 499)] }),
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
        stockReturnStatus: "pending",
        lines: [line("P01", 1, 499)],
      }),
    ],
  };
  assert.equal(getStockForProduct(base, "P01"), 10 - 3 + 1);
});

test("purchase totals separate taxable and input GST, and track part payments", () => {
  const purchase = {
    id: "pur-gst",
    date: "2026-10-10",
    invoiceNo: "INV-1",
    supplierId: "s",
    paymentMode: "UPI",
    paymentStatus: "partial",
    paymentAmount: 500,
    lines: [
      { id: "l1", productId: "P01", description: "P01", qty: 2, unitCost: 100, taxable: 200, gstRate: 0.18, gstAmount: 36, total: 236 },
      { id: "l2", productId: "P02", description: "P02", qty: 1, unitCost: 300, taxable: 300, gstRate: 0.05, gstAmount: 15, total: 315 },
    ],
  };
  assert.equal(purchaseTaxable(purchase), 500);
  assert.equal(purchaseGst(purchase), 51);
  assert.equal(purchaseTotal(purchase), 551);
  assert.equal(purchasePaid(purchase), 500);
  assert.equal(purchaseOutstanding(purchase), 51);
  assert.equal(purchasePaid({ ...purchase, paymentStatus: "paid" }), 551);
  assert.equal(purchaseOutstanding({ ...purchase, paymentStatus: "pending" }), 551);
});

test("legacy purchase lines without GST keep their total as taxable", () => {
  const purchase = {
    id: "pur-legacy",
    date: "2026-10-10",
    invoiceNo: "Nil",
    supplierId: "s",
    paymentMode: "Cash",
    paymentStatus: "paid",
    lines: [{ id: "l1", productId: "P01", description: "P01", qty: 2, unitCost: 100, total: 200 }],
  };
  assert.equal(purchaseTaxable(purchase), 200);
  assert.equal(purchaseGst(purchase), 0);
  assert.equal(purchaseTotal(purchase), 200);
  assert.equal(purchaseOutstanding(purchase), 0);
});

test("documentTotals sums lines plus charges", () => {
  const doc = saleDoc({ id: "d", documentDate: "2026-10-10", lines: [line("P01", 2, 499)] });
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
