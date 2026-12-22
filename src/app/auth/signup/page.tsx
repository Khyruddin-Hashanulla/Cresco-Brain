"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { Card, Input, Label } from "@/components/ui";
import { cn } from "@/lib/cn";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isDemoMode } from "@/lib/supabase/config";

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
          emailRedirectTo: `${window.location.origin}/auth/login`,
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
    <main className="min-h-screen bg-[#f7f8f6] px-4 py-8 text-[#17251f] sm:py-14">
      <div className="mx-auto max-w-2xl">
        <Link href="/" className="inline-flex items-center gap-2 text-sm font-bold text-[#557064] hover:text-[#173e30]"><ArrowLeft className="size-4" /> Cresco home</Link>
        <Card className="mt-6 overflow-hidden border-[#e4ebe6] bg-white shadow-[0_24px_80px_-40px_rgba(23,62,48,.3)]">
          <div className="bg-[#173e30] px-6 py-7 text-white sm:px-9">
            <p className="text-xs font-bold uppercase tracking-[.18em] text-[#a9d4bd]">Create your account · Step 1 of 2</p>
            <h1 className="mt-3 font-display text-3xl font-extrabold tracking-tight">Manage your business</h1>
            <p className="mt-2 text-sm leading-6 text-white/70">Start with your account and business identity. You’ll add more details in the next step.</p>
            <div className="mt-6 flex gap-2"><span className="h-1.5 flex-1 rounded-full bg-[#8dc7a7]"/><span className="h-1.5 flex-1 rounded-full bg-white/20"/></div>
          </div>
          <form onSubmit={handleSubmit} className="grid gap-5 px-6 py-7 sm:grid-cols-2 sm:px-9">
            {error ? <div className="sm:col-span-2 rounded-xl bg-red-50 p-4 text-sm text-red-700" role="alert">{error}</div> : null}
            {notice ? <div className="sm:col-span-2 rounded-xl bg-emerald-50 p-4 text-sm leading-6 text-emerald-800" role="status">{notice} <Link className="font-bold underline" href="/auth/login">Sign in</Link></div> : null}
            <div><Label htmlFor="first-name">First name</Label><Input id="first-name" autoComplete="given-name" value={form.firstName} onChange={(event) => setForm({ ...form, firstName: event.target.value })} required /></div>
            <div><Label htmlFor="last-name">Last name</Label><Input id="last-name" autoComplete="family-name" value={form.lastName} onChange={(event) => setForm({ ...form, lastName: event.target.value })} required /></div>
            <div className="sm:col-span-2"><Label htmlFor="business-name">Business name</Label><Input id="business-name" autoComplete="organization" value={form.businessName} onChange={(event) => setForm({ ...form, businessName: event.target.value })} required /></div>
            <div className="sm:col-span-2"><Label htmlFor="business-email">Business email</Label><Input id="business-email" type="email" autoComplete="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required /></div>
            <div><Label htmlFor="password">Password</Label><Input id="password" type="password" autoComplete="new-password" minLength={8} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required /></div>
            <div><Label htmlFor="confirm-password">Confirm password</Label><Input id="confirm-password" type="password" autoComplete="new-password" minLength={8} value={form.confirmPassword} onChange={(event) => setForm({ ...form, confirmPassword: event.target.value })} required /></div>
            <div className="mt-2 flex flex-col-reverse gap-3 sm:col-span-2 sm:flex-row sm:items-center sm:justify-between">
              <Link href="/auth/login" className="text-center text-sm font-bold text-[#557064] hover:underline sm:text-left">Already have an account? Sign in</Link>
              <button type="submit" disabled={loading} className={cn("inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[#173e30] px-6 text-sm font-bold text-white transition hover:bg-[#235a43] disabled:cursor-not-allowed disabled:opacity-60")}>{loading ? "Creating account…" : "Create account"}<ArrowRight className="size-4" /></button>
            </div>
            <p className="sm:col-span-2 flex items-start gap-2 text-xs leading-5 text-[#829187]"><Check className="mt-0.5 size-4 shrink-0 text-[#348568]" />Your account is a Customer account. Business Owner, Staff and CA permissions apply inside your workspace.</p>
            <p className="sm:col-span-2 text-center text-xs leading-5 text-[#557064]">Invited to a team? Open the invitation link from your email to join the existing workspace instead.</p>
          </form>
        </Card>
      </div>
    </main>
  );
}
