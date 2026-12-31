"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, Eye, EyeOff } from "lucide-react";
import BrandLogo from "@/components/brand-logo";
import { Card, Input, Label } from "@/components/ui";
import { cn } from "@/lib/cn";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isDemoMode } from "@/lib/supabase/config";
import { signedInDestination } from "@/lib/auth-destination";
import { GoogleAuthButton } from "@/components/google-auth-button";

export default function LoginPage() {
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const router = useRouter();

  useEffect(() => {
    if (isDemoMode()) return;
    const supabase = createSupabaseBrowserClient();
    let active = true;
    const redirectIfSignedIn = () => {
      void supabase.auth.getSession().then(({ data }) => {
        if (active && data.session) {
          void signedInDestination(supabase, data.session.user).then((destination) => {
            if (active) router.replace(destination);
          });
        }
      });
    };
    redirectIfSignedIn();
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session && active) {
        void signedInDestination(supabase, session.user).then((destination) => {
          if (active) router.replace(destination);
        });
      }
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [router]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      if (isDemoMode()) {
        setError("Live sign-in is unavailable while Demo Mode is enabled. Set NEXT_PUBLIC_DEMO_MODE=false and restart the server.");
        return;
      }

      const supabase = createSupabaseBrowserClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: form.email.trim(),
        password: form.password,
      });

      if (signInError) {
        setError(signInError.message);
        return;
      }

      const { data } = await supabase.auth.getUser();
      router.replace(data.user ? await signedInDestination(supabase, data.user) : "/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in. Check your Supabase configuration and try again.");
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

          <div className="my-12 max-w-lg lg:my-0">
            <p className="text-xs font-bold uppercase tracking-[.16em] text-[#9bcfc5]">Cresco Seller Ledger</p>
            <h1 className="mt-3 font-display text-2xl font-bold tracking-tight sm:text-3xl">Welcome back to your business hub</h1>
            <p className="mt-3 max-w-md text-sm leading-6 text-[#c4d5de]">Track daily sales, GST, inventory, and marketplace payouts in plain language—no accounting background needed.</p>
            <ul className="mt-7 grid gap-3 text-sm text-[#e2edf2]">
              <li className="flex items-start gap-2.5"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#79d3c1]" aria-hidden />Understand cash and profit in 10 seconds</li>
              <li className="flex items-start gap-2.5"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#79d3c1]" aria-hidden />One-click CA Pack for monthly GST filing</li>
              <li className="flex items-start gap-2.5"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#79d3c1]" aria-hidden />Safe role-based access for staff and CAs</li>
            </ul>
          </div>

          <p className="text-[11px] text-[#a9c4d4]">Built for Indian small businesses and marketplace sellers.</p>
        </section>

        <section className="flex items-center justify-center bg-[#f4f7fa] px-4 py-10 sm:px-8 lg:px-12">
          <Card className="w-full max-w-md border-[#dce3e9] bg-white p-6 shadow-[0_8px_28px_-22px_rgba(20,52,73,.35)] sm:p-8">
            <div>
              <h2 className="font-display text-xl font-bold tracking-tight text-[#192b39]">Sign in</h2>
              <p className="mt-1 text-xs leading-5 text-[#526578]">Enter your email and password to open your workspace.</p>
            </div>

            {error ? <div className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-[12px] leading-5 text-red-800" role="alert">{error}</div> : null}
            <div className="mt-6 grid gap-4">
              <GoogleAuthButton onError={setError} />
              <div className="flex items-center gap-3 text-[11px] text-[#687b8a]"><span className="h-px flex-1 bg-[#e5ebef]" />or sign in with email<span className="h-px flex-1 bg-[#e5ebef]" /></div>
            </div>
            <form onSubmit={handleSubmit} className="mt-6 grid gap-4">
              <div>
                <Label htmlFor="email">Email address</Label>
                <Input id="email" type="email" autoComplete="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required className="mt-1 h-11 w-full rounded-lg border border-[#dce3e9] bg-white px-3 text-sm text-[#192b39] shadow-none outline-none transition-colors placeholder:text-[#687b8a] focus:border-[#087c76]" />
              </div>
              <div>
                <div className="flex items-center justify-between gap-3">
                  <Label htmlFor="password">Password</Label>
                  <Link href="/auth/forgot-password" className="text-[11px] font-bold text-[#087c76] hover:underline">Forgot password?</Link>
                </div>
                <div className="relative mt-1">
                  <Input id="password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} type={showPassword ? "text" : "password"} autoComplete="current-password" required className="h-11 w-full rounded-lg border border-[#dce3e9] bg-white pl-3 pr-11 text-sm text-[#192b39] shadow-none outline-none transition-colors placeholder:text-[#687b8a] focus:border-[#087c76]" />
                  <button type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "Hide password" : "Show password"} className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-[#687b8a] hover:text-[#143449]">{showPassword ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}</button>
                </div>
              </div>

              <button type="submit" disabled={loading} className={cn("mt-1 inline-flex h-11 w-full items-center justify-center rounded-lg bg-[#087c76] px-4 text-sm font-bold text-white transition-colors hover:bg-[#066c67] disabled:cursor-not-allowed disabled:opacity-50")}>
              {loading ? "Please wait…" : "Sign in to workspace"}
              </button>
            </form>

            <div className="mt-5 border-t border-[#e5ebef] pt-4 text-center text-xs text-[#526578]">New to Cresco Brain? <Link href="/auth/signup" className="font-bold text-[#087c76] hover:underline">Create an account</Link></div>
          </Card>
        </section>
      </div>
    </main>
  );
}
