import { purchaseGst, purchaseTaxable, round2 } from "./accounting.ts";
import type { DemoState } from "./types";

type ObjectRow = Record<string, unknown>;
const object = (value: unknown): ObjectRow => value != null && typeof value === "object" && !Array.isArray(value) ? value as ObjectRow : {};
const text = (value: unknown) => typeof value === "string" ? value.trim() : "";
const number = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : null;
const reference = (value: string) => value.trim().toUpperCase();
const gstinPattern = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/;

export type StatementInvoice = {
  gstin: string; supplierName: string; number: string; date: string;
  taxable: number | null; tax: number | null; cess: number | null;
  availability: string; reverseCharge: string;
};
export type Gstr2bStatement = { gstin: string; month: string; invoices: StatementInvoice[]; unsupported: string[] };

function invoiceDate(value: unknown) {
  const raw = text(value);
  const parts = /^(\d{2})-(\d{2})-(\d{4})$/.exec(raw);
  const iso = parts ? `${parts[3]}-${parts[2]}-${parts[1]}` : raw;
  const date = new Date(iso + "T00:00:00Z");
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : "";
}

export function parseGstr2b(value: unknown, workspaceGstin: string): Gstr2bStatement {
  const root = object(value);
  const gstin = reference(text(root.gstin));
  if (!gstinPattern.test(gstin) || gstin !== reference(workspaceGstin)) {
    throw new Error("The statement GSTIN must match the workspace GSTIN.");
  }
  const fp = text(root.fp);
  if (!/^(0[1-9]|1[0-2])\d{4}$/.test(fp)) throw new Error("The statement needs a valid MMYYYY filing period.");
  const month = `${fp.slice(2)}-${fp.slice(0, 2)}`;
  const data = object(root.data);
  const docdata = object(data.docdata ?? root.docdata ?? root.data ?? root);
  if (!Object.keys(docdata).length || (!Array.isArray(docdata.b2b) && !Object.keys(docdata).some(key => ["b2ba", "cdnr", "cdnra", "isd", "impg", "impgsez"].includes(key)))) {
    throw new Error("This JSON does not contain recognized GSTR-2B document tables.");
  }
  const unsupported = Object.entries(docdata)
    .filter(([key, val]) => key !== "b2b" && (Array.isArray(val) ? val.length > 0 : Object.keys(object(val)).length > 0))
    .map(([key]) => key);
  const invoices: StatementInvoice[] = [];
  for (const entry of Array.isArray(docdata.b2b) ? docdata.b2b : []) {
    const supplier = object(entry);
    const supplierGstin = reference(text(supplier.ctin));
    if (!gstinPattern.test(supplierGstin) || !Array.isArray(supplier.inv)) throw new Error("A B2B supplier entry has an invalid GSTIN or invoice list.");
    for (const entryInvoice of supplier.inv) {
      const inv = object(entryInvoice);
      const num = text(inv.inum);
      const date = invoiceDate(inv.dt);
      if (!num || !date) throw new Error("A B2B invoice has a missing number or invalid date.");
      const items = Array.isArray(inv.items) ? inv.items : Array.isArray(inv.itms) ? inv.itms : [];
      const details = items.length ? items.map(item => {
        const row = object(item);
        return object(row.itm_det ?? row);
      }) : [inv];
      const sumField = (key: string) => {
        const aliases: Record<string, string> = { iamt: "igst", camt: "cgst", samt: "sgst", csamt: "cess" };
        const values = details.map(d => number(d[key] ?? d[aliases[key]]));
        return values.every(v => v != null) ? round2(values.reduce<number>((sum, v) => sum + (v ?? 0), 0)) : null;
      };
      const taxable = sumField("txval");
      const components = ["iamt", "camt", "samt"].map(sumField);
      const tax = components.every(v => v != null) ? round2(components.reduce<number>((sum, v) => sum + (v ?? 0), 0)) : null;
      invoices.push({ gstin: supplierGstin, supplierName: text(supplier.trdnm), number: num, date,
        taxable, tax, cess: sumField("csamt"), availability: reference(text(inv.itcavl)),
        reverseCharge: reference(text(inv.rev ?? inv.rchrg)) });
    }
  }
  return { gstin, month, invoices, unsupported };
}

export type MatchRow = {
  gstin: string; supplier: string; invoice: string; statementDate: string; bookDate: string;
  statementTaxable: number | null; bookTaxable: number | null; statementTax: number | null; bookTax: number | null;
  availability: string; status: "amount match" | "difference" | "unmapped supplier" | "statement only" | "books only" | "duplicate" | "review";
  note: string;
};

export function reconcileGstr2b(statement: Gstr2bStatement, state: DemoState, mapping: Record<string, string>): MatchRow[] {
  const used = new Set<string>();
  const counts = new Map<string, number>();
  for (const inv of statement.invoices) {
    const key = inv.gstin + ":" + reference(inv.number);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const mappingCounts = new Map<string, number>();
  for (const id of Object.values(mapping)) if (id) mappingCounts.set(id, (mappingCounts.get(id) ?? 0) + 1);
  const rows = statement.invoices.map((inv): MatchRow => {
    const supplierId = mapping[inv.gstin];
    const base: MatchRow = { gstin: inv.gstin, supplier: inv.supplierName, invoice: inv.number,
      statementDate: inv.date, bookDate: "", statementTaxable: inv.taxable, bookTaxable: null,
      statementTax: inv.tax, bookTax: null, availability: inv.availability, status: "review", note: "" };
    if (!supplierId || !state.suppliers.some(s => s.id === supplierId)) return { ...base, status: "unmapped supplier", note: "Choose the matching supplier in books." };
    if ((mappingCounts.get(supplierId) ?? 0) > 1) {
      return { ...base, status: "review", note: "Multiple GSTINs map to the same book supplier. Resolve the mapping." };
    }
    const matches = state.purchases.filter(p => p.supplierId === supplierId && reference(p.invoiceNo) === reference(inv.number));
    if (counts.get(inv.gstin + ":" + reference(inv.number))! > 1 || matches.length > 1) {
      matches.forEach(p => used.add(p.id));
      return { ...base, status: "duplicate", note: "Duplicate invoice reference requires review." };
    }
    const purchase = matches[0];
    if (!purchase) return { ...base, status: "statement only", note: "No matching purchase reference in books." };
    used.add(purchase.id);
    const bookTaxable = purchaseTaxable(purchase);
    const bookTax = purchase.lines.every(l => l.gstAmount != null) ? purchaseGst(purchase) : null;
    const result = { ...base, bookDate: purchase.date, bookTaxable, bookTax };
    if (inv.taxable == null || inv.tax == null || bookTax == null || inv.cess == null ||
      inv.taxable < 0 || inv.tax < 0 || inv.cess !== 0 || inv.reverseCharge !== "N" || inv.availability !== "Y") {
      return { ...result, status: "review", note: "Check missing tax details, cess, reverse charge or ITC availability." };
    }
    if (purchase.date !== inv.date || Math.abs(round2(bookTaxable - inv.taxable)) > 0.01 || Math.abs(round2(bookTax - inv.tax)) > 0.01) {
      return { ...result, status: "difference", note: "Invoice date, taxable value or GST differs." };
    }
    return { ...result, status: "amount match", note: "Amounts match within ₹0.01. ITC eligibility still requires CA review." };
  });
  for (const purchase of state.purchases) {
    if (!purchase.date.startsWith(statement.month) || used.has(purchase.id)) continue;
    rows.push({ gstin: "", supplier: state.suppliers.find(s => s.id === purchase.supplierId)?.name ?? "",
      invoice: purchase.invoiceNo, statementDate: "", bookDate: purchase.date, statementTaxable: null,
      bookTaxable: purchaseTaxable(purchase), statementTax: null, bookTax: purchase.lines.every(l => l.gstAmount != null) ? purchaseGst(purchase) : null,
      availability: "", status: "books only", note: "No mapped B2B statement match; check other tables and periods." });
  }
  return rows;
}
