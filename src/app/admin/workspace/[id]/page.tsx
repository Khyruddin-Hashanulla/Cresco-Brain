"use client";

import { useDemo } from "@/components/demo-provider";
import { AccessDenied, Card, CardHeader, PageHeader } from "@/components/ui";
import { formatINR } from "@/lib/accounting";
import { can, ROLE_LABELS } from "@/lib/permissions";

export default function WorkspacePage() {
  const { state } = useDemo();

  if (!can(state.role, "view:settings")) {
    return <AccessDenied role={ROLE_LABELS[state.role]} />;
  }

  const auditEntries = state.audit.slice(0, 5);
  const filingFrequency = state.workspace.settings?.filing_frequency ?? "Not set";

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Workspace"
        title="Workspace Management"
        description={state.workspace.isDemo ? "Review the current demo workspace configuration and activity." : "Review the current Supabase workspace configuration and activity."}
      />

      <Card>
        <CardHeader title="Workspace Details" description="Current workspace configuration" />
        <div className="space-y-2 p-4 text-[12px] text-on-surface-variant">
          <p><strong>Workspace ID:</strong> {state.workspace.id}</p>
          <p><strong>Name:</strong> {state.workspace.name}</p>
          <p><strong>GSTIN:</strong> {state.workspace.gstin}</p>
          <p><strong>State:</strong> {state.workspace.state} ({state.workspace.stateCode})</p>
          <p><strong>Capital:</strong> {formatINR(state.workspace.capital)}</p>
          <p><strong>Registration effective date:</strong> {state.workspace.periodStart}</p>
          <p><strong>Filing frequency:</strong> {filingFrequency}</p>
          <p><strong>Is Demo:</strong> {state.workspace.isDemo ? "Yes" : "No"}</p>
        </div>
      </Card>

      <Card>
        <CardHeader title="Current Access" description={state.workspace.isDemo ? "Role shown by the demo permission model" : "Role from Supabase workspace membership"} />
        <div className="space-y-2 p-4 text-[12px] text-on-surface-variant">
          <p><strong>Role:</strong> {ROLE_LABELS[state.role]}</p>
          <p>
            <strong>Read-only access:</strong>{" "}
            {state.role === "ca" ? "Yes" : "No"}
          </p>
        </div>
      </Card>

      <Card>
        <CardHeader title="Recent Activity" description="Audit trail of workspace changes" />
        <div className="max-h-64 overflow-y-auto p-4">
          {auditEntries.length > 0 ? (
            auditEntries.map((entry) => (
              <div key={entry.id} className="border-b border-outline-variant p-2 last:border-0">
                <p className="text-[11px] text-on-surface-variant">
                  {entry.at} · {entry.actor}
                </p>
                <p className="text-[12px] font-medium text-on-surface">{entry.action}</p>
                <p className="text-[12px] text-on-surface-variant">{entry.detail}</p>
              </div>
            ))
          ) : (
            <p className="text-[12px] text-on-surface-variant">No audit entries yet.</p>
          )}
        </div>
      </Card>
    </div>
  );
}
