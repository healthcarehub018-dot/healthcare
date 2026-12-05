/**
 * Doctor Panel data access.
 *
 * Every query starts from the signed-in doctor's scope. A DOCTOR only ever
 * sees appointments/patients assigned to them; SUPER_ADMIN sees everything.
 * Page-level checks are backed by these scoped queries so a forged id cannot
 * return another doctor's record.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import type { DoctorSession } from "./auth";
import {
  APPOINTMENT_STATUSES,
  canAccessAppointment,
  canAccessPatient,
  isTerminalAppointmentStatus,
} from "./access";
import { addDaysKey, parseDateKey, startOfWeekKey, todayKey, weekKeys } from "./dates";

export const APPOINTMENT_PAGE_SIZE = 20;
export const PATIENT_PAGE_SIZE = 20;

export function appointmentScope(
  doctor: DoctorSession
): Prisma.AppointmentWhereInput {
  return doctor.isSuperAdmin ? {} : { doctorId: doctor.id };
}

export interface AppointmentFilters {
  q?: string;
  status?: string;
  date?: string;
  doctorId?: string;
  page?: number;
}

export async function getAppointments(
  doctor: DoctorSession,
  filters: AppointmentFilters
) {
  const page = Math.max(1, filters.page ?? 1);
  const where: Prisma.AppointmentWhereInput = { ...appointmentScope(doctor) };

  if (filters.status && (APPOINTMENT_STATUSES as readonly string[]).includes(filters.status)) {
    where.status = filters.status;
  }
  if (filters.date) {
    const key = parseDateKey(filters.date);
    if (key) where.preferredDate = { startsWith: key };
  }
  if (doctor.isSuperAdmin && filters.doctorId) {
    where.doctorId = filters.doctorId;
  }
  if (filters.q) {
    const q = filters.q.trim();
    if (q) {
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
        { phone: { contains: q } },
        { service: { contains: q, mode: "insensitive" } },
      ];
    }
  }

  const [total, appointments] = await prisma.$transaction([
    prisma.appointment.count({ where }),
    prisma.appointment.findMany({
      where,
      orderBy: [{ preferredDate: "desc" }, { preferredTime: "desc" }],
      skip: (page - 1) * APPOINTMENT_PAGE_SIZE,
      take: APPOINTMENT_PAGE_SIZE,
      include: {
        doctor: { select: { id: true, name: true } },
        patient: { select: { id: true } },
      },
    }),
  ]);

  return {
    appointments,
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / APPOINTMENT_PAGE_SIZE)),
  };
}

export async function getAppointmentById(doctor: DoctorSession, id: string) {
  const appointment = await prisma.appointment.findFirst({
    where: { id, ...appointmentScope(doctor) },
    include: {
      doctor: { select: { id: true, name: true, email: true } },
      patient: { select: { id: true, name: true, email: true, phone: true } },
      notes: {
        where: doctor.isSuperAdmin ? {} : { doctorId: doctor.id },
        orderBy: { createdAt: "desc" },
        take: 20,
        include: { doctor: { select: { name: true } } },
      },
    },
  });

  if (!appointment) return null;
  if (!canAccessAppointment(doctor, appointment)) return null;
  return appointment;
}

export async function getDoctorListForFilter() {
  return prisma.adminUser.findMany({
    where: { role: "DOCTOR", active: true, doctorProfile: { accessEnabled: true } },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}

/* ------------------------------------------------------------------ Patients */

export async function getPatients(
  doctor: DoctorSession,
  filters: { q?: string; page?: number }
) {
  const page = Math.max(1, filters.page ?? 1);
  const and: Prisma.PatientProfileWhereInput[] = [];

  if (!doctor.isSuperAdmin) {
    and.push({ appointments: { some: { doctorId: doctor.id } } });
  }
  if (filters.q) {
    const q = filters.q.trim();
    if (q) {
      and.push({
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { email: { contains: q, mode: "insensitive" } },
          { phone: { contains: q } },
        ],
      });
    }
  }

  const where: Prisma.PatientProfileWhereInput = and.length ? { AND: and } : {};

  const [total, patients] = await prisma.$transaction([
    prisma.patientProfile.count({ where }),
    prisma.patientProfile.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip: (page - 1) * PATIENT_PAGE_SIZE,
      take: PATIENT_PAGE_SIZE,
      include: {
        appointments: {
          where: doctor.isSuperAdmin ? {} : { doctorId: doctor.id },
          orderBy: { preferredDate: "desc" },
          take: 50,
          select: {
            id: true,
            preferredDate: true,
            preferredTime: true,
            status: true,
            service: true,
          },
        },
      },
    }),
  ]);

  return {
    patients,
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / PATIENT_PAGE_SIZE)),
  };
}

export async function getPatientById(doctor: DoctorSession, id: string) {
  const patient = await prisma.patientProfile.findFirst({
    where: {
      id,
      ...(doctor.isSuperAdmin
        ? {}
        : { appointments: { some: { doctorId: doctor.id } } }),
    },
    include: {
      appointments: {
        where: doctor.isSuperAdmin ? {} : { doctorId: doctor.id },
        orderBy: { preferredDate: "desc" },
        take: 100,
        include: { doctor: { select: { id: true, name: true } } },
      },
      notes: {
        where: doctor.isSuperAdmin ? {} : { doctorId: doctor.id },
        orderBy: { createdAt: "desc" },
        take: 100,
        include: { doctor: { select: { id: true, name: true } } },
      },
    },
  });

  if (!patient) return null;
  const doctorIds = patient.appointments.map((appointment) => appointment.doctorId);
  if (!canAccessPatient(doctor, doctorIds)) return null;
  return patient;
}

/* ----------------------------------------------------------------- Dashboard */

export async function getDoctorDashboard(doctor: DoctorSession) {
  const scope = appointmentScope(doctor);
  const today = todayKey();

  const patientWhere: Prisma.PatientProfileWhereInput = doctor.isSuperAdmin
    ? {}
    : { appointments: { some: { doctorId: doctor.id } } };

  const [todayCount, pendingCount, completedCount, upcomingCount, patientCount] =
    await Promise.all([
      prisma.appointment.count({
        where: { ...scope, preferredDate: { startsWith: today } },
      }),
      prisma.appointment.count({
        where: { ...scope, status: { in: ["REQUESTED", "RESCHEDULE_REQUESTED"] } },
      }),
      prisma.appointment.count({ where: { ...scope, status: "COMPLETED" } }),
      prisma.appointment.count({
        where: {
          ...scope,
          status: { notIn: ["COMPLETED", "CANCELLED"] },
          preferredDate: { gt: today },
        },
      }),
      prisma.patientProfile.count({ where: patientWhere }),
    ]);

  const [todayAppointments, upcomingAppointments] = await Promise.all([
    prisma.appointment.findMany({
      where: { ...scope, preferredDate: { startsWith: today } },
      orderBy: [{ preferredTime: "asc" }, { createdAt: "asc" }],
      take: 50,
      include: { patient: { select: { id: true } } },
    }),
    prisma.appointment.findMany({
      where: {
        ...scope,
        status: { notIn: ["COMPLETED", "CANCELLED"] },
        preferredDate: { gt: today },
      },
      orderBy: [{ preferredDate: "asc" }, { preferredTime: "asc" }],
      take: 6,
      include: { patient: { select: { id: true } } },
    }),
  ]);

  const activity = await getRecentAppointmentActivity(doctor, 8);

  return {
    counts: {
      today: todayCount,
      pending: pendingCount,
      completed: completedCount,
      upcoming: upcomingCount,
      patients: patientCount,
    },
    todayAppointments,
    upcomingAppointments,
    activity,
  };
}

export async function getRecentAppointmentActivity(
  doctor: DoctorSession,
  take = 8
) {
  if (doctor.isSuperAdmin) {
    return prisma.auditLog.findMany({
      where: { entityType: "APPOINTMENT" },
      orderBy: { createdAt: "desc" },
      take,
    });
  }

  const ids = await prisma.appointment.findMany({
    where: { doctorId: doctor.id },
    select: { id: true },
    orderBy: { updatedAt: "desc" },
    take: 200,
  });

  if (ids.length === 0) return [];

  return prisma.auditLog.findMany({
    where: {
      entityType: "APPOINTMENT",
      entityId: { in: ids.map((row) => row.id) },
    },
    orderBy: { createdAt: "desc" },
    take,
  });
}

/* ------------------------------------------------------------------ Schedule */

export async function getSchedule(
  doctor: DoctorSession,
  options: { date?: string; view?: "day" | "week" }
) {
  const view = options.view === "day" ? "day" : "week";
  const baseKey = parseDateKey(options.date) ?? todayKey();
  const startKey = view === "week" ? startOfWeekKey(baseKey) : baseKey;
  const keys = view === "week" ? weekKeys(startKey) : [startKey];

  const appointments = await prisma.appointment.findMany({
    where: {
      ...appointmentScope(doctor),
      OR: keys.map((key) => ({ preferredDate: { startsWith: key } })),
    },
    orderBy: [{ preferredDate: "asc" }, { preferredTime: "asc" }],
    take: 200,
    include: {
      doctor: { select: { id: true, name: true } },
      patient: { select: { id: true } },
    },
  });

  const grouped = new Map<string, typeof appointments>();
  for (const key of keys) grouped.set(key, []);
  for (const appointment of appointments) {
    const key = parseDateKey(appointment.preferredDate);
    if (key && grouped.has(key)) grouped.get(key)!.push(appointment);
  }

  return {
    view,
    baseKey,
    startKey,
    endKey: keys[keys.length - 1],
    keys,
    appointments,
    days: keys.map((key) => ({
      key,
      appointments: grouped.get(key) ?? [],
    })),
    isCurrentWeek: keys.includes(todayKey()),
  };
}

export function nextDayKey(key: string): string {
  return addDaysKey(key, 1);
}

export function isPastAppointment(appointment: {
  preferredDate: string;
  status: string;
}): boolean {
  if (isTerminalAppointmentStatus(appointment.status)) return false;
  const key = parseDateKey(appointment.preferredDate);
  return Boolean(key && key < todayKey());
}
