import * as XLSX from "xlsx";
import { createHash } from "node:crypto";

export type ImportKind = "orders" | "payments";
export type SafeImportRow = { rowNumber: number; orderReference: string; rowHash: string; data: Record<string, unknown>; issues: string[]; flags?: string[] };
export type ParsedImport = { fileHash: string; rows: SafeImportRow[]; errors: { rowNumber: number; message: string }[]; duplicateRows: number };
export function classifyImportRows(rows: SafeImportRow[], kind: ImportKind, alreadyImported: boolean, knownHashes: Set<string>, knownOrderReferences: Set<string>) {
  const seen = new Set<string>();
  return rows.map((row) => {
    const repeated = seen.has(row.rowHash); seen.add(row.rowHash);
    return { ...row, skipped: alreadyImported || knownHashes.has(row.rowHash) || repeated,
      conflict: kind === "orders" && knownOrderReferences.has(row.orderReference) && !knownHashes.has(row.rowHash),
      unmatched: kind === "payments" && !knownOrderReferences.has(row.orderReference) };
  });
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const txt = (v: unknown) => v == null ? "" : String(v).trim();
const number = (v: unknown) => { if (v == null || txt(v) === "") return null; const n = typeof v === "number" ? v : Number(txt(v).replace(/[₹,\s]/g, "")); return Number.isFinite(n) ? Math.round(n * 100) / 100 : null; };
function date(v: unknown): string | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  if (typeof v === "number") { const d = XLSX.SSF.parse_date_code(v); return d ? `${d.y}-${String(d.m).padStart(2,"0")}-${String(d.d).padStart(2,"0")}` : null; }
  const s = txt(v); const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/); return dmy ? `${dmy[3]}-${dmy[2].padStart(2,"0")}-${dmy[1].padStart(2,"0")}` : null;
}
function sha(v: string | Buffer) { return createHash("sha256").update(v).digest("hex"); }
function pick(row: Record<string, unknown>, header: string) { const wanted = norm(header); return Object.entries(row).find(([k]) => norm(k) === wanted)?.[1]; }

export function parseMeeshoFile(buffer: Buffer, kind: ImportKind): ParsedImport {
  const wb = XLSX.read(buffer, { type: "buffer", cellDates: true });
  if (!wb.SheetNames.length) throw new Error("The file has no worksheet.");
  let raw: Record<string, unknown>[];
  let headerRow = 1;
  if (kind === "orders") {
    raw = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" });
  } else {
    const sheet = wb.Sheets["Order Payments"];
    if (!sheet) throw new Error('The payment workbook must contain an "Order Payments" sheet.');
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "" });
    headerRow = 3;
    const headers = (matrix[1] ?? []).map((h) => txt(h));
    raw = matrix.slice(3).map((values) => Object.fromEntries(headers.map((h, i) => [h, values[i] ?? ""])));
  }
  const headers = Object.keys(raw[0] ?? {}).map(norm);
  const required = kind === "orders"
    ? ["Sub Order No", "SKU", "Order Date", "Quantity"]
    : ["Sub Order No", "Transaction ID", "Payment Date", "Final Settlement Amount"];
  const missing = required.filter((h) => !headers.includes(norm(h)));
  if (!raw.length) throw new Error("No report rows were found after the header rows.");
  if (missing.length) throw new Error(`Missing required columns: ${missing.join(", ")}.`);
  const seen = new Set<string>(); let duplicateRows = 0;
  const errors: ParsedImport["errors"] = [];
  const rows: SafeImportRow[] = raw.map((src, i) => {
    const rowNumber = i + headerRow + 1;
    const ref = txt(pick(src, "Sub Order No"));
    const rowHash = sha(JSON.stringify(src));
    if (seen.has(rowHash)) duplicateRows++; seen.add(rowHash);
    const issues: string[] = [];
    if (!ref) issues.push("Missing Sub Order No.");
    let data: Record<string, unknown>;
    if (kind === "orders") {
      const qty = number(pick(src, "Quantity"));
      const sku = txt(pick(src, "SKU"));
      const orderDate = date(pick(src, "Order Date"));
      if (!sku) issues.push("Missing SKU.");
      if (!qty || qty < 0) issues.push("Quantity must be greater than zero.");
      if (!orderDate) issues.push("Missing or invalid Order Date.");
      data = { sku, product: txt(pick(src, "Product Name")), orderDate, status: txt(pick(src, "Reason for Credit Entry")), quantity: qty, listedAmount: number(pick(src, "Supplier Listed Price (Incl. GST + Commission)")), discountedAmount: number(pick(src, "Supplier Discounted Price (Incl GST and Commision)")), customerState: txt(pick(src, "Customer State")) };
    } else {
      const paymentDate = date(pick(src, "Payment Date"));
      const settlement = number(pick(src, "Final Settlement Amount"));
      if (!paymentDate) issues.push("Missing or invalid Payment Date.");
      if (settlement === null) issues.push("Missing or invalid Final Settlement Amount.");
      data = { transactionReference: txt(pick(src, "Transaction ID")), status: txt(pick(src, "Live Order Status")), orderDate: date(pick(src, "Order Date")), paymentDate, estimatedSettlement: settlement, saleAmount: number(pick(src, "Total Sale Amount (Incl. Shipping & GST)")), returnAmount: number(pick(src, "Total Sale Return Amount (Incl. Shipping & GST)")), returnShippingFee: number(pick(src, "Return Shipping Charge (Incl. GST)")), shippingCharge: number(pick(src, "Shipping Charge (Incl GST)")), commission: number(pick(src, "Meesho Commission (Incl. GST)")), fixedFee: number(pick(src, "Fixed Fee (Incl. GST)")), warehousingFee: number(pick(src, "Warehousing fee (Incl. GST)")), tcs: number(pick(src, "TCS")), tds: number(pick(src, "TDS")), otherSupportServiceCharges: number(pick(src, "Net Other Support Service Charges (Excl. GST)")), isFinal: false };
    }
    if (issues.length) errors.push({ rowNumber, message: issues.join(" ") });
    return { rowNumber, orderReference: ref, rowHash, data, issues };
  });
  if (kind === "payments") {
    const counts = new Map<string, number>();
    for (const row of rows) counts.set(row.orderReference, (counts.get(row.orderReference) ?? 0) + 1);
    for (const row of rows) if (row.orderReference && (counts.get(row.orderReference) ?? 0) > 1) row.flags = ["Multiple payment entries for this order; retained as separate source rows."];
  }
  return { fileHash: sha(buffer), rows, errors, duplicateRows };
}
