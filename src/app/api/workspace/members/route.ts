import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isBrevoEmailConfigured, sendExistingMemberAccessEmail, sendTeamInvitationEmail } from "@/lib/email/brevo";
import { getSupabaseEnv } from "@/lib/supabase/config";

type TeamRole = "staff" | "ca";
type MemberRow = {
  id: string;
  user_id: string;
  email: string | null;
  role: TeamRole | "owner";
  status: "active" | "invited" | "removed";
  created_at: string;
  invitation_sent_at: string | null;
  invitation_error: string | null;
};
type AccountState = {
  user_id: string;
  email_confirmed: boolean;
  has_password: boolean;
};

const MEMBER_SELECT = "id, user_id, email, role, status, created_at, invitation_sent_at, invitation_error";

async function ownerContext(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return { error: NextResponse.json({ error: "Cross-site requests are not allowed." }, { status: 403 }) };
  }

  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: NextResponse.json({ error: "Sign in to manage workspace members." }, { status: 401 }) };

  const workspaceId = new URL(request.url).searchParams.get("workspaceId") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(workspaceId)) {
    return { error: NextResponse.json({ error: "Choose a valid workspace." }, { status: 400 }) };
  }

  const { data: membership, error } = await supabase
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", workspaceId)
    .eq("user_id", user.id)
    .eq("status", "active")
    .maybeSingle();
  if (error || membership?.role !== "owner") {
    return { error: NextResponse.json({ error: "Only this workspace’s Owner can manage team access." }, { status: 403 }) };
  }

  const [{ data: workspace }, { data: profile }] = await Promise.all([
    supabase.from("workspaces").select("name").eq("id", workspaceId).maybeSingle(),
    supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
  ]);

  return {
    supabase,
    user,
    workspaceId,
    workspaceName: String(workspace?.name ?? "your workspace"),
    inviterName: String(profile?.full_name || user.user_metadata?.full_name || user.email || "The workspace Owner"),
  };
}

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) throw new Error("Team invitations need the server-only SUPABASE_SERVICE_ROLE_KEY configuration.");
  return createClient(url, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
}

type EmailDeliveryMode = "brevo" | "supabase-smtp";

function emailDeliveryMode(): EmailDeliveryMode {
  return isBrevoEmailConfigured() ? "brevo" : "supabase-smtp";
}

function emailSettingsHint(mode: EmailDeliveryMode) {
  return mode === "brevo" ? "Brevo email settings" : "Supabase Auth SMTP settings";
}

function isAlreadyRegisteredError(error: unknown) {
  const value = error && typeof error === "object" ? error as { code?: unknown; message?: unknown } : {};
  const code = typeof value.code === "string" ? value.code : "";
  const message = typeof value.message === "string" ? value.message : error instanceof Error ? error.message : "";
  return code === "email_exists" || code === "user_already_exists" || /already|registered|exists/i.test(message);
}

async function sendSupabaseMagicLink(email: string, siteUrl: string) {
  const { url, anonKey } = getSupabaseEnv();
  if (!url || !anonKey) throw new Error("Supabase Auth email delivery needs NEXT_PUBLIC_SUPABASE_URL and the publishable key.");
  const mailClient = createClient(url, anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
      flowType: "implicit",
    },
  });
  const { error } = await mailClient.auth.signInWithOtp({
    email,
    options: {
      shouldCreateUser: false,
      emailRedirectTo: `${siteUrl}/auth/accept-invite`,
    },
  });
  if (error) throw error;
}

async function sendSupabaseInvite(admin: ReturnType<typeof adminClient>, email: string, siteUrl: string) {
  const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo: `${siteUrl}/auth/accept-invite`,
    data: { cresco_team_invite: true },
  });
  if (error) throw error;
  if (!data.user?.id) throw new Error("Supabase did not create the invited account.");
  return data.user.id;
}

function isMigrationMissing(error: unknown) {
  const value = error && typeof error === "object" ? error as { code?: unknown; message?: unknown } : {};
  const code = typeof value.code === "string" ? value.code : "";
  const message = typeof value.message === "string" ? value.message : error instanceof Error ? error.message : "";
  return ["42P01", "42703", "PGRST202", "PGRST204", "PGRST205"].includes(code)
    || /column .*email|schema cache|function .*does not exist|relation .*does not exist/i.test(message);
}

function migrationMessage() {
  return "Team access setup is incomplete. Apply supabase/migrations/0023_workspace_team_access.sql and supabase/migrations/0024_team_invitation_delivery.sql to the Supabase project configured for this app, then retry.";
}

function storedError(error: unknown) {
  const message = error instanceof Error ? error.message : "Email delivery failed.";
  return message.replace(/\s+/g, " ").trim().slice(0, 300);
}

async function getAccountState(admin: ReturnType<typeof adminClient>, email: string): Promise<AccountState | null> {
  const { data, error } = await admin.rpc("get_invitation_account_state", { p_email: email });
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null | undefined;
  if (!row || typeof row.user_id !== "string") return null;
  return {
    user_id: row.user_id,
    email_confirmed: row.email_confirmed === true,
    has_password: row.has_password === true,
  };
}

async function generateAcceptLink(admin: ReturnType<typeof adminClient>, email: string, siteUrl: string) {
  const redirectTo = `${siteUrl}/auth/accept-invite`;
  let generated = await admin.auth.admin.generateLink({
    type: "invite",
    email,
    options: { redirectTo },
  });

  if (generated.error && /already|registered|exists/i.test(generated.error.message)) {
    generated = await admin.auth.admin.generateLink({
      type: "magiclink",
      email,
      options: { redirectTo },
    });
  }

  if (generated.error || !generated.data?.user?.id || !generated.data.properties?.hashed_token) {
    throw generated.error ?? new Error("Supabase did not generate an invitation link.");
  }

  const verificationType = generated.data.properties.verification_type;
  if (verificationType !== "invite" && verificationType !== "magiclink") {
    throw new Error("Supabase returned an unsupported invitation link type.");
  }

  const acceptUrl = new URL(`${siteUrl}/auth/accept-invite`);
  acceptUrl.searchParams.set("token_hash", generated.data.properties.hashed_token);
  acceptUrl.searchParams.set("type", verificationType);

  return {
    userId: generated.data.user.id,
    acceptUrl: acceptUrl.toString(),
    verificationType,
  };
}

async function loadMember(supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>, memberId: string) {
  const { data, error } = await supabase
    .from("workspace_members")
    .select(MEMBER_SELECT)
    .eq("id", memberId)
    .maybeSingle();
  if (error) throw error;
  return data as MemberRow | null;
}

async function recordInvitationDelivery(
  admin: ReturnType<typeof adminClient>,
  memberId: string,
  error?: unknown,
) {
  const { error: updateError } = await admin
    .from("workspace_members")
    .update(error
      ? { invitation_error: storedError(error) }
      : { invitation_sent_at: new Date().toISOString(), invitation_error: null })
    .eq("id", memberId);
  if (updateError) {
    console.error("Could not record workspace invitation delivery state", {
      code: updateError.code,
      message: updateError.message,
    });
  }
}

export async function GET(request: Request) {
  const context = await ownerContext(request);
  if ("error" in context) return context.error;
  const { data, error } = await context.supabase
    .from("workspace_members")
    .select(MEMBER_SELECT)
    .eq("workspace_id", context.workspaceId)
    .order("created_at", { ascending: true });
  if (error) {
    console.error("Could not load workspace members", { code: error.code, message: error.message });
    return NextResponse.json({
      error: isMigrationMissing(error) ? migrationMessage() : `Could not load the team list: ${error.message}`,
    }, { status: isMigrationMissing(error) ? 503 : 400 });
  }
  return NextResponse.json({ members: (data ?? []) as MemberRow[] });
}

export async function POST(request: Request) {
  const context = await ownerContext(request);
  if ("error" in context) return context.error;

  try {
    const body = await request.json() as Record<string, unknown>;
    const email = String(body.email ?? "").trim().toLowerCase();
    const role = String(body.role ?? "") as TeamRole;
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    }
    if (role !== "staff" && role !== "ca") {
      return NextResponse.json({ error: "Choose Staff or CA reviewer." }, { status: 400 });
    }

    const { data: existingResult, error: existingError } = await context.supabase
      .from("workspace_members")
      .select(MEMBER_SELECT)
      .eq("workspace_id", context.workspaceId)
      .eq("email", email)
      .maybeSingle();
    if (existingError) throw existingError;
    const existing = existingResult as MemberRow | null;
    if (existing?.status === "active") {
      return NextResponse.json({ error: "That email already has access to this workspace." }, { status: 409 });
    }

    const admin = adminClient();
    let account = await getAccountState(admin, email);
    const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL?.trim() || new URL(request.url).origin).replace(/\/+$/, "");
    const mode = emailDeliveryMode();
    const settingsHint = emailSettingsHint(mode);

    const createPendingMember = async (userId: string, cleanupNewUser = false) => {
      const { data: memberId, error: memberError } = await context.supabase.rpc("create_workspace_member_invitation", {
        p_workspace_id: context.workspaceId,
        p_user_id: userId,
        p_email: email,
        p_role: role,
      });
      if (memberError || !memberId) {
        if (cleanupNewUser) {
          try {
            await admin.auth.admin.deleteUser(userId);
          } catch (cleanupError) {
            console.error("Could not clean up an invitation auth user after membership failure", {
              message: storedError(cleanupError),
            });
          }
        }
        return {
          error: NextResponse.json({
            error: isMigrationMissing(memberError) ? migrationMessage() : memberError?.message ?? "The invitation could not be saved.",
          }, { status: isMigrationMissing(memberError) ? 503 : 400 }),
        };
      }
      const member = await loadMember(context.supabase, String(memberId));
      return { member, memberId: String(memberId) };
    };

    const deliverPendingInvitation = async (
      member: MemberRow | null,
      memberId: string,
      options: { acceptUrl?: string; resent: boolean },
    ) => {
      try {
        if (mode === "brevo") {
          if (!options.acceptUrl) throw new Error("The invitation link could not be generated.");
          await sendTeamInvitationEmail({
            to: email,
            workspaceName: context.workspaceName,
            inviterName: context.inviterName,
            role,
            acceptUrl: options.acceptUrl,
          });
        } else {
          await sendSupabaseMagicLink(email, siteUrl);
        }
        await recordInvitationDelivery(admin, memberId);
      } catch (emailError) {
        await recordInvitationDelivery(admin, memberId, emailError);
        return NextResponse.json({
          member,
          error: `The invitation is saved, but the email could not be sent. Check ${settingsHint}, then use Resend invitation.`,
        }, { status: 502 });
      }
      return NextResponse.json({ member, existingAccount: false, resent: options.resent }, { status: 201 });
    };

    const addExistingAccount = async () => {
      const { data: memberId, error: memberError } = await context.supabase.rpc("add_existing_workspace_member", {
        p_workspace_id: context.workspaceId,
        p_email: email,
        p_role: role,
      });
      if (memberError || !memberId) {
        return NextResponse.json({
          error: isMigrationMissing(memberError) ? migrationMessage() : memberError?.message ?? "This account could not be added to the workspace.",
        }, { status: isMigrationMissing(memberError) ? 503 : 400 });
      }
      const member = await loadMember(context.supabase, String(memberId));
      try {
        if (mode === "brevo") {
          await sendExistingMemberAccessEmail({
            to: email,
            workspaceName: context.workspaceName,
            inviterName: context.inviterName,
            role,
            loginUrl: `${siteUrl}/auth/login`,
          });
        } else {
          await sendSupabaseMagicLink(email, siteUrl);
        }
      } catch (emailError) {
        console.error("Workspace access added but notification email failed", {
          memberId: String(memberId),
          message: storedError(emailError),
        });
        return NextResponse.json({
          member,
          existingAccount: true,
          emailSent: false,
          warning: `Access added, but the notification email could not be sent. The member can still sign in; check ${settingsHint} before inviting someone else.`,
        }, { status: 201 });
      }
      return NextResponse.json({ member, existingAccount: true, emailSent: true }, { status: 201 });
    };

    if (account?.email_confirmed && account.has_password) {
      return await addExistingAccount();
    }

    if (existing) {
      if (mode === "brevo") {
        const generated = await generateAcceptLink(admin, email, siteUrl);
        const pending = await createPendingMember(existing.user_id || generated.userId);
        if ("error" in pending) return pending.error;
        return await deliverPendingInvitation(pending.member, pending.memberId, {
          acceptUrl: generated.acceptUrl,
          resent: true,
        });
      }
      const pending = await createPendingMember(existing.user_id);
      if ("error" in pending) return pending.error;
      return await deliverPendingInvitation(pending.member, pending.memberId, { resent: true });
    }

    if (account) {
      if (mode === "supabase-smtp") {
        const pending = await createPendingMember(account.user_id);
        if ("error" in pending) return pending.error;
        return await deliverPendingInvitation(pending.member, pending.memberId, { resent: false });
      }
      const generated = await generateAcceptLink(admin, email, siteUrl);
      const pending = await createPendingMember(generated.userId);
      if ("error" in pending) return pending.error;
      return await deliverPendingInvitation(pending.member, pending.memberId, {
        acceptUrl: generated.acceptUrl,
        resent: false,
      });
    }

    if (mode === "brevo") {
      const generated = await generateAcceptLink(admin, email, siteUrl);
      const pending = await createPendingMember(generated.userId, true);
      if ("error" in pending) return pending.error;
      return await deliverPendingInvitation(pending.member, pending.memberId, {
        acceptUrl: generated.acceptUrl,
        resent: false,
      });
    }

    let newUserId: string;
    try {
      newUserId = await sendSupabaseInvite(admin, email, siteUrl);
    } catch (inviteError) {
      const accountAfterFailure = await getAccountState(admin, email).catch(() => null);
      if (!accountAfterFailure) {
        return NextResponse.json({
          error: `The invitation email could not be sent. Check ${settingsHint} and try again.`,
        }, { status: 502 });
      }
      account = accountAfterFailure;
      if (account.email_confirmed && account.has_password) {
        return await addExistingAccount();
      }
      const pending = await createPendingMember(account.user_id);
      if ("error" in pending) return pending.error;
      if (isAlreadyRegisteredError(inviteError)) {
        return await deliverPendingInvitation(pending.member, pending.memberId, { resent: false });
      }
      await recordInvitationDelivery(admin, pending.memberId, inviteError);
      return NextResponse.json({
        member: pending.member,
        error: `The invitation is saved, but the email could not be sent. Check ${settingsHint}, then use Resend invitation.`,
      }, { status: 502 });
    }

    const pending = await createPendingMember(newUserId, true);
    if ("error" in pending) return pending.error;
    await recordInvitationDelivery(admin, pending.memberId);
    return NextResponse.json({ member: pending.member, existingAccount: false, resent: false }, { status: 201 });
  } catch (error) {
    if (isMigrationMissing(error)) {
      return NextResponse.json({ error: migrationMessage() }, { status: 503 });
    }
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not send this invitation." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const context = await ownerContext(request);
  if ("error" in context) return context.error;
  try {
    const body = await request.json() as Record<string, unknown>;
    const memberId = String(body.memberId ?? "");
    const role = String(body.role ?? "") as TeamRole;
    if (!/^[0-9a-f-]{36}$/i.test(memberId) || (role !== "staff" && role !== "ca")) {
      return NextResponse.json({ error: "Choose a valid member and role." }, { status: 400 });
    }
    const { data: memberIdResult, error } = await context.supabase.rpc("set_workspace_member_role", {
      p_member_id: memberId,
      p_role: role,
    });
    if (error || !memberIdResult) return NextResponse.json({ error: error?.message ?? "That member could not be updated." }, { status: 404 });
    const member = await loadMember(context.supabase, String(memberIdResult));
    return NextResponse.json({ member });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not update this member." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const context = await ownerContext(request);
  if ("error" in context) return context.error;
  try {
    const body = await request.json() as Record<string, unknown>;
    const memberId = String(body.memberId ?? "");
    if (!/^[0-9a-f-]{36}$/i.test(memberId)) {
      return NextResponse.json({ error: "Choose a valid team member." }, { status: 400 });
    }
    const { data: memberIdResult, error } = await context.supabase.rpc("remove_workspace_member", {
      p_member_id: memberId,
    });
    if (error || !memberIdResult) return NextResponse.json({ error: error?.message ?? "That member could not be removed." }, { status: 404 });
    const member = await loadMember(context.supabase, String(memberIdResult));
    return NextResponse.json({ member });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not remove this member." }, { status: 500 });
  }
}
