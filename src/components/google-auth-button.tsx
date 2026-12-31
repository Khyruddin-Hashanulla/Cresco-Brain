"use client";

import { useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isDemoMode } from "@/lib/supabase/config";

export function GoogleAuthButton({ onError }: { onError: (message: string) => void }) {
  const [loading, setLoading] = useState(false);

  const startGoogleSignIn = async () => {
    onError("");
    if (isDemoMode()) {
      onError("Google sign-in is unavailable in Demo Mode. Configure Supabase and set NEXT_PUBLIC_DEMO_MODE=false.");
      return;
    }
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      });
      if (error) onError(error.message);
    } catch (cause) {
      onError(cause instanceof Error ? cause.message : "Could not start Google sign-in.");
    } finally {
      setLoading(false);
    }
  };

  return <button type="button" onClick={() => void startGoogleSignIn()} disabled={loading}
    className="inline-flex h-11 w-full items-center justify-center gap-3 rounded-lg border border-[#cbd5dc] bg-white px-4 text-sm font-semibold text-[#243342] shadow-sm transition-colors hover:bg-[#f7f9fa] disabled:cursor-wait disabled:opacity-60">
    <svg className="size-5 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.6c3.9-3.6 6.1-8.8 6.1-15Z" />
      <path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.6-5.1c-1.8 1.2-4.1 2-6.9 2-5.3 0-9.8-3.6-11.4-8.4H5.8v5.2A20 20 0 0 0 24 44Z" />
      <path fill="#FBBC05" d="M12.6 27.6a12 12 0 0 1 0-7.2v-5.2H5.8a20 20 0 0 0 0 17.6l6.8-5.2Z" />
      <path fill="#EA4335" d="M24 12c3 0 5.7 1 7.8 3.1l5.8-5.8A19.3 19.3 0 0 0 24 4 20 20 0 0 0 5.8 15.2l6.8 5.2C14.2 15.6 18.7 12 24 12Z" />
    </svg>
    {loading ? "Connecting to Google…" : "Continue with Google"}
  </button>;
}
