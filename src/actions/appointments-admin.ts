"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getCurrentAdmin } from "@/lib/auth";
import { canAccessAdminPanel, APPOINTMENT_STATUSES } from "@/lib/doctor/access";
import { ensurePatientProfile } from "@/lib/doctor/patients";

export interface AppointmentAdminResult {
  success: boolean;
  error?: string;
}

async function requireStaff() {
  const admin = await getCurrentAdmin();
  if (!admin || !canAccessAdminPanel(admin.role)) return null;
  return admin;
}

/**
 * Audit row as a PrismaPromise so callers can include it in the same
 * `$transaction` as the mutation it describes (P2-8) — previously the audit
 * write was a separate statement, so a crash between the two lost the trail.
 */
function audit(
  admin: { id: string; name: string },
  action: string,
  entityId: string,
  summary: string
) {
  return prisma.auditLog.create({
    data: {
      adminUserId: admin.id,
      adminName: admin.name,
      entityType: "APPOINTMENT",
      entityId,
      action,
      summary,
    },
  });
}

const assignSchema = z.object({
  appointmentId: z.string().min(1),
  doctorId: z.string().optional(),
});

/** Assign or unassign an appointment. Used from Admin → Appointments. */
export async function assignAppointmentDoctorAction(
  formData: FormData
): Promise<AppointmentAdminResult> {
  const admin = await requireStaff();
  if (!admin) return { success: false, error: "Not authorized." };

  const parsed = assignSchema.safeParse({
    appointmentId: formData.get("appointmentId"),
    doctorId: formData.get("doctorId") || undefined,
  });
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid request." };
  }

  const appointment = await prisma.appointment.findUnique({
    where: { id: parsed.data.appointmentId },
  });
  if (!appointment) return { success: false, error: "Appointment not found." };

  if (!parsed.data.doctorId || parsed.data.doctorId === "UNASSIGNED") {
    await prisma.$transaction([
      prisma.appointment.update({
        where: { id: appointment.id },
        data: { doctorId: null },
      }),
      audit(
        admin,
        "UNASSIGN",
        appointment.id,
        `Appointment unassigned from doctor (${appointment.name})`
      ),
    ]);
    revalidatePath("/admin/appointments");
    revalidatePath("/doctor", "layout");
    return { success: true };
  }

  const doctor = await prisma.adminUser.findFirst({
    where: {
      id: parsed.data.doctorId,
      role: "DOCTOR",
      active: true,
      doctorProfile: { accessEnabled: true },
    },
    select: { id: true, name: true },
  });
  if (!doctor) {
    return { success: false, error: "Choose an active doctor with panel access." };
  }

  const patient = await ensurePatientProfile(appointment);
  await prisma.$transaction([
    prisma.appointment.update({
      where: { id: appointment.id },
      data: { doctorId: doctor.id, patientId: patient.id },
    }),
    audit(
      admin,
      "ASSIGN",
      appointment.id,
      `Appointment assigned to ${doctor.name} (${appointment.name})`
    ),
  ]);

  revalidatePath("/admin/appointments");
  revalidatePath("/doctor", "layout");
  return { success: true };
}

/** Form-compatible wrapper (server action forms expect Promise<void>). */
export async function assignAppointmentDoctorFormAction(
  formData: FormData
): Promise<void> {
  await assignAppointmentDoctorAction(formData);
}

const statusSchema = z.object({
  appointmentId: z.string().min(1),
  status: z.enum(APPOINTMENT_STATUSES),
});

export async function adminUpdateAppointmentStatusAction(
  formData: FormData
): Promise<AppointmentAdminResult> {
  const admin = await requireStaff();
  if (!admin) return { success: false, error: "Not authorized." };

  const parsed = statusSchema.safeParse({
    appointmentId: formData.get("appointmentId"),
    status: formData.get("status"),
  });
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid status." };
  }

  const appointment = await prisma.appointment.findUnique({
    where: { id: parsed.data.appointmentId },
    select: { id: true, status: true, name: true },
  });
  if (!appointment) return { success: false, error: "Appointment not found." };

  await prisma.$transaction([
    prisma.appointment.update({
      where: { id: appointment.id },
      data: { status: parsed.data.status },
    }),
    audit(
      admin,
      "STATUS_CHANGE",
      appointment.id,
      `Appointment status changed from ${appointment.status} to ${parsed.data.status} (${appointment.name})`
    ),
  ]);

  revalidatePath("/admin/appointments");
  revalidatePath("/doctor", "layout");
  return { success: true };
}

/** Form-compatible wrapper (server action forms expect Promise<void>). */
export async function adminUpdateAppointmentStatusFormAction(
  formData: FormData
): Promise<void> {
  await adminUpdateAppointmentStatusAction(formData);
}
