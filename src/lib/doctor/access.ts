/**
 * Pure role and resource policy for the Doctor Panel.
 *
 * These helpers contain no database or Next.js imports so they can be unit
 * tested directly. Every server-side guard calls them, and the middleware
 * uses the same role constants.
 */

export const DOCTOR_ROLE = "DOCTOR";
export const SUPER_ADMIN_ROLE = "SUPER_ADMIN";

/** Roles that may open /doctor. A normal ADMIN never qualifies. */
export function canAccessDoctorPanel(role: string): boolean {
  return role === DOCTOR_ROLE || role === SUPER_ADMIN_ROLE;
}

/** Roles that may open /admin. Doctors are confined to /doctor. */
export function canAccessAdminPanel(role: string): boolean {
  return role !== DOCTOR_ROLE;
}

export function isSuperAdmin(role: string): boolean {
  return role === SUPER_ADMIN_ROLE;
}

export interface AppointmentActor {
  id: string;
  role: string;
}

/**
 * A doctor may only touch appointments assigned to them. SUPER_ADMIN may
 * touch every appointment. Anyone else is denied.
 */
export function canAccessAppointment(
  actor: AppointmentActor,
  appointment: { doctorId: string | null }
): boolean {
  if (!canAccessDoctorPanel(actor.role)) return false;
  if (isSuperAdmin(actor.role)) return true;
  return Boolean(appointment.doctorId) && appointment.doctorId === actor.id;
}

/**
 * A doctor may only view a patient linked to at least one of their own
 * appointments. SUPER_ADMIN may view any patient.
 */
export function canAccessPatient(
  actor: AppointmentActor,
  patientAppointmentDoctorIds: ReadonlyArray<string | null>
): boolean {
  if (!canAccessDoctorPanel(actor.role)) return false;
  if (isSuperAdmin(actor.role)) return true;
  return patientAppointmentDoctorIds.some((doctorId) => doctorId === actor.id);
}

/* ------------------------------------------------------------------ Status */

export const APPOINTMENT_STATUSES = [
  "REQUESTED",
  "CONFIRMED",
  "RESCHEDULE_REQUESTED",
  "REJECTED",
  "CANCELLED",
  "COMPLETED",
  "NO_SHOW",
] as const;

export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  REQUESTED: "Requested",
  CONFIRMED: "Confirmed",
  RESCHEDULE_REQUESTED: "Reschedule requested",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
  COMPLETED: "Completed",
  NO_SHOW: "No show",
};

const TRANSITIONS: Record<AppointmentStatus, ReadonlyArray<AppointmentStatus>> = {
  REQUESTED: ["CONFIRMED", "RESCHEDULE_REQUESTED", "REJECTED", "CANCELLED"],
  RESCHEDULE_REQUESTED: ["CONFIRMED", "REJECTED", "CANCELLED"],
  CONFIRMED: ["COMPLETED", "NO_SHOW", "RESCHEDULE_REQUESTED", "CANCELLED"],
  REJECTED: [],
  CANCELLED: [],
  COMPLETED: [],
  NO_SHOW: [],
};

/** Reuses the existing appointment lifecycle; never invents new statuses. */
export function canTransitionAppointmentStatus(
  from: string,
  to: string
): boolean {
  const allowed = TRANSITIONS[from as AppointmentStatus];
  return Boolean(allowed?.includes(to as AppointmentStatus));
}

export function isTerminalAppointmentStatus(status: string): boolean {
  return (
    status === "CANCELLED" ||
    status === "COMPLETED" ||
    status === "REJECTED" ||
    status === "NO_SHOW"
  );
}
