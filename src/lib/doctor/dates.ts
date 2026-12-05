/**
 * Appointment date helpers.
 *
 * The existing Appointment model stores preferredDate/preferredTime as free
 * text. We therefore parse defensively and fall back to displaying the raw
 * value rather than inventing a date. Date keys are ISO `YYYY-MM-DD` so they
 * can also be compared as strings in Postgres.
 */

export const DOCTOR_TIME_ZONE = process.env.DOCTOR_TIME_ZONE || "Asia/Kolkata";

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})/;
const DMY_DATE = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/;

/** Today's date key in the clinic timezone. */
export function todayKey(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: DOCTOR_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Normalise a stored preferredDate to YYYY-MM-DD, or null if unparseable. */
export function parseDateKey(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  const iso = ISO_DATE.exec(trimmed);
  if (iso) {
    const key = `${iso[1]}-${iso[2]}-${iso[3]}`;
    return isValidKey(key) ? key : null;
  }

  const dmy = DMY_DATE.exec(trimmed);
  if (dmy) {
    const day = dmy[1].padStart(2, "0");
    const month = dmy[2].padStart(2, "0");
    const key = `${dmy[3]}-${month}-${day}`;
    return isValidKey(key) ? key : null;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: DOCTOR_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(parsed);
}

function isValidKey(key: string): boolean {
  const date = new Date(`${key}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === key;
}

export function addDaysKey(key: string, days: number): string {
  const date = new Date(`${key}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Monday-based week start. */
export function startOfWeekKey(key: string): string {
  const date = new Date(`${key}T12:00:00Z`);
  const day = date.getUTCDay(); // 0 = Sunday
  const offset = day === 0 ? -6 : 1 - day;
  return addDaysKey(key, offset);
}

export function weekKeys(startKey: string): string[] {
  return Array.from({ length: 7 }, (_, index) => addDaysKey(startKey, index));
}

export function formatDateKey(
  key: string,
  options: Intl.DateTimeFormatOptions = {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }
): string {
  const date = new Date(`${key}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return key;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    ...options,
  }).format(date);
}

export function formatDateValue(value: string): string {
  const key = parseDateKey(value);
  return key ? formatDateKey(key) : value;
}

/** Render HH:mm as a friendly 12-hour time; otherwise return the raw value. */
export function formatTimeValue(value: string | null | undefined): string {
  if (!value) return "Time not set";
  const trimmed = value.trim();
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(trimmed);
  if (!match) return trimmed;
  const hours = Number(match[1]);
  const minutes = match[2];
  if (hours > 23) return trimmed;
  const suffix = hours >= 12 ? "PM" : "AM";
  const display = hours % 12 === 0 ? 12 : hours % 12;
  return `${display}:${minutes} ${suffix}`;
}

export function relativeDayLabel(key: string, today: string = todayKey()): string {
  if (key === today) return "Today";
  if (key === addDaysKey(today, 1)) return "Tomorrow";
  if (key === addDaysKey(today, -1)) return "Yesterday";
  return formatDateKey(key);
}
