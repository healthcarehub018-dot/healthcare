"use server";

import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { signToken, setAdminSessionCookie, clearAdminSessionCookie, getCurrentAdmin } from "@/lib/auth";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { enforceRateLimit, getClientIdentifier } from "@/lib/chatbot/rateLimit";

/** Fixed bcrypt hash used to equalise login timing when no account matches. */
const DUMMY_HASH = "$2b$10$OFmPU3ypLWPNyphneM0FqeKnCYyJmAXL.zRfSnor0JRNhFioTDCGC";

export async function loginAdmin(formData: FormData) {
  const email = formData.get("email") as string;
  const password = formData.get("password") as string;

  if (!email || !password) {
    return { success: false, error: "Email and password are required" };
  }

  // Brute-force protection — per-IP, server-side (reuses the existing
  // database-backed limiter so it survives serverless cold starts).
  try {
    const limit = await enforceRateLimit({
      identifier: getClientIdentifier(headers()),
      prefix: "rl_admin_login",
      limit: 10,
      windowSec: 300,
    });
    if (!limit.allowed) {
      return {
        success: false,
        error: "Too many sign-in attempts. Please wait a few minutes and try again.",
      };
    }
  } catch {
    // Limiter unavailable — never lock admins out of signing in.
  }

  try {
    const admin = await prisma.adminUser.findUnique({
      where: { email: email.toLowerCase().trim() },
    });

    // Constant-ish work whether or not the account exists, so response timing
    // cannot be used to enumerate registered admin emails.
    const passwordMatch = admin
      ? await bcrypt.compare(password, admin.passwordHash)
      : await bcrypt.compare(password, DUMMY_HASH);

    if (!admin || !admin.active || !passwordMatch) {
      return { success: false, error: "Invalid credentials" };
    }

    const token = signToken({
      id: admin.id,
      name: admin.name,
      email: admin.email,
      role: admin.role,
    });

    await setAdminSessionCookie(token);

    // Audit log
    await prisma.auditLog.create({
      data: {
        adminUserId: admin.id,
        adminName: admin.name,
        entityType: "AUTH",
        entityId: admin.id,
        action: "LOGIN",
        summary: `Admin logged in successfully (${admin.email})`,
      },
    });

    return { success: true };
  } catch (error) {
    console.error("Login error:", error);
    return { success: false, error: "An unexpected authentication error occurred" };
  }
}

export async function logoutAdmin() {
  const admin = await getCurrentAdmin();
  if (admin) {
    try {
      await prisma.auditLog.create({
        data: {
          adminUserId: admin.id,
          adminName: admin.name,
          entityType: "AUTH",
          entityId: admin.id,
          action: "LOGOUT",
          summary: `Admin logged out (${admin.email})`,
        },
      });
    } catch {
      // ignore
    }
  }

  await clearAdminSessionCookie();
  redirect("/admin/login");
}
