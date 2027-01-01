"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Card, CardHeader, Input, Label, primaryButtonClass } from "@/components/ui";
import { ROLE_LABELS } from "@/lib/permissions";
import type { Role } from "@/lib/types";

type TeamRole = "owner" | "staff" | "ca";
type Member = {
  id: string;
  user_id: string;
  email: string | null;
  role: TeamRole;
  status: "active" | "invited" | "removed";
  created_at: string;
  invitation_sent_at?: string | null;
  invitation_error?: string | null;
};

function invitationStatus(member: Member) {
  if (member.status === "active") return member.invitation_sent_at ? `Accepted · ${new Date(member.invitation_sent_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}` : "Workspace owner";
  if (member.status === "removed") return "Removed";
  if (member.invitation_error) return "Email failed";
  if (member.invitation_sent_at) return "Invitation sent";
  return "Invitation pending";
}

export function TeamAccessPanel({ workspaceId, role }: { workspaceId: string; role: Role }) {
  const [members, setMembers] = useState<Member[]>([]);
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"staff" | "ca">("staff");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/workspace/members?workspaceId=${encodeURIComponent(workspaceId)}`);
      const result = await response.json() as { members?: Member[]; error?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not load team access.");
      setMembers(result.members ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load team access.");
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    if (!workspaceId) return;
    let active = true;
    fetch(`/api/workspace/members?workspaceId=${encodeURIComponent(workspaceId)}`)
      .then(async (response) => {
        const result = await response.json() as { members?: Member[]; error?: string };
        if (!response.ok) throw new Error(result.error ?? "Could not load team access.");
        if (active) {
          setMembers(result.members ?? []);
          setError("");
        }
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load team access.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [workspaceId]);

  async function sendAction(method: "POST" | "PATCH" | "DELETE", body: Record<string, string>) {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/workspace/members?workspaceId=${encodeURIComponent(workspaceId)}`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json() as {
        member?: Member;
        existingAccount?: boolean;
        resent?: boolean;
        emailSent?: boolean;
        warning?: string;
        error?: string;
      };
      if (!response.ok) throw new Error(result.error ?? "The team change could not be saved.");
      if (method === "POST") {
        if (result.existingAccount) {
          setEmail("");
          if (result.emailSent === false) {
            setNotice(result.warning ?? "Access added, but the notification email could not be sent.");
          } else {
            setNotice("Access added. A notification email with sign-in instructions was sent.");
          }
        } else {
          setEmail("");
          setNotice(result.resent
            ? "Invitation email resent. The member can use the new link to set a password and join."
            : "Invitation email sent. The member will get access after accepting it and setting a password.");
        }
      } else if (method === "PATCH") {
        setNotice("Member role updated.");
      } else {
        setNotice("Workspace access removed.");
      }
      await refresh();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "The team change could not be saved.";
      if (method === "POST") await refresh();
      setError(message);
    } finally {
      setSaving(false);
    }
  }

  if (role !== "owner") return null;
  const activeCount = members.filter((member) => member.status === "active").length;
  const pendingCount = members.filter((member) => member.status === "invited").length;

  return (
    <div className="team-directory">
      <Card>
        <CardHeader title="Invite a team member" description="Choose Staff for daily records or CA Reviewer for read-only accounting access." />
        <div className="team-invite-body">
        <form className="grid gap-3 sm:grid-cols-2 sm:items-end lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]" onSubmit={(event) => {
          event.preventDefault();
          void sendAction("POST", { email, role: inviteRole });
        }}>
          <div>
            <Label htmlFor="team-invite-email">Teammate email</Label>
            <Input id="team-invite-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@example.com" />
          </div>
          <div>
            <Label htmlFor="team-invite-role">Workspace role</Label>
            <select id="team-invite-role" className="h-10 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-sm" value={inviteRole} onChange={(event) => setInviteRole(event.target.value as "staff" | "ca")}>
              <option value="staff">Staff</option>
              <option value="ca">CA reviewer</option>
            </select>
          </div>
          <button type="submit" className={`${primaryButtonClass} sm:col-span-2 lg:col-span-1 lg:justify-self-start`} disabled={saving}>{saving ? "Saving…" : "Invite teammate"}</button>
        </form>
        <p className="text-xs leading-5 text-on-surface-variant">Existing Cresco accounts are added immediately and receive a sign-in email. New invitees get an invitation link, set a password, and join this workspace without setting up a separate business profile. If an invitation email fails, use Resend after checking your Supabase Auth SMTP or Brevo email settings.</p>

        {error ? <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">{error}</div> : null}
        {notice ? <div className="rounded-lg border border-success-container bg-success-container px-3 py-2 text-sm text-on-success-container" role="status">{notice}</div> : null}

        </div>
      </Card>

      <Card className="team-members-card">
        <CardHeader title="Team members & invitations" description={loading ? "Loading workspace members…" : `${activeCount} active ${activeCount === 1 ? "member" : "members"} · ${pendingCount} pending ${pendingCount === 1 ? "invitation" : "invitations"}`} />
        <div className="overflow-x-auto">
          <table className="team-members-table">
            <thead><tr><th>Name &amp; email</th><th>Role</th><th>Invitation status</th><th>Access status</th><th className="text-right">Actions</th></tr></thead>
            <tbody>
              {members.map((member) => (
                <tr key={member.id}>
                  <td><strong>{member.email || (member.role === "owner" ? "You (Owner)" : "Workspace member")}</strong>{member.role === "owner" ? <small>Primary owner</small> : null}</td>
                  <td>
                    {member.role === "owner" ? ROLE_LABELS.owner : (
                      <select aria-label={`Role for ${member.email ?? "member"}`} className="h-9 rounded-lg border border-outline-variant bg-surface-container-lowest px-2 text-xs" value={member.role} disabled={saving || member.status === "removed"} onChange={(event) => void sendAction("PATCH", { memberId: member.id, role: event.target.value })}>
                        <option value="staff">Staff</option><option value="ca">CA reviewer</option>
                      </select>
                    )}
                  </td>
                  <td>
                    <span className={`team-invite-status ${member.invitation_error ? "is-error" : member.status === "invited" ? "is-pending" : ""}`} title={member.invitation_error ?? undefined}>{invitationStatus(member)}</span>
                  </td>
                  <td><Badge tone={member.status === "active" ? "success" : member.status === "invited" ? "warning" : "neutral"}>{member.status === "active" ? "Active" : member.status === "invited" ? "Awaiting" : "Removed"}</Badge></td>
                  <td className="text-right">
                    {member.role !== "owner" && member.status !== "removed" ? (
                      <div className="inline-flex flex-wrap items-center justify-end gap-2">
                        {member.status === "invited" && member.email ? (
                          <button type="button" className="rounded-lg border border-outline-variant px-3 py-1.5 text-xs font-bold text-primary hover:bg-surface-container-low disabled:opacity-50" disabled={saving} onClick={() => void sendAction("POST", { email: member.email ?? "", role: member.role })}>Resend invite</button>
                        ) : null}
                        <button type="button" className="rounded-lg border border-outline-variant px-3 py-1.5 text-xs font-bold text-error hover:bg-surface-container-low disabled:opacity-50" disabled={saving} onClick={() => void sendAction("DELETE", { memberId: member.id })}>{member.status === "invited" ? "Revoke" : "Remove access"}</button>
                      </div>
                    ) : <span className="text-xs text-on-surface-variant">—</span>}
                  </td>
                </tr>
              ))}
              {!loading && !error && members.length === 0 ? <tr><td colSpan={5} className="team-table-empty">No workspace members found.</td></tr> : null}
              {loading ? <tr><td colSpan={5} className="team-table-empty">Loading team access…</td></tr> : null}
            </tbody>
          </table>
        </div>
        {error ? <button type="button" className="m-4 text-xs font-bold text-primary hover:underline disabled:opacity-50" disabled={loading} onClick={() => void refresh()}>{loading ? "Retrying…" : "Retry loading team"}</button> : null}
        <p className="team-access-footnote">Staff can maintain daily records. CA reviewers can read records and review the CA pack. Only the Owner can change team access.</p>
      </Card>
    </div>
  );
}
