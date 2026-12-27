import test from "node:test";
import assert from "node:assert/strict";
import { validateBuyer, buildBuyerReview } from "../src/lib/buyer-classification.ts";
import { buildGstr1B2csDraft } from "../src/lib/gstr1-b2cs-draft.ts";
import type { DemoState } from "../src/lib/types";

test("buyer classification requires a formatted GSTIN for B2B", () => {
  assert.equal(validateBuyer("b2b", "19BIAPH5033D1ZQ"), null);
  assert.ok(validateBuyer("b2b", ""));
  assert.ok(validateBuyer("b2c", "19BIAPH5033D1ZQ"));
  assert.equal(validateBuyer("unknown"), null);
});

test("buyer review keeps credit notes signed and flags legacy records", () => {
  const line = { description: "Item", hsn: "850940", qty: 1, taxRate: 0.18, gross: 118, discount: 0, taxable: 100, cgst: 9, sgst: 9, igst: 0, total: 118 };
  const base = { status: "issued", documentDate: "2026-10-10", lines: [line], charges: [], placeOfSupplyCode: "19" };
  const state = { saleDocuments: [
    { ...base, documentNumber: "A", type: "invoice", buyerType: "b2b", buyerGstin: "19BIAPH5033D1ZQ" },
    { ...base, documentNumber: "C", type: "credit_note", buyerType: "b2b", buyerGstin: "19BIAPH5033D1ZQ" },
    { ...base, documentNumber: "L", type: "invoice" },
  ] } as unknown as DemoState;
  const review = buildBuyerReview(state, "2026-10-01", "2026-10-31");
  assert.equal(review.b2b, 2);
  assert.equal(review.unclassified, 1);
  assert.equal(review.rows[2][7], -100);
  assert.equal(review.rows[2][11], -118);
  assert.equal(review.lineRows[2][8], "850940");
  assert.equal(review.lineRows[2][10], 18);
  assert.equal(review.lineRows[2][15], -118);
});

test("B2CS draft cannot include recorded B2B invoices", () => {
  const state = { workspace: { gstin: "19BIAPH5033D1ZQ", stateCode: "19" }, orders: [],
    saleDocuments: [{ id: "a", documentNumber: "A", documentDate: "2026-10-10", status: "issued",
      type: "invoice", buyerType: "b2b", platform: "Offline", lines: [], charges: [] }] } as unknown as DemoState;
  const result = buildGstr1B2csDraft(state, "2026-10", true, {});
  assert.equal(result.draft, null);
  assert.ok(result.issues.some(issue => issue.includes("another GSTR-1 section")));
});
