"use client";

import React, { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  addClinicalNoteAction,
  rescheduleAppointmentAction,
  updateAppointmentStatusAction,
} from "@/actions/doctor";
import {
  APPOINTMENT_STATUSES,
  APPOINTMENT_STATUS_LABELS,
  canTransitionAppointmentStatus,
} from "@/lib/doctor/access";
import { AlertCircle, CheckCircle2, Loader2, Save } from "lucide-react";

function ResultMessage({ error, success }: { error?: string; success?: string }) {
  if (!error && !success) return null;
  return (
    <div
      role="status"
      className={`p-3 rounded-xl text-xs flex items-start gap-2 ${
        error
          ? "bg-red-50 border border-red-200 text-red-700"
          : "bg-emerald-50 border border-emerald-200 text-emerald-800"
      }`}
    >
      {error ? (
        <AlertCircle className="w-4 h-4 shrink-0" />
      ) : (
        <CheckCircle2 className="w-4 h-4 shrink-0" />
      )}
      <span>{error || success}</span>
    </div>
  );
}

export function AppointmentStatusForm({
  appointmentId,
  currentStatus,
}: {
  appointmentId: string;
  currentStatus: string;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [pending, startTransition] = useTransition();

  const allowed = APPOINTMENT_STATUSES.filter((status) =>
    canTransitionAppointmentStatus(currentStatus, status)
  );

  function submit(nextStatus: string) {
    setError("");
    setSuccess("");
    const formData = new FormData();
    formData.append("id", appointmentId);
    formData.append("status", nextStatus);
    startTransition(async () => {
      const result = await updateAppointmentStatusAction(formData);
      if (!result.success) {
        setError(result.error || "Could not update the status.");
        return;
      }
      setSuccess(`Status updated to ${APPOINTMENT_STATUS_LABELS[nextStatus as keyof typeof APPOINTMENT_STATUS_LABELS] ?? nextStatus}.`);
      router.refresh();
    });
  }

  if (allowed.length === 0) {
    return (
      <p className="text-xs text-[#6A716B]">
        This appointment is {APPOINTMENT_STATUS_LABELS[currentStatus as keyof typeof APPOINTMENT_STATUS_LABELS] ?? currentStatus.toLowerCase()} and cannot be changed.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <ResultMessage error={error} success={success} />
      <div className="flex flex-wrap gap-2">
        {allowed.map((status) => (
          <button
            key={status}
            type="button"
            disabled={pending}
            onClick={() => submit(status)}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold disabled:opacity-60 ${
              status === "CANCELLED"
                ? "bg-red-50 text-red-700 border border-red-200 hover:bg-red-100"
                : status === "COMPLETED"
                ? "bg-[#104D38] text-white hover:bg-[#175840]"
                : "bg-[#E9F1E8] text-[#104D38] border border-[#cfe2cc] hover:bg-[#d8e7d6]"
            }`}
          >
            {pending ? "Saving..." : `Mark ${APPOINTMENT_STATUS_LABELS[status].toLowerCase()}`}
          </button>
        ))}
      </div>
    </div>
  );
}

export function RescheduleForm({
  appointmentId,
  defaultDate,
  defaultTime,
}: {
  appointmentId: string;
  defaultDate: string;
  defaultTime: string;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setError("");
    setSuccess("");
    startTransition(async () => {
      const result = await rescheduleAppointmentAction(formData);
      if (!result.success) {
        setError(result.error || "Could not reschedule the appointment.");
        return;
      }
      setSuccess("Appointment rescheduled.");
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <input type="hidden" name="id" value={appointmentId} />
      <ResultMessage error={error} success={success} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label
            htmlFor="reschedule-date"
            className="block text-[11px] font-bold uppercase tracking-wider text-[#242824] mb-1"
          >
            New date
          </label>
          <input
            id="reschedule-date"
            type="date"
            name="preferredDate"
            defaultValue={defaultDate}
            required
            className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#104D38]"
          />
        </div>
        <div>
          <label
            htmlFor="reschedule-time"
            className="block text-[11px] font-bold uppercase tracking-wider text-[#242824] mb-1"
          >
            New time
          </label>
          <input
            id="reschedule-time"
            type="time"
            name="preferredTime"
            defaultValue={defaultTime}
            required
            className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#104D38]"
          />
        </div>
      </div>
      <button
        type="submit"
        disabled={pending}
        className="px-4 py-2.5 rounded-xl bg-[#104D38] text-white text-xs font-bold hover:bg-[#175840] disabled:opacity-60 inline-flex items-center gap-2"
      >
        {pending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
        Save new slot
      </button>
    </form>
  );
}

export function AddClinicalNoteForm({
  patientId,
  appointmentId,
}: {
  patientId: string;
  appointmentId?: string;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    setError("");
    setSuccess("");
    startTransition(async () => {
      const result = await addClinicalNoteAction(formData);
      if (!result.success) {
        setError(result.error || "Could not save the note.");
        return;
      }
      setSuccess("Clinical note saved.");
      form.reset();
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <input type="hidden" name="patientId" value={patientId} />
      {appointmentId && (
        <input type="hidden" name="appointmentId" value={appointmentId} />
      )}
      <ResultMessage error={error} success={success} />
      <div>
        <label
          htmlFor="clinical-note"
          className="block text-[11px] font-bold uppercase tracking-wider text-[#242824] mb-1"
        >
          Clinical note
        </label>
        <textarea
          id="clinical-note"
          name="content"
          rows={4}
          required
          minLength={5}
          maxLength={5000}
          placeholder="Record only information relevant to this consultation. Do not include passwords or unrelated personal data."
          className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#104D38]"
        />
      </div>
      <button
        type="submit"
        disabled={pending}
        className="px-4 py-2.5 rounded-xl bg-[#104D38] text-white text-xs font-bold hover:bg-[#175840] disabled:opacity-60"
      >
        {pending ? "Saving..." : "Save note"}
      </button>
    </form>
  );
}
