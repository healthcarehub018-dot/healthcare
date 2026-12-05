"use server";

import bcrypt from "bcryptjs";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { clearAdminSessionCookie } from "@/lib/auth";
import { enforceRateLimit, getClientIdentifier } from "@/lib/chatbot/rateLimit";
import { requireDoctor, type DoctorSession } from "@/lib/doctor/auth";
import {
  APPOINTMENT_STATUSES,
  canTransitionAppointmentStatus,
} from "@/lib/doctor/access";
import { parseDateKey } from "@/lib/doctor/dates";

export interface DoctorActionResult {
  success: boolean;
  error?: string;
}

function firstIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Please check the form and try again.";
  const path = issue.path.map(String).join(" ");
  return path ? `${path}: ${issue.message}` : issue.message;
}

async function audit(
  doctor: DoctorSession,
  entityType: string,
  entityId: string,
  action: string,
  summary: string
) {
  await prisma.auditLog.create({
    data: {
      adminUserId: doctor.id,
      adminName: doctor.name,
      entityType,
      entityId,
      action,
      summary,
    },
  });
}

function revalidateDoctorViews() {
  revalidatePath("/doctor", "layout");
  revalidatePath("/admin/appointments");
}

/** Load an appointment only when the current doctor is allowed to touch it. */
async function scopedAppointment(doctor: DoctorSession, id: string) {
  return prisma.appointment.findFirst({
    where: {
      id,
      ...(doctor.isSuperAdmin ? {} : { doctorId: doctor.id }),
    },
  });
}

export async function logoutDoctorAction(): Promise<void> {
  const doctor = await requireDoctor();
  if (doctor) {
    try {
      await audit(doctor, "AUTH", doctor.id, "LOGOUT", "Doctor signed out");
    } catch {
      // Signing out must not fail because the audit write failed.
    }
  }
  await clearAdminSessionCookie();
  redirect("/doctor/login");
}

const statusSchema = z.object({
  id: z.string().min(1),
  status: z.enum(APPOINTMENT_STATUSES),
});

export async function updateAppointmentStatusAction(
  formData: FormData
): Promise<DoctorActionResult> {
  const doctor = await requireDoctor();
  if (!doctor) return { success: false, error: "Not authorized." };

  const parsed = statusSchema.safeParse({
    id: formData.get("id"),
    status: formData.get("status"),
  });
  if (!parsed.success) return { success: false, error: firstIssue(parsed.error) };

  const appointment = await scopedAppointment(doctor, parsed.data.id);
  if (!appointment) {
    return { success: false, error: "Appointment not found or not assigned to you." };
  }
  if (!canTransitionAppointmentStatus(appointment.status, parsed.data.status)) {
    return {
      success: false,
      error: `Cannot change a ${appointment.status} appointment to ${parsed.data.status}.`,
    };
  }

  await prisma.appointment.update({
    where: { id: appointment.id },
    data: { status: parsed.data.status },
  });
  await audit(
    doctor,
    "APPOINTMENT",
    appointment.id,
    "STATUS_CHANGE",
    `Appointment status changed from ${appointment.status} to ${parsed.data.status}`
  );

  revalidateDoctorViews();
  revalidatePath(`/doctor/appointments/${appointment.id}`);
  return { success: true };
}

const rescheduleSchema = z.object({
  id: z.string().min(1),
  preferredDate: z.string().min(1, "Choose a new date"),
  preferredTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a valid time"),
});

export async function rescheduleAppointmentAction(
  formData: FormData
): Promise<DoctorActionResult> {
  const doctor = await requireDoctor();
  if (!doctor) return { success: false, error: "Not authorized." };

  const parsed = rescheduleSchema.safeParse({
    id: formData.get("id"),
    preferredDate: formData.get("preferredDate"),
    preferredTime: formData.get("preferredTime"),
  });
  if (!parsed.success) return { success: false, error: firstIssue(parsed.error) };

  const dateKey = parseDateKey(parsed.data.preferredDate);
  if (!dateKey) return { success: false, error: "Choose a valid date." };

  const appointment = await scopedAppointment(doctor, parsed.data.id);
  if (!appointment) {
    return { success: false, error: "Appointment not found or not assigned to you." };
  }
  if (appointment.status === "COMPLETED" || appointment.status === "CANCELLED") {
    return {
      success: false,
      error: "Completed or cancelled appointments cannot be rescheduled.",
    };
  }

  // Server-side double-booking guard. The current model has no slot table, so
  // a doctor/date/time collision is the smallest reliable conflict check.
  if (appointment.doctorId) {
    const conflict = await prisma.appointment.findFirst({
      where: {
        doctorId: appointment.doctorId,
        preferredDate: dateKey,
        preferredTime: parsed.data.preferredTime,
        status: { not: "CANCELLED" },
        id: { not: appointment.id },
      },
      select: { id: true },
    });
    if (conflict) {
      return {
        success: false,
        error: "That time is already occupied by another appointment. Choose a different slot.",
      };
    }
  }

  const nextStatus =
    appointment.status === "REQUESTED" || appointment.status === "RESCHEDULE_REQUESTED"
      ? "CONFIRMED"
      : appointment.status;

  await prisma.appointment.update({
    where: { id: appointment.id },
    data: {
      preferredDate: dateKey,
      preferredTime: parsed.data.preferredTime,
      status: nextStatus,
    },
  });
  await audit(
    doctor,
    "APPOINTMENT",
    appointment.id,
    "RESCHEDULE",
    `Appointment moved to ${dateKey} ${parsed.data.preferredTime}`
  );

  revalidateDoctorViews();
  revalidatePath(`/doctor/appointments/${appointment.id}`);
  return { success: true };
}

const noteSchema = z.object({
  patientId: z.string().min(1),
  appointmentId: z.string().optional(),
  content: z
    .string()
    .trim()
    .min(5, "Note must be at least 5 characters")
    .max(5000, "Note is too long"),
});

export async function addClinicalNoteAction(
  formData: FormData
): Promise<DoctorActionResult> {
  const doctor = await requireDoctor();
  if (!doctor) return { success: false, error: "Not authorized." };

  const parsed = noteSchema.safeParse({
    patientId: formData.get("patientId"),
    appointmentId: formData.get("appointmentId") || undefined,
    content: formData.get("content"),
  });
  if (!parsed.success) return { success: false, error: firstIssue(parsed.error) };

  const patient = await prisma.patientProfile.findFirst({
    where: {
      id: parsed.data.patientId,
      ...(doctor.isSuperAdmin
        ? {}
        : { appointments: { some: { doctorId: doctor.id } } }),
    },
    select: { id: true },
  });
  if (!patient) {
    return { success: false, error: "Patient not found or not assigned to you." };
  }

  if (parsed.data.appointmentId) {
    const appointment = await scopedAppointment(doctor, parsed.data.appointmentId);
    if (!appointment || appointment.patientId !== patient.id) {
      return { success: false, error: "Appointment does not belong to this patient." };
    }
  }

  const note = await prisma.clinicalNote.create({
    data: {
      patientId: patient.id,
      appointmentId: parsed.data.appointmentId ?? null,
      doctorId: doctor.id,
      authorName: doctor.name,
      content: parsed.data.content,
    },
  });
  await audit(
    doctor,
    "CLINICAL_NOTE",
    note.id,
    "CREATE",
    `Clinical note added for patient ${patient.id}`
  );

  revalidatePath("/doctor", "layout");
  revalidatePath(`/doctor/patients/${patient.id}`);
  return { success: true };
}

const profileSchema = z.object({
  phone: z
    .string()
    .trim()
    .max(20, "Phone number is too long")
    .optional()
    .or(z.literal("")),
  photoUrl: z
    .string()
    .trim()
    .max(500)
    .optional()
    .or(z.literal("")),
  bio: z.string().trim().max(2000, "Description is too long").optional().or(z.literal("")),
});

export async function updateDoctorProfileAction(
  formData: FormData
): Promise<DoctorActionResult> {
  const doctor = await requireDoctor();
  if (!doctor) return { success: false, error: "Not authorized." };
  if (doctor.isSuperAdmin || !doctor.profile) {
    return { success: false, error: "Only doctor accounts can update a clinical profile." };
  }

  const parsed = profileSchema.safeParse({
    phone: formData.get("phone") ?? "",
    photoUrl: formData.get("photoUrl") ?? "",
    bio: formData.get("bio") ?? "",
  });
  if (!parsed.success) return { success: false, error: firstIssue(parsed.error) };

  const photoUrl = parsed.data.photoUrl?.trim() || null;
  if (photoUrl && !/^https:\/\//i.test(photoUrl)) {
    return { success: false, error: "Photo URL must start with https://" };
  }

  await prisma.doctorProfile.update({
    where: { id: doctor.profile.id },
    data: {
      phone: parsed.data.phone?.trim() || null,
      photoUrl,
      bio: parsed.data.bio?.trim() || null,
    },
  });
  await audit(
    doctor,
    "DOCTOR_PROFILE",
    doctor.profile.id,
    "UPDATE",
    "Doctor updated their profile"
  );

  revalidatePath("/doctor", "layout");
  revalidatePath("/doctor/profile");
  return { success: true };
}

const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
    newPassword: z.string().min(8, "New password must be at least 8 characters"),
    confirmPassword: z.string().min(1, "Confirm your new password"),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export async function changeDoctorPasswordAction(
  formData: FormData
): Promise<DoctorActionResult> {
  const doctor = await requireDoctor();
  if (!doctor) return { success: false, error: "Not authorized." };

  try {
    const limit = await enforceRateLimit({
      identifier: getClientIdentifier(headers()),
      prefix: "rl_doctor_password",
      limit: 5,
      windowSec: 300,
    });
    if (!limit.allowed) {
      return { success: false, error: "Too many attempts. Please wait a few minutes." };
    }
  } catch {
    // Availability first; the current-password check still protects the action.
  }

  const parsed = passwordSchema.safeParse({
    currentPassword: formData.get("currentPassword"),
    newPassword: formData.get("newPassword"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!parsed.success) return { success: false, error: firstIssue(parsed.error) };

  const account = await prisma.adminUser.findUnique({
    where: { id: doctor.id },
    select: { passwordHash: true },
  });
  if (!account) return { success: false, error: "Account not found." };

  const valid = await bcrypt.compare(parsed.data.currentPassword, account.passwordHash);
  if (!valid) return { success: false, error: "Current password is incorrect." };

  const passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
  await prisma.adminUser.update({
    where: { id: doctor.id },
    data: { passwordHash },
  });
  await audit(
    doctor,
    "AUTH",
    doctor.id,
    "PASSWORD_CHANGE",
    "Doctor changed their password"
  );

  return { success: true };
}
