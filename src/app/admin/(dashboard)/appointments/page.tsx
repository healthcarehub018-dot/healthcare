import React from "react";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { Calendar, Clock, Search, Stethoscope } from "lucide-react";
import { APPOINTMENT_STATUSES, APPOINTMENT_STATUS_LABELS } from "@/lib/doctor/access";
import {
  adminUpdateAppointmentStatusFormAction,
  assignAppointmentDoctorFormAction,
} from "@/actions/appointments-admin";

export const revalidate = 0;

const PAGE_SIZE = 25;

function statusTone(status: string): string {
  switch (status) {
    case "CONFIRMED":
      return "bg-emerald-100 text-emerald-800";
    case "REQUESTED":
      return "bg-amber-100 text-amber-800";
    case "RESCHEDULE_REQUESTED":
      return "bg-blue-100 text-blue-800";
    case "CANCELLED":
      return "bg-red-100 text-red-700";
    case "COMPLETED":
      return "bg-[#E9F1E8] text-[#104D38]";
    default:
      return "bg-gray-100 text-gray-700";
  }
}

export default async function AdminAppointmentsPage({
  searchParams,
}: {
  searchParams?: { q?: string; status?: string; page?: string; date?: string; doctor?: string };
}) {
  const q = searchParams?.q?.trim() ?? "";
  const status = searchParams?.status ?? "";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(searchParams?.date ?? "") ? searchParams!.date! : "";
  const doctor = searchParams?.doctor?.trim() ?? "";
  const page = Math.max(1, Number(searchParams?.page) || 1);

  const where = {
    ...(status && (APPOINTMENT_STATUSES as readonly string[]).includes(status)
      ? { status }
      : {}),
    ...(date ? { preferredDate: date } : {}),
    ...(doctor ? { doctorId: doctor } : {}),
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" as const } },
            { email: { contains: q, mode: "insensitive" as const } },
            { phone: { contains: q } },
            { reference: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const [total, appointments, doctors] = await Promise.all([
    prisma.appointment.count({ where }),
    prisma.appointment.findMany({
      where,
      orderBy: [{ startAt: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { doctor: { select: { id: true, name: true } } },
    }),
    prisma.adminUser.findMany({
      where: {
        role: "DOCTOR",
        active: true,
        doctorProfile: { accessEnabled: true },
      },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const queryBase = new URLSearchParams();
  if (q) queryBase.set("q", q);
  if (status) queryBase.set("status", status);
  if (date) queryBase.set("date", date);
  if (doctor) queryBase.set("doctor", doctor);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-black/5">
        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-[#5C775F] block">
            SCHEDULING &amp; INTAKE
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#242824] tracking-tight">
            Consultation Requests
          </h1>
          <p className="text-xs sm:text-sm text-[#6A716B] mt-0.5">
            Assign appointments to doctors and manage their status. Doctors only
            see appointments assigned to them.
          </p>
        </div>
      </div>

      <form className="bg-white rounded-2xl border border-black/5 shadow-sm p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#6A716B] absolute left-3.5 top-3" />
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder="Search name, email, phone or reference (APT-…)"
            className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#104D38]"
          />
        </div>
        <select
          name="status"
          defaultValue={status}
          className="px-3 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-[#242824] focus:outline-none focus:ring-2 focus:ring-[#104D38]"
        >
          <option value="">All statuses</option>
          {APPOINTMENT_STATUSES.map((value) => (
            <option key={value} value={value}>
              {APPOINTMENT_STATUS_LABELS[value]}
            </option>
          ))}
        </select>
        <input
          type="date"
          name="date"
          defaultValue={date}
          title="Filter by date"
          className="px-3 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-[#242824] focus:outline-none focus:ring-2 focus:ring-[#104D38]"
        />
        <select
          name="doctor"
          defaultValue={doctor}
          className="px-3 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-[#242824] focus:outline-none focus:ring-2 focus:ring-[#104D38]"
        >
          <option value="">All doctors</option>
          {doctors.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="px-5 py-2.5 rounded-xl bg-[#104D38] text-white text-xs font-bold hover:bg-[#175840]"
        >
          Filter
        </button>
        <Link
          href="/admin/appointments/calendar"
          className="px-5 py-2.5 rounded-xl border border-black/10 text-xs font-bold text-[#242824] hover:bg-gray-50 text-center"
        >
          Calendar
        </Link>
      </form>

      <div className="bg-white rounded-2xl border border-black/5 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-black/5 flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#242824]">
            Appointments ({total})
          </h2>
          <span className="text-[11px] text-[#6A716B]">
            Page {page} of {pageCount}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8F9F6] text-[#6A716B] uppercase font-bold border-b border-black/5">
              <tr>
                <th className="py-3 px-4">Patient</th>
                <th className="py-3 px-4">Date &amp; time</th>
                <th className="py-3 px-4">Service</th>
                <th className="py-3 px-4">Doctor</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/5 text-[#242824]">
              {appointments.map((apt) => (
                <tr key={apt.id} className="hover:bg-gray-50/80 transition-colors align-top">
                  <td className="py-4 px-4 font-semibold">
                    <Link
                      href={`/admin/appointments/${apt.id}`}
                      className="text-[#104D38] hover:underline font-bold"
                    >
                      {apt.name}
                    </Link>
                    {apt.reference && (
                      <div className="text-[10px] font-mono text-[#6A716B]">{apt.reference}</div>
                    )}
                    <div className="text-[10px] text-[#6A716B]">
                      {apt.email} • {apt.phone}
                    </div>
                  </td>
                  <td className="py-4 px-4">
                    <div className="flex items-center gap-1.5 font-bold">
                      <Calendar className="w-3.5 h-3.5 text-[#104D38]" />
                      <span>{apt.preferredDate}</span>
                    </div>
                    <div className="flex items-center gap-1 text-[10px] text-[#6A716B]">
                      <Clock className="w-3 h-3" />
                      {apt.preferredTime}
                    </div>
                  </td>
                  <td className="py-4 px-4 text-[#6A716B]">
                    {apt.service || "General Consultation"}
                  </td>
                  <td className="py-4 px-4">
                    {apt.doctor ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-[#104D38]">
                        <Stethoscope className="w-3.5 h-3.5" />
                        {apt.doctor.name}
                      </span>
                    ) : (
                      <span className="text-amber-700 font-semibold">Unassigned</span>
                    )}
                  </td>
                  <td className="py-4 px-4">
                    <span
                      className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${statusTone(
                        apt.status
                      )}`}
                    >
                      {APPOINTMENT_STATUS_LABELS[
                        apt.status as keyof typeof APPOINTMENT_STATUS_LABELS
                      ] ?? apt.status}
                    </span>
                  </td>
                  <td className="py-4 px-4">
                    <div className="flex flex-col items-end gap-2">
                      <form
                        action={assignAppointmentDoctorFormAction}
                        className="flex items-center gap-1.5"
                      >
                        <input type="hidden" name="appointmentId" value={apt.id} />
                        <label className="sr-only" htmlFor={`doctor-${apt.id}`}>
                          Assign doctor
                        </label>
                        <select
                          id={`doctor-${apt.id}`}
                          name="doctorId"
                          defaultValue={apt.doctorId ?? "UNASSIGNED"}
                          className="px-2 py-1 rounded-lg border border-gray-200 text-[11px] font-semibold max-w-[160px]"
                        >
                          <option value="UNASSIGNED">Unassigned</option>
                          {doctors.map((doctor) => (
                            <option key={doctor.id} value={doctor.id}>
                              {doctor.name}
                            </option>
                          ))}
                        </select>
                        <button
                          type="submit"
                          className="px-2 py-1 rounded-lg bg-[#E9F1E8] text-[#104D38] font-bold text-[10px] hover:bg-[#d8e7d6]"
                        >
                          Assign
                        </button>
                      </form>

                      <form
                        action={adminUpdateAppointmentStatusFormAction}
                        className="flex items-center gap-1.5"
                      >
                        <input type="hidden" name="appointmentId" value={apt.id} />
                        <label className="sr-only" htmlFor={`status-${apt.id}`}>
                          Appointment status
                        </label>
                        <select
                          id={`status-${apt.id}`}
                          name="status"
                          defaultValue={apt.status}
                          className="px-2 py-1 rounded-lg border border-gray-200 text-[11px] font-semibold"
                        >
                          {APPOINTMENT_STATUSES.map((value) => (
                            <option key={value} value={value}>
                              {APPOINTMENT_STATUS_LABELS[value]}
                            </option>
                          ))}
                        </select>
                        <button
                          type="submit"
                          className="px-2 py-1 rounded-lg bg-[#104D38] text-white font-bold text-[10px] hover:bg-[#175840]"
                        >
                          Update
                        </button>
                      </form>
                    </div>
                  </td>
                </tr>
              ))}
              {appointments.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-gray-400">
                    No appointments match this view.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {pageCount > 1 && (
          <div className="flex items-center justify-between p-4 border-t border-black/5 text-xs">
            <Link
              aria-disabled={page <= 1}
              href={`/admin/appointments?${new URLSearchParams({
                ...Object.fromEntries(queryBase),
                page: String(Math.max(1, page - 1)),
              })}`}
              className={`px-3 py-1.5 rounded-lg border border-black/10 font-semibold ${
                page <= 1 ? "pointer-events-none opacity-40" : "hover:bg-gray-50"
              }`}
            >
              Previous
            </Link>
            <Link
              aria-disabled={page >= pageCount}
              href={`/admin/appointments?${new URLSearchParams({
                ...Object.fromEntries(queryBase),
                page: String(Math.min(pageCount, page + 1)),
              })}`}
              className={`px-3 py-1.5 rounded-lg border border-black/10 font-semibold ${
                page >= pageCount ? "pointer-events-none opacity-40" : "hover:bg-gray-50"
              }`}
            >
              Next
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
