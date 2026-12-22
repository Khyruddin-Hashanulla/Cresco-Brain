import type { SupabaseClient, User } from "@supabase/supabase-js";
import type { Role } from "@/lib/types";

export function roleHome(role: Role) {
  if (role === "owner") return "/dashboard";
  if (role === "staff") return "/sales";
  return "/ca-pack";
}

export async function signedInDestination(
  supabase: SupabaseClient,
  user: Pick<User, "id" | "user_metadata">,
) {
  const [invitationResult, activeResult, profileResult] = await Promise.all([
    supabase.from("workspace_members")
      .select("id")
      .eq("user_id", user.id)
      .eq("status", "invited")
      .limit(1)
      .maybeSingle(),
    supabase.from("workspace_members")
      .select("role")
      .eq("user_id", user.id)
      .eq("status", "active")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle(),
    supabase.from("profiles")
      .select("platform_role")
      .eq("id", user.id)
      .maybeSingle(),
  ]);

  if (invitationResult.data) return "/auth/accept-invite";
  if (profileResult.data?.platform_role === "admin") return "/admin/panel";
  if (activeResult.data?.role) return roleHome(activeResult.data.role as Role);
  return "/onboarding";
}
