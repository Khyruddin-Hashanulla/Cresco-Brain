"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card, CardHeader, Input, Label } from "@/components/ui";
import { cn } from "@/lib/cn";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { signedInDestination } from "@/lib/auth-destination";
import { isDemoMode } from "@/lib/supabase/config";

export default function UpdatePasswordPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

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
        if (active) setReady(true);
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
    <div className="min-h-screen flex items-center justify-center p-4">
      <Card className="w-full max-w-md p-8">
        <CardHeader title="Choose a new password" description="Set a new password for your Cresco account." />
        {error ? (
          <div className={cn("mt-4 rounded-md bg-red-500/10 p-3 text-[12px] text-red-500")} role="alert">
            <p>{error}</p>
            <Link href="/auth/login" className="mt-3 inline-flex font-bold text-primary hover:underline">
              Request a new reset link
            </Link>
          </div>
        ) : null}
        {ready ? (
          <form onSubmit={handleSubmit} className="mt-6 grid gap-4">
            <div>
              <Label htmlFor="new-password">New password</Label>
              <Input id="new-password" type="password" autoComplete="new-password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required />
            </div>
            <div>
              <Label htmlFor="confirm-password">Confirm new password</Label>
              <Input id="confirm-password" type="password" autoComplete="new-password" minLength={8} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required />
            </div>
            <button type="submit" disabled={loading} className={cn("inline-flex h-10 items-center justify-center rounded-lg bg-primary px-4 text-[14px] font-bold text-on-primary hover:bg-primary-container disabled:cursor-not-allowed disabled:opacity-50")}>
              {loading ? "Saving…" : "Update password"}
            </button>
          </form>
        ) : null}
      </Card>
    </div>
  );
}
