/**
 * Booking creation.
 *
 * The critical path: two patients must never successfully book the same
 * doctor's overlapping slot. Defence in depth:
 *
 *  1. A PostgreSQL advisory transaction lock keyed on the slot — concurrent
 *     requests for the same slot serialise here instead of racing.
 *  2. Availability is re-computed INSIDE the lock, immediately before the
 *     insert. If another request took the slot, we return `slot_taken`.
 *  3. The `Appointment_no_overlap` EXCLUDE constraint (migration
 *     20261214000000) is the final database-level guarantee — even a code
 *     path we forgot cannot insert an overlap.
 *  4. An optional client `idempotencyKey` (unique column) makes a retried
 *     submission return the original appointment instead of creating a
 *     duplicate.
 *
 * Status policy: bookings created by patients start as REQUESTED and await
 * staff confirmation — matching the existing lifecycle (never auto-confirmed).
 * Staff-created bookings from the admin panel keep their existing flow.
 */
import { prisma } from "@/lib/db";
import type { Prisma } from "@prisma/client";
import { getBookingConfig, type BookingConfig } from "./config";
import {
  computeDaySlots,
  loadDoctorDayContext,
} from "./availability";
import { dateKeyWeekday, dateKeyOf, istToUtc, isValidDateKey, isValidTimeKey } from "./time";
import { generateReference } from "./policy";

/* ------------------------------------------------------------- Input types */

export interface CreateBookingInput {
  /** Asia/Kolkata calendar date, "YYYY-MM-DD". */
  dateKey: string;
  /** Asia/Kolkata wall-clock start, "HH:mm". */
  time: string;
  serviceId?: string | null;
  serviceName?: string | null;
  doctorId: string;
  appointmentType?: string;
  name: string;
  email: string;
  phone: string;
  reason?: string | null;
  notes?: string | null;
  /** Signed-in customer id — recorded for audit only; ownership is granted
   *  through PatientProfile.customerId (set by ensurePatientProfile) or a
   *  verified email match, never by trusting this field. */
  customerId?: string | null;
  idempotencyKey?: string | null;
}

export interface CreateBookingSuccess {
  ok: true;
  appointment: {
    id: string;
    reference: string;
    status: string;
    startAt: Date;
    endAt: Date;
    durationMinutes: number;
    serviceName: string;
    doctorName: string;
  };
}

export type CreateBookingFailure = {
  ok: false;
  code:
    | "booking_disabled"
    | "invalid_slot"
    | "slot_taken"
    | "outside_window"
    | "past"
    | "no_schedule"
    | "time_off"
    | "unknown_doctor";
  message: string;
};

export type CreateBookingResult = CreateBookingSuccess | CreateBookingFailure;

/* ------------------------------------------------------------------ Helpers */

/**
 * Deterministic lock key for a doctor + slot. Plain-number FNV-style hash
 * kept inside the safe-integer range (2^53-1) so it survives Prisma's raw
 * parameter serialisation. A hash collision only makes two unrelated
 * bookings serialise briefly — never a correctness issue.
 */
function slotLockKey(doctorId: string, dateKey: string, time: string): number {
  const material = `${doctorId}|${dateKey}|${time}`;
  let hash = 2166136261;
  for (let i = 0; i < material.length; i += 1) {
    hash ^= material.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash % 9007199254740991; // Number.MAX_SAFE_INTEGER
}

const FAILURE_MESSAGES: Record<CreateBookingFailure["code"], string> = {
  booking_disabled: "Online booking is currently unavailable. Please contact us to book.",
  invalid_slot: "That time slot is not valid. Please pick another slot.",
  slot_taken: "That slot was just booked by someone else. Please choose another time.",
  outside_window: "That date is outside the booking window. Please pick another date.",
  past: "That date is in the past. Please pick a future date.",
  no_schedule: "The doctor is not accepting bookings for that day.",
  time_off: "The doctor is unavailable on that date. Please pick another date.",
  unknown_doctor: "That doctor is not available for booking.",
};

function fail(code: CreateBookingFailure["code"]): CreateBookingFailure {
  return { ok: false, code, message: FAILURE_MESSAGES[code] };
}

/* ------------------------------------------------------------- Main routine */

export async function createBooking(
  input: CreateBookingInput
): Promise<CreateBookingResult> {
  const { dateKey, time, doctorId } = input;

  if (!isValidDateKey(dateKey) || !isValidTimeKey(time)) {
    return fail("invalid_slot");
  }

  const config = await getBookingConfig();
  if (!config.enabled) return fail("booking_disabled");

  // --- Idempotency: a retried submission returns the original booking. ------
  if (input.idempotencyKey) {
    const existing = await prisma.appointment.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
      include: { doctor: { select: { name: true } } },
    });
    if (existing) {
      return successFrom(existing);
    }
  }

  // --- Doctor existence (public booking only exposes active doctors). -------
  const doctor = await prisma.adminUser.findFirst({
    where: { id: doctorId, role: "DOCTOR", active: true },
    select: { id: true, name: true },
  });
  if (!doctor) return fail("unknown_doctor");

  const duration = await resolveDuration(config, doctorId, dateKey);
  if (duration === null) return fail("no_schedule");

  const startAt = istToUtc(dateKey, time);
  if (!startAt) return fail("invalid_slot");
  const endAt = new Date(startAt.getTime() + duration * 60_000);

  // Window + notice checks against "now" before taking the lock.
  const now = new Date();
  const todayKey = dateKeyOf(now);
  if (dateKey < todayKey) return fail("past");
  const maxKey = addDays(todayKey, config.advanceDays);
  if (maxKey && dateKey > maxKey) return fail("outside_window");
  if (startAt.getTime() <= now.getTime() + config.minNoticeHours * 3600_000) {
    return fail("invalid_slot");
  }

  // --- The serialised, re-checked insert. ----------------------------------
  try {
    const outcome = await prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${slotLockKey(
          doctorId,
          dateKey,
          time
        )})`;

        // Re-check availability under the lock — another request may have
        // taken this slot while we were waiting.
        const weekday = dateKeyWeekday(dateKey);
        if (weekday === null) return fail("invalid_slot");
        const context = await loadDoctorDayContext(doctorId, dateKey, tx);
        const day = computeDaySlots({
          dateKey,
          now,
          windows: context.windows,
          busy: context.busy,
          config,
          timeOff: context.timeOff,
        });
        const slot = day.slots.find((s) => s.time === time);
        if (!slot) {
          // The slot doesn't exist for this doctor/day at all.
          if (day.closedReason === "time_off") return fail("time_off");
          if (day.closedReason === "no_schedule") return fail("no_schedule");
          if (day.closedReason === "outside_window") return fail("outside_window");
          if (day.closedReason === "past") return fail("past");
          if (day.closedReason === "booking_disabled") return fail("booking_disabled");
          return fail("invalid_slot");
        }
        if (!slot.available) {
          if (slot.reason === "booked") return fail("slot_taken");
          return fail("invalid_slot");
        }

        // Patient identity: reuse ensurePatientProfile (never a fake customer).
        const { ensurePatientProfile } = await import("@/lib/doctor/patients");
        const patient = await ensurePatientProfile({
          name: input.name,
          email: input.email,
          phone: input.phone,
        });

        const reference = generateReference();
        const appointment = await tx.appointment.create({
          data: {
            reference,
            name: input.name.trim(),
            email: input.email.trim().toLowerCase(),
            phone: input.phone.trim(),
            service: input.serviceName?.trim() || null,
            preferredDate: dateKey,
            preferredTime: time,
            status: "REQUESTED",
            startAt,
            endAt,
            durationMinutes: duration,
            appointmentType: input.appointmentType || "IN_PERSON",
            internalNotes: input.reason?.trim()
              ? `Reason: ${input.reason.trim()}`
              : null,
            rescheduleRequest: input.notes?.trim() || null,
            idempotencyKey: input.idempotencyKey || null,
            source: "BOOKING_WIDGET",
            doctorId,
            patientId: patient?.id ?? null,
          },
          include: { doctor: { select: { name: true } } },
        });

        // Audit trail for the booking event.
        await tx.auditLog.create({
          data: {
            action: "APPOINTMENT_BOOKED",
            entityType: "Appointment",
            entityId: appointment.id,
            summary: `Patient booked ${reference} with ${doctor.name} on ${dateKey} ${time} (source: BOOKING_WIDGET)`,
          },
        });

        return successFrom(appointment);
      },
      { timeout: 20_000, maxWait: 10_000 }
    );

    // Confirmation email AFTER the commit — a failure here never affects the
    // booking itself, and the Notification ledger records the true outcome
    // (SKIPPED_NO_PROVIDER when SMTP is not configured).
    if (outcome.ok) {
      await sendBookingEmailQuietly({
        to: input.email,
        name: input.name,
        kind: "CONFIRMATION",
        details: {
          reference: outcome.appointment.reference,
          service: outcome.appointment.serviceName,
          doctor: outcome.appointment.doctorName,
          when: formatIstDisplay(dateKey, time),
        },
      });
    }
    return outcome;
  } catch (error) {
    // The exclusion constraint (or the unique idempotency key) fired.
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("Appointment_no_overlap") || message.includes("Appointment_no_overlap_idx")) {
      return fail("slot_taken");
    }
    if (message.includes("idempotencyKey")) {
      const existing = input.idempotencyKey
        ? await prisma.appointment.findUnique({
            where: { idempotencyKey: input.idempotencyKey },
            include: { doctor: { select: { name: true } } },
          })
        : null;
      if (existing) return successFrom(existing);
    }
    console.error("booking creation failed:", message);
    return {
      ok: false,
      code: "invalid_slot",
      message: "We could not complete the booking. Please try again.",
    };
  }
}

/* ----------------------------------------------------------------- Internal */

/** "Monday, 15 December 2026 · 10:00 AM IST" for patient-facing messages. */
function formatIstDisplay(dateKey: string, time: string): string {
  const ist = istToUtc(dateKey, time);
  if (!ist) return `${dateKey} ${time} IST`;
  return `${ist.toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  })} · ${ist.toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  })} IST`;
}

/**
 * Best-effort transactional email. Errors are swallowed on purpose: the
 * booking is already committed and sendEmail records its own honest status.
 */
export async function sendBookingEmailQuietly(input: {
  to: string;
  name: string;
  kind: "CONFIRMATION" | "STATUS";
  status?: string;
  reason?: string | null;
  details: {
    reference: string;
    service: string;
    doctor: string;
    when: string;
  };
}): Promise<void> {
  try {
    const { sendEmail } = await import("@/lib/email");
    const { bookingConfirmationEmail, bookingStatusEmail } = await import(
      "@/lib/email-templates"
    );
    const content =
      input.kind === "CONFIRMATION"
        ? bookingConfirmationEmail(input.name, input.details)
        : bookingStatusEmail(input.name, input.status ?? "UPDATED", input.details, input.reason);
    await sendEmail({
      to: input.to,
      subject: content.subject,
      html: content.html,
      text: content.text,
      event: input.kind === "CONFIRMATION" ? "APPOINTMENT_BOOKED" : "APPOINTMENT_STATUS",
    });
  } catch (error) {
    console.error("booking email skipped:", error instanceof Error ? error.message : "unknown");
  }
}

type AppointmentRow = {
  id: string;
  reference: string | null;
  status: string;
  startAt: Date | null;
  endAt: Date | null;
  durationMinutes: number | null;
  service: string | null;
  doctor?: { name: string } | null;
};

function successFrom(row: AppointmentRow): CreateBookingSuccess {
  return {
    ok: true,
    appointment: {
      id: row.id,
      reference: row.reference || "APT-PENDING",
      status: row.status,
      startAt: row.startAt ?? new Date(0),
      endAt: row.endAt ?? new Date(0),
      durationMinutes: row.durationMinutes ?? 30,
      serviceName: row.service || "Consultation",
      doctorName: row.doctor?.name || "Suzzmed clinician",
    },
  };
}

/**
 * Appointment duration for a slot: the Service's configured duration when a
 * service is selected, otherwise the doctor's schedule slot length. Returns
 * null when the doctor has no active schedule for that weekday.
 */
async function resolveDuration(
  config: BookingConfig,
  doctorId: string,
  dateKey: string,
  client: Prisma.TransactionClient | typeof prisma = prisma
): Promise<number | null> {
  void config;
  const weekday = dateKeyWeekday(dateKey);
  if (weekday === null) return null;
  const row = await client.doctorSchedule.findFirst({
    where: { doctorId, weekday, active: true },
    select: { slotDurationMinutes: true },
  });
  if (!row) return null;
  return Math.max(5, Math.round(row.slotDurationMinutes) || 30);
}

function addDays(dateKey: string, days: number): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return null;
  const next = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days)
  );
  const y = next.getUTCFullYear();
  const m = String(next.getUTCMonth() + 1).padStart(2, "0");
  const d = String(next.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
