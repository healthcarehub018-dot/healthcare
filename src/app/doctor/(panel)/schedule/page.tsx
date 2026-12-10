import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentDoctor } from "@/lib/doctor/auth";
import { getSchedule } from "@/lib/doctor/data";
import {
  addDaysKey,
  formatDateKey,
  formatTimeValue,
  relativeDayLabel,
  todayKey,
} from "@/lib/doctor/dates";
import {
  DoctorPageHeader,
  StatusBadge,
  EmptyState,
  Card,
} from "@/components/doctor/ui";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Stethoscope,
} from "lucide-react";

export const revalidate = 0;
export const dynamic = "force-dynamic";

export default async function DoctorSchedulePage({
  searchParams,
}: {
  searchParams?: { view?: string; date?: string };
}) {
  const doctor = await getCurrentDoctor();
  if (!doctor) redirect("/doctor/unauthorized");

  const view = searchParams?.view === "day" ? "day" : "week";
  const schedule = await getSchedule(doctor, {
    view,
    date: searchParams?.date,
  });

  const previous = addDaysKey(schedule.startKey, view === "week" ? -7 : -1);
  const next = addDaysKey(schedule.startKey, view === "week" ? 7 : 1);
  const today = todayKey();

  function hrefFor(dateKey: string, nextView = view) {
    return `/doctor/schedule?view=${nextView}&date=${dateKey}`;
  }

  return (
    <div className="space-y-8">
      <DoctorPageHeader
        eyebrow="SCHEDULE"
        title={view === "week" ? "Week view" : "Day view"}
        description={
          doctor.isSuperAdmin
            ? "All doctors' appointments for the selected period."
            : "Appointments assigned to you for the selected period."
        }
        actions={
          <div className="inline-flex rounded-xl border border-black/10 overflow-hidden bg-white">
            <Link
              href={hrefFor(schedule.baseKey, "day")}
              className={`px-3.5 py-2 text-xs font-bold ${
                view === "day" ? "bg-[#104D38] text-white" : "text-[#242824] hover:bg-[#F8F9F6]"
              }`}
            >
              Day
            </Link>
            <Link
              href={hrefFor(schedule.baseKey, "week")}
              className={`px-3.5 py-2 text-xs font-bold ${
                view === "week" ? "bg-[#104D38] text-white" : "text-[#242824] hover:bg-[#F8F9F6]"
              }`}
            >
              Week
            </Link>
          </div>
        }
      />

      <Card className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link
            href={hrefFor(previous)}
            aria-label="Previous period"
            className="p-2 rounded-xl border border-black/10 hover:bg-[#F8F9F6]"
          >
            <ChevronLeft className="w-4 h-4" />
          </Link>
          <Link
            href={hrefFor(next)}
            aria-label="Next period"
            className="p-2 rounded-xl border border-black/10 hover:bg-[#F8F9F6]"
          >
            <ChevronRight className="w-4 h-4" />
          </Link>
          <Link
            href={hrefFor(today)}
            className="px-3 py-2 rounded-xl bg-[#E9F1E8] text-[#104D38] text-xs font-bold hover:bg-[#d8e7d6]"
          >
            Today
          </Link>
        </div>
        <div className="text-sm font-bold text-[#242824]">
          {view === "week"
            ? `${formatDateKey(schedule.startKey)} – ${formatDateKey(schedule.endKey)}`
            : formatDateKey(schedule.startKey)}
        </div>
      </Card>

      {view === "week" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-7 gap-4">
          {schedule.days.map((day) => (
            <div
              key={day.key}
              className={`bg-white rounded-2xl border shadow-sm overflow-hidden ${
                day.key === today ? "border-[#104D38]/40" : "border-black/5"
              }`}
            >
              <div
                className={`px-3 py-3 border-b border-black/5 ${
                  day.key === today ? "bg-[#E9F1E8]" : "bg-[#F8F9F6]"
                }`}
              >
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#6A716B]">
                  {relativeDayLabel(day.key)}
                </p>
                <p className="text-xs font-bold text-[#242824]">
                  {formatDateKey(day.key, { day: "numeric", month: "short" })}
                </p>
              </div>
              {day.appointments.length === 0 ? (
                <p className="p-3 text-[10px] text-[#6A716B]">No appointments</p>
              ) : (
                <ul className="divide-y divide-black/5">
                  {day.appointments.map((appointment) => (
                    <li key={appointment.id}>
                      <Link
                        href={`/doctor/appointments/${appointment.id}`}
                        className="block p-3 hover:bg-[#F8F9F6]"
                      >
                        <p className="text-[10px] font-bold text-[#104D38] inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {formatTimeValue(appointment.preferredTime)}
                        </p>
                        <p className="text-[11px] font-bold text-[#242824] mt-0.5 truncate">
                          {appointment.name}
                        </p>
                        {doctor.isSuperAdmin && appointment.doctor && (
                          <p className="text-[10px] text-[#6A716B] truncate inline-flex items-center gap-1 mt-0.5">
                            <Stethoscope className="w-2.5 h-2.5" />
                            {appointment.doctor.name}
                          </p>
                        )}
                        <div className="mt-1.5">
                          <StatusBadge status={appointment.status} />
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="p-5 border-b border-black/5 flex items-center justify-between">
            <h2 className="text-base font-bold text-[#242824] flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-[#104D38]" />
              {relativeDayLabel(schedule.startKey)}
            </h2>
            <span className="text-xs text-[#6A716B]">
              {schedule.appointments.length} appointment
              {schedule.appointments.length === 1 ? "" : "s"}
            </span>
          </div>
          {schedule.appointments.length === 0 ? (
            <EmptyState
              icon={<CalendarDays className="w-5 h-5" />}
              title="No appointments on this day"
              description="Use the arrows above to view another day, or the week view for an overview."
            />
          ) : (
            <ul className="divide-y divide-black/5">
              {schedule.appointments.map((appointment) => (
                <li key={appointment.id}>
                  <Link
                    href={`/doctor/appointments/${appointment.id}`}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-5 hover:bg-[#F8F9F6]"
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-[#E9F1E8] text-[#104D38] flex items-center justify-center shrink-0">
                        <Clock className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-[#242824]">
                          {formatTimeValue(appointment.preferredTime)} · {appointment.name}
                        </p>
                        <p className="text-[11px] text-[#6A716B]">
                          {appointment.service || "General Consultation"}
                          {doctor.isSuperAdmin && appointment.doctor
                            ? ` · ${appointment.doctor.name}`
                            : ""}
                        </p>
                      </div>
                    </div>
                    <StatusBadge status={appointment.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <p className="text-[11px] text-[#6A716B]">
        Schedule slots come from the existing appointment date/time fields. Availability
        configuration is not enabled because the current data model stores preferred
        times as free text rather than managed slots.
      </p>
    </div>
  );
}
