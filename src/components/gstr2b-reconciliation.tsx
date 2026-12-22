"use client";

import { useMemo, useState } from "react";
import { Card, CardHeader, secondaryButtonClass } from "@/components/ui";
import { downloadCsv } from "@/lib/csv";
import { formatINR } from "@/lib/accounting";
import { parseGstr2b, reconcileGstr2b, type Gstr2bStatement } from "@/lib/gstr2b-reconciliation";
import type { DemoState } from "@/lib/types";

export function Gstr2bReconciliation({ state }: { state: DemoState }) {
  const [statement, setStatement] = useState<Gstr2bStatement | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [limit, setLimit] = useState(50);
  const rows = useMemo(() => statement ? reconcileGstr2b(statement, state, mapping) : [], [statement, state, mapping]);
  const suppliers = useMemo(() => [...new Map((statement?.invoices ?? []).map(i => [i.gstin, i.supplierName])).entries()], [statement]);
  const money = (value: number | null) => value == null ? "—" : formatINR(value);

  async function load(file?: File) {
    setStatement(null);
    setMapping({});
    setError("");
    setLimit(50);
    if (!file) return;
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error("Choose a statement smaller than 10 MB.");
      setStatement(parseGstr2b(JSON.parse(await file.text()) as unknown, state.workspace.gstin));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read the statement.");
    }
  }

  function exportReview() {
    if (!statement) return;
    downloadCsv(`cresco-gstr2b-review-${statement.month}.csv`, [
      ["GSTR-2B review", statement.month, statement.gstin],
      ["Scope", "B2B invoices only. Amount matches do not establish ITC eligibility."],
      ["Other tables requiring review", statement.unsupported.join(", ") || "None detected"],
      [],
      ["Supplier GSTIN", "Statement supplier", "Book supplier", "Invoice", "Statement date", "Books date", "Statement taxable", "Books taxable",
        "Statement GST", "Books GST", "Statement ITC availability", "Status", "Review note"],
      ...rows.map(r => [r.gstin, r.supplier, r.gstin ? state.suppliers.find(s => s.id === mapping[r.gstin])?.name ?? "" : r.supplier, r.invoice, r.statementDate, r.bookDate, r.statementTaxable,
        r.bookTaxable, r.statementTax, r.bookTax, r.availability, r.status, r.note]),
    ]);
  }

  return <Card>
    <CardHeader title="GSTR-2B reconciliation" description="Compare a downloaded statement with purchase bills. The file and supplier selections stay in this browser session." />
    <div className="space-y-4 p-5">
      <label className="grid gap-2 text-sm font-semibold">
        Select GSTR-2B JSON
        <input type="file" accept=".json,application/json" className="text-sm" onChange={e => { void load(e.target.files?.[0]); }} />
      </label>
      <p className="text-xs text-on-surface-variant">Download the statement from the GST portal. This comparison covers B2B invoices. Map each supplier GSTIN to the corresponding supplier in your books.</p>
      {error ? <p role="alert" className="text-sm text-error">{error}</p> : null}
      {statement ? <>
        <p className="font-semibold">Statement period {statement.month} · {statement.invoices.length} B2B invoices</p>
        {statement.unsupported.length ? <p className="rounded-lg bg-amber-100 p-3 text-sm text-amber-950">
          Review other statement tables separately: {statement.unsupported.join(", ")}.
        </p> : null}
        <div className="space-y-2">
          {suppliers.map(([gstin, name]) => <label key={gstin} className="grid gap-1 text-sm sm:grid-cols-2 sm:items-center">
            <span>{name || "Supplier"} · {gstin}</span>
            <select className="rounded-lg border border-outline-variant p-2" value={mapping[gstin] ?? ""}
              onChange={e => { const id = e.target.value; setMapping(current => ({ ...current, [gstin]: id })); }}>
              <option value="">Choose supplier in books</option>
              {state.suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>)}
        </div>
        <p className="text-sm">{rows.filter(r => r.status === "amount match").length} amount matches · {rows.filter(r => r.status !== "amount match").length} items to review</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead><tr>{["Invoice", "Supplier GSTIN", "Statement GST", "Books GST", "Status", "Review"].map(h => <th key={h} className="border-b p-2">{h}</th>)}</tr></thead>
            <tbody>{rows.slice(0, limit).map((r, i) => <tr key={i} className="border-b border-outline-variant">
              <td className="p-2">{r.invoice}</td><td className="p-2">{r.gstin || r.supplier}</td>
              <td className="p-2">{money(r.statementTax)}</td><td className="p-2">{money(r.bookTax)}</td>
              <td className="p-2 font-semibold">{r.status}</td><td className="p-2">{r.note}</td>
            </tr>)}</tbody>
          </table>
        </div>
        {rows.length > limit ? <button type="button" className={secondaryButtonClass} onClick={() => setLimit(n => n + 100)}>Show more</button> : null}
        <button type="button" className={secondaryButtonClass} onClick={exportReview}>Export reconciliation CSV</button>
        <p className="text-xs text-on-surface-variant">Matches are for review. Your CA must determine eligible credit, including reversals and other adjustments. Selections are cleared when you leave this page.</p>
      </> : null}
    </div>
  </Card>;
}
