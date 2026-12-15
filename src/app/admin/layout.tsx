import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const instant = false;

/** Server side platform-admin gate; client-side workspace roles are not trusted here. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const client = await createSupabaseServerClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) redirect("/auth/login?next=%2Fadmin%2Fpanel");

  const { data: profile, error } = await client
    .from("profiles")
    .select("platform_role")
    .eq("id", user.id)
    .maybeSingle();

  if (error || profile?.platform_role !== "admin") redirect("/");
  return children;
}
