import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Server side platform-admin gate; client-side workspace roles are not trusted here. */
async function RequirePlatformAdmin({ children }: { children: React.ReactNode }) {
  await connection();
  const client = await createSupabaseServerClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) redirect("/auth/login?next=%2Fadmin%2Fpanel");

  const { data: profile, error } = await client
    .from("profiles")
    .select("platform_role")
    .eq("id", user.id)
    .maybeSingle();

  if (error || profile?.platform_role !== "admin") redirect("/");
  const { data: assurance, error: assuranceError } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assuranceError || assurance?.currentLevel !== "aal2") {
    redirect("/auth/admin-mfa?next=%2Fadmin%2Fpanel");
  }
  return children;
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<div className="flex min-h-svh items-center justify-center text-sm text-on-surface-variant">Checking administrator access…</div>}><RequirePlatformAdmin>{children}</RequirePlatformAdmin></Suspense>;
}
