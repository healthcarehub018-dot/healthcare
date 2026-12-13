/**
 * Availability engine.
 *
 * Pure slot computation first (unit-testable, no I/O), then a thin DB
 * wrapper that gathers the doctor's schedule, time-off and existing
 * appointments. Nothing here is hardcoded: every slot derives from the
 * configured DoctorSchedule row, and every "booked" flag comes from real
 * Appointment rows.
 */
import { prisma } from "@/lib/db";
import type { Prisma } from "@prisma/client";
import { getBookingConfig, type BookingConfig } from "./config";
import {
  addDaysToDateKey,
  compareDateKeys,
  dateKeyOf,
  dateKeyWeekday,
  dayEndUtc,
  dayStartUtc,
  istToUtc,
  timeToMinutes,
} from "./time";

export interface ScheduleWindow {
  startTime: string; // "09:00"
  endTime: string; // "17:00"
  breakStart?: string | null;
  breakEnd?: string | null;
  slotDurationMinutes: number;
}

export interface BusyInterval {
  startAt: Date;
  endAt: Date;
}

export type SlotUnavailableReason = "booked" | "break" | "notice";

export interface Slot {
  /** Asia/Kolkata wall-clock start, "HH:mm". */
  time: string;
  available: boolean;
  reason?: SlotUnavailableReason;
}

export type DayClosedReason =
  | "booking_disabled"
  | "past"
  | "outside_window"
  | "no_schedule"
  | "time_off";

export interface DayAvailability {
  dateKey: string;
  slots: Slot[];
  closedReason?: DayClosedReason;
}

export interface ComputeDaySlotsInput {
  dateKey: string;
  now: Date;
  windows: ScheduleWindow[];
  busy: BusyInterval[];
  config: BookingConfig;
  /** True when the doctor has a full-day absence (holiday/leave). */
  timeOff: boolean;
}

/**
 * Build the slot list for one Asia/Kolkata calendar day.
 *
 * Rules (all deterministic):
 *  - past days, days beyond the advance window and disabled booking → empty
 *  - days without an active schedule → empty (`no_schedule`)
 *  - full-day absence beats the schedule (`time_off`)
 *  - slots overlapping the configured break are shown but disabled
 *  - slots that overlap an existing active appointment are disabled
 *  - slots failing the minimum-notice window are disabled
 *  - back-to-back slots are legal (end == next start is not an overlap)
 */
export function computeDaySlots(input: ComputeDaySlotsInput): DayAvailability {
  const { dateKey, now, windows, busy, config, timeOff } = input;

  if (!config.enabled) return { dateKey, slots: [], closedReason: "booking_disabled" };

  const todayKey = dateKeyOf(now);
  if (compareDateKeys(dateKey, todayKey) < 0) {
    return { dateKey, slots: [], closedReason: "past" };
  }

  const maxKey = addDaysToDateKey(todayKey, config.advanceDays);
  if (maxKey && compareDateKeys(dateKey, maxKey) > 0) {
    return { dateKey, slots: [], closedReason: "outside_window" };
  }

  if (timeOff) return { dateKey, slots: [], closedReason: "time_off" };

  const activeWindows = windows.filter(
    (w) => timeToMinutes(w.startTime) !== null && timeToMinutes(w.endTime) !== null
  );
  if (activeWindows.length === 0) {
    return { dateKey, slots: [], closedReason: "no_schedule" };
  }

  const noticeFloor = new Date(now.getTime() + config.minNoticeHours * 3600_000);
  const slots: Slot[] = [];
  const seen = new Set<string>();

  for (const window of activeWindows) {
    const startMin = timeToMinutes(window.startTime)!;
    const endMin = timeToMinutes(window.endTime)!;
    const duration = Math.max(5, Math.round(window.slotDurationMinutes) || 30);
    const breakStart =
      window.breakStart !== null && window.breakStart !== undefined
        ? timeToMinutes(window.breakStart)
        : null;
    const breakEnd =
      window.breakEnd !== null && window.breakEnd !== undefined
        ? timeToMinutes(window.breakEnd)
        : null;

    for (let cursor = startMin; cursor + duration <= endMin; cursor += duration) {
      const slotEndMin = cursor + duration;
      const time = `${String(Math.floor(cursor / 60)).padStart(2, "0")}:${String(
        cursor % 60
      ).padStart(2, "0")}`;
      if (seen.has(time)) continue;
      seen.add(time);

      const startAt = istToUtc(dateKey, time);
      if (!startAt) continue;
      const endAt = new Date(startAt.getTime() + duration * 60_000);

      // Minimum notice: applies from "now" forward (mainly same-day slots).
      if (startAt.getTime() <= noticeFloor.getTime()) {
        slots.push({ time, available: false, reason: "notice" });
        continue;
      }

      // Configured break window.
      if (
        breakStart !== null &&
        breakEnd !== null &&
        cursor < breakEnd &&
        slotEndMin > breakStart
      ) {
        slots.push({ time, available: false, reason: "break" });
        continue;
      }

      // Overlap with an existing active appointment (end == start is fine).
      const overlaps = busy.some(
        (interval) => startAt < interval.endAt && interval.startAt < endAt
      );
      if (overlaps) {
        slots.push({ time, available: false, reason: "booked" });
        continue;
      }

      slots.push({ time, available: true });
    }
  }

  slots.sort((a, b) => a.time.localeCompare(b.time));
  return { dateKey, slots };
}

/** Statuses that occupy a slot (mirrors the DB exclusion constraint). */
export const BLOCKING_STATUSES = [
  "REQUESTED",
  "CONFIRMED",
  "RESCHEDULE_REQUESTED",
] as const;

export interface DoctorDayContext {
  windows: ScheduleWindow[];
  busy: BusyInterval[];
  timeOff: boolean;
}

/** Loads schedule + absence + busy intervals for one doctor/day from the DB. */
export async function loadDoctorDayContext(
  doctorId: string,
  dateKey: string,
  // A transaction client when called inside the booking transaction, so the
  // availability re-check runs under the same advisory lock as the insert.
  client: Prisma.TransactionClient | typeof prisma = prisma
): Promise<DoctorDayContext> {
  const weekday = dateKeyWeekday(dateKey);
  const dayStart = dayStartUtc(dateKey);
  const dayEnd = dayEndUtc(dateKey);
  if (weekday === null || !dayStart || !dayEnd) {
    return { windows: [], busy: [], timeOff: false };
  }

  const [schedules, timeOff, appointments] = await Promise.all([
    client.doctorSchedule.findMany({
      where: { doctorId, weekday, active: true },
      select: {
        startTime: true,
        endTime: true,
        breakStart: true,
        breakEnd: true,
        slotDurationMinutes: true,
      },
    }),
    client.doctorTimeOff.findUnique({
      where: { doctorId_date: { doctorId, date: dateKey } },
      select: { id: true },
    }),
    client.appointment.findMany({
      where: {
        doctorId,
        status: { in: [...BLOCKING_STATUSES] },
        startAt: { gte: dayStart, lt: dayEnd },
      },
      select: { startAt: true, endAt: true },
    }),
  ]);

  return {
    windows: schedules.map((row) => ({
      startTime: row.startTime,
      endTime: row.endTime,
      breakStart: row.breakStart,
      breakEnd: row.breakEnd,
      slotDurationMinutes: row.slotDurationMinutes,
    })),
    busy: appointments
      .filter((row) => row.startAt !== null && row.endAt !== null)
      .map((row) => ({ startAt: row.startAt as Date, endAt: row.endAt as Date })),
    timeOff: timeOff !== null,
  };
}

/** Full availability for one doctor/day (used by GET /api/booking/availability). */
export async function getDoctorDayAvailability(
  doctorId: string,
  dateKey: string,
  now: Date = new Date()
): Promise<DayAvailability> {
  const [config, context] = await Promise.all([
    getBookingConfig(),
    loadDoctorDayContext(doctorId, dateKey),
  ]);
  return computeDaySlots({
    dateKey,
    now,
    windows: context.windows,
    busy: context.busy,
    config,
    timeOff: context.timeOff,
  });
}

export interface NextAvailable {
  dateKey: string;
  time: string;
}

/**
 * First available slot for a doctor inside the booking window — powers the
 * "Next available" hint on the doctor step. Reads day by day (bounded by the
 * advance window) and stops at the first open slot.
 */
export async function findNextAvailable(
  doctorId: string,
  now: Date = new Date(),
  horizonDays = 14
): Promise<NextAvailable | null> {
  const config = await getBookingConfig();
  if (!config.enabled) return null;
  const todayKey = dateKeyOf(now);
  const searchDays = Math.min(horizonDays, config.advanceDays);

  for (let offset = 0; offset < searchDays; offset += 1) {
    const dateKey = addDaysToDateKey(todayKey, offset);
    if (!dateKey) continue;
    const day = await getDoctorDayAvailability(doctorId, dateKey, now);
    const open = day.slots.find((slot) => slot.available);
    if (open) return { dateKey, time: open.time };
  }
  return null;
}
