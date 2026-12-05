/**
 * Server-side Doctor Panel identity.
 *
 * Authentication is the existing admin JWT cookie. This module only adds the
 * doctor-specific authorization layer: the role must be DOCTOR (or
 * SUPER_ADMIN), the account must be active, and a doctor's profile must have
 * accessEnabled = true. All three are re-read from the database on every
 * request, so deactivation or access revocation takes effect immediately.
 */
import { cache } from "react";
import { prisma } from "@/lib/db";
import { getCurrentAdmin, type SessionUser } from "@/lib/auth";
import {
  DOCTOR_ROLE,
  SUPER_ADMIN_ROLE,
  canAccessDoctorPanel,
} from "./access";

export interface DoctorProfileSummary {
  id: string;
  phone: string | null;
  photoUrl: string | null;
  qualification: string | null;
  specialization: string | null;
  registrationNumber: string | null;
  yearsExperience: number | null;
  bio: string | null;
  accessEnabled: boolean;
}

export interface DoctorSession {
  id: string;
  name: string;
  email: string;
  role: string;
  isSuperAdmin: boolean;
  profile: DoctorProfileSummary | null;
}

export type DoctorAccess =
  | { state: "anonymous" }
  | { state: "forbidden"; admin: SessionUser }
  | { state: "ok"; doctor: DoctorSession };

async function loadProfile(userId: string): Promise<DoctorProfileSummary | null> {
  return prisma.doctorProfile.findUnique({
    where: { userId },
    select: {
      id: true,
      phone: true,
      photoUrl: true,
      qualification: true,
      specialization: true,
      registrationNumber: true,
      yearsExperience: true,
      bio: true,
      accessEnabled: true,
    },
  });
}

/**
 * Request-scoped (React cache) so a layout and its page share one DB check.
 */
export const getDoctorAccess = cache(async (): Promise<DoctorAccess> => {
  const admin = await getCurrentAdmin();
  if (!admin) return { state: "anonymous" };

  if (!canAccessDoctorPanel(admin.role)) {
    return { state: "forbidden", admin };
  }

  if (admin.role === SUPER_ADMIN_ROLE) {
    return {
      state: "ok",
      doctor: {
        id: admin.id,
        name: admin.name,
        email: admin.email,
        role: admin.role,
        isSuperAdmin: true,
        profile: await loadProfile(admin.id),
      },
    };
  }

  const profile = await loadProfile(admin.id);
  if (!profile || !profile.accessEnabled) {
    return { state: "forbidden", admin };
  }

  return {
    state: "ok",
    doctor: {
      id: admin.id,
      name: admin.name,
      email: admin.email,
      role: admin.role,
      isSuperAdmin: false,
      profile,
    },
  };
});

/** Returns the doctor for an authorized request, otherwise null. */
export async function getCurrentDoctor(): Promise<DoctorSession | null> {
  const access = await getDoctorAccess();
  return access.state === "ok" ? access.doctor : null;
}

/** For server actions: never redirects, just denies. */
export async function requireDoctor(): Promise<DoctorSession | null> {
  return getCurrentDoctor();
}

/** True when the signed-in user is an active doctor account. */
export async function isDoctorAccount(userId: string): Promise<boolean> {
  const user = await prisma.adminUser.findUnique({
    where: { id: userId },
    select: { role: true, active: true },
  });
  return Boolean(user && user.active && user.role === DOCTOR_ROLE);
}
