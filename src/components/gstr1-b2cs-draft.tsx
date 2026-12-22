"use client";

import { useState } from "react";
import { Card, CardHeader, secondaryButtonClass } from "@/components/ui";
import { buildGstr1B2csDraft } from "@/lib/gstr1-b2cs-draft";
import type { DemoState } from "@/lib/types";

export function Gstr1B2csDraft({ state }: { state: DemoState }) {
  const [month, setMonth] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [units, setUnits] = useState<Record<string, string>>({});
  const codes = [...new Set(state.saleDocuments.filter(d => d.status === "issued" && d.documentDate.startsWith(month))
    .flatMap(d => d.lines.map(l => l.hsn.trim())).filter(Boolean))].sort();
  const result = month ? buildGstr1B2csDraft(state, month, confirmed, units) : null;

  function download() {
    if (!result?.draft) return;
    const blob = new Blob([JSON.stringify(result.draft, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cresco-gstr1-review-draft-${month}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return <Card>
    <CardHeader title="GSTR-1 B2CS preparation" description="Prepare a limited domestic B2C review draft for your CA. This file is not a portal upload." />
    <div className="space-y-4 p-5">
      <label className="grid gap-1 text-sm font-semibold">Return month
        <input type="month" value={month} className="rounded-lg border border-outline-variant p-2"
          onChange={e => { setMonth(e.target.value); setConfirmed(false); }} />
      </label>
      {month ? <>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
          I have verified that all invoices are domestic B2C small supplies and no e-commerce reporting applies.
        </label>
        {codes.map(code => <label key={code} className="flex flex-wrap items-center gap-2 text-sm">
          HSN {code} · UQC
          <input className="w-24 rounded border border-outline-variant p-2" maxLength={3} placeholder="e.g. NOS"
            value={units[code] ?? ""} onChange={e => { const value = e.target.value.toUpperCase(); setUnits(current => ({ ...current, [code]: value })); }} />
        </label>)}
        {result?.issues.length ? <ul className="list-disc space-y-1 pl-5 text-sm">{result.issues.map(issue => <li key={issue}>{issue}</li>)}</ul> : null}
        <button type="button" disabled={!result?.draft} className={secondaryButtonClass} onClick={download}>Download review draft JSON</button>
        <p className="text-xs text-on-surface-variant">Your CA must complete document series, review other applicable tables and validate the final file in the current GST offline utility.</p>
      </> : null}
    </div>
  </Card>;
}
