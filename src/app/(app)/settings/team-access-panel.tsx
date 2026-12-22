"use client";

import { useCallback, useEffect, useState } from "react";
import { Card, CardHeader, Input, Label, primaryButtonClass } from "@/components/ui";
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
  if (member.status === "active") return "Active";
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

  return (
    <Card>
      <CardHeader
        title="Team access"
        description="Invite a teammate by email. Choose Staff for daily records or CA reviewer for read-only review access."
      />
      <div className="space-y-4 p-5">
        <form className="grid gap-3 sm:grid-cols-[1fr_190px_auto] sm:items-end" onSubmit={(event) => {
          event.preventDefault();
          void sendAction("POST", { email, role: inviteRole });
        }}>
          <div>
            <Label htmlFor="team-invite-email">Teammate email</Label>
            <Input id="team-invite-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@example.com" />
          </div>
          <div>
            <Label htmlFor="team-invite-role">Workspace role</Label>
            <select id="team-invite-role" className="mt-1 h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-sm" value={inviteRole} onChange={(event) => setInviteRole(event.target.value as "staff" | "ca")}>
              <option value="staff">Staff</option>
              <option value="ca">CA reviewer</option>
            </select>
          </div>
          <button type="submit" className={primaryButtonClass} disabled={saving}>{saving ? "Saving…" : "Invite teammate"}</button>
        </form>
        <p className="text-xs leading-5 text-on-surface-variant">Existing Cresco accounts are added immediately and receive a sign-in email. New invitees get an invitation link, set a password, and join this workspace without setting up a separate business profile. If an invitation email fails, use Resend invitation after checking your Supabase Auth SMTP or Brevo email settings.</p>

        {error ? <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">{error}</div> : null}
        {notice ? <div className="rounded-lg border border-success-container bg-success-container px-3 py-2 text-sm text-on-success-container" role="status">{notice}</div> : null}

        <div className="overflow-x-auto rounded-xl border border-outline-variant">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead className="bg-surface-container-low text-xs text-on-surface-variant">
              <tr><th className="px-3 py-2.5">Member</th><th className="px-3 py-2.5">Role</th><th className="px-3 py-2.5">Access</th><th className="px-3 py-2.5 text-right">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {members.map((member) => (
                <tr key={member.id}>
                  <td className="px-3 py-3 font-medium text-on-surface">{member.email || (member.role === "owner" ? "You (Owner)" : "Workspace member")}</td>
                  <td className="px-3 py-3">
                    {member.role === "owner" ? ROLE_LABELS.owner : (
                      <select aria-label={`Role for ${member.email ?? "member"}`} className="h-9 rounded-lg border border-outline-variant bg-surface-container-lowest px-2 text-xs" value={member.role} disabled={saving || member.status === "removed"} onChange={(event) => void sendAction("PATCH", { memberId: member.id, role: event.target.value })}>
                        <option value="staff">Staff</option><option value="ca">CA reviewer</option>
                      </select>
                    )}
                  </td>
                  <td className="px-3 py-3 text-xs text-on-surface-variant">
                    <span title={member.invitation_error ?? undefined}>{invitationStatus(member)}</span>
                  </td>
                  <td className="px-3 py-3 text-right">
                    {member.role !== "owner" && member.status !== "removed" ? (
                      <div className="inline-flex flex-wrap items-center justify-end gap-2">
                        {member.status === "invited" && member.email ? (
                          <button type="button" className="rounded-lg border border-outline-variant px-3 py-1.5 text-xs font-bold text-primary hover:bg-surface-container-low disabled:opacity-50" disabled={saving} onClick={() => void sendAction("POST", { email: member.email ?? "", role: member.role })}>Resend</button>
                        ) : null}
                        <button type="button" className="rounded-lg border border-outline-variant px-3 py-1.5 text-xs font-bold text-on-surface-variant hover:bg-surface-container-low disabled:opacity-50" disabled={saving} onClick={() => void sendAction("DELETE", { memberId: member.id })}>{member.status === "invited" ? "Cancel invite" : "Remove access"}</button>
                      </div>
                    ) : <span className="text-xs text-on-surface-variant">—</span>}
                  </td>
                </tr>
              ))}
              {!loading && !error && members.length === 0 ? <tr><td colSpan={4} className="px-3 py-6 text-center text-sm text-on-surface-variant">No workspace members found.</td></tr> : null}
              {loading ? <tr><td colSpan={4} className="px-3 py-6 text-center text-sm text-on-surface-variant">Loading team access…</td></tr> : null}
            </tbody>
          </table>
        </div>
        {error ? <button type="button" className="text-xs font-bold text-primary hover:underline disabled:opacity-50" disabled={loading} onClick={() => void refresh()}>{loading ? "Retrying…" : "Retry loading team"}</button> : null}
        <p className="text-[11px] leading-4 text-on-surface-variant">Staff can maintain daily records. CA reviewers can read records and review the CA pack. Only the Owner can change team access.</p>
      </div>
    </Card>
  );
}
