/**
 * Patient-side appointment management: cancellation and reschedule requests.
 *
 * Every mutation runs server-side, re-checks ownership, applies the
 * configured rules, preserves history (no silent deletes), and writes an
 * audit entry. Slots are released on cancellation because the availability
 * engine only considers BLOCKING_STATUSES.
 */
import { prisma } from "@/lib/db";
import type { CustomerSession } from "@/lib/shop/customers";
import { getBookingConfig, type BookingConfig } from "./config";
import {
  appointmentOwnedBy,
  canPatientCancel,
  canPatientReschedule,
  ruleDenialMessage,
  type CancellableAppointment,
} from "./policy";

export interface ManageableAppointment extends CancellableAppointment {
  id: string;
  reference: string | null;
  email: string;
  service: string | null;
  doctorName: string | null;
  patient: { customerId: string | null } | null;
  internalNotes?: string | null;
}

async function loadOwnAppointment(
  appointmentId: string,
  customer: CustomerSession | null
): Promise<ManageableAppointment | null> {
  if (!customer) return null;
  const row = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    select: {
      id: true,
      reference: true,
      status: true,
      startAt: true,
      preferredDate: true,
      preferredTime: true,
      email: true,
      service: true,
      internalNotes: true,
      doctor: { select: { name: true } },
      patient: { select: { customerId: true } },
    },
  });
  if (!row) return null;
  if (!appointmentOwnedBy(row, customer)) return null;
  return { ...row, doctorName: row.doctor?.name ?? null };
}

export interface ActionResult {
  ok: boolean;
  error?: string;
}

/** Cancel an appointment the patient owns, subject to the cancel window. */
export async function cancelOwnAppointment(
  appointmentId: string,
  customer: CustomerSession | null
): Promise<ActionResult> {
  if (!customer) return { ok: false, error: "Please sign in first." };

  const config = await getBookingConfig();
  const appointment = await loadOwnAppointment(appointmentId, customer);
  if (!appointment) return { ok: false, error: "Appointment not found." };

  const verdict = canPatientCancel(appointment, new Date(), config);
  if (!verdict.allowed) return { ok: false, error: ruleDenialMessage(verdict.reason) };

  try {
    await prisma.appointment.update({
      where: { id: appointment.id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        statusReason: "Cancelled by patient",
        // Preserve the previous state in history rather than overwriting it.
        internalNotes: appendNote(
          appointment,
          `Cancelled by patient ${customer.email} on ${new Date().toISOString()}`
        ),
      },
    });
    await prisma.auditLog.create({
      data: {
        action: "APPOINTMENT_CANCELLED",
        entityType: "Appointment",
        entityId: appointment.id,
        summary: `Patient ${customer.email} cancelled appointment`,
      },
    });
    // Honest notification: sendEmail logs SKIPPED_NO_PROVIDER when SMTP is
    // unconfigured — the cancel itself never depends on email delivery.
    const { sendBookingEmailQuietly } = await import("@/lib/booking/create");
    await sendBookingEmailQuietly({
      to: appointment.email,
      name: customer.name,
      kind: "STATUS",
      status: "CANCELLED",
      details: {
        reference: appointment.reference ?? appointment.id,
        service: appointment.service || "General Consultation",
        doctor: appointment.doctorName || "Suzzmed clinician",
        when: `${appointment.preferredDate} ${appointment.preferredTime} IST`,
      },
    });
    return { ok: true };
  } catch (error) {
    console.error("appointment cancel failed:", error);
    return { ok: false, error: "Could not cancel. Please try again." };
  }
}

export interface RescheduleRequestInput {
  dateKey: string;
  time: string;
  note?: string;
}

/**
 * Store a patient's reschedule preference on the appointment and move it to
 * RESCHEDULE_REQUESTED. The actual slot change stays with staff (matching the
 * existing lifecycle: RESCHEDULE_REQUESTED → CONFIRMED by admin/doctor), so a
 * patient request can never silently move a confirmed appointment or create a
 * conflict.
 */
export async function requestReschedule(
  appointmentId: string,
  customer: CustomerSession | null,
  input: RescheduleRequestInput
): Promise<ActionResult> {
  if (!customer) return { ok: false, error: "Please sign in first." };

  const appointment = await loadOwnAppointment(appointmentId, customer);
  if (!appointment) return { ok: false, error: "Appointment not found." };

  const verdict = canPatientReschedule(appointment, new Date());
  if (!verdict.allowed) return { ok: false, error: ruleDenialMessage(verdict.reason) };

  const requested = `${input.dateKey} ${input.time}${input.note ? ` — ${input.note}` : ""}`;

  try {
    await prisma.appointment.update({
      where: { id: appointment.id },
      data: {
        status: "RESCHEDULE_REQUESTED",
        rescheduleRequest: requested,
        internalNotes: appendNote(
          appointment,
          `Reschedule requested by ${customer.email}: ${requested}`
        ),
      },
    });
    await prisma.auditLog.create({
      data: {
        action: "APPOINTMENT_RESCHEDULE_REQUESTED",
        entityType: "Appointment",
        entityId: appointment.id,
        summary: `Patient ${customer.email} requested reschedule to ${input.dateKey} ${input.time}`,
      },
    });
    return { ok: true };
  } catch (error) {
    console.error("reschedule request failed:", error);
    return { ok: false, error: "Could not send the request. Please try again." };
  }
}

function appendNote(
  appointment: { internalNotes?: string | null },
  line: string
): string {
  const existing = appointment.internalNotes?.trim();
  return existing ? `${existing}\n${line}` : line;
}

export type { BookingConfig };
