"use client";

import { Crown, ShieldCheck, UserRoundCheck, Users } from "lucide-react";
import { useDemo } from "@/components/demo-provider";
import { AccessDenied, Badge, Card, CardHeader, PageHeader } from "@/components/ui";
import { can, ROLE_LABELS } from "@/lib/permissions";
import type { Role } from "@/lib/types";
import { TeamAccessPanel } from "../settings/team-access-panel";

const roleIcons: Record<Role, typeof Crown> = { owner: Crown, staff: UserRoundCheck, ca: ShieldCheck };
const roleTags: Record<Role, string> = { owner: "Full access", staff: "Operations", ca: "Read-only" };

export default function TeamAccessPage() {
  const { state } = useDemo();
  if (!can(state.role, "view:settings")) return <AccessDenied role={ROLE_LABELS[state.role]} />;

  return (
    <div className="team-access-page">
      <PageHeader eyebrow="Workspace controls" title="Team Access" description={`Control who can record daily operations or review GST reports in ${state.workspace.tradeName}.`} />
      <section className="team-access-intro">
        <div>
          <h2>Manage team &amp; CA access</h2>
          <p>Assign an appropriate workspace role and review each member’s invitation and access status.</p>
        </div>
        <span className="team-access-workspace"><Users aria-hidden /> {state.workspace.tradeName}</span>
      </section>

      <section className="team-role-grid" aria-label="Workspace roles">
        {(["owner", "staff", "ca"] as Role[]).map((role) => {
          const Icon = roleIcons[role];
          return (
            <Card key={role} className="team-role-card">
              <div className="team-role-card-heading">
                <h3>{role === "ca" ? "CA Reviewer" : ROLE_LABELS[role]}</h3>
                <Badge tone={role === "owner" ? "primary" : role === "staff" ? "success" : "warning"}>{roleTags[role]}</Badge>
              </div>
              <div className="team-role-description">
                <Icon aria-hidden />
                <p>{role === "owner"
                  ? "Full business management access, including financial figures, cash balances, team permissions and workspace settings."
                  : role === "staff"
                    ? "Daily operational work such as sales, purchases, inventory and expenses. Sensitive profit and owner settings remain restricted."
                    : "Read-only access to applicable accounting information, GST summaries, reconciliation and CA Pack working papers."}</p>
              </div>
            </Card>
          );
        })}
      </section>

      {state.workspace.isDemo ? (
        <Card className="team-access-demo-note">
          <CardHeader title="Live team directory" description="Member invitations are available for a Supabase workspace." />
          <p>This demo workspace stores its sample data in this browser and does not send invitations. Connect a live workspace to manage real members and CA access.</p>
        </Card>
      ) : state.role === "owner" ? (
        <TeamAccessPanel workspaceId={state.workspace.id} role={state.role} />
      ) : null}
    </div>
  );
}
