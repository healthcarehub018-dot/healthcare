"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getCurrentAdmin } from "@/lib/auth";
import { canAccessAdminPanel, APPOINTMENT_STATUSES, canTransitionAppointmentStatus } from "@/lib/doctor/access";
import { ensurePatientProfile } from "@/lib/doctor/patients";
import { sendBookingEmailQuietly } from "@/lib/booking/create";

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
  reason: z.string().trim().max(300).optional(),
});

export async function adminUpdateAppointmentStatusAction(
  formData: FormData
): Promise<AppointmentAdminResult> {
  const admin = await requireStaff();
  if (!admin) return { success: false, error: "Not authorized." };

  const parsed = statusSchema.safeParse({
    appointmentId: formData.get("appointmentId"),
    status: formData.get("status"),
    reason: formData.get("reason") || undefined,
  });
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid status." };
  }

  const appointment = await prisma.appointment.findUnique({
    where: { id: parsed.data.appointmentId },
    select: {
      id: true,
      status: true,
      name: true,
      doctorId: true,
      email: true,
      service: true,
      preferredDate: true,
      preferredTime: true,
      doctor: { select: { name: true } },
    },
  });
  if (!appointment) return { success: false, error: "Appointment not found." };

  // Rejection must carry a reason (shown to audit trail; patient sees a
  // generic message unless the team communicates directly).
  if (parsed.data.status === "REJECTED" && !parsed.data.reason) {
    return { success: false, error: "A reason is required when rejecting." };
  }
  // The transition matrix is authoritative — invalid moves are refused even
  // if a crafted form posts them.
  if (!canTransitionAppointmentStatus(appointment.status, parsed.data.status)) {
    return {
      success: false,
      error: `Cannot change a ${appointment.status} appointment to ${parsed.data.status}.`,
    };
  }

  const terminal = ["CANCELLED", "REJECTED"].includes(parsed.data.status);
  await prisma.$transaction([
    prisma.appointment.update({
      where: { id: appointment.id },
      data: {
        status: parsed.data.status,
        statusReason: parsed.data.reason || null,
        cancelledAt: terminal ? new Date() : null,
        // A reschedule decision ends any outstanding patient request.
        rescheduleRequest:
          parsed.data.status === "CONFIRMED" ? null : undefined,
      },
    }),
    audit(
      admin,
      "STATUS_CHANGE",
      appointment.id,
      `Appointment status changed from ${appointment.status} to ${parsed.data.status} (${appointment.name})${parsed.data.reason ? ` — ${parsed.data.reason}` : ""}`
    ),
  ]);

  revalidatePath("/admin/appointments");
  revalidatePath("/doctor", "layout");

  // Honest status notification — sendEmail records SKIPPED_NO_PROVIDER when
  // SMTP is unset, so nothing ever claims a send that didn't happen.
  await sendBookingEmailQuietly({
    to: appointment.email,
    name: appointment.name,
    kind: "STATUS",
    status: parsed.data.status,
    reason: parsed.data.reason || null,
    details: {
      reference:
        (await prisma.appointment.findUnique({
          where: { id: appointment.id },
          select: { reference: true },
        }))?.reference ?? appointment.id,
      service: appointment.service || "General Consultation",
      doctor: appointment.doctor?.name || "Suzzmed clinician",
      when: `${appointment.preferredDate} ${appointment.preferredTime} IST`,
    },
  });
  return { success: true };
}

/** Form-compatible wrapper (server action forms expect Promise<void>). */
export async function adminUpdateAppointmentStatusFormAction(
  formData: FormData
): Promise<void> {
  await adminUpdateAppointmentStatusAction(formData);
}

const rescheduleSchema = z.object({
  appointmentId: z.string().min(1),
  dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date"),
  time: z.string().regex(/^\d{2}:\d{2}$/, "Invalid time"),
  note: z.string().trim().max(300).optional(),
});

/**
 * Staff reschedule: moves an appointment to a new slot after re-validating
 * availability under the same advisory lock used by patient bookings, so a
 * staff move can never create an overlap either.
 */
export async function adminRescheduleAppointmentAction(
  formData: FormData
): Promise<AppointmentAdminResult> {
  const admin = await requireStaff();
  if (!admin) return { success: false, error: "Not authorized." };

  const parsed = rescheduleSchema.safeParse({
    appointmentId: formData.get("appointmentId"),
    dateKey: formData.get("dateKey"),
    time: formData.get("time"),
    note: formData.get("note") || undefined,
  });
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid request." };
  }

  const appointment = await prisma.appointment.findUnique({
    where: { id: parsed.data.appointmentId },
  });
  if (!appointment) return { success: false, error: "Appointment not found." };
  if (!appointment.doctorId) {
    return { success: false, error: "Assign a doctor before rescheduling." };
  }
  if (["CANCELLED", "COMPLETED", "REJECTED", "NO_SHOW"].includes(appointment.status)) {
    return { success: false, error: "A closed appointment cannot be rescheduled." };
  }

  const { istToUtc } = await import("@/lib/booking/time");
  const startAt = istToUtc(parsed.data.dateKey, parsed.data.time);
  if (!startAt) return { success: false, error: "Invalid date or time." };

  const duration = appointment.durationMinutes ?? 30;
  const endAt = new Date(startAt.getTime() + duration * 60_000);
  const now = new Date();
  if (startAt.getTime() <= now.getTime()) {
    return { success: false, error: "Choose a future time." };
  }

  try {
    // Numeric advisory key: a plain hash of the doctor id (see
    // src/lib/booking/create.ts slotLockKey for the same approach).
    let lockKey = 2166136261;
    for (let i = 0; i < appointment.doctorId.length; i += 1) {
      lockKey ^= appointment.doctorId.charCodeAt(i);
      lockKey = Math.imul(lockKey, 16777619) >>> 0;
    }
    lockKey %= 9007199254740991;

    const outcome = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${lockKey})`;

      // Re-check the target slot (excluding this appointment itself).
      const conflict = await tx.appointment.findFirst({
        where: {
          doctorId: appointment.doctorId,
          id: { not: appointment.id },
          status: { in: ["REQUESTED", "CONFIRMED", "RESCHEDULE_REQUESTED"] },
          startAt: { lt: endAt },
          endAt: { gt: startAt },
        },
        select: { id: true, reference: true },
      });
      if (conflict) {
        return { ok: false as const, error: "That slot is already booked for this doctor." };
      }

      await tx.appointment.update({
        where: { id: appointment.id },
        data: {
          startAt,
          endAt,
          preferredDate: parsed.data.dateKey,
          preferredTime: parsed.data.time,
          status: appointment.status === "RESCHEDULE_REQUESTED" ? "CONFIRMED" : appointment.status,
          rescheduleRequest: null,
          internalNotes: appendInternalNote(
            appointment.internalNotes,
            `Rescheduled by ${admin.name} to ${parsed.data.dateKey} ${parsed.data.time}${parsed.data.note ? ` — ${parsed.data.note}` : ""}`
          ),
        },
      });
      return { ok: true as const };
    });

    if (!outcome.ok) return { success: false, error: outcome.error };

    await prisma.auditLog.create({
      data: {
        adminUserId: admin.id,
        adminName: admin.name,
        entityType: "APPOINTMENT",
        entityId: appointment.id,
        action: "RESCHEDULE",
        summary: `Appointment rescheduled by ${admin.name} to ${parsed.data.dateKey} ${parsed.data.time} (${appointment.name})`,
      },
    });
    revalidatePath("/admin/appointments");
    revalidatePath("/doctor", "layout");
    return { success: true };
  } catch (error) {
    console.error("admin reschedule failed:", error);
    return { success: false, error: "Could not reschedule — the slot may have been taken." };
  }
}

/** Form-compatible wrapper. */
export async function adminRescheduleAppointmentFormAction(
  formData: FormData
): Promise<void> {
  await adminRescheduleAppointmentAction(formData);
}

const noteSchema = z.object({
  appointmentId: z.string().min(1),
  note: z.string().trim().min(1, "Write a note").max(2000),
});

/** Append an internal (staff-only) note to an appointment. */
export async function addAppointmentNoteAction(
  formData: FormData
): Promise<AppointmentAdminResult> {
  const admin = await requireStaff();
  if (!admin) return { success: false, error: "Not authorized." };

  const parsed = noteSchema.safeParse({
    appointmentId: formData.get("appointmentId"),
    note: formData.get("note"),
  });
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid note." };
  }

  const appointment = await prisma.appointment.findUnique({
    where: { id: parsed.data.appointmentId },
    select: { id: true, name: true, internalNotes: true },
  });
  if (!appointment) return { success: false, error: "Appointment not found." };

  await prisma.$transaction([
    prisma.appointment.update({
      where: { id: appointment.id },
      data: {
        internalNotes: appendInternalNote(
          appointment.internalNotes,
          `[${admin.name}] ${parsed.data.note}`
        ),
      },
    }),
    audit(
      admin,
      "NOTE_ADDED",
      appointment.id,
      `Internal note added to appointment (${appointment.name})`
    ),
  ]);

  revalidatePath("/admin/appointments");
  revalidatePath(`/admin/appointments/${appointment.id}`);
  return { success: true };
}

/** Form-compatible wrapper. */
export async function addAppointmentNoteFormAction(formData: FormData): Promise<void> {
  await addAppointmentNoteAction(formData);
}

function appendInternalNote(existing: string | null, line: string): string {
  const trimmed = existing?.trim();
  return trimmed ? `${trimmed}\n${line}` : line;
}
