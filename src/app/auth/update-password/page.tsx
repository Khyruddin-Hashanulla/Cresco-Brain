"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, WalletCards } from "lucide-react";
import { Card, Input, Label } from "@/components/ui";
import { cn } from "@/lib/cn";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { signedInDestination } from "@/lib/auth-destination";
import { isDemoMode } from "@/lib/supabase/config";

export default function UpdatePasswordPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [accountEmail, setAccountEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const passwordHasMinimumLength = password.length >= 8;
  const passwordHasNumberOrSymbol = /[0-9\W_]/.test(password);

  useEffect(() => {
    let active = true;

    const prepareRecovery = async () => {
      if (isDemoMode()) {
        setError("Password recovery is unavailable while Demo Mode is enabled.");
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
        const hashType = hash.get("type");
        let recoveryVerified = false;

        if (hashError) {
          throw new Error("This reset link is invalid or has expired. Request a new one.");
        }

        if (tokenHash) {
          if (authType !== "recovery") throw new Error("This link is not a password reset link.");
          const { error: verifyError } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: "recovery",
          });
          if (verifyError) throw new Error("This reset link is invalid or has expired. Request a new one.");
          window.history.replaceState({}, "", url.pathname);
          recoveryVerified = true;
        } else if (code) {
          const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
          if (exchangeError) {
            if (/verifier|pkce/i.test(exchangeError.message)) {
              throw new Error("This reset link was opened in a different browser. Request a new reset link and try again.");
            }
            throw new Error("This reset link is invalid or has expired. Request a new one.");
          }
          window.history.replaceState({}, "", url.pathname);
          recoveryVerified = true;
        } else if (hashAccessToken && hashRefreshToken) {
          if (hashType !== "recovery") throw new Error("This link is not a password reset link.");
          const { data: { session: currentSession } } = await supabase.auth.getSession();
          if (currentSession?.access_token !== hashAccessToken) {
            const { error: sessionError } = await supabase.auth.setSession({
              access_token: hashAccessToken,
              refresh_token: hashRefreshToken,
            });
            if (sessionError) throw new Error("This reset link is invalid or has expired. Request a new one.");
          }
          window.history.replaceState({}, "", url.pathname);
          recoveryVerified = true;
        }

        if (!recoveryVerified) {
          throw new Error("Open the password reset link from your email. If it has expired, request a new one.");
        }

        const { data, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        if (!data.session) throw new Error("This reset link is invalid or has expired. Request a new one.");
        if (active) {
          setAccountEmail(data.session.user.email ?? "");
          setReady(true);
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Could not verify this password reset link.");
      }
    };

    void prepareRecovery();
    return () => { active = false; };
  }, []);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");

    if (password.length < 8) {
      setError("Use a password with at least 8 characters.");
      return;
    }
    if (!passwordHasNumberOrSymbol) {
      setError("Include at least one number or symbol in your password.");
      return;
    }
    if (password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        setError(updateError.message);
        return;
      }
      const { data: { user } } = await supabase.auth.getUser();
      router.replace(user ? await signedInDestination(supabase, user) : "/auth/login");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update your password.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="account-theme flex min-h-screen items-center justify-center bg-[#f4f7fa] px-4 py-10 text-[#192b39]">
      <div className="w-full max-w-sm">
        <Link href="/" className="mb-4 inline-flex items-center gap-2.5 text-sm font-bold text-[#192b39]">
          <span className="flex size-7 items-center justify-center rounded-md bg-[#087c76] text-white"><WalletCards className="size-4" aria-hidden /></span>
          Cresco Brain
        </Link>
        <Card className="border-[#dce3e9] bg-white p-5 shadow-[0_8px_28px_-22px_rgba(20,52,73,.35)] sm:p-6">
        <h1 className="font-display text-lg font-bold tracking-tight">Set a new password</h1>
        <p className="mt-1 text-xs leading-5 text-[#526578]">Choose a strong password{accountEmail ? <> for <strong className="font-semibold text-[#192b39]">{accountEmail}</strong></> : " for your Cresco account"}.</p>
        {error ? (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs leading-5 text-red-800" role="alert">
            <p>{error}</p>
            <Link href="/auth/forgot-password" className="mt-2 inline-flex font-bold text-[#087c76] hover:underline">
              Request a new reset link
            </Link>
          </div>
        ) : null}
        {ready ? (
          <form onSubmit={handleSubmit} className="mt-4 grid gap-3">
            <div>
              <Label htmlFor="new-password">New password</Label>
              <Input id="new-password" type="password" autoComplete="new-password" minLength={8} placeholder="At least 8 characters" value={password} onChange={(event) => setPassword(event.target.value)} required className="mt-1 h-10 w-full rounded-lg border border-[#dce3e9] bg-white px-3 text-sm text-[#192b39] shadow-none outline-none transition-colors placeholder:text-[#687b8a] focus:border-[#087c76]" />
            </div>
            <div>
              <Label htmlFor="confirm-password">Confirm new password</Label>
              <Input id="confirm-password" type="password" autoComplete="new-password" minLength={8} placeholder="Re-enter password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required className="mt-1 h-10 w-full rounded-lg border border-[#dce3e9] bg-white px-3 text-sm text-[#192b39] shadow-none outline-none transition-colors placeholder:text-[#687b8a] focus:border-[#087c76]" />
            </div>
            <div className="grid gap-1 rounded-lg border border-[#e5ebef] bg-[#f7f9fb] p-3 text-[11px] text-[#526578]">
              <p className={`flex items-center gap-2 ${passwordHasMinimumLength ? "text-[#198754]" : ""}`}><CheckCircle2 className={`size-3.5 ${passwordHasMinimumLength ? "text-[#198754]" : "text-[#9aa8b3]"}`} aria-hidden />At least 8 characters</p>
              <p className={`flex items-center gap-2 ${passwordHasNumberOrSymbol ? "text-[#198754]" : ""}`}><CheckCircle2 className={`size-3.5 ${passwordHasNumberOrSymbol ? "text-[#198754]" : "text-[#9aa8b3]"}`} aria-hidden />Includes at least 1 number or symbol</p>
            </div>
            <button type="submit" disabled={loading} className={cn("mt-0.5 inline-flex h-10 items-center justify-center rounded-lg bg-[#087c76] px-4 text-xs font-bold text-white transition hover:bg-[#066c67] disabled:cursor-not-allowed disabled:opacity-50")}>
              {loading ? "Saving…" : "Update password"}
            </button>
          </form>
        ) : !error ? <p className="mt-4 rounded-lg bg-[#f7f9fb] p-3 text-xs text-[#526578]" role="status">Verifying your secure reset link…</p> : null}
        </Card>
      </div>
    </main>
  );
}
