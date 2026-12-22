import { purchaseLineGst, purchaseLineTaxable, round2 } from "./accounting.ts";
import { ordersAwaitingInvoice } from "./sale-invoices.ts";
import type { CsvCell } from "./csv.ts";
import type { DemoState } from "./types";

export function buildCaWorkingPaper(state: DemoState, from: string, to: string) {
  const inPeriod = (date: string) => date >= from && date <= to;
  const rows: CsvCell[][] = [[
    "Record type", "Date", "Reference", "Original document", "Party or platform",
    "Order reference", "Product or charge", "HSN", "Place of supply", "Tax type",
    "Quantity", "GST rate (%)", "Taxable value", "CGST", "SGST", "IGST",
    "Recorded purchase GST", "Total", "Review note",
  ]];
  const issues: string[] = [];
  const documents = state.saleDocuments.filter(d => d.status === "issued" && inPeriod(d.documentDate));
  for (const doc of documents) {
    const sign = doc.type === "credit_note" ? -1 : 1;
    for (const line of [...doc.lines.map(l => ({ ...l, label: l.description, qty: l.qty })),
      ...doc.charges.map(c => ({ ...c, qty: 1 }))]) {
      rows.push([doc.type, doc.documentDate, doc.documentNumber, doc.originalDocumentNumber ?? "",
        doc.platform, doc.orderId, line.label, line.hsn, doc.placeOfSupplyCode, doc.taxType,
        sign * line.qty, round2(line.taxRate * 100), sign * line.taxable, sign * line.cgst,
        sign * line.sgst, sign * line.igst, "", sign * line.total, "Verify supply classification with CA"]);
    }
    if (!doc.placeOfSupplyCode && doc.taxType !== "exempt") issues.push(`Document ${doc.documentNumber} lacks a place of supply.`);
    if ([...doc.lines, ...doc.charges].some(line => !line.hsn.trim())) issues.push(`Document ${doc.documentNumber} has a missing HSN.`);
    if (doc.type === "credit_note" && !doc.originalDocumentId && !doc.originalDocumentNumber) {
      issues.push(`Credit note ${doc.documentNumber} lacks an original document reference.`);
    }
  }
  const purchases = state.purchases.filter(p => inPeriod(p.date));
  for (const purchase of purchases) {
    const supplier = state.suppliers.find(s => s.id === purchase.supplierId)?.name ?? "";
    if (!supplier || !purchase.invoiceNo.trim() || purchase.invoiceNo.trim().toLowerCase() === "nil") {
      issues.push(`Purchase ${purchase.invoiceNo || purchase.id} lacks a supplier or invoice reference.`);
    }
    for (const line of purchase.lines) {
      rows.push(["purchase", purchase.date, purchase.invoiceNo, "", supplier, "", line.description, "", "", "",
        line.qty, line.gstRate == null ? "" : round2(line.gstRate * 100), purchaseLineTaxable(line),
        "", "", "", line.gstAmount == null ? "" : purchaseLineGst(line), line.total, "GST split and ITC eligibility require review"]);
      if (line.gstAmount == null) issues.push(`Purchase ${purchase.invoiceNo || purchase.id} has a line without recorded GST.`);
    }
  }
  const unbilled = ordersAwaitingInvoice(state).filter(o => inPeriod(o.orderDate));
  for (const order of unbilled) issues.push(`Order ${order.orderReference} has no linked issued invoice.`);
  if (!state.workspace.gstin?.trim()) issues.push("Workspace GSTIN is missing.");
  return { rows, issues: [...new Set(issues)], documentCount: documents.length, purchaseCount: purchases.length };
}
