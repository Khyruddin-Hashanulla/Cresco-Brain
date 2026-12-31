"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, CheckCircle2 } from "lucide-react";
import BrandLogo from "@/components/brand-logo";
import { Card, Input, inputClass, Label } from "@/components/ui";
import { cn } from "@/lib/cn";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isDemoMode } from "@/lib/supabase/config";
import { GoogleAuthButton } from "@/components/google-auth-button";

export default function SignupPage() {
  const [form, setForm] = useState({ firstName: "", lastName: "", businessName: "", email: "", password: "", confirmPassword: "" });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setNotice("");
    if (isDemoMode()) {
      setError("Account creation is unavailable in Demo Mode. Set NEXT_PUBLIC_DEMO_MODE=false and configure Supabase to enable live accounts.");
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError("The passwords do not match.");
      return;
    }
    if (form.password.length < 8) {
      setError("Use a password with at least 8 characters.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const fullName = `${form.firstName.trim()} ${form.lastName.trim()}`;
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: form.email.trim(),
        password: form.password,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback?next=/onboarding`,
          data: { first_name: form.firstName.trim(), last_name: form.lastName.trim(), full_name: fullName, business_name: form.businessName.trim() },
        },
      });
      if (signUpError) {
        setError(signUpError.message);
        return;
      }
      if (!data.user) {
        setError("Supabase did not return a user account. Please try again.");
        return;
      }
      if (!data.session) {
        setNotice("Your account is created. Confirm your email, then sign in to complete your business profile.");
        return;
      }
      router.replace("/onboarding");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create your account. Check your Supabase configuration and try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="account-theme min-h-svh bg-[#f4f7fa] text-[#192b39]">
      <div className="grid min-h-svh w-full bg-white lg:grid-cols-[.88fr_1.12fr]">
        <section className="flex flex-col justify-between bg-[#143449] px-6 py-7 text-white sm:px-10 sm:py-9 lg:px-12 lg:py-10">
          <div className="flex items-center justify-between gap-4">
            <Link href="/" className="inline-flex items-center gap-2.5 rounded-md text-sm font-bold text-white hover:text-[#b9e9df]">
              <BrandLogo variant="dark" compact height={32} />
              Cresco Brain
            </Link>
            <Link href="/" aria-label="Back to Cresco home" className="rounded-lg p-2 text-white/70 hover:bg-white/10 hover:text-white"><ArrowLeft className="size-4" aria-hidden /></Link>
          </div>

          <div className="my-10 max-w-lg lg:my-0">
            <p className="text-xs font-bold uppercase tracking-[.16em] text-[#9bcfc5]">A simpler way to run your business</p>
            <h1 className="mt-3 font-display text-2xl font-bold tracking-tight sm:text-3xl">Set up your business in a few steps</h1>
            <p className="mt-3 max-w-md text-sm leading-6 text-[#c4d5de]">Whether you sell offline or on a marketplace, Cresco Brain keeps your orders, stock, and GST organized together.</p>
            <div className="mt-6 rounded-xl border border-white/10 bg-white/5 p-4">
              <p className="text-xs font-bold text-white">Guided setup included</p>
              <p className="mt-1 text-xs leading-5 text-[#c4d5de]">After creating your account, choose your GSTIN status and enter your owner capital in the setup flow.</p>
            </div>
          </div>

          <p className="text-[11px] text-[#a9c4d4]">For Indian small businesses and marketplace sellers.</p>
        </section>

        <section className="flex items-center justify-center bg-[#f4f7fa] px-4 py-8 sm:px-8 lg:px-10">
          <Card className="w-full max-w-xl border-[#dce3e9] bg-white p-5 shadow-[0_8px_28px_-22px_rgba(20,52,73,.35)] sm:p-7">
            <div>
              <h2 className="font-display text-xl font-bold tracking-tight text-[#192b39]">Create account</h2>
              <p className="mt-1 text-xs leading-5 text-[#526578]">Start your business workspace or accept an invitation to an existing team.</p>
              <div className="mt-4 flex items-center gap-2 text-[11px] font-semibold text-[#526578]"><span className="flex size-5 items-center justify-center rounded-full bg-[#e5f8f3] text-[#087c76]">1</span>Account details <span className="h-px flex-1 bg-[#dce3e9]"/><span className="size-5 rounded-full border border-[#dce3e9]" aria-hidden />Business setup follows</div>
            </div>

            <div className="mt-5 grid gap-3 sm:col-span-2">
              <GoogleAuthButton onError={setError} />
              <div className="flex items-center gap-3 text-[11px] text-[#687b8a]"><span className="h-px flex-1 bg-[#e5ebef]" />or create an account with email<span className="h-px flex-1 bg-[#e5ebef]" /></div>
            </div>
            <form onSubmit={handleSubmit} className="mt-5 grid gap-x-4 gap-y-3 sm:grid-cols-2">
              {error ? <div className="sm:col-span-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs leading-5 text-red-800" role="alert">{error}</div> : null}
              {notice ? <div className="sm:col-span-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs leading-5 text-emerald-800" role="status">{notice} <Link className="font-bold underline" href="/auth/login">Sign in</Link></div> : null}
              <div><Label htmlFor="first-name">First name</Label><Input id="first-name" autoComplete="given-name" value={form.firstName} onChange={(event) => setForm({ ...form, firstName: event.target.value })} required className={cn(inputClass, "mt-1 h-10 border-[#dce3e9] bg-white text-sm text-[#192b39]")} /></div>
              <div><Label htmlFor="last-name">Last name</Label><Input id="last-name" autoComplete="family-name" value={form.lastName} onChange={(event) => setForm({ ...form, lastName: event.target.value })} required className={cn(inputClass, "mt-1 h-10 border-[#dce3e9] bg-white text-sm text-[#192b39]")} /></div>
              <div className="sm:col-span-2"><Label htmlFor="business-name">Business name</Label><Input id="business-name" autoComplete="organization" value={form.businessName} onChange={(event) => setForm({ ...form, businessName: event.target.value })} required className={cn(inputClass, "mt-1 h-10 border-[#dce3e9] bg-white text-sm text-[#192b39]")} /></div>
              <div className="sm:col-span-2"><Label htmlFor="business-email">Business email</Label><Input id="business-email" type="email" autoComplete="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required className={cn(inputClass, "mt-1 h-10 border-[#dce3e9] bg-white text-sm text-[#192b39]")} /></div>
              <div><Label htmlFor="password">Password</Label><Input id="password" type="password" autoComplete="new-password" minLength={8} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required className={cn(inputClass, "mt-1 h-10 border-[#dce3e9] bg-white text-sm text-[#192b39]")} /></div>
              <div><Label htmlFor="confirm-password">Confirm password</Label><Input id="confirm-password" type="password" autoComplete="new-password" minLength={8} value={form.confirmPassword} onChange={(event) => setForm({ ...form, confirmPassword: event.target.value })} required className={cn(inputClass, "mt-1 h-10 border-[#dce3e9] bg-white text-sm text-[#192b39]")} /></div>
              <button type="submit" disabled={loading} className={cn("mt-1 inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[#087c76] px-5 text-sm font-bold text-white transition hover:bg-[#066c67] disabled:cursor-not-allowed disabled:opacity-60 sm:col-span-2")}>{loading ? "Creating account…" : "Create account & continue"}<ArrowRight className="size-4" /></button>
              <Link href="/auth/login" className="sm:col-span-2 border-t border-[#e5ebef] pt-4 text-center text-xs font-semibold text-[#526578] hover:text-[#087c76]">Already have an account? <span className="font-bold text-[#087c76]">Sign in</span></Link>
              <p className="flex items-start gap-2 text-[11px] leading-5 text-[#687b8a] sm:col-span-2"><Check className="mt-0.5 size-4 shrink-0 text-[#087c76]" aria-hidden />Your account is a Customer account. Business Owner, Staff, and CA permissions apply inside your workspace.</p>
              <p className="flex items-start gap-2 text-[11px] leading-5 text-[#526578] sm:col-span-2"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#087c76]" aria-hidden />Invited to a team? Open the invitation link from your email to join the existing workspace instead.</p>
            </form>
          </Card>
        </section>
      </div>
    </main>
  );
}
