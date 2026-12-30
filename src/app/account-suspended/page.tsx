"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import BrandLogo from "@/components/brand-logo";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function AccountSuspendedPage() {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  const signOut = async () => {
    setSigningOut(true);
    await createSupabaseBrowserClient().auth.signOut();
    router.replace("/auth/login");
  };

  return (
    <main className="account-theme flex min-h-svh items-center justify-center bg-[#f4f7fa] px-4 py-10 text-[#192b39]">
      <section className="w-full max-w-lg rounded-2xl border border-[#dce3e9] bg-white p-7 shadow-sm sm:p-9">
        <BrandLogo variant="light" height={34} />
        <p className="mt-8 text-xs font-bold uppercase tracking-[.16em] text-[#a23f20]">Account access paused</p>
        <h1 className="mt-2 font-display text-2xl font-bold">This account is suspended</h1>
        <p className="mt-3 text-sm leading-6 text-[#526578]">Workspace access has been paused by a platform administrator. Contact Cresco Brain support if you think this is a mistake.</p>
        <button type="button" onClick={() => void signOut()} disabled={signingOut} className="mt-6 inline-flex h-11 items-center justify-center rounded-lg bg-[#087c76] px-5 text-sm font-bold text-white hover:bg-[#066c67] disabled:opacity-60">
          {signingOut ? "Signing out…" : "Sign out"}
        </button>
      </section>
    </main>
  );
}
