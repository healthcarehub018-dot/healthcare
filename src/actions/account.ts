"use server";

/**
 * Customer account settings actions: profile edit, password change, session
 * management, and explicit claiming of ambiguous historical orders.
 *
 * Every action re-reads the session server-side — nothing trusts the client.
 */
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { enforceRateLimit, getClientIdentifier } from "@/lib/chatbot/rateLimit";
import type { CustomerActionResult } from "./customer";
import {
  getCurrentCustomer,
  getCurrentSessionId,
  revokeAllCustomerSessions,
  revokeCustomerSession,
  logoutCustomer,
} from "@/lib/shop/customers";
import { claimSpecificOrders } from "@/lib/shop/orders";
import { sendEmail } from "@/lib/email";
import { passwordChangedEmail } from "@/lib/email-templates";
import { normalizeIndianMobile } from "@/lib/shop/validation";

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
    // Limiter unavailable — availability first.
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

const profileSchema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(80),
  phone: z.string().trim().max(16).optional().or(z.literal("")),
});

export async function updateProfileAction(
  formData: FormData
): Promise<CustomerActionResult> {
  const customer = await getCurrentCustomer();
  if (!customer) return { success: false, error: "Please sign in first." };
  const blocked = await limit("rl_profile_update", 10);
  if (blocked) return blocked;

  const parsed = profileSchema.safeParse({
    name: formData.get("name"),
    phone: formData.get("phone") ?? "",
  });
  if (!parsed.success) return { success: false, error: firstIssue(parsed.error) };

  let phone: string | null = null;
  if (parsed.data.phone) {
    const normalized = normalizeIndianMobile(parsed.data.phone);
    if (!normalized) {
      return {
        success: false,
        error: "Enter a valid 10-digit mobile number (e.g. 9876543210).",
      };
    }
    phone = normalized;
  }

  try {
    await prisma.customer.update({
      where: { id: customer.id },
      data: { name: parsed.data.name, phone },
    });
  } catch (error) {
    console.error("profile update error:", error);
    return { success: false, error: "Could not save your profile." };
  }
  revalidatePath("/my-account/settings");
  return { success: true, info: "Profile updated." };
}

const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password").max(128),
  newPassword: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128),
});

/**
 * Change the password. Requires the current password, then signs out every
 * OTHER device (the current session stays) and emails a security notice.
 */
export async function changePasswordAction(
  formData: FormData
): Promise<CustomerActionResult> {
  const customer = await getCurrentCustomer();
  if (!customer) return { success: false, error: "Please sign in first." };
  const blocked = await limit("rl_password_change", 5);
  if (blocked) return blocked;

  const parsed = passwordChangeSchema.safeParse({
    currentPassword: formData.get("currentPassword"),
    newPassword: formData.get("newPassword"),
  });
  if (!parsed.success) return { success: false, error: firstIssue(parsed.error) };
  if (parsed.data.currentPassword === parsed.data.newPassword) {
    return { success: false, error: "The new password must differ from the current one." };
  }

  try {
    const row = await prisma.customer.findUnique({
      where: { id: customer.id },
      select: { passwordHash: true, name: true, email: true },
    });
    if (!row) return { success: false, error: "Please sign in again." };
    if (!row.passwordHash) {
      return {
        success: false,
        error: "Your account uses Google sign-in, so it has no password to change.",
      };
    }
    const valid = await bcrypt.compare(parsed.data.currentPassword, row.passwordHash);
    if (!valid) {
      return { success: false, error: "Your current password is incorrect." };
    }
    const passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
    await prisma.customer.update({
      where: { id: customer.id },
      data: { passwordHash },
    });
    // Keep the current session, drop every other device.
    await revokeAllCustomerSessions(customer.id, getCurrentSessionId() ?? undefined);
    await sendEmail({
      to: row.email,
      ...passwordChangedEmail(row.name),
      event: "PASSWORD_CHANGED",
    });
  } catch (error) {
    console.error("password change error:", error);
    return { success: false, error: "Could not change the password. Please try again." };
  }
  revalidatePath("/my-account/settings");
  return {
    success: true,
    info: "Password changed. Every other device was signed out.",
  };
}

/** Revoke one of the signed-in customer's sessions. */
export async function revokeSessionAction(
  sessionId: string
): Promise<CustomerActionResult> {
  const customer = await getCurrentCustomer();
  if (!customer) return { success: false, error: "Please sign in first." };
  if (typeof sessionId !== "string" || !sessionId) {
    return { success: false, error: "Invalid session." };
  }
  try {
    const ok = await revokeCustomerSession(customer.id, sessionId);
    if (!ok) return { success: false, error: "That session is no longer active." };
  } catch (error) {
    console.error("revoke session error:", error);
    return { success: false, error: "Could not sign that device out." };
  }
  revalidatePath("/my-account/settings");
  return { success: true, info: "Device signed out." };
}

/** Sign out of every device, including this one. */
export async function logoutEverywhereAction(): Promise<CustomerActionResult> {
  const customer = await getCurrentCustomer();
  if (!customer) {
    await logoutCustomer();
    return { success: true };
  }
  try {
    await revokeAllCustomerSessions(customer.id);
    await logoutCustomer();
  } catch (error) {
    console.error("logout everywhere error:", error);
    return { success: false, error: "Could not sign out everywhere." };
  }
  revalidatePath("/", "layout");
  return { success: true };
}

/** Sign out of this device from a plain <form action> (settings page). */
export async function logoutFormAction(): Promise<void> {
  await logoutCustomer();
  redirect("/account");
}

/** Explicitly claim one ambiguous historical order (see ./orders.ts policy). */
export async function claimOrderAction(
  orderId: string
): Promise<CustomerActionResult> {
  const customer = await getCurrentCustomer();
  if (!customer) return { success: false, error: "Please sign in first." };
  if (!customer.emailVerified) {
    return {
      success: false,
      error: "Verify your email address before claiming past orders.",
    };
  }
  if (typeof orderId !== "string" || !orderId) {
    return { success: false, error: "Invalid order." };
  }
  try {
    const result = await claimSpecificOrders(customer.id, [orderId]);
    if (result.claimed.length === 1) {
      revalidatePath("/my-account/orders");
      revalidatePath("/my-account");
      return { success: true, info: "Order added to your account." };
    }
    return {
      success: false,
      error: "That order could not be added to your account.",
    };
  } catch (error) {
    console.error("claim order error:", error);
    return { success: false, error: "Could not claim that order." };
  }
}
