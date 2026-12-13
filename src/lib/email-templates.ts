/**
 * Branded transactional email templates (HTML + plain text).
 *
 * Plain table-based layout and inline styles so major email clients render
 * them consistently. Every template states exactly what the link does and how
 * long it is valid — no claims beyond that.
 */

export interface EmailContent {
  subject: string;
  html: string;
  text: string;
}

const BRAND = {
  primary: "#104D38",
  primaryDark: "#0C3A2A",
  bg: "#F4F6F4",
  card: "#FFFFFF",
  text: "#242824",
  muted: "#5C635C",
  border: "#E4E8E4",
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

interface ShellInput {
  title: string;
  greeting: string;
  paragraphs: string[];
  ctaLabel?: string;
  ctaUrl?: string;
  note?: string;
}

function shell(input: ShellInput): { html: string; text: string } {
  const bodyParagraphs = input.paragraphs
    .map(
      (p) =>
        `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:${BRAND.text};">${escapeHtml(p)}</p>`
    )
    .join("");

  const ctaHtml =
    input.ctaLabel && input.ctaUrl
      ? `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:8px 0 20px;">
           <tr>
             <td style="border-radius:8px;background:${BRAND.primary};">
               <a href="${escapeHtml(input.ctaUrl)}"
                  style="display:inline-block;padding:12px 28px;font-size:15px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:8px;">
                  ${escapeHtml(input.ctaLabel)}
               </a>
             </td>
           </tr>
         </table>
         <p style="margin:0 0 20px;font-size:13px;line-height:1.6;color:${BRAND.muted};word-break:break-all;">
           Button not working? Copy and paste this link into your browser:<br/>
           <a href="${escapeHtml(input.ctaUrl)}" style="color:${BRAND.primary};">${escapeHtml(input.ctaUrl)}</a>
         </p>`
      : "";

  const noteHtml = input.note
    ? `<p style="margin:0 0 8px;font-size:13px;line-height:1.6;color:${BRAND.muted};">${escapeHtml(input.note)}</p>`
    : "";

  const html = `<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:0;background:${BRAND.bg};font-family:Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${BRAND.bg};padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width:560px;background:${BRAND.card};border:1px solid ${BRAND.border};border-radius:16px;overflow:hidden;">
          <tr>
            <td style="background:${BRAND.primary};padding:20px 32px;">
              <span style="font-size:20px;font-weight:700;color:#FFFFFF;letter-spacing:0.3px;">Suzzmed</span>
              <span style="font-size:13px;color:rgba(255,255,255,0.85);margin-left:8px;">Healthcare</span>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              <h1 style="margin:0 0 20px;font-size:22px;line-height:1.3;color:${BRAND.text};font-weight:700;">${escapeHtml(input.title)}</h1>
              <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:${BRAND.text};">${escapeHtml(input.greeting)}</p>
              ${bodyParagraphs}
              ${ctaHtml}
              ${noteHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:20px 32px;border-top:1px solid ${BRAND.border};background:#FAFBFA;">
              <p style="margin:0;font-size:12px;line-height:1.6;color:${BRAND.muted};">
                Suzzmed Healthcare · You received this email because it was requested for your Suzzmed account.
                If you did not request this, you can safely ignore this email — no changes will be made.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textLines = [
    input.title,
    "",
    `${input.greeting}`,
    "",
    ...input.paragraphs,
    "",
    input.ctaLabel && input.ctaUrl ? `${input.ctaLabel}: ${input.ctaUrl}` : "",
    input.note ? `Note: ${input.note}` : "",
    "",
    "If you did not request this, you can safely ignore this email — no changes will be made.",
    "",
    "— Suzzmed Healthcare",
  ].filter((line) => line !== "");

  return { html, text: textLines.join("\n") };
}

/** Account created (email + password sign-up) — asks the user to verify. */
export function verificationEmail(name: string, verifyUrl: string, expiresInHours: number): EmailContent {
  const { html, text } = shell({
    title: "Verify your email address",
    greeting: `Hi ${name},`,
    paragraphs: [
      `Welcome to Suzzmed. Please verify your email address so you can place orders.`,
      `This link is valid for ${expiresInHours} hours and can be used once.`,
    ],
    ctaLabel: "Verify email",
    ctaUrl: verifyUrl,
  });
  return { subject: "Verify your email — Suzzmed", html, text };
}

/** Resend of the verification link for an existing unverified account. */
export function verificationResendEmail(name: string, verifyUrl: string, expiresInHours: number): EmailContent {
  return verificationEmail(name, verifyUrl, expiresInHours);
}

/** Password reset request — only sent to a local (email + password) account. */
export function passwordResetEmail(name: string, resetUrl: string, expiresInMinutes: number): EmailContent {
  const { html, text } = shell({
    title: "Reset your password",
    greeting: `Hi ${name},`,
    paragraphs: [
      `We received a request to reset the password for your Suzzmed account.`,
      `This link is valid for ${expiresInMinutes} minutes and can be used once.`,
    ],
    ctaLabel: "Choose a new password",
    ctaUrl: resetUrl,
  });
  return { subject: "Reset your password — Suzzmed", html, text };
}

/** A Google-only account (no password) asked for a password reset. */
export function signInWithGoogleEmail(name: string): EmailContent {
  const { html, text } = shell({
    title: "Sign in with Google instead",
    greeting: `Hi ${name},`,
    paragraphs: [
      `Your Suzzmed account was created with Google sign-in, so it has no password to reset.`,
      `Open Suzzmed and choose “Continue with Google” to sign in.`,
    ],
  });
  return { subject: "Your Suzzmed account uses Google sign-in", html, text };
}

/** Sent after a successful password change (security notice). */
export function passwordChangedEmail(name: string): EmailContent {
  const { html, text } = shell({
    title: "Your password was changed",
    greeting: `Hi ${name},`,
    paragraphs: [
      `The password for your Suzzmed account was just changed, and all other signed-in devices were signed out.`,
      `If this was not you, reset your password immediately from the Forgot password link.`,
    ],
  });
  return { subject: "Password changed — Suzzmed", html, text };
}

/** Welcome note sent together with the verification email on sign-up. */
export function welcomeEmail(name: string): EmailContent {
  const { html, text } = shell({
    title: "Welcome to Suzzmed",
    greeting: `Hi ${name},`,
    paragraphs: [
      `Your Suzzmed account is ready. Verify your email address to start ordering meals and medicines with tracked delivery.`,
    ],
  });
  return { subject: "Welcome to Suzzmed", html, text };
}

export interface BookingEmailDetails {
  reference: string;
  service: string;
  doctor: string;
  /** Asia/Kolkata display string, e.g. "Monday, 15 December 2026 · 10:00 AM". */
  when: string;
}

function bookingDetailLines(details: BookingEmailDetails): string[] {
  return [
    `Appointment reference: ${details.reference}`,
    `Service: ${details.service}`,
    `Doctor: ${details.doctor}`,
    `Date & time (IST): ${details.when}`,
  ];
}

/** Sent right after a website booking is stored (never before). */
export function bookingConfirmationEmail(
  name: string,
  details: BookingEmailDetails
): EmailContent {
  const { html, text } = shell({
    title: "Your appointment request is in",
    greeting: `Hi ${name},`,
    paragraphs: [
      `We've received your appointment request. Our team will confirm it shortly — keep the reference below for support.`,
      ...bookingDetailLines(details),
      `This is a request, not a confirmed slot yet. You'll be contacted once our team confirms the visit.`,
    ],
    ctaLabel: "View my appointments",
    ctaUrl: `${process.env.NEXT_PUBLIC_SITE_URL || ""}/my-account/appointments`,
    note: "Need to change or cancel? Sign in to My Suzzmed and use the controls on this appointment.",
  });
  return { subject: `Appointment request received — ${details.reference} — Suzzmed`, html, text };
}

/** Sent when staff confirms, cancels or rejects a booking. */
export function bookingStatusEmail(
  name: string,
  status: string,
  details: BookingEmailDetails,
  reason?: string | null
): EmailContent {
  const headlines: Record<string, { title: string; body: string }> = {
    CONFIRMED: {
      title: "Your appointment is confirmed",
      body: "Great news — our team has confirmed your appointment. Please arrive 10 minutes early with a valid ID.",
    },
    CANCELLED: {
      title: "Your appointment was cancelled",
      body: "Your appointment has been cancelled. You can book a new slot any time from our website.",
    },
    REJECTED: {
      title: "Your appointment request was declined",
      body: reason
        ? `Our team could not accommodate this request. Reason: ${reason}`
        : "Our team could not accommodate this request. Please book another slot or contact us.",
    },
    COMPLETED: {
      title: "Your appointment is complete",
      body: "Your appointment has been marked complete. We hope it went well — reach out any time for follow-ups.",
    },
    NO_SHOW: {
      title: "Appointment marked as missed",
      body: "Our records show the appointment was missed. If this was a mistake, please contact us to reschedule.",
    },
  };
  const headline = headlines[status] ?? {
    title: "Your appointment was updated",
    body: `Your appointment status is now: ${status}.`,
  };

  const { html, text } = shell({
    title: headline.title,
    greeting: `Hi ${name},`,
    paragraphs: [headline.body, ...bookingDetailLines(details)],
    ctaLabel: "View my appointments",
    ctaUrl: `${process.env.NEXT_PUBLIC_SITE_URL || ""}/my-account/appointments`,
  });
  return { subject: `${headline.title} — ${details.reference} — Suzzmed`, html, text };
}
