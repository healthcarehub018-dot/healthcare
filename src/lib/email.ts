/**
 * Outbound email via SMTP (nodemailer).
 *
 * Configuration (all server-side, never exposed to the client):
 *   EMAIL_SERVER_HOST     SMTP host
 *   EMAIL_SERVER_PORT     SMTP port (default 587)
 *   EMAIL_SERVER_SECURE   "true" for implicit TLS (port 465)
 *   EMAIL_SERVER_USER     SMTP username (optional)
 *   EMAIL_SERVER_PASSWORD SMTP password (optional)
 *   EMAIL_FROM            From header, e.g. "Suzzmed <no-reply@suzzmed.com>"
 *
 * Honesty rules:
 *   * Every send attempt is recorded as a Notification row with the REAL
 *     outcome (SENT / FAILED / SKIPPED_NO_PROVIDER) — nothing is ever claimed
 *     as sent when it was not.
 *   * When SMTP is not configured the caller gets { sent: false } and must
 *     surface that to the user instead of claiming an email was sent.
 *   * Failures never throw into the caller's flow.
 */
import nodemailer from "nodemailer";
import { prisma } from "@/lib/db";

export function isEmailConfigured(): boolean {
  return Boolean(process.env.EMAIL_SERVER_HOST && process.env.EMAIL_FROM);
}

/** Absolute base URL for links inside emails. */
export function siteBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  if (configured) return configured.replace(/\/+$/, "");
  return process.env.NODE_ENV === "production"
    ? "https://suzzmed.netlify.app"
    : "http://localhost:3000";
}

let transport: nodemailer.Transporter | null = null;

function getTransport(): nodemailer.Transporter {
  if (transport) return transport;
  const port = Number(process.env.EMAIL_SERVER_PORT || 587);
  const secure =
    process.env.EMAIL_SERVER_SECURE === "true" || port === 465;
  const user = process.env.EMAIL_SERVER_USER;
  const pass = process.env.EMAIL_SERVER_PASSWORD;
  transport = nodemailer.createTransport({
    host: process.env.EMAIL_SERVER_HOST,
    port,
    secure,
    auth: user && pass ? { user, pass } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  return transport;
}

export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Notification ledger event name, e.g. "EMAIL_VERIFICATION". */
  event: string;
}

export interface SendEmailResult {
  sent: boolean;
  reason?: "not_configured" | "failed";
}

async function recordAttempt(
  input: SendEmailInput,
  status: "SENT" | "FAILED" | "SKIPPED_NO_PROVIDER"
): Promise<void> {
  try {
    await prisma.notification.create({
      data: {
        channel: "EMAIL",
        event: input.event,
        recipient: input.to,
        subject: input.subject,
        // Ledger body: the plain-text email (or a short reason when not sent).
        body:
          status === "SKIPPED_NO_PROVIDER"
            ? `${input.text}\n\n[not sent: email delivery is not configured]`
            : status === "FAILED"
              ? `${input.text}\n\n[send failed]`
              : input.text,
        status,
      },
    });
  } catch {
    // The ledger must never break an auth flow.
  }
}

/** Send one email. Never throws; always reports the real outcome. */
export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  if (!isEmailConfigured() || !process.env.EMAIL_FROM) {
    await recordAttempt(input, "SKIPPED_NO_PROVIDER");
    return { sent: false, reason: "not_configured" };
  }
  try {
    await getTransport().sendMail({
      from: process.env.EMAIL_FROM,
      to: input.to,
      subject: input.subject,
      html: input.html,
      text: input.text,
    });
    await recordAttempt(input, "SENT");
    return { sent: true };
  } catch (error) {
    // Log the reason only — never credentials or the full message.
    console.error(
      "email send failed:",
      error instanceof Error ? error.message : "unknown error"
    );
    await recordAttempt(input, "FAILED");
    return { sent: false, reason: "failed" };
  }
}
