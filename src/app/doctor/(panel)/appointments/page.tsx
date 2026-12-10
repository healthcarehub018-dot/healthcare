import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentDoctor } from "@/lib/doctor/auth";
import {
  getAppointments,
  getDoctorListForFilter,
  APPOINTMENT_PAGE_SIZE,
} from "@/lib/doctor/data";
import {
  APPOINTMENT_STATUSES,
  APPOINTMENT_STATUS_LABELS,
} from "@/lib/doctor/access";
import {
  formatDateValue,
  formatTimeValue,
  parseDateKey,
} from "@/lib/doctor/dates";
import {
  DoctorPageHeader,
  StatusBadge,
  EmptyState,
  Pagination,
  Card,
} from "@/components/doctor/ui";
import { CalendarDays, Search, ArrowRight, Stethoscope } from "lucide-react";

export const revalidate = 0;
export const dynamic = "force-dynamic";

export default async function DoctorAppointmentsPage({
  searchParams,
}: {
  searchParams?: {
    q?: string;
    status?: string;
    date?: string;
    doctorId?: string;
    page?: string;
  };
}) {
  const doctor = await getCurrentDoctor();
  if (!doctor) redirect("/doctor/unauthorized");

  const q = searchParams?.q?.trim() ?? "";
  const status = searchParams?.status ?? "";
  const date = searchParams?.date ?? "";
  const doctorId = searchParams?.doctorId ?? "";
  const page = Math.max(1, Number(searchParams?.page) || 1);

  const [result, doctors] = await Promise.all([
    getAppointments(doctor, { q, status, date, doctorId, page }),
    doctor.isSuperAdmin ? getDoctorListForFilter() : Promise.resolve([]),
  ]);

  const query = { q, status, date, doctorId };

  return (
    <div className="space-y-8">
      <DoctorPageHeader
        eyebrow="APPOINTMENT MANAGEMENT"
        title="Appointments"
        description={
          doctor.isSuperAdmin
            ? "All appointments across every doctor. Use the doctor filter to review a specific clinician."
            : "Appointments assigned to you. Update status, reschedule, and open patient details."
        }
      />

      <Card className="p-4">
        <form className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-6 gap-3">
          <div className="relative xl:col-span-2">
            <Search className="w-4 h-4 text-[#6A716B] absolute left-3.5 top-3" />
            <label className="sr-only" htmlFor="appointment-search">
              Search appointments
            </label>
            <input
              id="appointment-search"
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Patient name, email or phone"
              className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#104D38]"
            />
          </div>
          <div>
            <label className="sr-only" htmlFor="appointment-status">
              Status
            </label>
            <select
              id="appointment-status"
              name="status"
              defaultValue={status}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold"
            >
              <option value="">All statuses</option>
              {APPOINTMENT_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {APPOINTMENT_STATUS_LABELS[value]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="sr-only" htmlFor="appointment-date">
              Date
            </label>
            <input
              id="appointment-date"
              type="date"
              name="date"
              defaultValue={parseDateKey(date) ?? ""}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm"
            />
          </div>
          {doctor.isSuperAdmin && (
            <div>
              <label className="sr-only" htmlFor="appointment-doctor">
                Doctor
              </label>
              <select
                id="appointment-doctor"
                name="doctorId"
                defaultValue={doctorId}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold"
              >
                <option value="">All doctors</option>
                {doctors.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-[#104D38] text-white text-xs font-bold hover:bg-[#175840]"
          >
            Filter
          </button>
        </form>
      </Card>

      <Card className="overflow-hidden">
        <div className="p-5 border-b border-black/5 flex items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-[#242824]">
            {result.total} appointment{result.total === 1 ? "" : "s"}
          </h2>
          <span className="text-[11px] text-[#6A716B]">
            Page {result.page} of {result.pageCount}
          </span>
        </div>

        {result.appointments.length === 0 ? (
          <EmptyState
            icon={<CalendarDays className="w-5 h-5" />}
            title="No appointments found"
            description="Try a different search, status or date. New appointments assigned by an administrator will appear here."
          />
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8F9F6] text-[#6A716B] uppercase font-bold border-b border-black/5">
                  <tr>
                    <th className="py-3 px-5">Patient</th>
                    <th className="py-3 px-5">Date &amp; time</th>
                    <th className="py-3 px-5">Service</th>
                    {doctor.isSuperAdmin && <th className="py-3 px-5">Doctor</th>}
                    <th className="py-3 px-5">Status</th>
                    <th className="py-3 px-5 text-right">Open</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/5">
                  {result.appointments.map((appointment) => (
                    <tr key={appointment.id} className="hover:bg-gray-50/80">
                      <td className="py-4 px-5">
                        <div className="font-bold text-[#242824]">{appointment.name}</div>
                        <div className="text-[10px] text-[#6A716B]">
                          {appointment.email} · {appointment.phone}
                        </div>
                      </td>
                      <td className="py-4 px-5 text-[#242824]">
                        <div className="font-semibold">
                          {formatDateValue(appointment.preferredDate)}
                        </div>
                        <div className="text-[10px] text-[#6A716B]">
                          {formatTimeValue(appointment.preferredTime)}
                        </div>
                      </td>
                      <td className="py-4 px-5 text-[#6A716B]">
                        {appointment.service || "General Consultation"}
                      </td>
                      {doctor.isSuperAdmin && (
                        <td className="py-4 px-5 text-[#6A716B]">
                          {appointment.doctor?.name || "Unassigned"}
                        </td>
                      )}
                      <td className="py-4 px-5">
                        <StatusBadge status={appointment.status} />
                      </td>
                      <td className="py-4 px-5 text-right">
                        <Link
                          href={`/doctor/appointments/${appointment.id}`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#E9F1E8] text-[#104D38] font-bold text-[11px] hover:bg-[#d8e7d6]"
                        >
                          View <ArrowRight className="w-3 h-3" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="md:hidden divide-y divide-black/5">
              {result.appointments.map((appointment) => (
                <li key={appointment.id}>
                  <Link
                    href={`/doctor/appointments/${appointment.id}`}
                    className="block p-4 hover:bg-[#F8F9F6]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#242824] truncate">
                          {appointment.name}
                        </p>
                        <p className="text-[11px] text-[#6A716B] mt-0.5">
                          {formatDateValue(appointment.preferredDate)} ·{" "}
                          {formatTimeValue(appointment.preferredTime)}
                        </p>
                        <p className="text-[11px] text-[#6A716B] mt-0.5">
                          {appointment.service || "General Consultation"}
                        </p>
                        {doctor.isSuperAdmin && (
                          <p className="text-[11px] text-[#104D38] font-semibold mt-1 inline-flex items-center gap-1">
                            <Stethoscope className="w-3 h-3" />
                            {appointment.doctor?.name || "Unassigned"}
                          </p>
                        )}
                      </div>
                      <StatusBadge status={appointment.status} />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}

        <Pagination
          basePath="/doctor/appointments"
          page={result.page}
          pageCount={result.pageCount}
          query={query}
        />
      </Card>

      <p className="text-[11px] text-[#6A716B]">
        Showing up to {APPOINTMENT_PAGE_SIZE} appointments per page. A doctor can only open
        appointments assigned to them.
      </p>
    </div>
  );
}
