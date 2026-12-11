import React from "react";
import { formatDateTime } from "@/lib/format";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentDoctor } from "@/lib/doctor/auth";
import { getPatientById } from "@/lib/doctor/data";
import { formatDateValue, formatTimeValue } from "@/lib/doctor/dates";
import {
  DoctorPageHeader,
  StatusBadge,
  EmptyState,
  Card,
} from "@/components/doctor/ui";
import { AddClinicalNoteForm } from "@/components/doctor/AppointmentActionForms";
import {
  ArrowLeft,
  Mail,
  Phone,
  CalendarDays,
  FileText,
  ShieldCheck,
  ArrowRight,
} from "lucide-react";

export const revalidate = 0;
export const dynamic = "force-dynamic";

export default async function DoctorPatientDetailPage({
  params,
}: {
  params: { id: string };
}) {
  const doctor = await getCurrentDoctor();
  if (!doctor) redirect("/doctor/unauthorized");

  const patient = await getPatientById(doctor, params.id);
  if (!patient) notFound();

  return (
    <div className="space-y-6">
      <Link
        href="/doctor/patients"
        className="inline-flex items-center gap-1.5 text-xs font-bold text-[#104D38] hover:underline"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        Back to patients
      </Link>

      <DoctorPageHeader
        eyebrow="PATIENT PROFILE"
        title={patient.name}
        description="Information is limited to records connected to your authorized appointments."
      />

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 space-y-6">
          <Card className="p-6">
            <h2 className="text-base font-bold text-[#242824] mb-4">Contact details</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#6A716B]">
                  Email
                </p>
                <p className="font-semibold text-[#242824] break-all inline-flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-[#5C775F]" />
                  {patient.email}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#6A716B]">
                  Phone
                </p>
                <p className="font-semibold text-[#242824] inline-flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-[#5C775F]" />
                  {patient.phone || "Not recorded"}
                </p>
              </div>
            </div>
            <p className="mt-4 text-[11px] text-[#6A716B] bg-[#F8F9F6] border border-black/5 rounded-xl p-3 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-[#104D38] shrink-0 mt-0.5" />
              You can only see patients linked to appointments assigned to you.
              Do not copy patient information into URLs, chat messages, or external tools.
            </p>
          </Card>

          <Card className="overflow-hidden">
            <div className="p-5 border-b border-black/5 flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-[#104D38]" />
              <h2 className="text-base font-bold text-[#242824]">Appointment history</h2>
            </div>
            {patient.appointments.length === 0 ? (
              <EmptyState
                icon={<CalendarDays className="w-5 h-5" />}
                title="No appointments"
                description="No authorized appointment history is available."
              />
            ) : (
              <ul className="divide-y divide-black/5">
                {patient.appointments.map((appointment) => (
                  <li key={appointment.id}>
                    <Link
                      href={`/doctor/appointments/${appointment.id}`}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-4 hover:bg-[#F8F9F6]"
                    >
                      <div>
                        <p className="text-sm font-bold text-[#242824]">
                          {formatDateValue(appointment.preferredDate)} ·{" "}
                          {formatTimeValue(appointment.preferredTime)}
                        </p>
                        <p className="text-[11px] text-[#6A716B]">
                          {appointment.service || "General Consultation"}
                          {doctor.isSuperAdmin && appointment.doctor
                            ? ` · ${appointment.doctor.name}`
                            : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <StatusBadge status={appointment.status} />
                        <ArrowRight className="w-4 h-4 text-[#6A716B]" />
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="p-6">
            <h2 className="text-base font-bold text-[#242824] mb-1 flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#104D38]" />
              Clinical notes
            </h2>
            <p className="text-xs text-[#6A716B] mb-4">
              Only notes you authored (or all notes, for a super administrator) are shown.
            </p>

            {patient.notes.length === 0 ? (
              <EmptyState
                icon={<FileText className="w-5 h-5" />}
                title="No clinical notes"
                description="Add a note if it is clinically appropriate and relevant."
              />
            ) : (
              <ul className="space-y-3 mb-5">
                {patient.notes.map((note) => (
                  <li
                    key={note.id}
                    className="rounded-xl border border-black/5 bg-[#F8F9F6] p-4"
                  >
                    <p className="text-sm text-[#242824] whitespace-pre-wrap">{note.content}</p>
                    <p className="text-[10px] text-[#6A716B] mt-2">
                      {note.doctor?.name || note.authorName} ·{" "}
                      {formatDateTime(note.createdAt)}
                      {note.appointmentId ? " · linked to appointment" : ""}
                    </p>
                  </li>
                ))}
              </ul>
            )}

            <AddClinicalNoteForm patientId={patient.id} />
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="p-6">
            <h2 className="text-sm font-bold text-[#242824] mb-3">Patient summary</h2>
            <dl className="space-y-3 text-xs">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-[#6A716B]">Appointments</dt>
                <dd className="font-bold text-[#242824]">{patient.appointments.length}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-[#6A716B]">Notes</dt>
                <dd className="font-bold text-[#242824]">{patient.notes.length}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-[#6A716B]">Customer account</dt>
                <dd className="font-bold text-[#242824]">
                  {patient.customerId ? "Linked" : "Guest"}
                </dd>
              </div>
            </dl>
          </Card>

          <Card className="p-6">
            <h2 className="text-sm font-bold text-[#242824] mb-2">Privacy reminder</h2>
            <p className="text-[11px] leading-5 text-[#6A716B]">
              Patient information is sensitive. Use it only for care coordination.
              Notes are not sent to WhatsApp or any external messaging service.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
