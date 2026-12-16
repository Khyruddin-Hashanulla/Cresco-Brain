"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Card, CardHeader, Input, Label } from "@/components/ui";
import { cn } from "@/lib/cn";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isDemoMode } from "@/lib/supabase/config";

async function signedInDestination(supabase: ReturnType<typeof createSupabaseBrowserClient>, user: { id: string; user_metadata?: Record<string, unknown> }) {
  const { data: profile } = await supabase.from("profiles").select("platform_role").eq("id", user.id).maybeSingle();
  if (profile?.platform_role === "admin") return "/admin/panel";
  return user.user_metadata?.business_profile_complete === true ? "/dashboard" : "/onboarding";
}

export default function LoginPage() {
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState(false);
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
    setNotice("");
    setLoading(true);

    try {
      if (isDemoMode()) {
        setError("Live sign-in is unavailable while Demo Mode is enabled. Set NEXT_PUBLIC_DEMO_MODE=false and restart the server.");
        return;
      }

      const supabase = createSupabaseBrowserClient();
      if (recoveryMode) {
        const { error: recoveryError } = await supabase.auth.resetPasswordForEmail(
          form.email.trim(),
          { redirectTo: `${window.location.origin}/auth/update-password` },
        );
        if (recoveryError) {
          setError(recoveryError.message);
          return;
        }
        setNotice("If an account exists for that email, a password reset link is on its way.");
        return;
      }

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
    <main className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-md">
        <Link href="/" className="mb-5 inline-flex items-center gap-2 text-sm font-bold text-on-surface-variant transition hover:text-primary">
          <ArrowLeft className="size-4" aria-hidden />
          Cresco home
        </Link>
        <Card className="w-full p-8">
          <CardHeader
            title={recoveryMode ? "Reset your password" : "Sign in to your workspace"}
            description={recoveryMode ? "We’ll email you a secure password reset link." : "Access your Cresco Seller Ledger"}
          />
          {error && (
            <div className={cn("bg-error-container text-error-container p-3 rounded-md mt-4 text-[12px]", "bg-red-500/10 text-red-500")} role="alert">
              {error}
            </div>
          )}
          {notice ? <div className="mt-4 rounded-md bg-emerald-500/10 p-3 text-[12px] text-emerald-700" role="status">{notice}</div> : null}
          <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-4 mt-6">
            <div>
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                value={form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
                required
              />
            </div>
            {!recoveryMode ? <div>
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                value={form.password}
                onChange={(event) => setForm({ ...form, password: event.target.value })}
                type="password"
                autoComplete="current-password"
                required
              />
            </div> : null}
            <div className="mt-2 grid gap-4">
              <button
                type="submit"
                disabled={loading}
                className={cn("inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 text-[14px] font-bold text-on-primary transition-colors hover:bg-primary-container disabled:cursor-not-allowed disabled:opacity-50")}
              >
                {loading ? "Please wait…" : recoveryMode ? "Send reset link" : "Sign in"}
              </button>
              {!recoveryMode ? <p className="text-center text-sm text-on-surface-variant">New to Cresco? <Link href="/auth/signup" className="font-bold text-primary hover:underline">Create account</Link></p> : null}
            </div>
            <button
              type="button"
              onClick={() => {
                setRecoveryMode((mode) => !mode);
                setError("");
                setNotice("");
              }}
              className="justify-self-start text-[12px] font-bold text-primary hover:underline"
            >
              {recoveryMode ? "Back to sign in" : "Forgot password?"}
            </button>
          </form>
        </Card>
      </div>
    </main>
  );
}
