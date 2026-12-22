"use client";

import { useState } from "react";
import { Card, CardHeader, secondaryButtonClass } from "@/components/ui";
import { downloadCsv } from "@/lib/csv";
import { formatINR } from "@/lib/accounting";
import { buildMarketplaceGstReview, emptyEcoDecision, type EcoDecisions, type EcoTreatment } from "@/lib/gstr1-marketplace-review";
import type { DemoState } from "@/lib/types";

export function Gstr1MarketplaceReview({ state }: { state: DemoState }) {
  const [month, setMonth] = useState("");
  const [decisions, setDecisions] = useState<EcoDecisions>({});
  const result = month ? buildMarketplaceGstReview(state, month, decisions) : null;
  function update(id: string, patch: Partial<(typeof emptyEcoDecision)>) {
    setDecisions(current => ({ ...current, [id]: { ...(current[id] ?? emptyEcoDecision), ...patch } }));
  }
  function download() {
    if (!result) return;
    downloadCsv(`cresco-eco-review-${month}.csv`, [
      ["GSTR-1 marketplace review", month],
      ["Scope", "Recorded document amounts. Table 14(a) is supplementary and must not be added again to outward liability."],
      ["Review items", result.issues.length],
      ...result.issues.map(issue => [issue]),
      [],
      ["ECO GSTIN", "Treatment", "Net taxable", "Recorded CGST", "Recorded SGST", "Recorded IGST", "Documents"],
      ...result.summary.map(s => [s.gstin, s.treatment, s.taxable, s.cgst, s.sgst, s.igst, s.documents]),
      [],
      ["Document date", "Document", "Original", "Platform", "Type", "Treatment", "ECO GSTIN", "Reason", "Taxable", "CGST", "SGST", "IGST", "Review"],
      ...result.rows.map(r => [r.date, r.number, r.original, r.platform, r.type, r.treatment, r.gstin, r.reason, r.taxable, r.cgst, r.sgst, r.igst, r.problem]),
    ]);
  }
  return <Card>
    <CardHeader title="Marketplace GST review" description="Prepare an ECO-wise GSTR-1 Table 14 review from issued marketplace documents, including credit notes in their own month." />
    <div className="space-y-4 p-5">
      <label className="grid gap-1 text-sm font-semibold">Return month
        <input type="month" className="rounded-lg border border-outline-variant p-2" value={month}
          onChange={e => { setMonth(e.target.value); setDecisions({}); }} />
      </label>
      {result ? <>
        <p className="text-sm">Have your CA confirm the treatment and the actual e-commerce operator GSTIN from your records. Selections are temporary and included in the exported CSV.</p>
        <div className="space-y-3">
          {result.rows.map(r => {
            const decision = decisions[r.id] ?? emptyEcoDecision;
            return <div key={r.id} className="space-y-2 rounded-lg border border-outline-variant p-3">
              <p className="text-sm font-semibold">{r.number} · {r.platform} · {r.date} · {r.type}</p>
              <label className="grid gap-1 text-xs">CA-confirmed treatment
                <select className="rounded border border-outline-variant p-2" value={decision.treatment}
                  onChange={e => update(r.id, { treatment: e.target.value as EcoTreatment })}>
                  <option value="unreviewed">Awaiting review</option>
                  <option value="section52">Table 14(a) · Section 52</option>
                  <option value="section9_5">Table 14(b) · Section 9(5)</option>
                  <option value="outside">Outside Table 14</option>
                </select>
              </label>
              {decision.treatment === "section52" || decision.treatment === "section9_5" ? <label className="grid gap-1 text-xs">ECO GSTIN
                <input className="rounded border border-outline-variant p-2" maxLength={15} value={decision.gstin}
                  onChange={e => update(r.id, { gstin: e.target.value.toUpperCase() })} />
              </label> : null}
              {decision.treatment === "outside" ? <label className="grid gap-1 text-xs">Reason for exclusion
                <input className="rounded border border-outline-variant p-2" value={decision.reason}
                  onChange={e => update(r.id, { reason: e.target.value })} />
              </label> : null}
              {r.problem ? <p className="text-xs text-error">{r.problem}</p> : null}
            </div>;
          })}
        </div>
        {result.summary.map(s => <p key={s.gstin + s.treatment} className="rounded-lg bg-surface-container-low p-3 text-sm">
          {s.gstin} · {s.treatment} · Net taxable {formatINR(s.taxable)} · Recorded GST {formatINR(s.cgst + s.sgst + s.igst)}
        </p>)}
        {result.issues.length ? <p className="text-sm text-error">{result.issues.length} items require review. The export will include unresolved items.</p> : null}
        <button type="button" className={secondaryButtonClass} onClick={download}>Export marketplace review CSV</button>
        <p className="text-xs text-on-surface-variant">Table 14(a) is supplementary to supplies already reported in Tables 4–10. This review does not establish tax liability or produce a portal upload.</p>
      </> : null}
    </div>
  </Card>;
}
