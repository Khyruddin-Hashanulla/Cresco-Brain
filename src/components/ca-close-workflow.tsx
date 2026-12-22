"use client";

import { useState } from "react";
import Link from "next/link";
import { useDemo } from "@/components/demo-provider";
import { Badge, Card, CardHeader, secondaryButtonClass } from "@/components/ui";
import type { CaPeriodWorkflow, CaWorkflowTask, CaWorkflowTaskKey, CaWorkflowTaskStatus } from "@/lib/types";

const emptyTask = (): CaWorkflowTask => ({ status: "needs_records", reference: "", completedDate: "", reviewer: "", paymentReference: "", evidenceUrl: "" });
const emptyWorkflow = (): CaPeriodWorkflow => ({ source_records: emptyTask(), gstr1: emptyTask(), gstr2b: emptyTask(), gstr3b: emptyTask() });
const taskLabels: Record<CaWorkflowTaskKey, string> = {
  source_records: "Source records",
  gstr1: "GSTR-1 outward supplies",
  gstr2b: "GSTR-2B purchase reconciliation",
  gstr3b: "GSTR-3B liability and payment",
};
const taskHelp: Record<CaWorkflowTaskKey, string> = {
  source_records: "Sales, credit notes, purchase bills, expenses and marketplace statements are collected and checked.",
  gstr1: "Review outward invoices, credit notes, HSN and place of supply before filing on the GST Portal.",
  gstr2b: "Match supplier documents to GSTR-2B and record differences. This app does not decide ITC eligibility.",
  gstr3b: "Review the liability and eligible ITC summary, then record the portal filing and payment references.",
};
const options: Record<CaWorkflowTaskKey, Array<[CaWorkflowTaskStatus, string]>> = {
  source_records: [["needs_records", "Needs records"], ["ready_for_review", "Ready for CA review"], ["ca_reviewed", "CA reviewed"]],
  gstr1: [["needs_records", "Needs records"], ["draft_ready", "Draft prepared"], ["ca_reviewed", "CA reviewed"], ["filed", "Filed on GST Portal"]],
  gstr2b: [["needs_records", "Needs records"], ["reconciled", "Reconciled"], ["ca_reviewed", "CA reviewed"]],
  gstr3b: [["needs_records", "Needs records"], ["draft_ready", "Draft prepared"], ["ca_reviewed", "CA reviewed"], ["filed", "Filed on GST Portal"]],
};
const statusLabel = (status: CaWorkflowTaskStatus) => ({
  needs_records: "Needs records", ready_for_review: "Ready for CA review", ca_reviewed: "CA reviewed",
  draft_ready: "Draft prepared", reconciled: "Reconciled", filed: "Filed",
})[status];

export function CaCloseWorkflow({ periodKey, compact = false, workflowHref = "/ca-pack/filing-review" }: { periodKey: string; compact?: boolean; workflowHref?: string }) {
  const { state, saveCaPeriodWorkflow } = useDemo();
  const saved = state.workspace.settings?.ca_period_workflows?.[periodKey];
  const [draft, setDraft] = useState<CaPeriodWorkflow>(() => saved ? structuredClone(saved) : emptyWorkflow());
  const [baseSaved, setBaseSaved] = useState(saved);
  const currentDraft = baseSaved === saved ? draft : saved ? structuredClone(saved) : emptyWorkflow();
  const [message, setMessage] = useState("");
  const canEdit = state.role === "owner";

  function patchTask(key: CaWorkflowTaskKey, patch: Partial<CaWorkflowTask>) {
    setDraft({ ...currentDraft, [key]: { ...currentDraft[key], ...patch } });
    setBaseSaved(saved);
  }

  if (compact) {
    return <Card>
      <CardHeader title="Period close progress" description="Track records, return preparation and filing evidence for this selected period." action={<Link href={workflowHref} className="text-sm font-semibold text-primary">Open workflow →</Link>} />
      <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-4">
        {(Object.keys(taskLabels) as CaWorkflowTaskKey[]).map((key) => <div key={key} className="rounded-lg border border-outline-variant bg-surface-container-low p-3">
          <p className="text-xs font-semibold text-on-surface">{taskLabels[key]}</p>
          <Badge tone={currentDraft[key].status === "filed" || currentDraft[key].status === "ca_reviewed" ? "success" : currentDraft[key].status === "needs_records" ? "warning" : "primary"} className="mt-2">{statusLabel(currentDraft[key].status)}</Badge>
        </div>)}
      </div>
    </Card>;
  }

  function save() {
    setMessage("");
    if (!saveCaPeriodWorkflow(periodKey, currentDraft)) {
      setMessage("Could not save. Filed GSTR-1 and GSTR-3B need a filing reference and date; evidence links must start with https:// or http://, and references must fit the field limits.");
      return;
    }
    setMessage("Workflow and evidence references saved to this workspace.");
  }

  return <Card>
    <CardHeader title="Monthly CA close workflow" description="Record preparation, review and portal filing progress for this period. Cresco does not submit returns to the GST Portal." action={<Badge tone="warning">Owner records status</Badge>} />
    <div className="space-y-4 p-4">
      {(Object.keys(taskLabels) as CaWorkflowTaskKey[]).map((key) => <section key={key} className="rounded-lg border border-outline-variant p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h3 className="text-sm font-semibold text-on-surface">{taskLabels[key]}</h3><p className="mt-1 max-w-3xl text-xs leading-5 text-on-surface-variant">{taskHelp[key]}</p></div>
          <label className="grid gap-1 text-xs font-semibold text-on-surface-variant">Status
            <select disabled={!canEdit} value={currentDraft[key].status} onChange={(event) => patchTask(key, { status: event.target.value as CaWorkflowTaskStatus })} className="min-w-48 rounded-lg border border-outline-variant bg-white p-2 text-sm text-on-surface">
              {options[key].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <label className="grid gap-1 text-xs font-semibold text-on-surface-variant">{key === "gstr1" ? "GSTR-1 ARN / filing reference" : key === "gstr3b" ? "GSTR-3B ARN / filing reference" : key === "gstr2b" ? "Reconciliation reference" : "Records / handoff reference"}
            <input disabled={!canEdit} maxLength={160} value={currentDraft[key].reference} onChange={(event) => patchTask(key, { reference: event.target.value })} placeholder="Optional reference" className="rounded-lg border border-outline-variant bg-white p-2 text-sm text-on-surface" />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-on-surface-variant">{key === "gstr1" || key === "gstr3b" ? "Filing date" : "Review date"}
            <input disabled={!canEdit} type="date" value={currentDraft[key].completedDate} onChange={(event) => patchTask(key, { completedDate: event.target.value })} className="rounded-lg border border-outline-variant bg-white p-2 text-sm text-on-surface" />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-on-surface-variant">Evidence link
            <input disabled={!canEdit} type="url" maxLength={500} value={currentDraft[key].evidenceUrl} onChange={(event) => patchTask(key, { evidenceUrl: event.target.value })} placeholder="https://… (shared return / payment proof)" className="rounded-lg border border-outline-variant bg-white p-2 text-sm text-on-surface" />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-on-surface-variant">CA reviewer
            <input disabled={!canEdit} maxLength={120} value={currentDraft[key].reviewer} onChange={(event) => patchTask(key, { reviewer: event.target.value })} placeholder="Reviewer name (when reviewed)" className="rounded-lg border border-outline-variant bg-white p-2 text-sm text-on-surface" />
          </label>
          {key === "gstr3b" ? <label className="grid gap-1 text-xs font-semibold text-on-surface-variant">Tax payment CPIN / CIN reference
            <input disabled={!canEdit} maxLength={160} value={currentDraft[key].paymentReference} onChange={(event) => patchTask(key, { paymentReference: event.target.value })} placeholder="Challan / bank payment reference" className="rounded-lg border border-outline-variant bg-white p-2 text-sm text-on-surface" />
          </label> : null}
        </div>
      </section>)}
      <p className="text-xs leading-5 text-on-surface-variant">Use a workspace-accessible link to the filed return, challan or payment proof. Cresco stores the reference and link; the file remains in the linked storage location.</p>
      {message ? <p role="status" className="text-sm text-on-surface">{message}</p> : null}
      {canEdit ? <button type="button" onClick={save} className={secondaryButtonClass}>Save period close</button> : <p className="text-xs text-on-surface-variant">CA reviewer access is read-only. Ask the workspace owner to update workflow status after your review.</p>}
    </div>
  </Card>;
}
