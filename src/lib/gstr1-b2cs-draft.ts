import { documentTotals, round2 } from "./accounting.ts";
import { isMarketplacePlatform, ordersAwaitingInvoice } from "./sale-invoices.ts";
import { INDIA_STATES } from "./sale-workflow.ts";
import type { DemoState } from "./types";

export function buildGstr1B2csDraft(state: DemoState, month: string, confirmed: boolean, units: Record<string, string>) {
  const issues: string[] = [];
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) issues.push("Choose a valid month.");
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(state.workspace.gstin ?? "")) {
    issues.push("A valid workspace GSTIN is required.");
  }
  if (!confirmed) issues.push("Confirm that all documents are domestic B2C small supplies outside e-commerce reporting.");
  const docs = state.saleDocuments.filter(d => d.documentDate.startsWith(month) && d.status !== "cancelled");
  if (!docs.length) issues.push("No sales documents are recorded for this month. Nil filing is not generated.");
  const b2cs = new Map<string, { sply_ty: string; pos: string; typ: string; rt: number; txval: number; iamt: number; camt: number; samt: number; csamt: number }>();
  const hsn = new Map<string, { hsn_sc: string; desc: string; uqc: string; qty: number; rt: number; txval: number; iamt: number; camt: number; samt: number; csamt: number }>();
  for (const doc of docs) {
    const label = doc.documentNumber;
    const totals = documentTotals(doc);
    if (doc.buyerType === "b2b" || doc.buyerGstin || doc.status !== "issued" || doc.type !== "invoice" || isMarketplacePlatform(doc.platform) ||
      doc.taxType === "exempt" || doc.charges.length || !doc.lines.length) {
      issues.push(`${label}: requires another GSTR-1 section or manual review.`);
      continue;
    }
    const pos = doc.placeOfSupplyCode.trim();
    const intra = pos === state.workspace.stateCode.trim().padStart(2, "0");
    if (!INDIA_STATES.some(([code]) => code === pos) || (intra ? doc.taxType !== "cgst_sgst" : doc.taxType !== "igst") ||
      (!intra && totals.total > 100000)) {
      issues.push(`${label}: place of supply, tax split or invoice value requires another section or review.`);
      continue;
    }
    for (const line of doc.lines) {
      const code = line.hsn.trim();
      const uqc = (units[code] ?? "").trim().toUpperCase();
      if (!/^\d{4,8}$/.test(code) || !/^[A-Z]{3}$/.test(uqc)) {
        issues.push(`${label}: enter the HSN and its three-letter UQC for review.`);
        continue;
      }
      if (![line.qty, line.taxable, line.cgst, line.sgst, line.igst, line.total, line.taxRate].every(Number.isFinite) ||
        !Number.isFinite(line.taxRate) || line.taxRate < 0 || line.taxRate > 1 ||
        line.qty <= 0 || line.taxable < 0 || line.cgst < 0 || line.sgst < 0 || line.igst < 0 ||
        (intra ? line.igst !== 0 : line.cgst !== 0 || line.sgst !== 0) ||
        Math.abs(round2(line.cgst + line.sgst + line.igst - round2(line.taxable * line.taxRate))) > 0.02 ||
        Math.abs(round2(line.taxable + line.cgst + line.sgst + line.igst - line.total)) > 0.01) {
        issues.push(`${label}: recorded line amounts need review.`);
        continue;
      }
      const rt = round2(line.taxRate * 100);
      const key = [intra, pos, rt].join("|");
      const group = b2cs.get(key) ?? { sply_ty: intra ? "INTRA" : "INTER", pos, typ: "OE", rt, txval: 0, iamt: 0, camt: 0, samt: 0, csamt: 0 };
      group.txval = round2(group.txval + line.taxable);
      group.iamt = round2(group.iamt + line.igst);
      group.camt = round2(group.camt + line.cgst);
      group.samt = round2(group.samt + line.sgst);
      b2cs.set(key, group);
      const hkey = [code, uqc, rt].join("|");
      const item = hsn.get(hkey) ?? { hsn_sc: code, desc: line.description, uqc, qty: 0, rt, txval: 0, iamt: 0, camt: 0, samt: 0, csamt: 0 };
      item.qty = round2(item.qty + line.qty);
      item.txval = round2(item.txval + line.taxable);
      item.iamt = round2(item.iamt + line.igst);
      item.camt = round2(item.camt + line.cgst);
      item.samt = round2(item.samt + line.sgst);
      hsn.set(hkey, item);
    }
  }
  for (const order of ordersAwaitingInvoice(state).filter(o => o.orderDate.startsWith(month))) {
    issues.push(`${order.orderReference}: no linked issued invoice.`);
  }
  return {
    issues: [...new Set(issues)],
    draft: issues.length ? null : {
      purpose: "GSTR-1 B2CS review draft; not a portal upload",
      gstin: state.workspace.gstin, fp: month.slice(5, 7) + month.slice(0, 4),
      b2cs: [...b2cs.values()],
      hsn: { hsn_b2c: [...hsn.values()].map((item, index) => ({ num: index + 1, ...item })) },
      outstanding: ["Document series and cancellation counts", "CA review and official portal validation"],
    },
  };
}
