"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card, CardHeader, Input, Label } from "@/components/ui";
import { cn } from "@/lib/cn";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isDemoMode } from "@/lib/supabase/config";
import { ROLE_LABELS } from "@/lib/permissions";
import { roleHome } from "@/lib/auth-destination";

type InviteState = "checking" | "ready" | "error";

export default function AcceptInvitePage() {
  const router = useRouter();
  const [inviteState, setInviteState] = useState<InviteState>("checking");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"staff" | "ca" | null>(null);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    const prepareInvitation = async () => {
      if (isDemoMode()) {
        setError("Team invitations are available in a live Supabase workspace, not Demo Mode.");
        setInviteState("error");
        return;
      }

      try {
        const supabase = createSupabaseBrowserClient();
        const url = new URL(window.location.href);
        const tokenHash = url.searchParams.get("token_hash");
        const authType = url.searchParams.get("type");
        const code = url.searchParams.get("code");
        const hash = new URLSearchParams(url.hash.replace(/^#/, ""));
        const hashError = hash.get("error_description") || hash.get("error");
        const hashAccessToken = hash.get("access_token");
        const hashRefreshToken = hash.get("refresh_token");

        if (hashError) {
          throw new Error("This invitation link is invalid or has expired. Ask the workspace Owner to resend it.");
        }

        if (tokenHash) {
          if (authType !== "invite" && authType !== "magiclink") {
            throw new Error("This link is not a Cresco team invitation.");
          }
          const { error: verifyError } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: authType,
          });
          if (verifyError) {
            throw new Error("This invitation link is invalid or has expired. Ask the workspace Owner to resend it.");
          }
          window.history.replaceState({}, "", url.pathname);
        } else if (code) {
          const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
          if (exchangeError) throw exchangeError;
          window.history.replaceState({}, "", url.pathname);
        } else if (hashAccessToken && hashRefreshToken) {
          const { data: { session: currentSession } } = await supabase.auth.getSession();
          if (currentSession?.access_token !== hashAccessToken) {
            const { error: sessionError } = await supabase.auth.setSession({
              access_token: hashAccessToken,
              refresh_token: hashRefreshToken,
            });
            if (sessionError) {
              throw new Error("This invitation link is invalid or has expired. Ask the workspace Owner to resend it.");
            }
          }
          window.history.replaceState({}, "", url.pathname);
        }

        const { data: { user }, error: userError } = await supabase.auth.getUser();
        if (userError) throw userError;
        if (!user) throw new Error("Open the invitation link from your email again. If it has expired, ask the Owner to resend it.");

        const { data: invitation, error: invitationError } = await supabase
          .from("workspace_members")
          .select("email, role")
          .eq("user_id", user.id)
          .eq("status", "invited")
          .order("created_at", { ascending: true })
          .limit(1)
          .maybeSingle();
        if (invitationError) throw invitationError;
        if (!invitation) {
          const { data: activeMembership, error: activeError } = await supabase
            .from("workspace_members")
            .select("role")
            .eq("user_id", user.id)
            .eq("status", "active")
            .order("created_at", { ascending: true })
            .limit(1)
            .maybeSingle();
          if (activeError) throw activeError;
          if (activeMembership?.role) {
            router.replace(roleHome(activeMembership.role));
            return;
          }
          throw new Error("There is no pending team invitation for this account. Ask the Owner to send a new invitation.");
        }
        if (!user.email || invitation.email?.toLowerCase() !== user.email.toLowerCase()) {
          throw new Error("This invitation belongs to a different email address. Open it using the invited account.");
        }
        if (invitation.role !== "staff" && invitation.role !== "ca") {
          throw new Error("This invitation has an unsupported workspace role. Ask the Owner to resend it.");
        }
        if (active) {
          setEmail(user.email);
          setRole(invitation.role as "staff" | "ca");
          setInviteState("ready");
        }
      } catch (cause) {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Could not verify this team invitation.");
          setInviteState("error");
        }
      }
    };

    void prepareInvitation();
    return () => { active = false; };
  }, [router]);

  async function finishAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (password.length < 8) {
      setError("Choose a password with at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }

    setSaving(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: passwordError } = await supabase.auth.updateUser({ password });
      if (passwordError) throw passwordError;

      const { data: workspaceId, error: acceptError } = await supabase.rpc("accept_workspace_invitation");
      if (acceptError) throw acceptError;
      if (!workspaceId) throw new Error("The invitation could not be activated. Ask the Owner to check or resend it.");

      router.replace(roleHome(role ?? "staff"));
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not complete your Cresco account setup.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md p-8">
        <CardHeader
          title="Join a Cresco workspace"
          description={role ? `You were invited as ${ROLE_LABELS[role]}. Set a password to finish joining this business.` : "Verify your invitation to join the business workspace."}
        />
        {inviteState === "checking" ? <p className="mt-5 text-sm text-on-surface-variant">Checking your invitation…</p> : null}
        {email ? <p className="mt-4 rounded-lg bg-surface-container-low px-3 py-2 text-sm text-on-surface">Invited email: <strong>{email}</strong></p> : null}
        {error ? <div className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800" role="alert">{error}</div> : null}
        {inviteState === "ready" ? (
          <form onSubmit={finishAccount} className="mt-5 grid gap-4">
            <div>
              <Label htmlFor="invite-password">Create a password</Label>
              <Input id="invite-password" type="password" autoComplete="new-password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required />
            </div>
            <div>
              <Label htmlFor="invite-password-confirm">Confirm password</Label>
              <Input id="invite-password-confirm" type="password" autoComplete="new-password" minLength={8} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required />
            </div>
            <button type="submit" disabled={saving} className={cn("inline-flex h-11 items-center justify-center rounded-lg bg-primary px-4 text-sm font-bold text-on-primary hover:bg-primary-container disabled:cursor-not-allowed disabled:opacity-50")}>
              {saving ? "Joining workspace…" : "Set password and join"}
            </button>
          </form>
        ) : null}
        {inviteState === "error" ? <Link href="/auth/login" className="mt-5 inline-flex text-sm font-bold text-primary hover:underline">Go to sign in</Link> : null}
        <p className="mt-5 text-xs leading-5 text-on-surface-variant">This invitation joins the Owner’s business workspace. You do not need to create a separate business profile.</p>
      </Card>
    </main>
  );
}
