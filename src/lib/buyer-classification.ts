import { documentTotals } from "./accounting.ts";
import type { BuyerType, DemoState } from "./types";
import type { CsvCell } from "./csv.ts";

export function validateBuyer(type?: BuyerType, gstin?: string): string | null {
  if (type && !["unknown", "b2b", "b2c"].includes(type)) return "Choose a valid buyer classification.";
  const value = (gstin ?? "").trim().toUpperCase();
  if (type === "b2b" && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(value)) {
    return "Enter a 15-character buyer GSTIN in the expected format for B2B.";
  }
  if (type !== "b2b" && value) return "Buyer GSTIN requires B2B classification.";
  return null;
}

export function buildBuyerReview(state: DemoState, from: string, to: string) {
  const rows: CsvCell[][] = [["Document", "Date", "Type", "Original document", "Buyer classification", "Buyer GSTIN",
    "Place of supply", "Taxable", "CGST", "SGST", "IGST", "Total", "Review"]];
  const lineRows: CsvCell[][] = [["Document", "Date", "Type", "Original document", "Buyer classification",
    "Buyer GSTIN", "Place of supply", "Description", "HSN", "Quantity", "GST rate (%)",
    "Taxable", "CGST", "SGST", "IGST", "Total"]];
  let unclassified = 0;
  let b2b = 0;
  for (const doc of state.saleDocuments.filter(d => d.status === "issued" && d.documentDate >= from && d.documentDate <= to)) {
    const type = doc.buyerType ?? "unknown";
    const error = validateBuyer(type, doc.buyerGstin);
    if (type === "unknown" || error) unclassified++;
    if (type === "b2b" && !error) b2b++;
    const sign = doc.type === "credit_note" ? -1 : 1;
    const t = documentTotals(doc);
    rows.push([doc.documentNumber, doc.documentDate, doc.type, doc.originalDocumentNumber ?? "", type,
      doc.buyerGstin ?? "", doc.placeOfSupplyCode, sign * t.taxable, sign * t.cgst, sign * t.sgst,
      sign * t.igst, sign * t.total, error ?? (type === "unknown" ? "Classification required" : "CA review required")]);
    for (const line of [...doc.lines.map(l => ({ ...l, label: l.description, quantity: l.qty })),
      ...doc.charges.map(c => ({ ...c, quantity: 1 }))]) {
      lineRows.push([doc.documentNumber, doc.documentDate, doc.type, doc.originalDocumentNumber ?? "",
        type, doc.buyerGstin ?? "", doc.placeOfSupplyCode, line.label, line.hsn, sign * line.quantity,
        Math.round(line.taxRate * 10000) / 100, sign * line.taxable, sign * line.cgst,
        sign * line.sgst, sign * line.igst, sign * line.total]);
    }
  }
  return { rows, lineRows, unclassified, b2b };
}
