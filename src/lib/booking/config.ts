/**
 * Booking configuration.
 *
 * Business rules live in the existing SiteSetting key/value table so admins
 * can adjust them without a deploy. Every value has a documented default —
 * when a key is missing or malformed the default is used, never a guess
 * based on user input.
 */
import { prisma } from "@/lib/db";

export interface BookingConfig {
  /** Master switch — when false the booking API refuses new bookings. */
  enabled: boolean;
  /** How many days ahead patients may book (from today, Asia/Kolkata). */
  advanceDays: number;
  /** Minimum notice in hours between "now" and the appointment start. */
  minNoticeHours: number;
  /** Patients must cancel at least this many hours before the start. */
  cancelWindowHours: number;
}

/** Defaults used until the SiteSetting keys are configured. */
export const BOOKING_CONFIG_DEFAULTS: BookingConfig = {
  enabled: true,
  advanceDays: 45,
  minNoticeHours: 3,
  cancelWindowHours: 4,
};

export const BOOKING_SETTING_KEYS = {
  enabled: "booking_enabled",
  advanceDays: "booking_advance_days",
  minNoticeHours: "booking_min_notice_hours",
  cancelWindowHours: "booking_cancel_window_hours",
} as const;

function parseBoolean(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = raw.trim().toLowerCase();
  if (["true", "1", "yes", "on"].includes(value)) return true;
  if (["false", "0", "no", "off"].includes(value)) return false;
  return fallback;
}

function parseBoundedInt(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw.trim());
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

/**
 * Pure parser over the raw SiteSetting map — exported for tests so the
 * clamping rules are verifiable without a database.
 */
export function parseBookingConfig(
  settings: Record<string, string | undefined>
): BookingConfig {
  return {
    enabled: parseBoolean(settings[BOOKING_SETTING_KEYS.enabled], BOOKING_CONFIG_DEFAULTS.enabled),
    advanceDays: parseBoundedInt(
      settings[BOOKING_SETTING_KEYS.advanceDays],
      BOOKING_CONFIG_DEFAULTS.advanceDays,
      1,
      365
    ),
    minNoticeHours: parseBoundedInt(
      settings[BOOKING_SETTING_KEYS.minNoticeHours],
      BOOKING_CONFIG_DEFAULTS.minNoticeHours,
      0,
      72
    ),
    cancelWindowHours: parseBoundedInt(
      settings[BOOKING_SETTING_KEYS.cancelWindowHours],
      BOOKING_CONFIG_DEFAULTS.cancelWindowHours,
      0,
      168
    ),
  };
}

/** Reads the booking rules from SiteSetting (falls back to defaults). */
export async function getBookingConfig(): Promise<BookingConfig> {
  try {
    const rows = await prisma.siteSetting.findMany({
      where: { key: { in: Object.values(BOOKING_SETTING_KEYS) } },
      select: { key: true, value: true },
    });
    const map: Record<string, string> = {};
    for (const row of rows) map[row.key] = row.value;
    return parseBookingConfig(map);
  } catch (error) {
    console.error("booking config read failed, using defaults:", error);
    return { ...BOOKING_CONFIG_DEFAULTS };
  }
}
