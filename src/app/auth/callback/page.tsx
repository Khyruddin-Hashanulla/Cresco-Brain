"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isDemoMode } from "@/lib/supabase/config";
import { signedInDestination } from "@/lib/auth-destination";

export default function AuthCallbackPage() {
  const router = useRouter();
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const completeAuth = async () => {
      try {
        if (isDemoMode()) throw new Error("Email confirmation is unavailable in Demo Mode.");
        const supabase = createSupabaseBrowserClient();
        const url = new URL(window.location.href);
        const tokenHash = url.searchParams.get("token_hash");
        const type = url.searchParams.get("type");
        const code = url.searchParams.get("code");
        const hash = new URLSearchParams(url.hash.slice(1));
        const hashError = hash.get("error_description") || hash.get("error");
        if (hashError) throw new Error("This confirmation link is invalid or expired. Request a new confirmation email.");

        if (tokenHash) {
          if (type !== "email") throw new Error("This link is not an email confirmation link.");
          const { error: verifyError } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "email" });
          if (verifyError) throw new Error("This confirmation link is invalid or expired. Request a new confirmation email.");
        } else if (code) {
          const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
          if (exchangeError) throw new Error("This confirmation link is invalid or expired. Request a new confirmation email.");
        } else {
          const accessToken = hash.get("access_token");
          const refreshToken = hash.get("refresh_token");
          if (!accessToken || !refreshToken || hash.get("type") !== "signup") {
            throw new Error("Open the confirmation link from your email. If it has expired, request another one.");
          }
          const { error: sessionError } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
          if (sessionError) throw new Error("This confirmation link is invalid or expired. Request a new confirmation email.");
        }

        window.history.replaceState({}, "", url.pathname);
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) throw new Error("Your email was confirmed, but a session could not be started. Sign in to continue.");
        const isGoogleOAuth = session.user.app_metadata.provider === "google" ||
          session.user.identities?.some((identity) => identity.provider === "google");
        const destination = isGoogleOAuth
          ? await signedInDestination(supabase, session.user)
          : "/onboarding";
        if (active) router.replace(destination);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Could not confirm your email.");
      }
    };
    void completeAuth();
    return () => { active = false; };
  }, [router]);

  return (
    <main className="account-theme flex min-h-svh items-center justify-center bg-[#f4f7fa] px-4 py-10 text-[#192b39]">
      <section className="w-full max-w-md rounded-2xl border border-[#dce3e9] bg-white p-7 text-center shadow-sm" aria-live="polite">
        <h1 className="font-display text-xl font-bold">{error ? "Confirmation link issue" : "Confirming your email…"}</h1>
        <p className="mt-2 text-sm leading-6 text-[#526578]">{error || "Your account is being verified. This will only take a moment."}</p>
        {error ? <Link className="mt-5 inline-flex rounded-lg bg-[#087c76] px-4 py-2.5 text-sm font-bold text-white" href="/auth/login">Go to sign in</Link> : null}
      </section>
    </main>
  );
}
