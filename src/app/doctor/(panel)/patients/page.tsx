import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentDoctor } from "@/lib/doctor/auth";
import { getPatients } from "@/lib/doctor/data";
import {
  formatDateValue,
  parseDateKey,
  todayKey,
} from "@/lib/doctor/dates";
import {
  DoctorPageHeader,
  StatusBadge,
  EmptyState,
  Pagination,
  Card,
} from "@/components/doctor/ui";
import { Search, Users, ArrowRight, CalendarDays } from "lucide-react";

export const revalidate = 0;
export const dynamic = "force-dynamic";

type PatientAppointment = {
  id: string;
  preferredDate: string;
  preferredTime: string;
  status: string;
  service: string | null;
};

function appointmentSummary(appointments: PatientAppointment[]) {
  const today = todayKey();
  const dated = appointments
    .map((appointment) => ({
      appointment,
      key: parseDateKey(appointment.preferredDate),
    }))
    .filter((entry): entry is { appointment: PatientAppointment; key: string } =>
      Boolean(entry.key)
    );

  const last = dated
    .filter((entry) => entry.key <= today)
    .sort((a, b) => b.key.localeCompare(a.key))[0]?.appointment;

  const next = dated
    .filter((entry) => entry.key >= today)
    .sort((a, b) => a.key.localeCompare(b.key))[0]?.appointment;

  return { last, next };
}

export default async function DoctorPatientsPage({
  searchParams,
}: {
  searchParams?: { q?: string; page?: string };
}) {
  const doctor = await getCurrentDoctor();
  if (!doctor) redirect("/doctor/unauthorized");

  const q = searchParams?.q?.trim() ?? "";
  const page = Math.max(1, Number(searchParams?.page) || 1);
  const result = await getPatients(doctor, { q, page });

  return (
    <div className="space-y-8">
      <DoctorPageHeader
        eyebrow="PATIENT DIRECTORY"
        title="Patients"
        description={
          doctor.isSuperAdmin
            ? "All patient profiles linked to appointments. Super Admin access."
            : "Patients linked to appointments assigned to you. You cannot open patients outside your assignment."
        }
      />

      <Card className="p-4">
        <form className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#6A716B] absolute left-3.5 top-3" />
            <label className="sr-only" htmlFor="patient-search">
              Search patients
            </label>
            <input
              id="patient-search"
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Search patient name, email or phone"
              className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#104D38]"
            />
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-[#104D38] text-white text-xs font-bold hover:bg-[#175840]"
          >
            Search
          </button>
        </form>
      </Card>

      <Card className="overflow-hidden">
        <div className="p-5 border-b border-black/5 flex items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-[#242824]">
            {result.total} patient{result.total === 1 ? "" : "s"}
          </h2>
          <span className="text-[11px] text-[#6A716B]">
            Page {result.page} of {result.pageCount}
          </span>
        </div>

        {result.patients.length === 0 ? (
          <EmptyState
            icon={<Users className="w-5 h-5" />}
            title="No patients found"
            description="Patients appear here when an appointment is assigned to you. An administrator can assign appointments from Admin → Appointments."
          />
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8F9F6] text-[#6A716B] uppercase font-bold border-b border-black/5">
                  <tr>
                    <th className="py-3 px-5">Patient</th>
                    <th className="py-3 px-5">Contact</th>
                    <th className="py-3 px-5">Last appointment</th>
                    <th className="py-3 px-5">Next appointment</th>
                    <th className="py-3 px-5 text-right">Open</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/5">
                  {result.patients.map((patient) => {
                    const summary = appointmentSummary(patient.appointments);
                    return (
                      <tr key={patient.id} className="hover:bg-gray-50/80">
                        <td className="py-4 px-5 font-bold text-[#242824]">
                          {patient.name}
                        </td>
                        <td className="py-4 px-5 text-[#6A716B]">
                          <div>{patient.email}</div>
                          <div className="text-[10px]">{patient.phone || "No phone"}</div>
                        </td>
                        <td className="py-4 px-5">
                          {summary.last ? (
                            <div>
                              <div className="font-semibold text-[#242824]">
                                {formatDateValue(summary.last.preferredDate)}
                              </div>
                              <StatusBadge status={summary.last.status} />
                            </div>
                          ) : (
                            <span className="text-[#6A716B]">None</span>
                          )}
                        </td>
                        <td className="py-4 px-5">
                          {summary.next ? (
                            <div>
                              <div className="font-semibold text-[#242824]">
                                {formatDateValue(summary.next.preferredDate)}
                              </div>
                              <StatusBadge status={summary.next.status} />
                            </div>
                          ) : (
                            <span className="text-[#6A716B]">None scheduled</span>
                          )}
                        </td>
                        <td className="py-4 px-5 text-right">
                          <Link
                            href={`/doctor/patients/${patient.id}`}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#E9F1E8] text-[#104D38] font-bold text-[11px] hover:bg-[#d8e7d6]"
                          >
                            View <ArrowRight className="w-3 h-3" />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <ul className="md:hidden divide-y divide-black/5">
              {result.patients.map((patient) => {
                const summary = appointmentSummary(patient.appointments);
                return (
                  <li key={patient.id}>
                    <Link
                      href={`/doctor/patients/${patient.id}`}
                      className="block p-4 hover:bg-[#F8F9F6]"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#242824] truncate">
                            {patient.name}
                          </p>
                          <p className="text-[11px] text-[#6A716B] truncate">
                            {patient.email}
                          </p>
                          <p className="text-[11px] text-[#6A716B] mt-1 inline-flex items-center gap-1">
                            <CalendarDays className="w-3 h-3" />
                            {summary.next
                              ? `Next: ${formatDateValue(summary.next.preferredDate)}`
                              : summary.last
                              ? `Last: ${formatDateValue(summary.last.preferredDate)}`
                              : "No appointment date"}
                          </p>
                        </div>
                        {summary.next && <StatusBadge status={summary.next.status} />}
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </>
        )}

        <Pagination
          basePath="/doctor/patients"
          page={result.page}
          pageCount={result.pageCount}
          query={{ q }}
        />
      </Card>
    </div>
  );
}
