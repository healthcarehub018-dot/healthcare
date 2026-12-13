/**
 * Booking time helpers.
 *
 * All patient-facing booking times are Asia/Kolkata wall-clock strings
 * ("YYYY-MM-DD" / "HH:mm"). Asia/Kolkata has no daylight-saving rules, so a
 * fixed +05:30 offset is exact and needs no tz database.
 */

/** IANA zone used for every booking display and conversion. */
export const BOOKING_TIME_ZONE = "Asia/Kolkata";
export const IST_OFFSET_MINUTES = 330; // UTC+05:30

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^(\d{2}):(\d{2})$/;

/** True for a well-formed YYYY-MM-DD calendar date. */
export function isValidDateKey(value: string): boolean {
  const match = DATE_KEY_RE.exec(value);
  if (!match) return false;
  const [, y, m, d] = match;
  const year = Number(y);
  const month = Number(m);
  const day = Number(d);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  // Reject impossible days (31 Feb etc.).
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

/** True for a well-formed 24h HH:mm time. */
export function isValidTimeKey(value: string): boolean {
  const match = TIME_RE.exec(value);
  if (!match) return false;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours <= 23 && minutes <= 59;
}

/** Minutes since midnight for an HH:mm string (null when invalid). */
export function timeToMinutes(value: string): number | null {
  if (!isValidTimeKey(value)) return null;
  const match = TIME_RE.exec(value)!;
  return Number(match[1]) * 60 + Number(match[2]);
}

/** Weekday of a calendar date, 0 = Sunday … 6 = Saturday. */
export function dateKeyWeekday(dateKey: string): number | null {
  if (!isValidDateKey(dateKey)) return null;
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** The Asia/Kolkata calendar date (YYYY-MM-DD) for an instant. */
export function dateKeyOf(instant: Date): string {
  const ist = new Date(instant.getTime() + IST_OFFSET_MINUTES * 60_000);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const d = String(ist.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** "YYYY-MM-DD" + "HH:mm" (Asia/Kolkata) → the UTC instant it represents. */
export function istToUtc(dateKey: string, time: string): Date | null {
  if (!isValidDateKey(dateKey) || !isValidTimeKey(time)) return null;
  const epoch = Date.parse(`${dateKey}T${time}:00+05:30`);
  if (Number.isNaN(epoch)) return null;
  return new Date(epoch);
}

/** The UTC instant at 00:00 Asia/Kolkata of a calendar date. */
export function dayStartUtc(dateKey: string): Date | null {
  return istToUtc(dateKey, "00:00");
}

/** First instant of the NEXT Asia/Kolkata calendar day (exclusive bound). */
export function dayEndUtc(dateKey: string): Date | null {
  const start = dayStartUtc(dateKey);
  if (!start) return null;
  return new Date(start.getTime() + 24 * 60 * 60 * 1000);
}

/** Add whole days to a YYYY-MM-DD key (pure, no timezone surprises). */
export function addDaysToDateKey(dateKey: string, days: number): string | null {
  if (!isValidDateKey(dateKey)) return null;
  const [y, m, d] = dateKey.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + days));
  const ny = next.getUTCFullYear();
  const nm = String(next.getUTCMonth() + 1).padStart(2, "0");
  const nd = String(next.getUTCDate()).padStart(2, "0");
  return `${ny}-${nm}-${nd}`;
}

/** -1 / 0 / 1 comparison of two calendar dates (null-safe ordering). */
export function compareDateKeys(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}
