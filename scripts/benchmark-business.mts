import { performance } from "node:perf_hooks";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

const root = process.env.CRESCO_PROJECT ?? process.cwd();
const { computeDashboard, splitInclusive } = await import(pathToFileURL(process.env.CRESCO_ACCOUNTING ?? root + "/src/lib/accounting.ts").href);
const sizes = process.argv.slice(2).map(Number);
for (const n of sizes.length ? sizes : [1000, 10000, 50000]) {
  const product = { id: "p", sku: "P", name: "Synthetic", category: "Other", hsn: "850940", gstRate: .18,
    purchasePrice: 50, sellingPrice: 118, minStock: 0, status: "active", listings: [] };
  const split = splitInclusive(118, 0, .18, "cgst_sgst");
  const saleDocuments = Array.from({ length: n }, (_, i) => ({
    id: "d" + i, type: "invoice", documentNumber: "INV" + i, documentDate: "2026-10-10",
    orderId: "O" + i, orderDate: "2026-10-10", platform: "Meesho", customerState: "West Bengal",
    placeOfSupplyCode: "19", taxType: "cgst_sgst", status: "issued", paymentStatus: "paid",
    settlementStatus: "settled", stockReturnStatus: "not_applicable", charges: [],
    lines: [{ id: "l" + i, productId: "p", description: "Synthetic", hsn: "850940",
      qty: 1, gross: 118, discount: 0, taxRate: .18, ...split }],
  }));
  const orders = Array.from({ length: n }, (_, i) => ({
    id: "o" + i, orderReference: "O" + i, platform: "Meesho", productId: "p", quantity: 1,
    grossUnitPrice: 118, discount: 0, orderDate: "2026-10-10", customerState: "West Bengal",
    placeOfSupplyCode: "19", status: "paid", paidDate: "2026-10-11", receivedAmount: 118,
    platformAdjustment: 0, events: [],
  }));
  const state = { workspace: { capital: 0, stateCode: "19", periodStart: "2026-10-01", settings: {} },
    role: "owner", products: [product], suppliers: [], purchases: [], purchasePayments: [],
    inventoryAdjustments: [{ id: "stock", productId: "p", date: "2026-10-01", quantityDelta: n, unitCost: 50 }],
    saleDocuments, orders, payoutChecks: [], expenses: [], importRows: [], audit: [] };
  const start = performance.now();
  const result = computeDashboard(state, "2026-10-01", "2026-10-31");
  const ms = Math.round(performance.now() - start);
  assert.equal(result.netSales, n * 118);
  assert.equal(result.netTax, n * 18);
  assert.equal(result.closingCash, n * 118);
  console.log(JSON.stringify({ documents: n, orders: n, ms, heapMB: Math.round(process.memoryUsage().heapUsed / 1048576), totals: "pass" }));
}
