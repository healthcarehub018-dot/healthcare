"use server";

/**
 * Doctor schedule & time-off management (Admin/Super Admin only).
 *
 * Rules enforced server-side:
 *  - one row per doctor+weekday (upsert), start < end, break inside window
 *  - changes never touch existing appointments — a conflict warning is
 *    returned when the new hours would exclude already-booked slots, so the
 *    admin explicitly decides (existing appointments stay valid)
 *  - every change is audited
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getCurrentAdmin } from "@/lib/auth";
import { canAccessAdminPanel, isSuperAdmin } from "@/lib/doctor/access";

export interface ScheduleResult {
  success: boolean;
  error?: string;
  /** Present when the new hours conflict with existing appointments. */
  warning?: string;
}

async function requireScheduleAdmin() {
  const admin = await getCurrentAdmin();
  if (!admin || !canAccessAdminPanel(admin.role)) return null;
  return admin;
}

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

const daySchema = z.object({
  doctorId: z.string().min(1),
  weekday: z.coerce.number().int().min(0).max(6),
  startTime: z.string().regex(TIME_RE, "Invalid start time"),
  endTime: z.string().regex(TIME_RE, "Invalid time"),
  breakStart: z.union([z.string().regex(TIME_RE, "Invalid break time"), z.literal("")]).optional(),
  breakEnd: z.union([z.string().regex(TIME_RE, "Invalid break time"), z.literal("")]).optional(),
  slotDurationMinutes: z.coerce.number().int().min(5).max(240),
  active: z.union([z.literal("on"), z.literal("true"), z.literal("false")]).optional(),
});

function minutes(value: string): number {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}

/** Validate one day's window; returns an error string or null. */
function validateWindow(
  start: string,
  end: string,
  breakStart?: string,
  breakEnd?: string
): string | null {
  if (minutes(end) <= minutes(start)) return "End time must be after start time.";
  if (breakStart && breakEnd) {
    if (minutes(breakEnd) <= minutes(breakStart)) return "Break end must be after break start.";
    if (minutes(breakStart) < minutes(start) || minutes(breakEnd) > minutes(end)) {
      return "Break must fall inside the working hours.";
    }
  } else if (breakStart || breakEnd) {
    return "Set both break times, or leave both empty.";
  }
  return null;
}

/**
 * Warn (do not block) when existing appointments fall outside the new
 * window — confirmed bookings must not be silently invalidated.
 */
async function checkExistingConflicts(
  doctorId: string,
  weekday: number,
  start: string,
  end: string
): Promise<string | null> {
  // Map this weekday to the next 8 occurrences and compare booked slots.
  const dayKeys: string[] = [];
  const now = new Date();
  for (let i = 0; i < 56 && dayKeys.length < 8; i += 1) {
    const d = new Date(now.getTime() + i * 86_400_000);
    const ist = new Date(d.getTime() + 330 * 60_000);
    if (ist.getUTCDay() !== weekday) continue;
    dayKeys.push(
      `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, "0")}-${String(
        ist.getUTCDate()
      ).padStart(2, "0")}`
    );
  }
  if (dayKeys.length === 0) return null;

  const booked = await prisma.appointment.findMany({
    where: {
      doctorId,
      status: { in: ["REQUESTED", "CONFIRMED", "RESCHEDULE_REQUESTED"] },
      preferredDate: { in: dayKeys },
    },
    select: { preferredDate: true, preferredTime: true, name: true },
  });
  const outside = booked.filter((a) => {
    const t = /^(\d{2}):(\d{2})/.exec(a.preferredTime.trim());
    if (!t) return false;
    const mins = Number(t[1]) * 60 + Number(t[2]);
    return mins < minutes(start) || mins >= minutes(end);
  });
  if (outside.length === 0) return null;
  return `${outside.length} existing appointment(s) fall outside the new hours (e.g. ${outside[0].preferredDate} ${outside[0].preferredTime} — ${outside[0].name}). They remain confirmed; adjust or reschedule them individually if needed.`;
}

/** Save one weekday's schedule (upsert on doctorId + weekday). */
export async function saveDoctorDayScheduleAction(
  formData: FormData
): Promise<ScheduleResult> {
  const admin = await requireScheduleAdmin();
  if (!admin) return { success: false, error: "Not authorized." };

  const parsed = daySchema.safeParse({
    doctorId: formData.get("doctorId"),
    weekday: formData.get("weekday"),
    startTime: formData.get("startTime"),
    endTime: formData.get("endTime"),
    breakStart: formData.get("breakStart") ?? "",
    breakEnd: formData.get("breakEnd") ?? "",
    slotDurationMinutes: formData.get("slotDurationMinutes"),
    active: formData.get("active"),
  });
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid schedule." };
  }
  const data = parsed.data;

  const windowError = validateWindow(data.startTime, data.endTime, data.breakStart, data.breakEnd);
  if (windowError) return { success: false, error: windowError };

  const doctor = await prisma.adminUser.findFirst({
    where: { id: data.doctorId, role: "DOCTOR", active: true },
    select: { id: true, name: true },
  });
  if (!doctor) return { success: false, error: "Doctor not found." };

  const active = data.active === "on" || data.active === "true";
  const warning = active
    ? await checkExistingConflicts(doctor.id, data.weekday, data.startTime, data.endTime)
    : null;

  try {
    await prisma.doctorSchedule.upsert({
      where: { doctorId_weekday: { doctorId: doctor.id, weekday: data.weekday } },
      create: {
        doctorId: doctor.id,
        weekday: data.weekday,
        startTime: data.startTime,
        endTime: data.endTime,
        breakStart: data.breakStart || null,
        breakEnd: data.breakEnd || null,
        slotDurationMinutes: data.slotDurationMinutes,
        active,
      },
      update: {
        startTime: data.startTime,
        endTime: data.endTime,
        breakStart: data.breakStart || null,
        breakEnd: data.breakEnd || null,
        slotDurationMinutes: data.slotDurationMinutes,
        active,
      },
    });
    await prisma.auditLog.create({
      data: {
        adminUserId: admin.id,
        adminName: admin.name,
        entityType: "DOCTOR_SCHEDULE",
        entityId: doctor.id,
        action: "UPSERT",
        summary: `${doctor.name} schedule saved for weekday ${data.weekday} (${data.startTime}-${data.endTime}, slot ${data.slotDurationMinutes}m, active=${active})`,
      },
    });
    revalidatePath("/admin/doctors");
    revalidatePath("/admin/doctors/" + doctor.id);
    revalidatePath("/doctor", "layout");
    return warning ? { success: true, warning } : { success: true };
  } catch (error) {
    console.error("schedule save failed:", error);
    return { success: false, error: "Could not save the schedule." };
  }
}

/** Delete a weekday schedule row. */
export async function deleteDoctorDayScheduleAction(
  formData: FormData
): Promise<ScheduleResult> {
  const admin = await requireScheduleAdmin();
  if (!admin) return { success: false, error: "Not authorized." };

  const doctorId = String(formData.get("doctorId") ?? "");
  const weekday = Number(formData.get("weekday"));
  if (!doctorId || !Number.isInteger(weekday) || weekday < 0 || weekday > 6) {
    return { success: false, error: "Invalid request." };
  }

  try {
    await prisma.doctorSchedule.deleteMany({ where: { doctorId, weekday } });
    await prisma.auditLog.create({
      data: {
        adminUserId: admin.id,
        adminName: admin.name,
        entityType: "DOCTOR_SCHEDULE",
        entityId: doctorId,
        action: "DELETE",
        summary: `Schedule removed for weekday ${weekday}`,
      },
    });
    revalidatePath("/admin/doctors/" + doctorId);
    return { success: true };
  } catch (error) {
    console.error("schedule delete failed:", error);
    return { success: false, error: "Could not delete the schedule." };
  }
}

const timeOffSchema = z.object({
  doctorId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date"),
  reason: z.string().trim().max(200).optional(),
});

/** Add a full-day absence (holiday / leave). */
export async function addDoctorTimeOffAction(formData: FormData): Promise<ScheduleResult> {
  const admin = await requireScheduleAdmin();
  if (!admin) return { success: false, error: "Not authorized." };

  const parsed = timeOffSchema.safeParse({
    doctorId: formData.get("doctorId"),
    date: formData.get("date"),
    reason: formData.get("reason") || undefined,
  });
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid date." };
  }

  const doctor = await prisma.adminUser.findFirst({
    where: { id: parsed.data.doctorId, role: "DOCTOR" },
    select: { id: true, name: true },
  });
  if (!doctor) return { success: false, error: "Doctor not found." };

  // Existing appointments on that day are reported, not deleted.
  const booked = await prisma.appointment.count({
    where: {
      doctorId: doctor.id,
      preferredDate: parsed.data.date,
      status: { in: ["REQUESTED", "CONFIRMED", "RESCHEDULE_REQUESTED"] },
    },
  });

  try {
    await prisma.doctorTimeOff.upsert({
      where: { doctorId_date: { doctorId: doctor.id, date: parsed.data.date } },
      create: { doctorId: doctor.id, date: parsed.data.date, reason: parsed.data.reason || null },
      update: { reason: parsed.data.reason || null },
    });
    await prisma.auditLog.create({
      data: {
        adminUserId: admin.id,
        adminName: admin.name,
        entityType: "DOCTOR_TIME_OFF",
        entityId: doctor.id,
        action: "UPSERT",
        summary: `${doctor.name} marked unavailable on ${parsed.data.date}${parsed.data.reason ? ` (${parsed.data.reason})` : ""}`,
      },
    });
    revalidatePath("/admin/doctors/" + doctor.id);
    return booked > 0
      ? {
          success: true,
          warning: `${booked} active appointment(s) already exist on that date — they stay confirmed; reschedule them individually if needed.`,
        }
      : { success: true };
  } catch (error) {
    console.error("time-off save failed:", error);
    return { success: false, error: "Could not save the absence." };
  }
}

/** Remove a full-day absence. */
export async function removeDoctorTimeOffAction(formData: FormData): Promise<ScheduleResult> {
  const admin = await requireScheduleAdmin();
  if (!admin) return { success: false, error: "Not authorized." };

  const doctorId = String(formData.get("doctorId") ?? "");
  const date = String(formData.get("date") ?? "");
  if (!doctorId || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { success: false, error: "Invalid request." };
  }

  try {
    await prisma.doctorTimeOff.deleteMany({ where: { doctorId, date } });
    await prisma.auditLog.create({
      data: {
        adminUserId: admin.id,
        adminName: admin.name,
        entityType: "DOCTOR_TIME_OFF",
        entityId: doctorId,
        action: "DELETE",
        summary: `Absence removed for ${date}`,
      },
    });
    revalidatePath("/admin/doctors/" + doctorId);
    return { success: true };
  } catch (error) {
    console.error("time-off delete failed:", error);
    return { success: false, error: "Could not remove the absence." };
  }
}

/** Super Admin-only: toggle whether a doctor's booking panel is enabled. */
export async function setDoctorBookingEnabledAction(
  formData: FormData
): Promise<ScheduleResult> {
  const admin = await requireScheduleAdmin();
  if (!admin || !isSuperAdmin(admin.role)) {
    return { success: false, error: "Super Admin only." };
  }
  const doctorId = String(formData.get("doctorId") ?? "");
  const enabled = formData.get("enabled") === "on";
  if (!doctorId) return { success: false, error: "Invalid request." };

  try {
    await prisma.doctorProfile.updateMany({
      where: { userId: doctorId },
      data: { accessEnabled: enabled },
    });
    await prisma.auditLog.create({
      data: {
        adminUserId: admin.id,
        adminName: admin.name,
        entityType: "DOCTOR",
        entityId: doctorId,
        action: "UPDATE",
        summary: `Doctor booking panel ${enabled ? "enabled" : "disabled"}`,
      },
    });
    revalidatePath("/admin/doctors/" + doctorId);
    revalidatePath("/appointments/book");
    return { success: true };
  } catch (error) {
    console.error("booking toggle failed:", error);
    return { success: false, error: "Could not update the setting." };
  }
}
