import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AppShell } from "@/components/app-shell";
import { isDemoMode } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function SessionCheckedApp({ children }: { children: React.ReactNode }) {
  if (!isDemoMode()) {
    await connection();
    const client = await createSupabaseServerClient();
    const { data: { user } } = await client.auth.getUser();
    if (user) {
      const { data: profile } = await client.from("profiles").select("account_status").eq("id", user.id).maybeSingle();
      if (profile?.account_status === "suspended") redirect("/account-suspended");
    }
  }
  return <AppShell>{children}</AppShell>;
}

export default function AppLayout({ children }: LayoutProps<"/">) {
  return <Suspense fallback={<div className="flex min-h-screen items-center justify-center text-sm text-on-surface-variant">Connecting to your ledger…</div>}><SessionCheckedApp>{children}</SessionCheckedApp></Suspense>;
}
