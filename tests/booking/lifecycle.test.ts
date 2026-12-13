/**
 * Appointment lifecycle tests for the extended status set
 * (REJECTED / NO_SHOW added by the booking system) plus the branded
 * booking email templates.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  APPOINTMENT_STATUSES,
  APPOINTMENT_STATUS_LABELS,
  canTransitionAppointmentStatus,
  isTerminalAppointmentStatus,
} from "@/lib/doctor/access";
import {
  bookingConfirmationEmail,
  bookingStatusEmail,
} from "@/lib/email-templates";

test("status set includes every documented lifecycle state", () => {
  for (const status of [
    "REQUESTED",
    "CONFIRMED",
    "RESCHEDULE_REQUESTED",
    "REJECTED",
    "CANCELLED",
    "COMPLETED",
    "NO_SHOW",
  ]) {
    assert.ok(
      (APPOINTMENT_STATUSES as readonly string[]).includes(status),
      `missing status ${status}`
    );
    assert.ok(APPOINTMENT_STATUS_LABELS[status as keyof typeof APPOINTMENT_STATUS_LABELS]);
  }
});

test("happy-path transitions", () => {
  assert.equal(canTransitionAppointmentStatus("REQUESTED", "CONFIRMED"), true);
  assert.equal(canTransitionAppointmentStatus("REQUESTED", "REJECTED"), true);
  assert.equal(canTransitionAppointmentStatus("REQUESTED", "CANCELLED"), true);
  assert.equal(canTransitionAppointmentStatus("CONFIRMED", "COMPLETED"), true);
  assert.equal(canTransitionAppointmentStatus("CONFIRMED", "NO_SHOW"), true);
  assert.equal(canTransitionAppointmentStatus("CONFIRMED", "CANCELLED"), true);
  assert.equal(
    canTransitionAppointmentStatus("RESCHEDULE_REQUESTED", "CONFIRMED"),
    true
  );
});

test("invalid transitions are refused", () => {
  assert.equal(canTransitionAppointmentStatus("CONFIRMED", "REQUESTED"), false);
  assert.equal(canTransitionAppointmentStatus("COMPLETED", "CONFIRMED"), false);
  assert.equal(canTransitionAppointmentStatus("CANCELLED", "COMPLETED"), false);
  assert.equal(canTransitionAppointmentStatus("REJECTED", "CONFIRMED"), false);
  assert.equal(canTransitionAppointmentStatus("NO_SHOW", "COMPLETED"), false);
  assert.equal(canTransitionAppointmentStatus("REQUESTED", "NO_SHOW"), false);
  assert.equal(canTransitionAppointmentStatus("REQUESTED", "UNKNOWN"), false);
});

test("terminal statuses never allow further movement", () => {
  for (const status of ["CANCELLED", "COMPLETED", "REJECTED", "NO_SHOW"]) {
    assert.equal(isTerminalAppointmentStatus(status), true, status);
    for (const target of APPOINTMENT_STATUSES) {
      assert.equal(
        canTransitionAppointmentStatus(status, target),
        false,
        `${status} → ${target} must be refused`
      );
    }
  }
  assert.equal(isTerminalAppointmentStatus("REQUESTED"), false);
  assert.equal(isTerminalAppointmentStatus("CONFIRMED"), false);
});

test("booking confirmation email contains the reference and honest framing", () => {
  const email = bookingConfirmationEmail("Asha", {
    reference: "APT-7K3M2Q9X",
    service: "Weight Management",
    doctor: "Dr. Rao",
    when: "Monday, 15 December 2026 · 10:00 AM IST",
  });
  assert.match(email.subject, /APT-7K3M2Q9X/);
  assert.match(email.html, /APT-7K3M2Q9X/);
  assert.match(email.html, /Weight Management/);
  assert.match(email.html, /Dr\. Rao/);
  assert.match(email.html, /10:00 AM IST/);
  // Must not claim confirmation — it is a request.
  assert.match(email.text, /not a confirmed slot yet/i);
  assert.match(email.text, /Hi Asha/);
  // No HTML injection through the name.
  const hostile = bookingConfirmationEmail("<script>x</script>", {
    reference: "APT-00000000",
    service: "S",
    doctor: "D",
    when: "W",
  });
  assert.ok(!hostile.html.includes("<script>x</script>"));
  assert.match(hostile.html, /&lt;script&gt;/);
});

test("status emails cover confirm, cancel and reject with reasons", () => {
  const details = {
    reference: "APT-11111111",
    service: "Consultation",
    doctor: "Dr. Rao",
    when: "Tuesday, 16 December 2026 · 11:00 AM IST",
  };

  const confirmed = bookingStatusEmail("Asha", "CONFIRMED", details);
  assert.match(confirmed.html, /confirmed/i);
  assert.match(confirmed.html, /APT-11111111/);

  const cancelled = bookingStatusEmail("Asha", "CANCELLED", details);
  assert.match(cancelled.html, /cancelled/i);

  const rejected = bookingStatusEmail("Asha", "REJECTED", details, "Doctor unavailable");
  assert.match(rejected.html, /declined/i);
  assert.match(rejected.html, /Doctor unavailable/);

  // Unknown statuses degrade to a generic honest update.
  const other = bookingStatusEmail("Asha", "NO_SHOW", details);
  assert.match(other.html, /missed/i);
});
