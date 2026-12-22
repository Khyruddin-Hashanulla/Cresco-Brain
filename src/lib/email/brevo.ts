import { ROLE_LABELS } from "@/lib/permissions";

type TeamRole = "staff" | "ca";

type BrevoMessage = {
  to: Array<{ email: string }>;
  subject: string;
  htmlContent: string;
  textContent: string;
  replyTo?: { email: string };
};
type BrevoPayload = BrevoMessage & { sender: { name: string; email: string } };

export class EmailDeliveryError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "EmailDeliveryError";
    this.status = status;
  }
}

export function isBrevoEmailConfigured() {
  return Boolean(process.env.BREVO_API_KEY?.trim() && process.env.BREVO_SENDER_EMAIL?.trim());
}

function singleLine(value: string) {
  return value.replace(/[\r\n]+/g, " ").trim();
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function roleAccessSummary(role: TeamRole) {
  return role === "staff"
    ? "Staff can maintain daily sales, purchases, products and expense records."
    : "CA reviewers can read workspace records and review the CA pack, but cannot edit records.";
}

async function sendBrevoEmail(payload: BrevoMessage) {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  const senderEmail = process.env.BREVO_SENDER_EMAIL?.trim();
  if (!apiKey || !senderEmail) {
    throw new EmailDeliveryError("Brevo email delivery is not configured. Set BREVO_API_KEY and BREVO_SENDER_EMAIL.");
  }

  const senderName = process.env.BREVO_SENDER_NAME?.trim() || "Cresco";
  const replyTo = process.env.BREVO_REPLY_TO?.trim();
  const body: BrevoPayload = {
    ...payload,
    sender: { name: senderName, email: senderEmail },
    ...(replyTo ? { replyTo: { email: replyTo } } : {}),
  };

  let response: Response;
  try {
    response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        "api-key": apiKey,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });
  } catch (cause) {
    const timedOut = cause instanceof Error && (cause.name === "TimeoutError" || cause.name === "AbortError");
    throw new EmailDeliveryError(timedOut ? "Brevo did not respond in time." : "Could not reach Brevo.");
  }

  if (!response.ok) {
    let detail = "";
    try {
      const result = await response.json() as { message?: unknown };
      if (typeof result.message === "string") detail = result.message.slice(0, 180);
    } catch {
      detail = "";
    }
    throw new EmailDeliveryError(`Brevo rejected the email${detail ? `: ${detail}` : "."}`, response.status);
  }
}

export async function sendTeamInvitationEmail(input: {
  to: string;
  workspaceName: string;
  inviterName: string;
  role: TeamRole;
  acceptUrl: string;
}) {
  const workspaceName = singleLine(input.workspaceName) || "your workspace";
  const inviterName = singleLine(input.inviterName) || "The workspace Owner";
  const roleLabel = ROLE_LABELS[input.role];
  const subject = singleLine(`You're invited to join ${workspaceName} on Cresco`);
  const htmlContent = `
    <div style="font-family:Arial,sans-serif;line-height:1.6;color:#17251f;max-width:560px;margin:0 auto;padding:24px">
      <p style="font-size:13px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#173e30">Cresco workspace invitation</p>
      <h1 style="font-size:24px;line-height:1.25;margin:12px 0 16px">Join ${escapeHtml(workspaceName)}</h1>
      <p>${escapeHtml(inviterName)} invited you to join <strong>${escapeHtml(workspaceName)}</strong> as <strong>${escapeHtml(roleLabel)}</strong>.</p>
      <p>${escapeHtml(roleAccessSummary(input.role))}</p>
      <p style="margin:24px 0"><a href="${escapeHtml(input.acceptUrl)}" style="display:inline-block;border-radius:8px;background:#173e30;color:#ffffff;padding:12px 20px;font-weight:700;text-decoration:none">Accept invitation</a></p>
      <p>This invitation is for <strong>${escapeHtml(input.to)}</strong>. You will set a password and join the existing workspace; you do not need to create a separate business profile.</p>
      <p style="font-size:13px;color:#557064">If the button does not work, copy this link into your browser:<br><span style="word-break:break-all">${escapeHtml(input.acceptUrl)}</span></p>
      <p style="font-size:13px;color:#557064">If you were not expecting this invitation, you can ignore this email. If the link has expired or is no longer valid, ask the workspace Owner to resend it.</p>
    </div>
  `.trim();
  const textContent = [
    `You're invited to join ${workspaceName} on Cresco`,
    "",
    `${inviterName} invited you to join ${workspaceName} as ${roleLabel}.`,
    roleAccessSummary(input.role),
    "",
    `Accept invitation: ${input.acceptUrl}`,
    "",
    `This invitation is for ${input.to}. You will set a password and join the existing workspace; you do not need to create a separate business profile.`,
    "If you were not expecting this invitation, you can ignore this email. If the link has expired or is no longer valid, ask the workspace Owner to resend it.",
  ].join("\n");

  await sendBrevoEmail({ to: [{ email: input.to }], subject, htmlContent, textContent });
}

export async function sendExistingMemberAccessEmail(input: {
  to: string;
  workspaceName: string;
  inviterName: string;
  role: TeamRole;
  loginUrl: string;
}) {
  const workspaceName = singleLine(input.workspaceName) || "your workspace";
  const inviterName = singleLine(input.inviterName) || "The workspace Owner";
  const roleLabel = ROLE_LABELS[input.role];
  const subject = singleLine(`You've been added to ${workspaceName} on Cresco`);
  const htmlContent = `
    <div style="font-family:Arial,sans-serif;line-height:1.6;color:#17251f;max-width:560px;margin:0 auto;padding:24px">
      <p style="font-size:13px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#173e30">Cresco workspace access</p>
      <h1 style="font-size:24px;line-height:1.25;margin:12px 0 16px">You now have access to ${escapeHtml(workspaceName)}</h1>
      <p>${escapeHtml(inviterName)} added your Cresco account to <strong>${escapeHtml(workspaceName)}</strong> as <strong>${escapeHtml(roleLabel)}</strong>.</p>
      <p>${escapeHtml(roleAccessSummary(input.role))}</p>
      <p style="margin:24px 0"><a href="${escapeHtml(input.loginUrl)}" style="display:inline-block;border-radius:8px;background:#173e30;color:#ffffff;padding:12px 20px;font-weight:700;text-decoration:none">Sign in to Cresco</a></p>
      <p>Sign in with your existing Cresco password using <strong>${escapeHtml(input.to)}</strong>.</p>
      <p style="font-size:13px;color:#557064">If you were not expecting this access, contact the workspace Owner.</p>
    </div>
  `.trim();
  const textContent = [
    `You now have access to ${workspaceName}`,
    "",
    `${inviterName} added your Cresco account to ${workspaceName} as ${roleLabel}.`,
    roleAccessSummary(input.role),
    "",
    `Sign in: ${input.loginUrl}`,
    "",
    `Sign in with your existing Cresco password using ${input.to}.`,
    "If you were not expecting this access, contact the workspace Owner.",
  ].join("\n");

  await sendBrevoEmail({ to: [{ email: input.to }], subject, htmlContent, textContent });
}
