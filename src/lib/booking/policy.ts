/**
 * Booking policies: public references, appointment ownership, and the
 * cancellation / rescheduling rules. Pure functions — no I/O — so the whole
 * matrix is unit-testable.
 */
import type { CustomerSession } from "@/lib/shop/customers";import type { BookingConfig } from "./config";
import { istToUtc } from "./time";

/* ----------------------------------------------------------- Reference IDs */

// Crockford base32 minus I/L/O/U — unambiguous when read over the phone.
const REF_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** A new public reference, e.g. "APT-7K3M2Q9X". `random` is injectable. */
export function generateReference(random: () => number = Math.random): string {
  let out = "";
  for (let i = 0; i < 8; i += 1) {
    out += REF_ALPHABET[Math.floor(random() * REF_ALPHABET.length) % REF_ALPHABET.length];
  }
  return `APT-${out}`;
}

export function isValidReference(value: string): boolean {
  return /^APT-[0-9ABCDEFGHJKMNPQRSTVWXYZ]{8}$/.test(value);
}

/* -------------------------------------------------------------- Ownership */

export interface OwnableAppointment {
  email: string;
  patient: { customerId: string | null } | null;
}

/**
 * True when the signed-in customer may see or manage this appointment:
 *  - the appointment's PatientProfile is linked to their account, OR
 *  - their email is VERIFIED and matches the booking email.
 *
 * Unverified email matches never grant access (guest bookings must not be
 * attachable to an unverified account — see spec §6).
 */
export function appointmentOwnedBy(
  appointment: OwnableAppointment,
  customer: Pick<CustomerSession, "id" | "email" | "emailVerified"> | null
): boolean {
  if (!customer) return false;
  if (appointment.patient?.customerId && appointment.patient.customerId === customer.id) {
    return true;
  }
  return (
    customer.emailVerified &&
    appointment.email.trim().toLowerCase() === customer.email.trim().toLowerCase()
  );
}

/* ------------------------------------------------- Cancellation / reschedule */

/** Statuses a patient may act on from their dashboard. */
export const PATIENT_MANAGEABLE_STATUSES = [
  "REQUESTED",
  "CONFIRMED",
  "RESCHEDULE_REQUESTED",
] as const;

export interface CancellableAppointment {
  status: string;
  startAt: Date | null;
  preferredDate: string;
  preferredTime: string;
}

export type RuleDenial =
  | "not_manageable"
  | "too_late"
  | "no_start_time";

export interface RuleResult {
  allowed: boolean;
  reason?: RuleDenial;
}

/**
 * Patient cancellation rule: allowed only while the appointment is still
 * open AND at least `cancelWindowHours` before the start. Appointments
 * without a structured start (legacy/staff free-text) fall back to the
 * legacy date/time strings; if those cannot be parsed the patient is asked
 * to contact support instead of being silently denied.
 */
export function canPatientCancel(
  appointment: CancellableAppointment,
  now: Date,
  config: BookingConfig
): RuleResult {
  if (!(PATIENT_MANAGEABLE_STATUSES as readonly string[]).includes(appointment.status)) {
    return { allowed: false, reason: "not_manageable" };
  }

  const startAt =
    appointment.startAt ?? istToUtc(appointment.preferredDate, appointment.preferredTime);
  if (!startAt) return { allowed: false, reason: "no_start_time" };

  const deadline = startAt.getTime() - config.cancelWindowHours * 3600_000;
  if (now.getTime() >= deadline) return { allowed: false, reason: "too_late" };
  return { allowed: true };
}

/**
 * Reschedule requests follow the same open-status rule but keep the normal
 * cancellation window — a patient asking to move an appointment is not
 * cancelling it, so the deadline is the start time itself (you cannot
 * request a move for a slot that already began).
 */
export function canPatientReschedule(
  appointment: CancellableAppointment,
  now: Date
): RuleResult {
  if (!(PATIENT_MANAGEABLE_STATUSES as readonly string[]).includes(appointment.status)) {
    return { allowed: false, reason: "not_manageable" };
  }
  const startAt =
    appointment.startAt ?? istToUtc(appointment.preferredDate, appointment.preferredTime);
  if (!startAt) return { allowed: false, reason: "no_start_time" };
  if (now.getTime() >= startAt.getTime()) return { allowed: false, reason: "too_late" };
  return { allowed: true };
}

/** Human message for a rule denial (shown verbatim to the patient). */
export function ruleDenialMessage(reason: RuleDenial | undefined): string {
  switch (reason) {
    case "too_late":
      return "This appointment is too close to its start time to change. Please contact support.";
    case "no_start_time":
      return "This appointment's timing is managed by our team. Please contact support to change it.";
    default:
      return "This appointment can no longer be changed.";
  }
}
