"use client";

/**
 * Weekly schedule + absence editor for one doctor.
 *
 * Each day row posts to a server action that re-validates the window and
 * checks existing appointments — a warning (never a silent change) is shown
 * when the new hours exclude already-booked slots. Existing appointments are
 * never modified by these forms.
 */
import React, { useState } from "react";
import {
  addDoctorTimeOffAction,
  deleteDoctorDayScheduleAction,
  removeDoctorTimeOffAction,
  saveDoctorDayScheduleAction,
} from "@/actions/doctor-schedule";
import { AlertTriangle, CheckCircle2, Loader2, Plus, Trash2 } from "lucide-react";

interface ScheduleRow {
  weekday: number;
  startTime: string;
  endTime: string;
  breakStart: string | null;
  breakEnd: string | null;
  slotDurationMinutes: number;
  active: boolean;
}

interface TimeOffRow {
  date: string;
  reason: string | null;
}

interface Props {
  doctorId: string;
  schedules: ScheduleRow[];
  timeOffs: TimeOffRow[];
}

const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

const DEFAULT_START = "09:00";
const DEFAULT_END = "17:00";
const DEFAULT_SLOT = 30;

export function DoctorScheduleManager({ doctorId, schedules, timeOffs }: Props) {
  const [notice, setNotice] = useState<{ tone: "ok" | "warn"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: (fd: FormData) => Promise<{ success: boolean; error?: string; warning?: string }>, fd: FormData) {
    setBusy(true);
    setNotice(null);
    try {
      const result = await action(fd);
      if (!result.success) {
        setNotice({ tone: "warn", text: result.error || "Something went wrong." });
      } else if (result.warning) {
        setNotice({ tone: "warn", text: result.warning });
      } else {
        setNotice({ tone: "ok", text: "Saved." });
      }
    } catch {
      setNotice({ tone: "warn", text: "Network error — please try again." });
    } finally {
      setBusy(false);
    }
  }

  const byWeekday = new Map(schedules.map((s) => [s.weekday, s]));

  return (
    <div className="space-y-6">
      {notice && (
        <p
          role="status"
          className={`flex items-start gap-2 rounded-xl px-4 py-3 text-xs font-semibold ${
            notice.tone === "ok"
              ? "bg-[#E9F1E8] text-[#104D38]"
              : "bg-amber-50 text-amber-800 border border-amber-200"
          }`}
        >
          {notice.tone === "ok" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden />
          )}
          <span>{notice.text}</span>
        </p>
      )}

      {/* Weekly hours */}
      <div>
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#6A716B] mb-3">
          Working hours (Asia/Kolkata)
        </h3>
        <div className="space-y-2">
          {WEEKDAYS.map((label, weekday) => {
            const row = byWeekday.get(weekday);
            return (
              <form
                key={label}
                action={(fd) => run(saveDoctorDayScheduleAction, fd)}
                className="grid grid-cols-2 sm:grid-cols-[110px_repeat(5,1fr)_auto] gap-2 items-end rounded-xl border border-black/5 bg-[#F8F9F6]/60 p-3"
              >
                <input type="hidden" name="doctorId" value={doctorId} />
                <input type="hidden" name="weekday" value={weekday} />
                <label className="block">
                  <span className="block text-[10px] font-bold text-[#6A716B] mb-1">{label}</span>
                  <span className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      name="active"
                      defaultChecked={row?.active ?? false}
                      className="rounded"
                      title="Working day"
                    />
                    <span className="text-[10px] text-[#6A716B]">Open</span>
                  </span>
                </label>
                <label className="block">
                  <span className="block text-[10px] font-bold text-[#6A716B] mb-1">Start</span>
                  <input
                    type="time"
                    name="startTime"
                    defaultValue={row?.startTime ?? DEFAULT_START}
                    className="w-full px-2 py-1.5 rounded-lg border border-gray-200 text-xs"
                  />
                </label>
                <label className="block">
                  <span className="block text-[10px] font-bold text-[#6A716B] mb-1">End</span>
                  <input
                    type="time"
                    name="endTime"
                    defaultValue={row?.endTime ?? DEFAULT_END}
                    className="w-full px-2 py-1.5 rounded-lg border border-gray-200 text-xs"
                  />
                </label>
                <label className="block">
                  <span className="block text-[10px] font-bold text-[#6A716B] mb-1">Break from</span>
                  <input
                    type="time"
                    name="breakStart"
                    defaultValue={row?.breakStart ?? ""}
                    className="w-full px-2 py-1.5 rounded-lg border border-gray-200 text-xs"
                  />
                </label>
                <label className="block">
                  <span className="block text-[10px] font-bold text-[#6A716B] mb-1">Break to</span>
                  <input
                    type="time"
                    name="breakEnd"
                    defaultValue={row?.breakEnd ?? ""}
                    className="w-full px-2 py-1.5 rounded-lg border border-gray-200 text-xs"
                  />
                </label>
                <label className="block">
                  <span className="block text-[10px] font-bold text-[#6A716B] mb-1">Slot (min)</span>
                  <input
                    type="number"
                    name="slotDurationMinutes"
                    min={5}
                    max={240}
                    defaultValue={row?.slotDurationMinutes ?? DEFAULT_SLOT}
                    className="w-full px-2 py-1.5 rounded-lg border border-gray-200 text-xs"
                  />
                </label>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-3 py-1.5 rounded-lg bg-[#104D38] text-white text-[10px] font-bold hover:bg-[#175840] disabled:opacity-50"
                >
                  {busy ? <Loader2 className="w-3 h-3 animate-spin" aria-hidden /> : "Save"}
                </button>
              </form>
            );
          })}
        </div>
        <p className="mt-2 text-[11px] text-[#6A716B]">
          Days without an active schedule show no bookable slots. Changes never
          alter existing appointments — conflicts are flagged for you to resolve.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {schedules
            .filter((s) => s.active)
            .sort((a, b) => a.weekday - b.weekday)
            .map((s) => (
              <form
                key={`del-${s.weekday}`}
                action={(fd) => run(deleteDoctorDayScheduleAction, fd)}
                className="inline"
              >
                <input type="hidden" name="doctorId" value={doctorId} />
                <input type="hidden" name="weekday" value={s.weekday} />
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1 rounded-lg border border-black/10 px-2 py-1 text-[10px] font-semibold text-[#6A716B] hover:border-red-300 hover:text-red-600 disabled:opacity-50"
                  title={`Remove ${WEEKDAYS[s.weekday]} schedule`}
                >
                  <Trash2 className="w-3 h-3" aria-hidden />
                  {WEEKDAYS[s.weekday].slice(0, 3)}
                </button>
              </form>
            ))}
        </div>
      </div>

      {/* Absences */}
      <div className="border-t border-black/5 pt-5">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#6A716B] mb-3">
          Holidays &amp; leave (full days)
        </h3>

        <form
          action={(fd) => run(addDoctorTimeOffAction, fd)}
          className="flex flex-wrap items-end gap-2 mb-3"
        >
          <input type="hidden" name="doctorId" value={doctorId} />
          <label className="block">
            <span className="block text-[10px] font-bold text-[#6A716B] mb-1">Date</span>
            <input
              type="date"
              name="date"
              required
              className="px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs"
            />
          </label>
          <label className="block flex-1 min-w-[160px]">
            <span className="block text-[10px] font-bold text-[#6A716B] mb-1">Reason</span>
            <input
              type="text"
              name="reason"
              maxLength={200}
              placeholder="e.g. conference"
              className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs"
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#104D38] text-white text-[10px] font-bold hover:bg-[#175840] disabled:opacity-50"
          >
            <Plus className="w-3 h-3" aria-hidden />
            Add
          </button>
        </form>

        {timeOffs.length === 0 ? (
          <p className="text-[11px] text-[#6A716B]">No absences recorded.</p>
        ) : (
          <ul className="space-y-1.5">
            {timeOffs.map((t) => (
              <li
                key={t.date}
                className="flex items-center justify-between gap-2 rounded-lg bg-amber-50 border border-amber-100 px-3 py-2 text-xs"
              >
                <span className="font-semibold text-amber-800">
                  {t.date}
                  {t.reason ? <span className="font-normal"> — {t.reason}</span> : null}
                </span>
                <form action={(fd) => run(removeDoctorTimeOffAction, fd)}>
                  <input type="hidden" name="doctorId" value={doctorId} />
                  <input type="hidden" name="date" value={t.date} />
                  <button
                    type="submit"
                    disabled={busy}
                    className="text-red-600 hover:underline disabled:opacity-50"
                    title="Remove absence"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden />
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
