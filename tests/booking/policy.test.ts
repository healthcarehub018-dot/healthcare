/**
 * Booking policy tests — references, ownership, cancel/reschedule rules,
 * and the booking configuration parser.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  generateReference,
  isValidReference,
  appointmentOwnedBy,
  canPatientCancel,
  canPatientReschedule,
  ruleDenialMessage,
  PATIENT_MANAGEABLE_STATUSES,
} from "@/lib/booking/policy";
import {
  parseBookingConfig,
  BOOKING_CONFIG_DEFAULTS,
  BOOKING_SETTING_KEYS,
} from "@/lib/booking/config";
import { istToUtc } from "@/lib/booking/time";

const CONFIG = { ...BOOKING_CONFIG_DEFAULTS, cancelWindowHours: 4 };

test("references are well-formed and use the unambiguous alphabet", () => {
  for (let i = 0; i < 50; i += 1) {
    const ref = generateReference();
    assert.ok(isValidReference(ref), `invalid reference: ${ref}`);
    // Crockford base32 excludes I, L, O, U.
    assert.ok(!/[ILOU]/.test(ref), `ambiguous character in ${ref}`);
  }
  // Deterministic injection for reproducibility.
  assert.equal(generateReference(() => 0), "APT-00000000");
  assert.equal(isValidReference("APT-short"), false);
  assert.equal(isValidReference("REF-00000000"), false);
});

test("ownership: linked patient profile always grants access", () => {
  const customer = { id: "c1", email: "a@b.com", emailVerified: false };
  assert.equal(
    appointmentOwnedBy({ email: "x@y.com", patient: { customerId: "c1" } }, customer),
    true
  );
  assert.equal(
    appointmentOwnedBy({ email: "x@y.com", patient: { customerId: "OTHER" } }, customer),
    false
  );
});

test("ownership: verified email match grants access, unverified never does", () => {
  const appointment = { email: "  Patient@Example.COM ", patient: { customerId: null } };
  assert.equal(
    appointmentOwnedBy(appointment, { id: "c1", email: "patient@example.com", emailVerified: true }),
    true,
    "verified + case/space-insensitive match should own"
  );
  assert.equal(
    appointmentOwnedBy(appointment, { id: "c1", email: "patient@example.com", emailVerified: false }),
    false,
    "unverified match must never expose guest bookings"
  );
  assert.equal(
    appointmentOwnedBy(appointment, { id: "c1", email: "other@example.com", emailVerified: true }),
    false
  );
  assert.equal(
    appointmentOwnedBy(appointment, null),
    false,
    "guests never own appointments"
  );
});

test("cancellation rules respect status and the cancel window", () => {
  const now = new Date("2026-12-15T06:00:00Z"); // 11:30 IST
  const start = istToUtc("2026-12-15", "16:00")!; // 4.5h away → outside 4h window

  // Open status + outside the cancel window → allowed.
  assert.deepEqual(
    canPatientCancel(
      { status: "CONFIRMED", startAt: start, preferredDate: "2026-12-15", preferredTime: "16:00" },
      now,
      CONFIG
    ),
    { allowed: true }
  );

  // Inside the 4h window → denied as too_late (15:00 IST is 3.5h away).
  const soonStart = istToUtc("2026-12-15", "15:00")!; // 3.5h away
  const tooLate = canPatientCancel(
    { status: "CONFIRMED", startAt: soonStart, preferredDate: "2026-12-15", preferredTime: "15:00" },
    now,
    CONFIG
  );
  assert.equal(tooLate.allowed, false);
  assert.equal(tooLate.reason, "too_late");

  // Terminal statuses are never manageable.
  for (const status of ["CANCELLED", "COMPLETED", "REJECTED", "NO_SHOW"]) {
    const verdict = canPatientCancel(
      { status, startAt: start, preferredDate: "2026-12-15", preferredTime: "15:00" },
      now,
      CONFIG
    );
    assert.equal(verdict.allowed, false, `${status} must not be cancellable`);
    assert.equal(verdict.reason, "not_manageable");
  }

  // Legacy free-text rows fall back to preferredDate/preferredTime parsing.
  const legacy = canPatientCancel(
    { status: "REQUESTED", startAt: null, preferredDate: "2026-12-15", preferredTime: "16:00" },
    now,
    CONFIG
  );
  assert.equal(legacy.allowed, true);

  // Unparseable legacy timing → contact support, not a silent deny.
  const broken = canPatientCancel(
    { status: "REQUESTED", startAt: null, preferredDate: "soon", preferredTime: "later" },
    now,
    CONFIG
  );
  assert.equal(broken.allowed, false);
  assert.equal(broken.reason, "no_start_time");
  assert.match(ruleDenialMessage(broken.reason), /contact support/i);
});

test("reschedule requests allow any open appointment before it starts", () => {
  const now = new Date("2026-12-15T06:00:00Z");
  const start = istToUtc("2026-12-15", "15:00")!;
  const ok = canPatientReschedule(
    { status: "CONFIRMED", startAt: start, preferredDate: "2026-12-15", preferredTime: "15:00" },
    now
  );
  assert.equal(ok.allowed, true);

  // Already started → too late.
  const past = canPatientReschedule(
    { status: "CONFIRMED", startAt: istToUtc("2026-12-15", "05:00")!, preferredDate: "2026-12-15", preferredTime: "05:00" },
    now
  );
  assert.equal(past.allowed, false);
  assert.equal(past.reason, "too_late");

  // Terminal → not manageable.
  assert.equal(
    canPatientReschedule(
      { status: "COMPLETED", startAt: start, preferredDate: "2026-12-15", preferredTime: "15:00" },
      now
    ).allowed,
    false
  );
});

test("patient-manageable statuses stay a strict subset of the lifecycle", () => {
  assert.deepEqual([...PATIENT_MANAGEABLE_STATUSES], [
    "REQUESTED",
    "CONFIRMED",
    "RESCHEDULE_REQUESTED",
  ]);
});

test("booking config parsing: defaults, clamping and malformed values", () => {
  assert.deepEqual(parseBookingConfig({}), BOOKING_CONFIG_DEFAULTS);

  const parsed = parseBookingConfig({
    [BOOKING_SETTING_KEYS.enabled]: "false",
    [BOOKING_SETTING_KEYS.advanceDays]: "10",
    [BOOKING_SETTING_KEYS.minNoticeHours]: "2.7",
    [BOOKING_SETTING_KEYS.cancelWindowHours]: "9999",
  });
  assert.equal(parsed.enabled, false);
  assert.equal(parsed.advanceDays, 10);
  assert.equal(parsed.minNoticeHours, 3); // rounded
  assert.equal(parsed.cancelWindowHours, 168); // clamped to max

  const garbage = parseBookingConfig({
    [BOOKING_SETTING_KEYS.enabled]: "banana",
    [BOOKING_SETTING_KEYS.advanceDays]: "-50",
    [BOOKING_SETTING_KEYS.minNoticeHours]: "NaN",
  });
  assert.equal(garbage.enabled, BOOKING_CONFIG_DEFAULTS.enabled);
  assert.equal(garbage.advanceDays, 1); // clamped to min
  assert.equal(garbage.minNoticeHours, BOOKING_CONFIG_DEFAULTS.minNoticeHours);
});
