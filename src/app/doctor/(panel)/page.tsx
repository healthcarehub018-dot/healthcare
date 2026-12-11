import React from "react";
import { formatDateTime } from "@/lib/format";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentDoctor } from "@/lib/doctor/auth";
import { getDoctorDashboard } from "@/lib/doctor/data";
import {
  formatTimeValue,
  parseDateKey,
  relativeDayLabel,
  todayKey,
} from "@/lib/doctor/dates";
import {
  DoctorPageHeader,
  StatCard,
  StatusBadge,
  EmptyState,
  Card,
} from "@/components/doctor/ui";
import {
  CalendarDays,
  CalendarClock,
  Hourglass,
  CheckCircle2,
  Users,
  ArrowRight,
  Clock,
  Stethoscope,
  UserRound,
  History,
} from "lucide-react";

export const revalidate = 0;
export const dynamic = "force-dynamic";

export default async function DoctorOverviewPage() {
  const doctor = await getCurrentDoctor();
  if (!doctor) redirect("/doctor/unauthorized");

  const dashboard = await getDoctorDashboard(doctor);
  const today = todayKey();

  return (
    <div className="space-y-8">
      <DoctorPageHeader
        eyebrow="CLINICAL OVERVIEW"
        title={`Welcome, ${doctor.name}`}
        description={
          doctor.isSuperAdmin
            ? "Super Admin view of all doctors' appointments and patients."
            : "Your appointments and patients at a glance."
        }
        actions={
          <Link
            href="/doctor/appointments"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#104D38] hover:bg-[#175840] text-white text-xs font-bold shadow-sm"
          >
            <CalendarDays className="w-4 h-4" />
            Appointments
          </Link>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <StatCard
          label="Today's appointments"
          value={dashboard.counts.today}
          hint={relativeDayLabel(today)}
          icon={<CalendarDays className="w-4 h-4" />}
          href="/doctor/schedule"
        />
        <StatCard
          label="Upcoming"
          value={dashboard.counts.upcoming}
          hint="Scheduled after today"
          icon={<CalendarClock className="w-4 h-4" />}
          href="/doctor/appointments?status=CONFIRMED"
        />
        <StatCard
          label="Pending"
          value={dashboard.counts.pending}
          hint="Requests needing review"
          icon={<Hourglass className="w-4 h-4" />}
          href="/doctor/appointments?status=REQUESTED"
        />
        <StatCard
          label="Completed"
          value={dashboard.counts.completed}
          hint="All time"
          icon={<CheckCircle2 className="w-4 h-4" />}
          href="/doctor/appointments?status=COMPLETED"
        />
        <StatCard
          label={doctor.isSuperAdmin ? "Patients (all doctors)" : "Assigned patients"}
          value={dashboard.counts.patients}
          hint="Linked to appointments"
          icon={<Users className="w-4 h-4" />}
          href="/doctor/patients"
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <Card className="xl:col-span-2 overflow-hidden">
          <div className="p-5 border-b border-black/5 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-[#242824]">Today&apos;s schedule</h2>
              <p className="text-xs text-[#6A716B]">
                {relativeDayLabel(today)} · {dashboard.todayAppointments.length} appointment
                {dashboard.todayAppointments.length === 1 ? "" : "s"}
              </p>
            </div>
            <Link
              href="/doctor/schedule"
              className="text-xs font-bold text-[#104D38] hover:underline inline-flex items-center gap-1"
            >
              View schedule <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {dashboard.todayAppointments.length === 0 ? (
            <EmptyState
              icon={<CalendarDays className="w-5 h-5" />}
              title="No appointments today"
              description="New appointment requests assigned to you will appear here."
            />
          ) : (
            <ul className="divide-y divide-black/5">
              {dashboard.todayAppointments.map((appointment) => (
                <li key={appointment.id}>
                  <Link
                    href={`/doctor/appointments/${appointment.id}`}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-5 hover:bg-[#F8F9F6] transition-colors"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-[#E9F1E8] text-[#104D38] flex items-center justify-center shrink-0">
                        <Clock className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#242824] truncate">
                          {appointment.name}
                        </p>
                        <p className="text-xs text-[#6A716B] truncate">
                          {formatTimeValue(appointment.preferredTime)}
                          {appointment.service ? ` · ${appointment.service}` : ""}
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

        <Card className="overflow-hidden">
          <div className="p-5 border-b border-black/5">
            <h2 className="text-lg font-bold text-[#242824]">Upcoming</h2>
            <p className="text-xs text-[#6A716B]">Next scheduled appointments</p>
          </div>
          {dashboard.upcomingAppointments.length === 0 ? (
            <EmptyState
              icon={<CalendarClock className="w-5 h-5" />}
              title="Nothing upcoming"
              description="Future appointments will show here once scheduled."
            />
          ) : (
            <ul className="divide-y divide-black/5">
              {dashboard.upcomingAppointments.map((appointment) => {
                const key = parseDateKey(appointment.preferredDate);
                return (
                  <li key={appointment.id}>
                    <Link
                      href={`/doctor/appointments/${appointment.id}`}
                      className="block p-4 hover:bg-[#F8F9F6] transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-[#104D38]">
                          {key ? relativeDayLabel(key) : appointment.preferredDate}
                        </p>
                        <StatusBadge status={appointment.status} />
                      </div>
                      <p className="text-sm font-bold text-[#242824] mt-1 truncate">
                        {appointment.name}
                      </p>
                      <p className="text-[11px] text-[#6A716B]">
                        {formatTimeValue(appointment.preferredTime)}
                        {appointment.service ? ` · ${appointment.service}` : ""}
                      </p>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <Card className="xl:col-span-2 overflow-hidden">
          <div className="p-5 border-b border-black/5 flex items-center gap-2">
            <History className="w-4 h-4 text-[#104D38]" />
            <div>
              <h2 className="text-base font-bold text-[#242824]">Recent activity</h2>
              <p className="text-xs text-[#6A716B]">Real appointment events from the audit log</p>
            </div>
          </div>
          {dashboard.activity.length === 0 ? (
            <EmptyState
              icon={<History className="w-5 h-5" />}
              title="No activity yet"
              description="Assignment and status changes will be recorded here."
            />
          ) : (
            <ul className="divide-y divide-black/5">
              {dashboard.activity.map((entry) => (
                <li key={entry.id} className="p-4 flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold text-[#242824]">{entry.summary}</p>
                    <p className="text-[10px] text-[#6A716B] mt-0.5">
                      {entry.adminName || "System"} · {entry.action}
                    </p>
                  </div>
                  <span className="text-[10px] text-[#6A716B] whitespace-nowrap">
                    {formatDateTime(entry.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <h2 className="text-base font-bold text-[#242824]">Quick actions</h2>
          <p className="text-xs text-[#6A716B] mb-4">Common daily tasks</p>
          <div className="space-y-2">
            {[
              { label: "View today's appointments", href: "/doctor/schedule", icon: CalendarDays },
              { label: "Open patient list", href: "/doctor/patients", icon: Users },
              { label: "Manage appointments", href: "/doctor/appointments", icon: Stethoscope },
              { label: "Update profile", href: "/doctor/profile", icon: UserRound },
            ].map((action) => {
              const Icon = action.icon;
              return (
                <Link
                  key={action.href}
                  href={action.href}
                  className="flex items-center justify-between gap-2 px-4 py-3 rounded-xl bg-[#F8F9F6] border border-black/5 text-xs font-bold text-[#242824] hover:border-[#104D38]/30 hover:text-[#104D38] transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 text-[#104D38]" />
                    {action.label}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              );
            })}
          </div>
        </Card>
      </div>
    </div>
  );
}
