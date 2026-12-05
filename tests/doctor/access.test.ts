/**
 * Doctor Panel authorization matrix.
 *
 * Covers the pure policy helpers and the edge middleware redirect behaviour.
 * Database-level ownership checks are enforced by scoped Prisma queries in
 * src/lib/doctor/data.ts and by the server actions.
 */
import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { NextRequest } from "next/server";
import {
  canAccessAdminPanel,
  canAccessAppointment,
  canAccessDoctorPanel,
  canAccessPatient,
  canTransitionAppointmentStatus,
  isSuperAdmin,
} from "../../src/lib/doctor/access";
import {
  formatTimeValue,
  parseDateKey,
} from "../../src/lib/doctor/dates";
import { middleware } from "../../src/middleware";

const SECRET = "test-secret-for-doctor-access-control-0123456789";
process.env.SESSION_SECRET = SECRET;

function token(role: string): string {
  return jwt.sign(
    { id: "u1", name: "Test", email: "t@example.com", role },
    SECRET,
    { expiresIn: "1h" }
  );
}

async function run(path: string, cookie?: string) {
  const request = new NextRequest(`http://localhost:3100${path}`, {
    headers: cookie ? { cookie: `suzzmed_admin_session=${cookie}` } : {},
  });
  const response = await middleware(request);
  return {
    status: response?.status ?? 200,
    location: response?.headers.get("location") ?? null,
  };
}

test("role matrix: only DOCTOR and SUPER_ADMIN can enter /doctor", () => {
  assert.equal(canAccessDoctorPanel("DOCTOR"), true);
  assert.equal(canAccessDoctorPanel("SUPER_ADMIN"), true);
  assert.equal(canAccessDoctorPanel("ADMIN"), false);
  assert.equal(canAccessDoctorPanel("EDITOR"), false);
  assert.equal(canAccessDoctorPanel("SUPPORT"), false);
  assert.equal(canAccessDoctorPanel("CUSTOMER"), false);

  assert.equal(canAccessAdminPanel("DOCTOR"), false);
  assert.equal(canAccessAdminPanel("ADMIN"), true);
  assert.equal(canAccessAdminPanel("EDITOR"), true);
  assert.equal(canAccessAdminPanel("SUPPORT"), true);
  assert.equal(canAccessAdminPanel("SUPER_ADMIN"), true);

  assert.equal(isSuperAdmin("SUPER_ADMIN"), true);
  assert.equal(isSuperAdmin("ADMIN"), false);
});

test("middleware: unauthenticated /doctor redirects to doctor login", async () => {
  const result = await run("/doctor");
  assert.equal(result.status, 307);
  assert.equal(result.location, "http://localhost:3100/doctor/login?next=%2Fdoctor");
});

test("middleware: ADMIN is denied /doctor", async () => {
  const result = await run("/doctor", token("ADMIN"));
  assert.equal(result.status, 307);
  assert.equal(result.location, "http://localhost:3100/doctor/unauthorized");
});

test("middleware: DOCTOR and SUPER_ADMIN may open /doctor", async () => {
  for (const role of ["DOCTOR", "SUPER_ADMIN"]) {
    const result = await run("/doctor/appointments", token(role));
    assert.equal(result.status, 200, role);
    assert.equal(result.location, null, role);
  }
});

test("middleware: DOCTOR is sent from /admin to /doctor", async () => {
  for (const path of ["/admin", "/admin/appointments", "/admin/users"]) {
    const result = await run(path, token("DOCTOR"));
    assert.equal(result.status, 307, path);
    assert.equal(result.location, "http://localhost:3100/doctor", path);
  }
});

test("middleware: public doctor pages stay reachable", async () => {
  for (const path of ["/doctor/login", "/doctor/unauthorized"]) {
    const result = await run(path);
    assert.equal(result.status, 200, path);
    assert.equal(result.location, null, path);
  }
});

test("middleware: only SUPER_ADMIN may open doctor management", async () => {
  const superAdmin = await run("/admin/doctors", token("SUPER_ADMIN"));
  assert.equal(superAdmin.status, 200);

  const editor = await run("/admin/doctors", token("EDITOR"));
  assert.equal(editor.status, 307);
  assert.equal(editor.location, "http://localhost:3100/admin");

  const support = await run("/admin/doctors", token("SUPPORT"));
  assert.equal(support.status, 307);
  assert.equal(support.location, "http://localhost:3100/admin/leads");
});

test("resource policy: doctors only touch their own appointments", () => {
  const doctor = { id: "doc-1", role: "DOCTOR" };
  const otherDoctor = { id: "doc-2", role: "DOCTOR" };
  const admin = { id: "admin-1", role: "ADMIN" };
  const superAdmin = { id: "super-1", role: "SUPER_ADMIN" };

  assert.equal(canAccessAppointment(doctor, { doctorId: "doc-1" }), true);
  assert.equal(canAccessAppointment(doctor, { doctorId: "doc-2" }), false);
  assert.equal(canAccessAppointment(otherDoctor, { doctorId: "doc-1" }), false);
  assert.equal(canAccessAppointment(doctor, { doctorId: null }), false);
  assert.equal(canAccessAppointment(admin, { doctorId: "doc-1" }), false);
  assert.equal(canAccessAppointment(superAdmin, { doctorId: "doc-2" }), true);

  assert.equal(canAccessPatient(doctor, ["doc-1", null]), true);
  assert.equal(canAccessPatient(doctor, ["doc-2"]), false);
  assert.equal(canAccessPatient(doctor, []), false);
  assert.equal(canAccessPatient(admin, ["doc-1"]), false);
  assert.equal(canAccessPatient(superAdmin, ["doc-2"]), true);
});

test("status lifecycle reuses the existing statuses", () => {
  assert.equal(canTransitionAppointmentStatus("REQUESTED", "CONFIRMED"), true);
  assert.equal(canTransitionAppointmentStatus("REQUESTED", "CANCELLED"), true);
  assert.equal(canTransitionAppointmentStatus("CONFIRMED", "COMPLETED"), true);
  assert.equal(canTransitionAppointmentStatus("CONFIRMED", "CANCELLED"), true);
  assert.equal(canTransitionAppointmentStatus("RESCHEDULE_REQUESTED", "CONFIRMED"), true);
  assert.equal(canTransitionAppointmentStatus("CONFIRMED", "REQUESTED"), false);
  assert.equal(canTransitionAppointmentStatus("COMPLETED", "CONFIRMED"), false);
  assert.equal(canTransitionAppointmentStatus("CANCELLED", "COMPLETED"), false);
  assert.equal(canTransitionAppointmentStatus("REQUESTED", "UNKNOWN"), false);
});

test("date helpers normalise free-text appointment values safely", () => {
  assert.equal(parseDateKey("2026-12-10"), "2026-12-10");
  assert.equal(parseDateKey("2026-12-10T09:30:00.000Z"), "2026-12-10");
  assert.equal(parseDateKey("10/12/2026"), "2026-12-10");
  assert.equal(parseDateKey("10-12-2026"), "2026-12-10");
  assert.equal(parseDateKey("2026-02-30"), null);
  assert.equal(parseDateKey("not a date"), null);
  assert.equal(parseDateKey(""), null);

  assert.equal(formatTimeValue("14:30"), "2:30 PM");
  assert.equal(formatTimeValue("09:05"), "9:05 AM");
  assert.equal(formatTimeValue("00:15"), "12:15 AM");
  assert.equal(formatTimeValue("Morning"), "Morning");
  assert.equal(formatTimeValue(null), "Time not set");
});
