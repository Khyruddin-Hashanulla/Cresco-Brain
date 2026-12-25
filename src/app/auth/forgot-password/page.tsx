"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, WalletCards } from "lucide-react";
import { Card, Input, Label } from "@/components/ui";
import { createSupabaseImplicitAuthClient } from "@/lib/supabase/client";
import { isDemoMode } from "@/lib/supabase/config";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (isDemoMode()) {
      setError("Password reset is unavailable while Demo Mode is enabled. Configure Supabase and turn off Demo Mode to reset a live account.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createSupabaseImplicitAuthClient();
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/auth/update-password`,
      });
      if (resetError) {
        setError(resetError.message);
        return;
      }
      setNotice("If an account exists for that email, a password reset link is on its way.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send a reset link. Check your Supabase configuration and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="account-theme flex min-h-screen items-center justify-center bg-[#f4f7fa] px-4 py-10 text-[#192b39]">
      <div className="w-full max-w-sm">
        <Link href="/" className="mb-4 inline-flex items-center gap-2.5 text-sm font-bold text-[#192b39]">
          <span className="flex size-7 items-center justify-center rounded-md bg-[#087c76] text-white"><WalletCards className="size-4" aria-hidden /></span>
          Cresco Brain
        </Link>
        <Card className="border-[#dce3e9] bg-white p-5 shadow-[0_8px_28px_-22px_rgba(20,52,73,.35)] sm:p-6">
          <h1 className="font-display text-lg font-bold tracking-tight">Forgot password?</h1>
          <p className="mt-1 text-xs leading-5 text-[#526578]">Enter the email address linked to your account and we’ll send you a password reset link.</p>

          {error ? <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs leading-5 text-red-800" role="alert">{error}</div> : null}
          {notice ? <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs leading-5 text-emerald-800" role="status">{notice}</div> : null}

          <form onSubmit={handleSubmit} className="mt-5 grid gap-3">
            <div>
              <Label htmlFor="reset-email">Email address</Label>
              <Input id="reset-email" type="email" autoComplete="email" autoCapitalize="none" required value={email} onChange={(event) => setEmail(event.target.value)} className="mt-1 h-10 w-full rounded-lg border border-[#dce3e9] bg-white px-3 text-sm text-[#192b39] shadow-none outline-none transition-colors placeholder:text-[#687b8a] focus:border-[#087c76]" />
            </div>
            <button type="submit" disabled={loading} className="inline-flex h-10 items-center justify-center rounded-lg bg-[#087c76] px-4 text-xs font-bold text-white transition hover:bg-[#066c67] disabled:cursor-not-allowed disabled:opacity-50">
              {loading ? "Sending…" : "Send reset link"}
            </button>
          </form>

          <div className="mt-3 border-t border-[#e5ebef] pt-3 text-center">
            <Link href="/auth/login" className="inline-flex items-center gap-1.5 text-xs font-bold text-[#087c76] hover:underline"><ArrowLeft className="size-3.5" aria-hidden />Back to sign in</Link>
          </div>
        </Card>
      </div>
    </main>
  );
}
