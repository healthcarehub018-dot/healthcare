import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import {
  APPOINTMENT_STATUSES,
  APPOINTMENT_STATUS_LABELS,
} from "@/lib/doctor/access";
import {
  adminUpdateAppointmentStatusFormAction,
  assignAppointmentDoctorFormAction,
  adminRescheduleAppointmentFormAction,
  addAppointmentNoteFormAction,
} from "@/actions/appointments-admin";
import {
  ArrowLeft,
  Calendar,
  CalendarClock,
  Clock,
  FileText,
  History,
  MessageSquare,
  Phone,
  Stethoscope,
  User,
} from "lucide-react";

export const revalidate = 0;
export const dynamic = "force-dynamic";

function statusTone(status: string): string {
  switch (status) {
    case "CONFIRMED":
      return "bg-emerald-100 text-emerald-800";
    case "REQUESTED":
      return "bg-amber-100 text-amber-800";
    case "RESCHEDULE_REQUESTED":
      return "bg-blue-100 text-blue-800";
    case "CANCELLED":
    case "REJECTED":
      return "bg-red-100 text-red-700";
    case "COMPLETED":
      return "bg-[#E9F1E8] text-[#104D38]";
    case "NO_SHOW":
      return "bg-gray-200 text-gray-700";
    default:
      return "bg-gray-100 text-gray-700";
  }
}

export default async function AdminAppointmentDetailPage({
  params,
}: {
  params: { id: string };
}) {
  const appointment = await prisma.appointment.findUnique({
    where: { id: params.id },
    include: {
      doctor: { select: { id: true, name: true } },
      patient: {
        select: {
          id: true,
          customerId: true,
          customer: { select: { id: true, email: true, name: true } },
        },
      },
    },
  });
  if (!appointment) notFound();

  const [doctors, history] = await Promise.all([
    prisma.adminUser.findMany({
      where: { role: "DOCTOR", active: true, doctorProfile: { accessEnabled: true } },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.auditLog.findMany({
      where: { entityType: "APPOINTMENT", entityId: appointment.id },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: { action: true, summary: true, adminName: true, createdAt: true },
    }),
  ]);

  const when = appointment.startAt
    ? appointment.startAt.toLocaleString("en-IN", {
        dateStyle: "full",
        timeStyle: "short",
        timeZone: "Asia/Kolkata",
      })
    : `${appointment.preferredDate} at ${appointment.preferredTime}`;

  const isClosed = ["CANCELLED", "COMPLETED", "REJECTED", "NO_SHOW"].includes(
    appointment.status
  );
  const minDate = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-black/5">
        <div>
          <Link
            href="/admin/appointments"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#104D38] hover:underline mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            All appointments
          </Link>
          <span className="text-xs font-bold uppercase tracking-widest text-[#5C775F] block">
            Appointment detail
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#242824] tracking-tight">
            {appointment.name}
            {appointment.reference && (
              <span className="ml-3 font-mono text-base font-semibold text-[#104D38]">
                {appointment.reference}
              </span>
            )}
          </h1>
          <div className="mt-2 flex items-center gap-2">
            <span
              className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${statusTone(
                appointment.status
              )}`}
            >
              {APPOINTMENT_STATUS_LABELS[
                appointment.status as keyof typeof APPOINTMENT_STATUS_LABELS
              ] ?? appointment.status}
            </span>
            <span className="text-[11px] text-[#6A716B]">
              Source: {appointment.source === "BOOKING_WIDGET" ? "Website booking" : "Staff entry"}
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main info */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white rounded-2xl border border-black/5 shadow-sm p-6">
            <h2 className="text-sm font-bold text-[#242824] mb-4 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#104D38]" />
              Booking details
            </h2>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 text-sm">
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wider text-[#6A716B]">
                  When
                </dt>
                <dd className="font-semibold text-[#242824]">{when}</dd>
                <dd className="text-[11px] text-[#6A716B]">Asia/Kolkata</dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wider text-[#6A716B]">
                  Service
                </dt>
                <dd className="font-semibold text-[#242824]">
                  {appointment.service || "General Consultation"}
                </dd>
                {appointment.durationMinutes ? (
                  <dd className="text-[11px] text-[#6A716B]">
                    {appointment.durationMinutes} min · {appointment.appointmentType.replace("_", " ")}
                  </dd>
                ) : null}
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wider text-[#6A716B]">
                  Doctor
                </dt>
                <dd className="font-semibold text-[#242824]">
                  {appointment.doctor ? appointment.doctor.name : "Unassigned"}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wider text-[#6A716B]">
                  Patient contact
                </dt>
                <dd className="font-semibold text-[#242824] break-all">{appointment.email}</dd>
                <dd className="text-[11px] text-[#6A716B]">{appointment.phone}</dd>
                {appointment.patient?.customer && (
                  <dd className="text-[11px] text-[#104D38] font-semibold">
                    Registered customer account ✓
                  </dd>
                )}
              </div>
              {appointment.statusReason && (
                <div className="sm:col-span-2">
                  <dt className="text-[11px] font-bold uppercase tracking-wider text-[#6A716B]">
                    Rejection / cancellation reason
                  </dt>
                  <dd className="text-red-700">{appointment.statusReason}</dd>
                </div>
              )}
              {appointment.rescheduleRequest && (
                <div className="sm:col-span-2">
                  <dt className="text-[11px] font-bold uppercase tracking-wider text-[#6A716B]">
                    Patient reschedule request
                  </dt>
                  <dd className="text-blue-700 font-semibold">
                    {appointment.rescheduleRequest}
                  </dd>
                </div>
              )}
            </dl>
          </div>

          {/* Actions */}
          <div className="bg-white rounded-2xl border border-black/5 shadow-sm p-6 space-y-6">
            <h2 className="text-sm font-bold text-[#242824] flex items-center gap-2">
              <Stethoscope className="w-4 h-4 text-[#104D38]" />
              Manage
            </h2>

            {/* Assign */}
            <form action={assignAppointmentDoctorFormAction} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="appointmentId" value={appointment.id} />
              <label className="block">
                <span className="block text-[11px] font-bold uppercase tracking-wider text-[#6A716B] mb-1">
                  Assign doctor
                </span>
                <select
                  name="doctorId"
                  defaultValue={appointment.doctorId ?? "UNASSIGNED"}
                  className="px-3 py-2 rounded-xl border border-gray-200 text-sm font-semibold"
                >
                  <option value="UNASSIGNED">Unassigned</option>
                  {doctors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#E9F1E8] text-[#104D38] text-xs font-bold hover:bg-[#d8e7d6]"
              >
                Assign
              </button>
            </form>

            {/* Status (+ reason for rejection) */}
            <form
              action={adminUpdateAppointmentStatusFormAction}
              className="flex flex-wrap items-end gap-2 border-t border-black/5 pt-4"
            >
              <input type="hidden" name="appointmentId" value={appointment.id} />
              <label className="block">
                <span className="block text-[11px] font-bold uppercase tracking-wider text-[#6A716B] mb-1">
                  Change status
                </span>
                <select
                  name="status"
                  defaultValue={appointment.status}
                  className="px-3 py-2 rounded-xl border border-gray-200 text-sm font-semibold"
                >
                  {APPOINTMENT_STATUSES.map((value) => (
                    <option key={value} value={value}>
                      {APPOINTMENT_STATUS_LABELS[value]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block flex-1 min-w-[200px]">
                <span className="block text-[11px] font-bold uppercase tracking-wider text-[#6A716B] mb-1">
                  Reason (required for Rejected)
                </span>
                <input
                  type="text"
                  name="reason"
                  maxLength={300}
                  placeholder="e.g. doctor unavailable"
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
                />
              </label>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#104D38] text-white text-xs font-bold hover:bg-[#175840]"
              >
                Update status
              </button>
            </form>

            {/* Reschedule */}
            {!isClosed && appointment.doctorId && (
              <form
                action={adminRescheduleAppointmentFormAction}
                className="flex flex-wrap items-end gap-2 border-t border-black/5 pt-4"
              >
                <input type="hidden" name="appointmentId" value={appointment.id} />
                <label className="block">
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-[#6A716B] mb-1">
                    New date
                  </span>
                  <input
                    type="date"
                    name="dateKey"
                    min={minDate}
                    required
                    defaultValue={appointment.startAt ? new Date(appointment.startAt.getTime() + 330 * 60_000).toISOString().slice(0, 10) : appointment.preferredDate}
                    className="px-3 py-2 rounded-xl border border-gray-200 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-[#6A716B] mb-1">
                    New time
                  </span>
                  <input
                    type="time"
                    name="time"
                    required
                    defaultValue={appointment.preferredTime}
                    className="px-3 py-2 rounded-xl border border-gray-200 text-sm"
                  />
                </label>
                <label className="block flex-1 min-w-[160px]">
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-[#6A716B] mb-1">
                    Note (optional)
                  </span>
                  <input
                    type="text"
                    name="note"
                    maxLength={300}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
                  />
                </label>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#104D38] text-white text-xs font-bold hover:bg-[#175840]"
                >
                  <CalendarClock className="w-3.5 h-3.5 inline mr-1" />
                  Reschedule
                </button>
                <p className="w-full text-[11px] text-[#6A716B]">
                  Conflict-checked against the doctor&apos;s availability before saving.
                </p>
              </form>
            )}

            {/* Internal note */}
            <form
              action={addAppointmentNoteFormAction}
              className="flex flex-wrap items-end gap-2 border-t border-black/5 pt-4"
            >
              <input type="hidden" name="appointmentId" value={appointment.id} />
              <label className="block flex-1 min-w-[240px]">
                <span className="block text-[11px] font-bold uppercase tracking-wider text-[#6A716B] mb-1">
                  <MessageSquare className="w-3 h-3 inline mr-1" />
                  Internal note (staff only, never shown to patients)
                </span>
                <textarea
                  name="note"
                  rows={2}
                  maxLength={2000}
                  required
                  placeholder="Add context for the team…"
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
                />
              </label>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-black/5 text-[#242824] text-xs font-bold hover:bg-black/10"
              >
                Add note
              </button>
            </form>
          </div>

          {/* Notes history */}
          {appointment.internalNotes && (
            <div className="bg-white rounded-2xl border border-black/5 shadow-sm p-6">
              <h2 className="text-sm font-bold text-[#242824] mb-3 flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#104D38]" />
                Internal notes
              </h2>
              <pre className="whitespace-pre-wrap text-xs text-[#242824] bg-[#F8F9F6] rounded-xl p-4">
                {appointment.internalNotes}
              </pre>
            </div>
          )}
        </div>

        {/* Sidebar: history */}
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-black/5 shadow-sm p-6">
            <h2 className="text-sm font-bold text-[#242824] mb-4 flex items-center gap-2">
              <History className="w-4 h-4 text-[#104D38]" />
              History
            </h2>
            {history.length === 0 ? (
              <p className="text-xs text-[#6A716B]">No recorded changes yet.</p>
            ) : (
              <ol className="space-y-3">
                {history.map((entry, i) => (
                  <li key={i} className="text-xs border-l-2 border-[#E9F1E8] pl-3">
                    <span className="block font-bold text-[#242824]">
                      {entry.action.replace(/_/g, " ")}
                    </span>
                    <span className="block text-[#6A716B]">{entry.summary}</span>
                    <span className="block text-[10px] text-black/35 mt-0.5">
                      {entry.adminName ?? "System"} ·{" "}
                      {entry.createdAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-black/5 shadow-sm p-6 text-xs space-y-3">
            <h2 className="text-sm font-bold text-[#242824] flex items-center gap-2">
              <User className="w-4 h-4 text-[#104D38]" />
              Quick facts
            </h2>
            <p className="flex items-center gap-2 text-[#6A716B]">
              <Clock className="w-3.5 h-3.5" />
              Created {new Date(appointment.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
            </p>
            <p className="flex items-center gap-2 text-[#6A716B] break-all">
              <Phone className="w-3.5 h-3.5 shrink-0" />
              {appointment.phone}
            </p>
            {appointment.patient?.customer && (
              <Link
                href={`/admin/customers?email=${encodeURIComponent(appointment.patient.customer.email)}`}
                className="inline-flex items-center gap-1 text-[#104D38] font-semibold hover:underline"
              >
                View customer account →
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
