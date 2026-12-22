import { documentTotals, round2 } from "./accounting.ts";
import { isMarketplacePlatform, ordersAwaitingInvoice } from "./sale-invoices.ts";
import type { DemoState } from "./types";

export type EcoTreatment = "unreviewed" | "section52" | "section9_5" | "outside";
export type EcoDecision = { treatment: EcoTreatment; gstin: string; reason: string };
export type EcoDecisions = Record<string, EcoDecision>;
export const emptyEcoDecision: EcoDecision = { treatment: "unreviewed", gstin: "", reason: "" };

export function buildMarketplaceGstReview(state: DemoState, month: string, decisions: EcoDecisions) {
  const issues: string[] = [];
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return { rows: [], summary: [], issues: ["Choose a valid month."] };
  const docs = state.saleDocuments.filter(d => d.status === "issued" && d.documentDate.startsWith(month) && isMarketplacePlatform(d.platform));
  const summary = new Map<string, {
    gstin: string; treatment: "section52" | "section9_5"; taxable: number; cgst: number; sgst: number; igst: number; documents: number;
  }>();
  const rows = docs.map(doc => {
    const decision = decisions[doc.id] ?? emptyEcoDecision;
    const gstin = decision.gstin.trim().toUpperCase();
    const sign = doc.type === "credit_note" ? -1 : 1;
    const total = documentTotals(doc);
    const validGstin = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(gstin);
    let problem = "";
    if (decision.treatment === "unreviewed") problem = "Choose a CA-reviewed treatment.";
    else if (decision.treatment === "outside" && !decision.reason.trim()) problem = "Enter the reason this is outside Table 14.";
    else if (decision.treatment !== "outside" && !validGstin) problem = "Enter the verified ECO GSTIN.";
    else if (doc.type === "credit_note" && !doc.originalDocumentId && !doc.originalDocumentNumber) problem = "Link the original invoice.";
    if (problem) issues.push(`${doc.documentNumber}: ${problem}`);
    const row = {
      id: doc.id, date: doc.documentDate, number: doc.documentNumber, original: doc.originalDocumentNumber ?? "",
      platform: doc.platform, type: doc.type, treatment: decision.treatment, gstin,
      reason: decision.reason, taxable: sign * total.taxable, cgst: sign * total.cgst,
      sgst: sign * total.sgst, igst: sign * total.igst, problem,
    };
    if (!problem && (decision.treatment === "section52" || decision.treatment === "section9_5")) {
      const key = gstin + ":" + decision.treatment;
      const group = summary.get(key) ?? { gstin, treatment: decision.treatment, taxable: 0, cgst: 0, sgst: 0, igst: 0, documents: 0 };
      group.taxable = round2(group.taxable + row.taxable);
      group.cgst = round2(group.cgst + row.cgst);
      group.sgst = round2(group.sgst + row.sgst);
      group.igst = round2(group.igst + row.igst);
      group.documents += 1;
      summary.set(key, group);
    }
    return row;
  });
  for (const order of ordersAwaitingInvoice(state).filter(o => isMarketplacePlatform(o.platform) && o.orderDate.startsWith(month))) {
    issues.push(`${order.orderReference}: marketplace order has no issued invoice.`);
  }
  return { rows, summary: [...summary.values()], issues };
}
