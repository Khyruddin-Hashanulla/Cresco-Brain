"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, ShieldCheck, UserRoundCheck, WalletCards } from "lucide-react";
import { Card, Input, Label } from "@/components/ui";
import { cn } from "@/lib/cn";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isDemoMode } from "@/lib/supabase/config";
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from "@/lib/permissions";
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
    <main className="account-theme min-h-screen bg-[#e9eef2] p-3 text-[#192b39] sm:p-5 lg:p-7">
      <div className="mx-auto grid min-h-[calc(100svh-1.5rem)] max-w-[1440px] overflow-hidden rounded-2xl border border-[#dce3e9] bg-white shadow-[0_20px_65px_-40px_rgba(20,52,73,.4)] sm:min-h-[calc(100svh-2.5rem)] lg:min-h-[calc(100svh-3.5rem)] lg:grid-cols-[.88fr_1.12fr]">
        <section className="flex flex-col justify-between bg-[#143449] px-6 py-7 text-white sm:px-10 sm:py-9 lg:px-12 lg:py-10">
          <Link href="/" className="inline-flex items-center gap-2.5 self-start rounded-md text-sm font-bold text-white hover:text-[#b9e9df]">
            <span className="flex size-9 items-center justify-center rounded-lg bg-[#087c76]"><WalletCards className="size-5" aria-hidden /></span>
            Cresco Brain
          </Link>

          <div className="my-10 max-w-lg lg:my-0">
            <span className="inline-flex rounded-full bg-[#087c76] px-3 py-1 text-xs font-bold">Team invitation</span>
            <h1 className="mt-4 font-display text-2xl font-bold tracking-tight sm:text-3xl">You’ve been invited to a Cresco workspace</h1>
            <p className="mt-3 text-sm leading-6 text-[#c4d5de]">Accept the invitation using the email address it was sent to, then create your sign-in password.</p>
            {role ? <div className="mt-6 rounded-xl border border-white/10 bg-white/5 p-4">
              <div className="flex items-center gap-2 text-sm font-bold"><span className="flex size-8 items-center justify-center rounded-lg bg-white/10">{role === "staff" ? <UserRoundCheck className="size-4 text-[#79d3c1]" aria-hidden /> : <ShieldCheck className="size-4 text-[#f4cf78]" aria-hidden />}</span>Assigned role: {ROLE_LABELS[role]}</div>
              <p className="mt-3 text-xs leading-5 text-[#c4d5de]">{ROLE_DESCRIPTIONS[role]}</p>
            </div> : inviteState === "checking" ? <p className="mt-6 rounded-xl border border-white/10 bg-white/5 p-4 text-sm text-[#c4d5de]">Checking invitation details…</p> : null}
          </div>

          <p className="flex items-start gap-2 text-xs leading-5 text-[#a9c4d4]"><Building2 className="mt-0.5 size-4 shrink-0" aria-hidden />You join the owner’s existing workspace; no separate business profile is needed.</p>
        </section>

        <section className="flex items-center justify-center bg-[#f4f7fa] px-4 py-8 sm:px-8 lg:px-12">
          <Card className="w-full max-w-xl border-[#dce3e9] bg-white p-5 shadow-[0_8px_28px_-22px_rgba(20,52,73,.35)] sm:p-7">
            <h2 className="font-display text-2xl font-bold tracking-tight">Accept invitation</h2>
            <p className="mt-1 text-sm leading-6 text-[#526578]">Confirm your invited email and set a password to join your team.</p>

            {inviteState === "checking" ? <p className="mt-5 rounded-lg bg-[#f7f9fb] p-3 text-sm text-[#526578]" role="status">Checking your invitation…</p> : null}
            {error ? <div className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm leading-5 text-red-800" role="alert">{error}</div> : null}

            {inviteState === "ready" ? <form onSubmit={finishAccount} className="mt-5 grid gap-4">
              <div>
                <Label htmlFor="invited-email">Invited email</Label>
                <Input id="invited-email" type="email" value={email} readOnly className="mt-1 h-11 w-full rounded-lg border border-[#dce3e9] bg-[#f7f9fb] px-3 text-sm text-[#526578] shadow-none outline-none" />
              </div>
              <div>
                <Label htmlFor="invite-password">Set your password</Label>
                <Input id="invite-password" type="password" autoComplete="new-password" minLength={8} placeholder="At least 8 characters" value={password} onChange={(event) => setPassword(event.target.value)} required className="mt-1 h-11 w-full rounded-lg border border-[#dce3e9] bg-white px-3 text-sm text-[#192b39] shadow-none outline-none transition-colors placeholder:text-[#687b8a] focus:border-[#087c76]" />
              </div>
              <div>
                <Label htmlFor="invite-password-confirm">Confirm password</Label>
                <Input id="invite-password-confirm" type="password" autoComplete="new-password" minLength={8} placeholder="Re-enter password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required className="mt-1 h-11 w-full rounded-lg border border-[#dce3e9] bg-white px-3 text-sm text-[#192b39] shadow-none outline-none transition-colors placeholder:text-[#687b8a] focus:border-[#087c76]" />
              </div>
              <button type="submit" disabled={saving} className={cn("inline-flex h-12 items-center justify-center rounded-lg bg-[#087c76] px-4 text-sm font-bold text-white transition hover:bg-[#066c67] disabled:cursor-not-allowed disabled:opacity-50")}>
                {saving ? "Joining workspace…" : "Accept invitation and join"}
              </button>
            </form> : null}

            {inviteState === "error" ? <Link href="/auth/login" className="mt-4 inline-flex text-sm font-bold text-[#087c76] hover:underline">Go to sign in</Link> : null}
            <p className="mt-5 border-t border-[#e5ebef] pt-4 text-xs leading-5 text-[#526578]">Invitation access is tied to the email address shown above. If it is incorrect or the link has expired, ask the workspace Owner to resend the invitation.</p>
          </Card>
        </section>
      </div>
    </main>
  );
}
