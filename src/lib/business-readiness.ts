import { computeCashPosition, documentTotals, round2 } from "./accounting.ts";
import type { DemoState } from "./types";

export type BusinessException = {
  key: string;
  title: string;
  detail: string;
  href: string;
  priority: "high" | "review";
};

export function businessReadiness(state: DemoState, from: string, to: string): BusinessException[] {
  const issues: BusinessException[] = [];
  const inPeriod = (date?: string) => Boolean(date && date >= from && date <= to);
  const add = (key: string, title: string, detail: string, href: string, priority: BusinessException["priority"] = "review") =>
    issues.push({ key, title, detail, href, priority });
  const documents = state.saleDocuments.filter(d => d.status === "issued" && inPeriod(d.documentDate));
  const cash = computeCashPosition(state, to);
  if (cash.closingCash < 0) {
    add("cash", "Negative estimated closing cash",
      "Reconcile opening cash, receipts, supplier payments, expenses and refunds against bank records through the period end.", "/expenses", "high");
  }
  if (cash.incompletePayoutChecks || cash.missingMarketplaceReceipts) {
    add("receipts", "Incomplete marketplace receipts",
      "Compare payout checks and recorded receipts with the original settlement statements through the period end.", "/expenses");
  }
  const ids = new Set(state.saleDocuments.filter(d => d.status === "issued" && d.type === "invoice").map(d => d.id));
  for (const doc of documents) {
    const totals = documentTotals(doc);
    const ref = doc.documentNumber || doc.id;
    if (![totals.total, totals.taxable, totals.tax, totals.gross, totals.discount].every(Number.isFinite) ||
      Math.abs(round2(totals.taxable + totals.tax - totals.total)) > 0.01 ||
      Math.abs(round2(totals.gross - totals.discount - totals.total)) > 0.01) {
      add("amount:" + doc.id, "Document amounts need review", `Check the recorded totals for ${ref} against the issued document.`, "/sales", "high");
    }
    if (doc.type === "credit_note") {
      if ((!doc.originalDocumentId && !doc.originalDocumentNumber) ||
        (doc.originalDocumentId && !ids.has(doc.originalDocumentId))) {
        add("original:" + doc.id, "Credit note needs original invoice review", `Verify the original invoice reference for ${ref}.`, "/sales", "high");
      }
      if (doc.stockReturnStatus === "pending") {
        add("return:" + doc.id, "Physical return pending", `Confirm receipt for ${ref} before changing sellable stock.`, "/products");
      }
    }
    if (doc.taxType !== "exempt" && (!doc.placeOfSupplyCode.trim() ||
      doc.taxType !== (doc.placeOfSupplyCode.trim().padStart(2, "0") === state.workspace.stateCode.trim().padStart(2, "0") ? "cgst_sgst" : "igst"))) {
      add("pos:" + doc.id, "Place of supply or tax split needs review", `Check ${ref} with your CA. Preserve issued values.`, "/sales", "high");
    }
    if ([...doc.lines, ...doc.charges].some(line => !line.hsn.trim())) {
      add("hsn:" + doc.id, "Missing HSN", `Check the issued lines for ${ref} with your CA.`, "/sales");
    }
  }
  for (const purchase of state.purchases.filter(p => inPeriod(p.date))) {
    const ref = purchase.invoiceNo || purchase.id;
    if (!purchase.invoiceNo.trim() || purchase.invoiceNo.trim().toLowerCase() === "nil" ||
      !state.suppliers.some(s => s.id === purchase.supplierId && s.name.trim())) {
      add("purchase:" + purchase.id, "Purchase reference missing", `Verify the supplier and original bill for ${ref}.`, "/purchases", "high");
    }
    if (purchase.lines.some(line => line.gstAmount == null)) {
      add("purchase-gst:" + purchase.id, "Purchase GST not recorded", `Review the original bill for ${ref} and reconcile with GSTR-2B before any ITC decision.`, "/purchases");
    }
  }
  const unmapped = state.importRows.filter(row => row.status === "needs_review" && inPeriod(row.documentDate ?? row.orderDate)).length;
  if (unmapped) add("imports", "Import rows need review", `${unmapped} staged row(s) in this period need review.`, "/imports");
  const undated = state.importRows.filter(row => row.status === "needs_review" && !row.documentDate && !row.orderDate).length;
  if (undated) add("undated-imports", "Undated import rows need review", `${undated} staged row(s) cannot be assigned to a period.`, "/imports");
  const differences = state.payoutChecks.filter(check => check.periodStart <= to && check.periodEnd >= from && Math.abs(check.difference) > 0.01).length;
  if (differences) add("payouts", "Settlement differences recorded", `${differences} overlapping payout check(s) have a difference. Compare with source statements.`, "/imports#meesho-performance");
  return issues;
}
