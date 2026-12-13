import React from "react";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { APPOINTMENT_STATUS_LABELS } from "@/lib/doctor/access";
import {
  addDaysKey,
  formatDateKey,
  parseDateKey,
  startOfWeekKey,
  todayKey,
  weekKeys,
} from "@/lib/doctor/dates";
import { ChevronLeft, ChevronRight, Clock, List } from "lucide-react";

export const revalidate = 0;
export const dynamic = "force-dynamic";

type View = "day" | "week" | "month";

function chipTone(status: string): string {
  switch (status) {
    case "CONFIRMED":
      return "bg-emerald-100 text-emerald-800 border-emerald-200";
    case "REQUESTED":
      return "bg-amber-100 text-amber-800 border-amber-200";
    case "RESCHEDULE_REQUESTED":
      return "bg-blue-100 text-blue-800 border-blue-200";
    case "CANCELLED":
    case "REJECTED":
      return "bg-red-50 text-red-600 border-red-200";
    case "COMPLETED":
      return "bg-[#E9F1E8] text-[#104D38] border-[#104D38]/20";
    default:
      return "bg-gray-100 text-gray-600 border-gray-200";
  }
}

interface CalendarAppointment {
  id: string;
  name: string;
  status: string;
  preferredDate: string;
  preferredTime: string;
  startAt: Date | null;
  doctor: { name: string } | null;
}

/** The display date key for an appointment (structured slot preferred). */
function displayDate(appt: { startAt: Date | null; preferredDate: string }): string {
  if (appt.startAt) {
    const ist = new Date(appt.startAt.getTime() + 330 * 60_000);
    return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, "0")}-${String(
      ist.getUTCDate()
    ).padStart(2, "0")}`;
  }
  return appt.preferredDate;
}

function displayTime(appt: { startAt: Date | null; preferredTime: string }): string {
  if (appt.startAt) {
    const ist = new Date(appt.startAt.getTime() + 330 * 60_000);
    const h = ist.getUTCHours();
    const m = String(ist.getUTCMinutes()).padStart(2, "0");
    const suffix = h >= 12 ? "PM" : "AM";
    return `${h % 12 || 12}:${m} ${suffix}`;
  }
  return appt.preferredTime;
}

export default async function AdminCalendarPage({
  searchParams,
}: {
  searchParams?: { view?: string; date?: string };
}) {
  const view: View = searchParams?.view === "day" || searchParams?.view === "month" ? searchParams.view : "week";
  const center = parseDateKey(searchParams?.date) ?? todayKey();

  // Range keys to load (month view loads the visible 5–6 week grid).
  let rangeStart: string;
  let rangeEnd: string;
  if (view === "day") {
    rangeStart = center;
    rangeEnd = center;
  } else if (view === "week") {
    rangeStart = startOfWeekKey(center);
    rangeEnd = addDaysKey(rangeStart, 6);
  } else {
    const [y, m] = center.split("-").map(Number);
    const firstOfMonth = `${y}-${String(m).padStart(2, "0")}-01`;
    const gridStart = startOfWeekKey(firstOfMonth);
    rangeStart = gridStart;
    rangeEnd = addDaysKey(gridStart, 41); // 6-week grid covers every month
  }

  const appointments = await prisma.appointment.findMany({
    where: {
      OR: [
        { startAt: { gte: new Date(`${rangeStart}T00:00:00+05:30`), lte: new Date(`${rangeEnd}T23:59:59+05:30`) } },
        { preferredDate: { gte: rangeStart, lte: rangeEnd }, startAt: null },
      ],
    },
    orderBy: [{ preferredDate: "asc" }, { preferredTime: "asc" }],
    select: {
      id: true,
      name: true,
      status: true,
      preferredDate: true,
      preferredTime: true,
      startAt: true,
      doctor: { select: { name: true } },
    },
  });

  const byDate = new Map<string, CalendarAppointment[]>();
  for (const appt of appointments) {
    const key = displayDate(appt);
    const list = byDate.get(key) ?? [];
    list.push(appt);
    byDate.set(key, list);
  }

  function hrefFor(dateKey: string, nextView: View = view) {
    return `/admin/appointments/calendar?view=${nextView}&date=${dateKey}`;
  }

  const prevKey =
    view === "day" ? addDaysKey(center, -1) : view === "week" ? addDaysKey(center, -7) : addDaysKey(center, -30);
  const nextKey =
    view === "day" ? addDaysKey(center, 1) : view === "week" ? addDaysKey(center, 7) : addDaysKey(center, 30);

  const label =
    view === "day"
      ? formatDateKey(center, { weekday: "long", day: "numeric", month: "long", year: "numeric" })
      : view === "week"
        ? `Week of ${formatDateKey(startOfWeekKey(center), { day: "numeric", month: "long", year: "numeric" })}`
        : formatDateKey(center, { month: "long", year: "numeric" });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-black/5">
        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-[#5C775F] block">
            Scheduling
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#242824] tracking-tight">
            Appointment calendar
          </h1>
          <p className="text-xs sm:text-sm text-[#6A716B] mt-0.5">
            Day, week and month views of all appointments (Asia/Kolkata).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/admin/appointments"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-black/10 text-xs font-bold text-[#242824] hover:bg-gray-50"
          >
            <List className="w-3.5 h-3.5" />
            List view
          </Link>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link
            href={hrefFor(prevKey ?? center)}
            aria-label="Previous"
            className="p-2 rounded-xl border border-black/10 hover:bg-gray-50"
          >
            <ChevronLeft className="w-4 h-4" />
          </Link>
          <Link
            href={hrefFor(nextKey ?? center)}
            aria-label="Next"
            className="p-2 rounded-xl border border-black/10 hover:bg-gray-50"
          >
            <ChevronRight className="w-4 h-4" />
          </Link>
          <Link
            href={hrefFor(todayKey())}
            className="px-4 py-2 rounded-xl border border-black/10 text-xs font-bold hover:bg-gray-50"
          >
            Today
          </Link>
          <span className="text-sm font-bold text-[#242824] ml-2">{label}</span>
        </div>
        <div className="flex rounded-xl border border-black/10 overflow-hidden text-xs font-bold">
          {(["day", "week", "month"] as const).map((v) => (
            <Link
              key={v}
              href={hrefFor(v === "week" ? startOfWeekKey(center) : center, v)}
              className={`px-4 py-2.5 capitalize ${
                v === view ? "bg-[#104D38] text-white" : "bg-white text-[#242824] hover:bg-gray-50"
              }`}
            >
              {v}
            </Link>
          ))}
        </div>
      </div>

      {/* Day view: timeline */}
      {view === "day" && (
        <div className="bg-white rounded-2xl border border-black/5 shadow-sm p-4">
          {(byDate.get(center) ?? []).length === 0 && (
            <p className="py-10 text-center text-sm text-gray-400">No appointments on this date.</p>
          )}
          <ol className="space-y-3">
            {(byDate.get(center) ?? []).map((appt) => (
              <li key={appt.id}>
                <Link
                  href={`/admin/appointments/${appt.id}`}
                  className={`flex items-start gap-4 rounded-xl border p-4 hover:shadow-sm transition ${chipTone(appt.status)}`}
                >
                  <span className="flex items-center gap-1 text-xs font-bold shrink-0 w-20">
                    <Clock className="w-3.5 h-3.5" />
                    {displayTime(appt)}
                  </span>
                  <span className="flex-1">
                    <span className="block font-bold text-[#242824]">{appt.name}</span>
                    <span className="block text-[11px]">
                      {appt.doctor ? `Dr. ${appt.doctor.name}` : "Unassigned"} ·{" "}
                      {APPOINTMENT_STATUS_LABELS[appt.status as keyof typeof APPOINTMENT_STATUS_LABELS] ?? appt.status}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Week view: 7 columns */}
      {view === "week" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
          {weekKeys(startOfWeekKey(center)).map((dayKey) => {
            const dayAppts = byDate.get(dayKey) ?? [];
            const isToday = dayKey === todayKey();
            return (
              <div
                key={dayKey}
                className={`bg-white rounded-2xl border p-3 min-h-[160px] ${
                  isToday ? "border-[#104D38] ring-1 ring-[#104D38]" : "border-black/5"
                }`}
              >
                <Link
                  href={hrefFor(dayKey, "day")}
                  className={`block text-xs font-bold mb-2 ${isToday ? "text-[#104D38]" : "text-[#242824]"}`}
                >
                  {formatDateKey(dayKey, { weekday: "short", day: "numeric", month: "short" })}
                </Link>
                <ul className="space-y-1.5">
                  {dayAppts.map((appt) => (
                    <li key={appt.id}>
                      <Link
                        href={`/admin/appointments/${appt.id}`}
                        className={`block rounded-lg border px-2 py-1.5 text-[10px] font-semibold hover:shadow-sm ${chipTone(appt.status)}`}
                      >
                        <span className="block">
                          {displayTime(appt)} · {appt.name}
                        </span>
                        <span className="block font-normal opacity-70">
                          {appt.doctor ? `Dr. ${appt.doctor.name}` : "Unassigned"}
                        </span>
                      </Link>
                    </li>
                  ))}
                  {dayAppts.length === 0 && (
                    <li className="text-[10px] text-gray-300 py-2">—</li>
                  )}
                </ul>
              </div>
            );
          })}
        </div>
      )}

      {/* Month view: 6-week grid */}
      {view === "month" && (
        <div className="bg-white rounded-2xl border border-black/5 shadow-sm overflow-hidden">
          <div className="grid grid-cols-7 bg-[#F8F9F6] text-[11px] font-bold uppercase tracking-wider text-[#6A716B]">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
              <div key={d} className="py-2.5 px-2 text-center">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 divide-x divide-y divide-black/5">
            {Array.from({ length: 42 }, (_, i) => addDaysKey(rangeStart, i)).map((dayKey) => {
              const dayAppts = byDate.get(dayKey) ?? [];
              const isToday = dayKey === todayKey();
              const inMonth = dayKey.slice(0, 7) === center.slice(0, 7);
              return (
                <Link
                  key={dayKey}
                  href={hrefFor(dayKey, "day")}
                  className={`min-h-[86px] p-1.5 hover:bg-[#F3F8F2] transition ${
                    inMonth ? "bg-white" : "bg-black/[0.02]"
                  } ${isToday ? "ring-1 ring-inset ring-[#104D38]" : ""}`}
                >
                  <span
                    className={`text-[11px] font-bold ${
                      isToday ? "text-[#104D38]" : inMonth ? "text-[#242824]" : "text-black/25"
                    }`}
                  >
                    {Number(dayKey.slice(8))}
                  </span>
                  <ul className="mt-1 space-y-0.5">
                    {dayAppts.slice(0, 3).map((appt) => (
                      <li
                        key={appt.id}
                        className={`rounded border px-1 py-0.5 text-[9px] font-semibold truncate ${chipTone(appt.status)}`}
                      >
                        {displayTime(appt)} {appt.name}
                      </li>
                    ))}
                    {dayAppts.length > 3 && (
                      <li className="text-[9px] text-[#104D38] font-bold">
                        +{dayAppts.length - 3} more
                      </li>
                    )}
                  </ul>
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
