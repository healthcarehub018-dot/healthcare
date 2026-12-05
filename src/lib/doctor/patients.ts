/**
 * Patient identity linking.
 *
 * Appointments are the source of truth for patient contact details. When an
 * appointment is assigned to a doctor we create (or reuse) one PatientProfile
 * keyed by normalised email, and link it to the existing Customer record when
 * the email matches. This avoids a second customer/patient database.
 */
import { prisma } from "@/lib/db";

export interface AppointmentContact {
  name: string;
  email: string;
  phone?: string | null;
}

export function normalizePatientEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function ensurePatientProfile(contact: AppointmentContact) {
  const email = normalizePatientEmail(contact.email);
  const name = contact.name.trim() || "Patient";
  const phone = contact.phone?.trim() || null;

  const [existing, customer] = await Promise.all([
    prisma.patientProfile.findFirst({
      where: { email },
      orderBy: { createdAt: "asc" },
    }),
    prisma.customer.findUnique({
      where: { email },
      select: { id: true },
    }),
  ]);

  if (existing) {
    // Only fill gaps; never overwrite an existing clinical identity with
    // whatever happened to be typed into a later appointment request.
    const data: { phone?: string; customerId?: string } = {};
    if (!existing.phone && phone) data.phone = phone;
    if (!existing.customerId && customer) data.customerId = customer.id;
    if (Object.keys(data).length === 0) return existing;
    return prisma.patientProfile.update({
      where: { id: existing.id },
      data,
    });
  }

  return prisma.patientProfile.create({
    data: {
      name,
      email,
      phone,
      customerId: customer?.id ?? null,
    },
  });
}

/** Link an appointment to a patient profile, creating it when needed. */
export async function linkAppointmentPatient(appointment: {
  id: string;
  name: string;
  email: string;
  phone: string;
  patientId: string | null;
}): Promise<string> {
  if (appointment.patientId) return appointment.patientId;
  const patient = await ensurePatientProfile(appointment);
  await prisma.appointment.update({
    where: { id: appointment.id },
    data: { patientId: patient.id },
  });
  return patient.id;
}
