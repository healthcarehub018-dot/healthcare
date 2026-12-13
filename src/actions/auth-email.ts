"use server";

/**
 * Email verification and password reset server actions.
 *
 * Security properties:
 *   * Tokens are single-use, expiring and stored hashed (see
 *     src/lib/shop/auth-tokens.ts) — raw values exist only in emailed links.
 *   * Forgot-password responses are uniform: the same message whether or not
 *     the account exists (no account enumeration). The only non-uniform case
 *     is the GLOBAL "SMTP not configured" state, which reveals nothing about
 *     any particular email.
 *   * A completed reset revokes every session of the customer.
 *   * All endpoints are rate-limited through the existing DB-backed limiter.
 */
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { enforceRateLimit, getClientIdentifier } from "@/lib/chatbot/rateLimit";
import type { CustomerActionResult } from "./customer";
import {
  getCurrentCustomer,
  sendVerificationEmail,
  revokeAllCustomerSessions,
} from "@/lib/shop/customers";
import { consumeAuthToken, issueAuthToken } from "@/lib/shop/auth-tokens";
import { sendEmail, isEmailConfigured, siteBaseUrl } from "@/lib/email";
import {
  passwordResetEmail,
  passwordChangedEmail,
  signInWithGoogleEmail,
} from "@/lib/email-templates";

async function limit(
  prefix: string,
  max: number
): Promise<CustomerActionResult | null> {
  try {
    const decision = await enforceRateLimit({
      identifier: getClientIdentifier(headers()),
      prefix,
      limit: max,
      windowSec: 300,
    });
    if (!decision.allowed) {
      return {
        success: false,
        error: "Too many attempts. Please wait a few minutes and try again.",
      };
    }
  } catch {
    // Limiter unavailable — availability first (documented behaviour).
  }
  return null;
}

function firstIssue(error: {
  issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>;
}): string {
  const issue = error.issues[0];
  if (!issue) return "Please check the form and try again.";
  const path = issue.path.map(String).join(". ");
  return `${path || "form"}: ${issue.message}`;
}

/** Resend the verification email for the signed-in, unverified customer. */
export async function resendVerificationAction(): Promise<CustomerActionResult> {
  const customer = await getCurrentCustomer();
  if (!customer) return { success: false, error: "Please sign in first." };
  if (customer.emailVerified) {
    return { success: false, error: "Your email address is already verified." };
  }
  const blocked = await limit("rl_verify_resend", 3);
  if (blocked) return blocked;

  const sent = await sendVerificationEmail(
    customer.id,
    customer.name,
    customer.email
  );
  if (!sent) {
    return {
      success: false,
      error:
        "The verification email could not be sent because email delivery is not configured yet. Contact support to verify your address.",
    };
  }
  return {
    success: true,
    info: `We sent a verification link to ${customer.email}. The link is valid for 24 hours.`,
  };
}

/**
 * Request a password reset link. The response is identical whether or not
 * an account exists for the address (no enumeration).
 */
export async function forgotPasswordAction(
  formData: FormData
): Promise<CustomerActionResult> {
  const blocked = await limit("rl_forgot_password", 5);
  if (blocked) return blocked;

  const parsed = z
    .string()
    .trim()
    .toLowerCase()
    .email("Enter a valid email address")
    .safeParse(formData.get("email"));
  if (!parsed.success) return { success: false, error: firstIssue(parsed.error) };
  const email = parsed.data;

  // Global state (not per-email): be honest when delivery cannot work at all.
  if (!isEmailConfigured()) {
    return {
      success: false,
      error:
        "Password reset emails are not configured on this site yet. Contact support to reset your password.",
    };
  }

  try {
    const customer = await prisma.customer.findUnique({ where: { email } });
    if (customer && customer.active) {
      if (customer.passwordHash) {
        const raw = await issueAuthToken(customer.id, "PASSWORD_RESET");
        const url = `${siteBaseUrl()}/reset-password?token=${encodeURIComponent(raw)}`;
        await sendEmail({
          to: customer.email,
          ...passwordResetEmail(customer.name, url, 60),
          event: "PASSWORD_RESET_REQUEST",
        });
      } else {
        // Google-only account — there is no password to reset.
        await sendEmail({
          to: customer.email,
          ...signInWithGoogleEmail(customer.name),
          event: "PASSWORD_RESET_REQUEST",
        });
      }
    }
  } catch (error) {
    console.error("forgot password error:", error);
    // Fall through to the uniform response below.
  }

  return {
    success: true,
    info: "If an account with that email exists, a password reset link has been sent. The link is valid for 1 hour.",
  };
}

const resetSchema = z.object({
  token: z.string().min(10, "This reset link is invalid."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128),
});

/**
 * Complete a password reset. On success: password replaced, the inbox
 * ownership proven by the link also verifies the email (when unverified),
 * EVERY session revoked, and a security-notice email sent.
 */
export async function resetPasswordAction(
  formData: FormData
): Promise<CustomerActionResult> {
  const blocked = await limit("rl_reset_password", 5);
  if (blocked) return blocked;

  const parsed = resetSchema.safeParse({
    token: formData.get("token"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { success: false, error: firstIssue(parsed.error) };

  const customerId = await consumeAuthToken(parsed.data.token, "PASSWORD_RESET");
  if (!customerId) {
    return {
      success: false,
      error: "This reset link is invalid or has expired. Request a new one.",
    };
  }

  try {
    const customer = await prisma.customer.findUnique({
      where: { id: customerId },
    });
    if (!customer || !customer.active) {
      return { success: false, error: "This account is no longer active." };
    }
    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    await prisma.customer.update({
      where: { id: customer.id },
      data: {
        passwordHash,
        // The reset link was delivered to this inbox — that proves ownership.
        emailVerified: customer.emailVerified ?? new Date(),
      },
    });
    await revokeAllCustomerSessions(customer.id);
    try {
      await prisma.auditLog.create({
        data: {
          adminUserId: null,
          adminName: customer.name,
          entityType: "Customer",
          entityId: customer.id,
          action: "PASSWORD_RESET",
          summary: "Password reset completed; all sessions revoked.",
        },
      });
    } catch {
      // Audit must never block the reset itself.
    }
    await sendEmail({
      to: customer.email,
      ...passwordChangedEmail(customer.name),
      event: "PASSWORD_CHANGED",
    });
  } catch (error) {
    console.error("reset password error:", error);
    return { success: false, error: "Could not reset the password. Please try again." };
  }

  revalidatePath("/", "layout");
  // Client navigates after seeing success (redirect() inside an awaited
  // server-action call is unreliable — the client would see a rejection).
  return {
    success: true,
    info: "Your password has been reset and every other signed-in device was signed out.",
  };
}
