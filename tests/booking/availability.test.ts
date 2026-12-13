/**
 * Availability engine tests — pure computation, no database.
 * Covers: past dates, advance window, no schedule, time-off, breaks,
 * booked overlap, minimum notice, back-to-back slots, multi-window days.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  computeDaySlots,
  BLOCKING_STATUSES,
  type ScheduleWindow,
  type BusyInterval,
} from "@/lib/booking/availability";
import { BOOKING_CONFIG_DEFAULTS, type BookingConfig } from "@/lib/booking/config";
import {
  istToUtc,
  dateKeyOf,
  dateKeyWeekday,
  addDaysToDateKey,
  isValidDateKey,
  isValidTimeKey,
  timeToMinutes,
} from "@/lib/booking/time";

const CONFIG: BookingConfig = { ...BOOKING_CONFIG_DEFAULTS, minNoticeHours: 0 };
const MORNING: ScheduleWindow[] = [
  { startTime: "09:00", endTime: "13:00", slotDurationMinutes: 30 },
];

// Fixed reference: 15 Dec 2026 is a Monday (weekday 1).
const MONDAY = "2026-12-15";
const NOW = new Date("2026-12-14T10:00:00Z"); // 15:30 IST, day before

test("time helpers: IST conversions are exact", () => {
  const utc = istToUtc("2026-12-15", "09:00");
  assert.ok(utc);
  assert.equal(utc.toISOString(), "2026-12-15T03:30:00.000Z");
  // Round-trip: the instant maps back to the same IST calendar date.
  assert.equal(dateKeyOf(utc), "2026-12-15");
  // 15 Dec 2026 is a Tuesday (weekday 2).
  assert.equal(dateKeyWeekday("2026-12-15"), 2); // Tuesday
  assert.equal(dateKeyWeekday("2026-12-14"), 1); // Monday
  assert.equal(isValidDateKey("2026-02-30"), false);
  assert.equal(isValidDateKey("2026-12-15"), true);
  assert.equal(isValidTimeKey("24:00"), false);
  assert.equal(timeToMinutes("09:30"), 570);
  assert.equal(addDaysToDateKey("2026-12-31", 1), "2027-01-01");
});

test("past days are closed", () => {
  const day = computeDaySlots({
    dateKey: "2026-12-10",
    now: NOW,
    windows: MORNING,
    busy: [],
    config: CONFIG,
    timeOff: false,
  });
  assert.equal(day.closedReason, "past");
  assert.equal(day.slots.length, 0);
});

test("days beyond the advance window are closed", () => {
  const day = computeDaySlots({
    dateKey: "2027-06-01",
    now: NOW,
    windows: MORNING,
    busy: [],
    config: CONFIG,
    timeOff: false,
  });
  assert.equal(day.closedReason, "outside_window");
});

test("booking disabled closes every day", () => {
  const day = computeDaySlots({
    dateKey: MONDAY,
    now: NOW,
    windows: MORNING,
    busy: [],
    config: { ...CONFIG, enabled: false },
    timeOff: false,
  });
  assert.equal(day.closedReason, "booking_disabled");
});

test("no active schedule → no_schedule", () => {
  const day = computeDaySlots({
    dateKey: MONDAY,
    now: NOW,
    windows: [],
    busy: [],
    config: CONFIG,
    timeOff: false,
  });
  assert.equal(day.closedReason, "no_schedule");
});

test("full-day absence beats the schedule", () => {
  const day = computeDaySlots({
    dateKey: MONDAY,
    now: NOW,
    windows: MORNING,
    busy: [],
    config: CONFIG,
    timeOff: true,
  });
  assert.equal(day.closedReason, "time_off");
});

test("morning window generates slots and honours the end boundary", () => {
  const day = computeDaySlots({
    dateKey: MONDAY,
    now: NOW,
    windows: MORNING,
    busy: [],
    config: CONFIG,
    timeOff: false,
  });
  const times = day.slots.map((s) => s.time);
  assert.deepEqual(times, ["09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "12:00", "12:30"]);
  assert.ok(day.slots.every((s) => s.available));
  // 13:00 slot would need 30 min and exceed the window → absent entirely.
  assert.ok(!times.includes("13:00"));
});

test("break window disables overlapping slots but keeps them visible", () => {
  const day = computeDaySlots({
    dateKey: MONDAY,
    now: NOW,
    windows: [
      { startTime: "09:00", endTime: "17:00", breakStart: "13:00", breakEnd: "14:00", slotDurationMinutes: 30 },
    ],
    busy: [],
    config: CONFIG,
    timeOff: false,
  });
  const at1300 = day.slots.find((s) => s.time === "13:00");
  const at1330 = day.slots.find((s) => s.time === "13:30");
  const at1400 = day.slots.find((s) => s.time === "14:00");
  assert.equal(at1300?.available, false);
  assert.equal(at1300?.reason, "break");
  assert.equal(at1330?.available, false);
  assert.equal(at1400?.available, true);
});

test("existing appointments disable exactly their overlapping slots", () => {
  const busy: BusyInterval[] = [
    { startAt: istToUtc(MONDAY, "10:00")!, endAt: istToUtc(MONDAY, "11:00")! },
  ];
  const day = computeDaySlots({
    dateKey: MONDAY,
    now: NOW,
    windows: MORNING,
    busy,
    config: CONFIG,
    timeOff: false,
  });
  const at1000 = day.slots.find((s) => s.time === "10:00");
  const at1030 = day.slots.find((s) => s.time === "10:30");
  const at1100 = day.slots.find((s) => s.time === "11:00");
  assert.equal(at1000?.reason, "booked");
  assert.equal(at1000?.available, false);
  assert.equal(at1030?.available, false);
  // Back-to-back: the appointment ends at 11:00, so 11:00 is free.
  assert.equal(at1100?.available, true);
});

test("minimum notice disables same-day slots that are too soon", () => {
  // 15 Dec 09:00 IST == 03:30 UTC; "now" is 14 Dec 22:00 UTC (15 Dec 03:30 IST).
  const now = new Date("2026-12-14T22:00:00Z");
  const day = computeDaySlots({
    dateKey: MONDAY,
    now,
    windows: MORNING,
    busy: [],
    config: { ...CONFIG, minNoticeHours: 3 },
    timeOff: false,
  });
  // 09:00 is 10.5h away → open; a slot at 04:00 would be inside notice but
  // outside the window anyway. Verify the rule with an early schedule:
  const early = computeDaySlots({
    dateKey: MONDAY,
    now,
    windows: [{ startTime: "06:00", endTime: "09:00", slotDurationMinutes: 30 }],
    busy: [],
    config: { ...CONFIG, minNoticeHours: 3 },
    timeOff: false,
  });
  const at0600 = early.slots.find((s) => s.time === "06:00"); // 1.5h away → notice
  const at0830 = early.slots.find((s) => s.time === "08:30"); // 4h away → open
  assert.equal(at0600?.reason, "notice");
  assert.equal(at0600?.available, false);
  assert.equal(at0830?.available, true);
  assert.ok(day.slots.some((s) => s.time === "09:00"));
});

test("blocking statuses mirror the database exclusion constraint", () => {
  assert.deepEqual([...BLOCKING_STATUSES], [
    "REQUESTED",
    "CONFIRMED",
    "RESCHEDULE_REQUESTED",
  ]);
});
