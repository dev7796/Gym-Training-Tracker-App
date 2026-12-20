/**
 * Email through Resend. Without RESEND_API_KEY the email is skipped (and
 * logged), so the app still works locally. Sending never throws: an email
 * failure must not break a sign-up or a cron run.
 */
import "server-only";
import { Resend } from "resend";
import { publicEnv } from "./env";
import { serverEnv } from "./env.server";

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

interface EmailMessage {
  to: string;
  subject: string;
  /** Plain sentences. Each one becomes a paragraph. They are HTML-escaped here. */
  lines: string[];
  action?: { label: string; path: string };
}

export async function sendEmail(message: EmailMessage): Promise<boolean> {
  const apiKey = serverEnv.resendApiKey;
  if (!apiKey) {
    console.info(`[email] skipped (no RESEND_API_KEY): "${message.subject}"`);
    return false;
  }

  const link = message.action ? `${publicEnv.appUrl}${message.action.path}` : null;
  const text = [...message.lines, link ? `${message.action!.label}: ${link}` : ""].filter(Boolean).join("\n\n");
  const html =
    `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.6;color:#111">` +
    message.lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("") +
    (link
      ? `<p><a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 18px;border-radius:8px;` +
        `background:#111;color:#fff;text-decoration:none">${escapeHtml(message.action!.label)}</a></p>`
      : "") +
    `<p style="color:#666;font-size:13px">${escapeHtml(publicEnv.appName)}</p></div>`;

  try {
    const { error } = await new Resend(apiKey).emails.send({
      from: serverEnv.emailFrom,
      to: message.to,
      subject: message.subject,
      text,
      html,
    });
    if (error) {
      console.error("[email] Resend rejected the message:", error.message);
      return false;
    }
    return true;
  } catch (error) {
    console.error("[email] send failed", error);
    return false;
  }
}

export function trainerSignupEmail(to: string, traineeName: string): EmailMessage {
  return {
    to,
    subject: `New trainee request: ${traineeName}`,
    lines: [`New trainee ${traineeName} has signed up and requested to join your roster.`],
    action: { label: "Review the request", path: "/trainer/notifications" },
  };
}

export function measurementDueEmail(to: string, traineeName: string, days: number): EmailMessage {
  return {
    to,
    subject: `Measurements due: ${traineeName}`,
    lines: [`It has been ${days} days since the last check-in for ${traineeName}.`, "Time for new measurements."],
    action: { label: "Open the roster", path: "/trainer" },
  };
}
