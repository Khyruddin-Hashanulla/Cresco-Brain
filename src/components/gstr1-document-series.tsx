"use client";

import { useState } from "react";
import { Card, CardHeader, secondaryButtonClass } from "@/components/ui";
import { buildGstr1DocumentSeries, type SeriesConfirmations } from "@/lib/gstr1-document-series";
import type { DemoState } from "@/lib/types";

export function Gstr1DocumentSeries({ state }: { state: DemoState }) {
  const [month, setMonth] = useState("");
  const [answers, setAnswers] = useState<SeriesConfirmations>({});
  const result = month ? buildGstr1DocumentSeries(state, month, answers) : null;
  function update(key: string, value: Partial<SeriesConfirmations[string]>) {
    setAnswers(current => ({ ...current, [key]: { ...(current[key] ?? { cancelled: "", confirmed: false }), ...value } }));
  }
  function download() {
    if (!result?.ready) return;
    const blob = new Blob([JSON.stringify({ purpose: "Table 13 CA review draft", month,
      rows: result.rows.map(r => ({ type: r.type, from: r.from, to: r.to, total: r.total,
        cancelled: r.cancelled, netIssued: r.total - (r.cancelled ?? 0) })) }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cresco-table13-review-${month}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }
  return <Card>
    <CardHeader title="GSTR-1 Table 13 · Document series" description="Review invoice and credit-note serial ranges with your CA before filing." />
    <div className="space-y-4 p-5">
      <label className="grid gap-1 text-sm font-semibold">Return month
        <input type="month" className="rounded-lg border border-outline-variant p-2" value={month}
          onChange={e => { setMonth(e.target.value); setAnswers({}); }} />
      </label>
      {result?.rows.map(row => <div key={row.key} className="space-y-2 rounded-lg border border-outline-variant p-3 text-sm">
        <p className="font-semibold">{row.type === "invoice" ? "Outward invoices" : "Credit notes"} · {row.from} to {row.to}</p>
        <p>{row.total} numbers in range · {row.issued} issued · {row.knownCancelled} recorded cancelled · {row.gaps} unrecorded</p>
        {row.overlaps && <p>Other periods contain numbers in this range. Review the series manually with your CA.</p>}
        <label className="flex items-center gap-2">Verified cancelled count
          <input type="number" min={0} max={row.total} className="w-24 rounded border border-outline-variant p-2"
            value={answers[row.key]?.cancelled ?? ""} onChange={e => update(row.key, { cancelled: e.target.value, confirmed: false })} />
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" checked={answers[row.key]?.confirmed ?? false}
            onChange={e => update(row.key, { confirmed: e.target.checked })} />
          I checked the serial register, missing numbers and cancellations for this period.
        </label>
      </div>)}
      {result?.issues.length ? <ul className="list-disc pl-5 text-sm">{result.issues.map(i => <li key={i}>{i}</li>)}</ul> : null}
      {month && <button type="button" className={secondaryButtonClass} disabled={!result?.ready} onClick={download}>Download Table 13 review</button>}
      <p className="text-xs text-on-surface-variant">Only recorded sales documents are included. Other document categories and missing series need separate review. This download is not a portal upload. Confirmations are temporary.</p>
    </div>
  </Card>;
}
