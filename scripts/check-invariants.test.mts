import { test } from "node:test";
import assert from "node:assert/strict";
import {
  splitInclusive,
  monthBounds,
  isDateInPeriod,
  documentTotals,
  getStockForProduct,
  getAverageRecordedUnitCost,
  isValidIsoDate,
  buildGstSummary,
  purchaseTotal,
  purchaseTaxable,
  purchaseGst,
  purchasePaid,
  purchaseOutstanding,
  purchaseBillStatus,
  purchasePaymentFits,
} from "../src/lib/accounting.ts";
import { toCsv } from "../src/lib/csv.ts";
import { classifyImportRows, parseMeeshoFile } from "../src/lib/meesho-import.ts";
import * as XLSX from "xlsx";
import { returnInspectionMovement, todayLocalDate } from "../src/lib/returns.ts";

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
  };
  assert.equal(getStockForProduct(base, "P01"), 10 - 3 + 1);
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
test("lifecycle assumed delivery and payout dates use configured day offsets", () => {
  assert.equal(assumedDeliveryDate("2026-12-03", 5), "2026-12-08");
  assert.equal(expectedPayoutDate("2026-12-08", 7), "2026-12-15");
  assert.equal(expectedPayoutDate("2026-12-10", 7), "2026-12-17");
});
test("payout check preserves the observed difference", () => {
  assert.equal(payoutDifference(4650, 4813.9), -163.9);
});
