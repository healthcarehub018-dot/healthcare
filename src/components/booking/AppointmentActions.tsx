"use client";

/**
 * Patient controls for one appointment: cancel (with confirmation) and a
 * reschedule request (date/time + note). Both call POST /api/booking/manage
 * which re-checks ownership and the configured rules server-side — the props
 * here only decide whether to show the buttons.
 */
import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Loader2, XCircle } from "lucide-react";

interface Props {
  appointmentId: string;
  canCancel: boolean;
  canReschedule: boolean;
}

type Mode = "none" | "cancel" | "reschedule";

export function AppointmentActions({ appointmentId, canCancel, canReschedule }: Props) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("none");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  // Reschedule form state (IST calendar date + time).
  const [dateKey, setDateKey] = useState("");
  const [time, setTime] = useState("");
  const [note, setNote] = useState("");

  const minDate = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

  async function post(body: Record<string, unknown>, successMessage: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/booking/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ appointmentId, ...body }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Something went wrong. Please try again.");
        return;
      }
      setDone(successMessage);
      setMode("none");
      router.refresh();
    } catch {
      setError("Network error — please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <p className="mt-4 rounded-lg bg-[#E9F1E8] px-3 py-2 text-xs font-medium text-[#104D38]">
        {done}
      </p>
    );
  }

  if (!canCancel && !canReschedule) return null;

  return (
    <div className="mt-4 border-t border-black/5 pt-4">
      <div className="flex flex-wrap gap-2">
        {canReschedule && (
          <button
            type="button"
            onClick={() => setMode(mode === "reschedule" ? "none" : "reschedule")}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-black/15 px-3 py-2 text-xs font-semibold text-[#242824] transition hover:border-black/30 disabled:opacity-50"
          >
            <CalendarClock className="h-3.5 w-3.5" aria-hidden />
            Request reschedule
          </button>
        )}
        {canCancel && (
          <button
            type="button"
            onClick={() => setMode(mode === "cancel" ? "none" : "cancel")}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-600 transition hover:border-red-400 disabled:opacity-50"
          >
            <XCircle className="h-3.5 w-3.5" aria-hidden />
            Cancel appointment
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </p>
      )}

      {mode === "cancel" && (
        <div className="mt-3 rounded-xl border border-red-100 bg-red-50/50 p-4">
          <p className="text-sm font-semibold text-red-700">Cancel this appointment?</p>
          <p className="mt-1 text-xs text-red-600/80">
            The time slot will be released for other patients. This cannot be undone —
            you&apos;d need to book again.
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => post({ action: "cancel" }, "Appointment cancelled.")}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-red-700 disabled:opacity-60"
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
              Yes, cancel it
            </button>
            <button
              type="button"
              onClick={() => setMode("none")}
              disabled={busy}
              className="rounded-lg border border-black/15 px-4 py-2 text-xs font-semibold text-[#242824] transition hover:border-black/30 disabled:opacity-50"
            >
              Keep it
            </button>
          </div>
        </div>
      )}

      {mode === "reschedule" && (
        <div className="mt-3 rounded-xl border border-black/10 bg-black/[0.02] p-4">
          <p className="text-sm font-semibold text-[#242824]">Request a new time</p>
          <p className="mt-0.5 text-xs text-black/50">
            Our team will confirm the change — your current appointment stays active
            until then.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-black/60" htmlFor={`rd-${appointmentId}`}>
                Preferred date
              </label>
              <input
                id={`rd-${appointmentId}`}
                type="date"
                value={dateKey}
                min={minDate}
                onChange={(e) => setDateKey(e.target.value)}
                className="w-full rounded-lg border border-black/12 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-black/60" htmlFor={`rt-${appointmentId}`}>
                Preferred time
              </label>
              <input
                id={`rt-${appointmentId}`}
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full rounded-lg border border-black/12 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="mt-3">
            <label className="mb-1 block text-xs font-semibold text-black/60" htmlFor={`rn-${appointmentId}`}>
              Note (optional)
            </label>
            <input
              id={`rn-${appointmentId}`}
              type="text"
              value={note}
              maxLength={300}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. any morning works better"
              className="w-full rounded-lg border border-black/12 px-3 py-2 text-sm"
            />
          </div>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() =>
                dateKey && time
                  ? post(
                      { action: "reschedule", dateKey, time, note: note || undefined },
                      "Reschedule requested — we'll confirm shortly."
                    )
                  : setError("Pick a preferred date and time.")
              }
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#104D38] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#0C3D2C] disabled:opacity-60"
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
              Send request
            </button>
            <button
              type="button"
              onClick={() => setMode("none")}
              disabled={busy}
              className="rounded-lg border border-black/15 px-4 py-2 text-xs font-semibold text-[#242824] transition hover:border-black/30 disabled:opacity-50"
            >
              Back
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
