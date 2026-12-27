import test from "node:test";
import assert from "node:assert/strict";
import { businessReadiness } from "../src/lib/business-readiness.ts";
import type { DemoState } from "../src/lib/types";

function fixture(overrides: Partial<DemoState> = {}): DemoState {
  return {
    workspace: { id: "w", stateCode: "19", capital: 1000, settings: {} },
    saleDocuments: [], purchases: [], suppliers: [], purchasePayments: [],
    orders: [], expenses: [], payoutChecks: [], importRows: [],
    ...overrides,
  } as unknown as DemoState;
}

test("period exceptions exclude unrelated records and retain undated imports", () => {
  const state = fixture({ importRows: [
    { status: "needs_review", documentDate: "2026-11-01" },
    { status: "needs_review", orderDate: "2026-10-12" },
    { status: "needs_review" },
  ] as DemoState["importRows"] });
  const issues = businessReadiness(state, "2026-10-01", "2026-10-31");
  assert.equal(issues.find(i => i.key === "imports")?.detail, "1 staged row(s) in this period need review.");
  assert.ok(issues.some(i => i.key === "undated-imports"));
  assert.ok(!issues.some(i => i.key === "cash"));
});

test("negative cumulative cash is flagged without changing records", () => {
  const state = fixture({ expenses: [
    { id: "e", date: "2026-10-10", amount: 1200, includeInCashFlow: true, paymentStatus: "paid" },
  ] as DemoState["expenses"] });
  const before = structuredClone(state);
  assert.ok(businessReadiness(state, "2026-10-01", "2026-10-31").some(i => i.key === "cash" && i.priority === "high"));
  assert.deepEqual(state, before);
});

test("purchase and payout exceptions follow the selected period", () => {
  const state = fixture({
    purchases: [{ id: "p", date: "2026-10-10", invoiceNo: "", supplierId: "s", lines: [{ gstAmount: undefined }] }] as unknown as DemoState["purchases"],
    payoutChecks: [{ periodStart: "2026-11-01", periodEnd: "2026-11-07", difference: 20 }] as DemoState["payoutChecks"],
  });
  const october = businessReadiness(state, "2026-10-01", "2026-10-31");
  assert.ok(october.some(i => i.key === "purchase:p"));
  assert.ok(october.some(i => i.key === "purchase-gst:p"));
  assert.ok(!october.some(i => i.key === "payouts"));
});
