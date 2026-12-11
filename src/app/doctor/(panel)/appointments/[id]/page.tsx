import React from "react";
import { formatDateTime } from "@/lib/format";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentDoctor } from "@/lib/doctor/auth";
import { getAppointmentById } from "@/lib/doctor/data";
import {
  formatDateValue,
  formatTimeValue,
  parseDateKey,
} from "@/lib/doctor/dates";
import {
  DoctorPageHeader,
  StatusBadge,
  Card,
  EmptyState,
} from "@/components/doctor/ui";
import {
  AppointmentStatusForm,
  RescheduleForm,
  AddClinicalNoteForm,
} from "@/components/doctor/AppointmentActionForms";
import {
  ArrowLeft,
  CalendarDays,
  Clock,
  Mail,
  Phone,
  UserRound,
  Stethoscope,
  FileText,
  History,
} from "lucide-react";

export const revalidate = 0;
export const dynamic = "force-dynamic";

export default async function DoctorAppointmentDetailPage({
  params,
}: {
  params: { id: string };
}) {
  const doctor = await getCurrentDoctor();
  if (!doctor) redirect("/doctor/unauthorized");

  const appointment = await getAppointmentById(doctor, params.id);
  if (!appointment) notFound();

  const activity = await prisma.auditLog.findMany({
    where: { entityType: "APPOINTMENT", entityId: appointment.id },
    orderBy: { createdAt: "desc" },
    take: 10,
  });

  const dateKey = parseDateKey(appointment.preferredDate);
  const timeValue = /^([01]\d|2[0-3]):[0-5]\d$/.test(appointment.preferredTime)
    ? appointment.preferredTime
    : "";

  return (
    <div className="space-y-6">
      <Link
        href="/doctor/appointments"
        className="inline-flex items-center gap-1.5 text-xs font-bold text-[#104D38] hover:underline"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        Back to appointments
      </Link>

      <DoctorPageHeader
        eyebrow="APPOINTMENT DETAILS"
        title={appointment.name}
        description={
          appointment.service
            ? `${appointment.service} · ${formatDateValue(appointment.preferredDate)} at ${formatTimeValue(appointment.preferredTime)}`
            : `${formatDateValue(appointment.preferredDate)} at ${formatTimeValue(appointment.preferredTime)}`
        }
        actions={<StatusBadge status={appointment.status} />}
      />

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 space-y-6">
          <Card className="p-6">
            <h2 className="text-base font-bold text-[#242824] mb-4 flex items-center gap-2">
              <UserRound className="w-4 h-4 text-[#104D38]" />
              Patient
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#6A716B]">
                  Name
                </p>
                <p className="font-semibold text-[#242824]">{appointment.name}</p>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#6A716B]">
                  Email
                </p>
                <p className="font-semibold text-[#242824] break-all inline-flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-[#5C775F]" />
                  {appointment.email}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#6A716B]">
                  Phone
                </p>
                <p className="font-semibold text-[#242824] inline-flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-[#5C775F]" />
                  {appointment.phone}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#6A716B]">
                  Patient record
                </p>
                {appointment.patientId ? (
                  <Link
                    href={`/doctor/patients/${appointment.patientId}`}
                    className="font-semibold text-[#104D38] hover:underline"
                  >
                    Open patient profile
                  </Link>
                ) : (
                  <p className="text-[#6A716B]">Not linked by an administrator yet</p>
                )}
              </div>
            </div>
          </Card>

          <Card className="p-6">
            <h2 className="text-base font-bold text-[#242824] mb-4 flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-[#104D38]" />
              Appointment
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#6A716B]">
                  Date
                </p>
                <p className="font-semibold text-[#242824]">
                  {formatDateValue(appointment.preferredDate)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#6A716B]">
                  Time
                </p>
                <p className="font-semibold text-[#242824] inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#5C775F]" />
                  {formatTimeValue(appointment.preferredTime)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#6A716B]">
                  Service
                </p>
                <p className="font-semibold text-[#242824]">
                  {appointment.service || "General Consultation"}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#6A716B]">
                  Doctor
                </p>
                <p className="font-semibold text-[#242824] inline-flex items-center gap-1.5">
                  <Stethoscope className="w-3.5 h-3.5 text-[#5C775F]" />
                  {appointment.doctor?.name || "Unassigned"}
                </p>
              </div>
            </div>
          </Card>

          <Card className="p-6">
            <h2 className="text-base font-bold text-[#242824] mb-1 flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#104D38]" />
              Clinical notes
            </h2>
            <p className="text-xs text-[#6A716B] mb-4">
              Notes are visible only to the authoring doctor and super administrators.
            </p>

            {appointment.notes.length === 0 ? (
              <EmptyState
                icon={<FileText className="w-5 h-5" />}
                title="No clinical notes"
                description="Add a note after the consultation if appropriate."
              />
            ) : (
              <ul className="space-y-3 mb-5">
                {appointment.notes.map((note) => (
                  <li
                    key={note.id}
                    className="rounded-xl border border-black/5 bg-[#F8F9F6] p-4"
                  >
                    <p className="text-sm text-[#242824] whitespace-pre-wrap">{note.content}</p>
                    <p className="text-[10px] text-[#6A716B] mt-2">
                      {note.doctor?.name || note.authorName} ·{" "}
                      {formatDateTime(note.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            )}

            {appointment.patientId ? (
              <AddClinicalNoteForm
                patientId={appointment.patientId}
                appointmentId={appointment.id}
              />
            ) : (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
                A patient record must be linked before clinical notes can be added.
                Ask an administrator to assign this appointment from Admin → Appointments.
              </p>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="p-6">
            <h2 className="text-sm font-bold text-[#242824] mb-3">Update status</h2>
            <AppointmentStatusForm
              appointmentId={appointment.id}
              currentStatus={appointment.status}
            />
          </Card>

          <Card className="p-6">
            <h2 className="text-sm font-bold text-[#242824] mb-3">Reschedule</h2>
            <RescheduleForm
              appointmentId={appointment.id}
              defaultDate={dateKey ?? ""}
              defaultTime={timeValue}
            />
          </Card>

          <Card className="overflow-hidden">
            <div className="p-5 border-b border-black/5 flex items-center gap-2">
              <History className="w-4 h-4 text-[#104D38]" />
              <h2 className="text-sm font-bold text-[#242824]">Activity</h2>
            </div>
            {activity.length === 0 ? (
              <p className="p-5 text-xs text-[#6A716B]">No activity recorded yet.</p>
            ) : (
              <ul className="divide-y divide-black/5">
                {activity.map((entry) => (
                  <li key={entry.id} className="p-4">
                    <p className="text-xs font-semibold text-[#242824]">{entry.summary}</p>
                    <p className="text-[10px] text-[#6A716B] mt-0.5">
                      {entry.adminName || "System"} ·{" "}
                      {formatDateTime(entry.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
