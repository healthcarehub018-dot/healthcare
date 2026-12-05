"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getCurrentAdmin } from "@/lib/auth";

/**
 * Doctor account management for the existing admin panel.
 *
 * Only SUPER_ADMIN may manage staff accounts — the same rule the existing
 * Admin → Users screen already enforces. A normal ADMIN/EDITOR/SUPPORT can
 * never call these actions, and none of them can be used by a DOCTOR.
 */

export interface DoctorAdminResult {
  success: boolean;
  error?: string;
  id?: string;
}

async function requireSuperAdmin() {
  const admin = await getCurrentAdmin();
  if (!admin || admin.role !== "SUPER_ADMIN") return null;
  return admin;
}

async function audit(
  admin: { id: string; name: string },
  action: string,
  entityId: string,
  summary: string
) {
  await prisma.auditLog.create({
    data: {
      adminUserId: admin.id,
      adminName: admin.name,
      entityType: "DOCTOR_ACCOUNT",
      entityId,
      action,
      summary,
    },
  });
}

const profileFields = {
  phone: z.string().trim().max(20).optional().or(z.literal("")),
  qualification: z.string().trim().max(160).optional().or(z.literal("")),
  specialization: z.string().trim().max(160).optional().or(z.literal("")),
  registrationNumber: z.string().trim().max(80).optional().or(z.literal("")),
  // A blank field means "not recorded" (null), not zero years of experience.
  yearsExperience: z.preprocess(
    (value) =>
      value === "" || value === null || value === undefined ? undefined : value,
    z.coerce.number().int().min(0).max(80).optional()
  ),
  bio: z.string().trim().max(2000).optional().or(z.literal("")),
};

const createSchema = z.object({
  name: z.string().trim().min(2, "Full name is required").max(120),
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(8, "Initial password must be at least 8 characters"),
  ...profileFields,
});

export async function createDoctorAction(
  formData: FormData
): Promise<DoctorAdminResult> {
  const admin = await requireSuperAdmin();
  if (!admin) return { success: false, error: "Not authorized." };

  const parsed = createSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
    phone: formData.get("phone") ?? "",
    qualification: formData.get("qualification") ?? "",
    specialization: formData.get("specialization") ?? "",
    registrationNumber: formData.get("registrationNumber") ?? "",
    yearsExperience: formData.get("yearsExperience") ?? "",
    bio: formData.get("bio") ?? "",
  });
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid details." };
  }

  const email = parsed.data.email.toLowerCase();
  const existing = await prisma.adminUser.findUnique({ where: { email } });
  if (existing) {
    return { success: false, error: "An account with this email already exists." };
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  const years =
    typeof parsed.data.yearsExperience === "number"
      ? parsed.data.yearsExperience
      : null;

  try {
    const user = await prisma.adminUser.create({
      data: {
        name: parsed.data.name,
        email,
        passwordHash,
        role: "DOCTOR",
        active: true,
        doctorProfile: {
          create: {
            phone: parsed.data.phone || null,
            qualification: parsed.data.qualification || null,
            specialization: parsed.data.specialization || null,
            registrationNumber: parsed.data.registrationNumber || null,
            yearsExperience: years,
            bio: parsed.data.bio || null,
            accessEnabled: true,
          },
        },
      },
    });

    await audit(admin, "CREATE", user.id, `Created doctor account (${email})`);
    revalidatePath("/admin/doctors");
    return { success: true, id: user.id };
  } catch (error) {
    console.error("create doctor failed:", error);
    return { success: false, error: "Could not create the doctor account." };
  }
}

const updateSchema = z.object({
  userId: z.string().min(1),
  name: z.string().trim().min(2, "Full name is required").max(120),
  ...profileFields,
});

export async function updateDoctorAction(
  formData: FormData
): Promise<DoctorAdminResult> {
  const admin = await requireSuperAdmin();
  if (!admin) return { success: false, error: "Not authorized." };

  const parsed = updateSchema.safeParse({
    userId: formData.get("userId"),
    name: formData.get("name"),
    phone: formData.get("phone") ?? "",
    qualification: formData.get("qualification") ?? "",
    specialization: formData.get("specialization") ?? "",
    registrationNumber: formData.get("registrationNumber") ?? "",
    yearsExperience: formData.get("yearsExperience") ?? "",
    bio: formData.get("bio") ?? "",
  });
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid details." };
  }

  const target = await prisma.adminUser.findFirst({
    where: { id: parsed.data.userId, role: "DOCTOR" },
    include: { doctorProfile: true },
  });
  if (!target) return { success: false, error: "Doctor not found." };

  const years =
    typeof parsed.data.yearsExperience === "number"
      ? parsed.data.yearsExperience
      : null;

  await prisma.$transaction([
    prisma.adminUser.update({
      where: { id: target.id },
      data: { name: parsed.data.name },
    }),
    prisma.doctorProfile.upsert({
      where: { userId: target.id },
      update: {
        phone: parsed.data.phone || null,
        qualification: parsed.data.qualification || null,
        specialization: parsed.data.specialization || null,
        registrationNumber: parsed.data.registrationNumber || null,
        yearsExperience: years,
        bio: parsed.data.bio || null,
      },
      create: {
        userId: target.id,
        phone: parsed.data.phone || null,
        qualification: parsed.data.qualification || null,
        specialization: parsed.data.specialization || null,
        registrationNumber: parsed.data.registrationNumber || null,
        yearsExperience: years,
        bio: parsed.data.bio || null,
      },
    }),
  ]);

  await audit(admin, "UPDATE", target.id, `Updated doctor profile (${target.email})`);
  revalidatePath("/admin/doctors");
  revalidatePath(`/admin/doctors/${target.id}`);
  revalidatePath("/doctor", "layout");
  return { success: true };
}

const toggleSchema = z.object({
  userId: z.string().min(1),
  value: z.enum(["true", "false"]),
});

export async function setDoctorActiveAction(
  formData: FormData
): Promise<DoctorAdminResult> {
  const admin = await requireSuperAdmin();
  if (!admin) return { success: false, error: "Not authorized." };

  const parsed = toggleSchema.safeParse({
    userId: formData.get("userId"),
    value: formData.get("value"),
  });
  if (!parsed.success) return { success: false, error: "Invalid request." };

  const target = await prisma.adminUser.findFirst({
    where: { id: parsed.data.userId, role: "DOCTOR" },
    select: { id: true, email: true },
  });
  if (!target) return { success: false, error: "Doctor not found." };

  const active = parsed.data.value === "true";
  await prisma.adminUser.update({
    where: { id: target.id },
    data: { active },
  });
  await audit(
    admin,
    active ? "ACTIVATE" : "DEACTIVATE",
    target.id,
    `${active ? "Activated" : "Deactivated"} doctor account (${target.email})`
  );

  revalidatePath("/admin/doctors");
  revalidatePath(`/admin/doctors/${target.id}`);
  revalidatePath("/doctor", "layout");
  return { success: true };
}

/** Form-compatible wrapper (server action forms expect Promise<void>). */
export async function setDoctorActiveFormAction(formData: FormData): Promise<void> {
  await setDoctorActiveAction(formData);
}

export async function setDoctorAccessAction(
  formData: FormData
): Promise<DoctorAdminResult> {
  const admin = await requireSuperAdmin();
  if (!admin) return { success: false, error: "Not authorized." };

  const parsed = toggleSchema.safeParse({
    userId: formData.get("userId"),
    value: formData.get("value"),
  });
  if (!parsed.success) return { success: false, error: "Invalid request." };

  const target = await prisma.adminUser.findFirst({
    where: { id: parsed.data.userId, role: "DOCTOR" },
    select: { id: true, email: true },
  });
  if (!target) return { success: false, error: "Doctor not found." };

  const accessEnabled = parsed.data.value === "true";
  await prisma.doctorProfile.upsert({
    where: { userId: target.id },
    update: { accessEnabled },
    create: { userId: target.id, accessEnabled },
  });
  await audit(
    admin,
    accessEnabled ? "ACCESS_GRANTED" : "ACCESS_REVOKED",
    target.id,
    `${accessEnabled ? "Granted" : "Revoked"} Doctor Panel access (${target.email})`
  );

  revalidatePath("/admin/doctors");
  revalidatePath(`/admin/doctors/${target.id}`);
  revalidatePath("/doctor", "layout");
  return { success: true };
}

/** Form-compatible wrapper (server action forms expect Promise<void>). */
export async function setDoctorAccessFormAction(formData: FormData): Promise<void> {
  await setDoctorAccessAction(formData);
}

const resetSchema = z.object({
  userId: z.string().min(1),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

export async function resetDoctorPasswordAction(
  formData: FormData
): Promise<DoctorAdminResult> {
  const admin = await requireSuperAdmin();
  if (!admin) return { success: false, error: "Not authorized." };

  const parsed = resetSchema.safeParse({
    userId: formData.get("userId"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid password." };
  }

  const target = await prisma.adminUser.findFirst({
    where: { id: parsed.data.userId, role: "DOCTOR" },
    select: { id: true, email: true },
  });
  if (!target) return { success: false, error: "Doctor not found." };

  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  await prisma.adminUser.update({
    where: { id: target.id },
    data: { passwordHash },
  });
  await audit(admin, "PASSWORD_RESET", target.id, `Reset doctor password (${target.email})`);

  revalidatePath(`/admin/doctors/${target.id}`);
  return { success: true };
}
