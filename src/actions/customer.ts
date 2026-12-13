"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { prisma } from "@/lib/db";
import { enforceRateLimit, getClientIdentifier } from "@/lib/chatbot/rateLimit";
import {
  registerCustomer,
  loginCustomer,
  logoutCustomer,
  getCurrentCustomer,
  CustomerAuthError,
} from "@/lib/shop/customers";
import {
  customerRegisterSchema,
  customerLoginSchema,
  addressSaveSchema,
  supportRequestSchema,
} from "@/lib/shop/schemas";

export interface CustomerActionResult {
  success: boolean;
  error?: string;
  /** Honest, non-error information (e.g. whether the email actually sent). */
  info?: string;
}

function firstIssue(error: {
  issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>;
}): string {
  const issue = error.issues[0];
  if (!issue) return "Please check the form and try again.";
  const path = issue.path.map(String).join(". ");
  return `${path || "form"}: ${issue.message}`;
}

/** Shared brute-force guard for customer sign-in / sign-up. */
async function authRateLimit(): Promise<CustomerActionResult | null> {
  try {
    const limit = await enforceRateLimit({
      identifier: getClientIdentifier(headers()),
      prefix: "rl_customer_auth",
      limit: 10,
      windowSec: 300,
    });
    if (!limit.allowed) {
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

export async function registerAction(
  formData: FormData
): Promise<CustomerActionResult> {
  const rate = await authRateLimit();
  if (rate) return rate;

  const parsed = customerRegisterSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    phone: formData.get("phone") ?? "",
    password: formData.get("password"),
  });
  if (!parsed.success) return { success: false, error: firstIssue(parsed.error) };

  try {
    const result = await registerCustomer(parsed.data);
    revalidatePath("/", "layout");
    return {
      success: true,
      info: result.verificationEmailSent
        ? `We sent a verification link to ${parsed.data.email}.`
        : "Your account was created, but the verification email could not be sent because email delivery is not configured yet. Once SMTP is set up, use “Resend verification email”, or contact support to verify your address.",
    };
  } catch (error) {
    if (error instanceof CustomerAuthError) {
      return { success: false, error: error.message };
    }
    console.error("register error:", error);
    return { success: false, error: "Could not create your account. Please try again." };
  }
}

export async function loginAction(formData: FormData): Promise<CustomerActionResult> {
  const rate = await authRateLimit();
  if (rate) return rate;

  const parsed = customerLoginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { success: false, error: firstIssue(parsed.error) };

  try {
    const session = await loginCustomer(parsed.data.email, parsed.data.password);
    revalidatePath("/", "layout");
    return {
      success: true,
      info: session.emailVerified
        ? undefined
        : "Your email address is not verified yet. You can resend the verification email from your account.",
    };
  } catch (error) {
    if (error instanceof CustomerAuthError) {
      return { success: false, error: error.message };
    }
    console.error("login error:", error);
    return { success: false, error: "Could not sign you in. Please try again." };
  }
}

export async function logoutAction(): Promise<void> {
  await logoutCustomer();
  revalidatePath("/", "layout");
  redirect("/account");
}

export async function saveAddressAction(
  formData: FormData
): Promise<CustomerActionResult> {
  const customer = await getCurrentCustomer();
  if (!customer) return { success: false, error: "Please sign in first." };

  const parsed = addressSaveSchema.safeParse({
    fullName: formData.get("fullName"),
    phone: formData.get("phone"),
    email: formData.get("email") ?? customer.email,
    line1: formData.get("line1"),
    line2: formData.get("line2") ?? "",
    city: formData.get("city"),
    state: formData.get("state"),
    pincode: formData.get("pincode"),
    landmark: formData.get("landmark") ?? "",
    isDefault: formData.get("isDefault") === "true",
  });
  if (!parsed.success) return { success: false, error: firstIssue(parsed.error) };

  const existingCount = await prisma.deliveryAddress.count({
    where: { customerId: customer.id },
  });
  const isDefault = parsed.data.isDefault || existingCount === 0;

  try {
    if (isDefault) {
      await prisma.deliveryAddress.updateMany({
        where: { customerId: customer.id },
        data: { isDefault: false },
      });
    }
    await prisma.deliveryAddress.create({
      data: {
        customerId: customer.id,
        fullName: parsed.data.fullName,
        phone: parsed.data.phone,
        email: parsed.data.email,
        line1: parsed.data.line1,
        line2: parsed.data.line2 || null,
        city: parsed.data.city,
        state: parsed.data.state,
        pincode: parsed.data.pincode,
        landmark: parsed.data.landmark || null,
        isDefault,
      },
    });
  } catch (error) {
    console.error("save address error:", error);
    return { success: false, error: "Could not save the address." };
  }

  revalidatePath("/account/addresses");
  return { success: true };
}

export async function deleteAddressAction(
  addressId: string
): Promise<CustomerActionResult> {
  const customer = await getCurrentCustomer();
  if (!customer) return { success: false, error: "Please sign in first." };

  try {
    await prisma.deliveryAddress.deleteMany({
      where: { id: addressId, customerId: customer.id },
    });
  } catch (error) {
    console.error("delete address error:", error);
    return { success: false, error: "Could not delete the address." };
  }
  revalidatePath("/account/addresses");
  return { success: true };
}

export async function submitSupportRequest(
  formData: FormData
): Promise<CustomerActionResult> {
  const customer = await getCurrentCustomer();
  const parsed = supportRequestSchema.safeParse({
    subject: formData.get("subject"),
    message: formData.get("message"),
    orderId: formData.get("orderId") ?? "",
  });
  if (!parsed.success) return { success: false, error: firstIssue(parsed.error) };

  try {
    await prisma.supportRequest.create({
      data: {
        customerId: customer?.id ?? null,
        orderId: parsed.data.orderId || null,
        subject: parsed.data.subject,
        message: parsed.data.message,
        status: "OPEN",
      },
    });
  } catch (error) {
    console.error("support request error:", error);
    return { success: false, error: "Could not submit your request." };
  }
  revalidatePath("/my-account/requests");
  return { success: true };
}
