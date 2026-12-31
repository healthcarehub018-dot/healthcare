import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { NextRequest } from "next/server";
import { middleware } from "../../src/middleware";
import { canManageContent } from "../../src/lib/cms-policy";

/**
 * Admin AI Management access control:
 *   - middleware blocks SUPPORT and DOCTOR from /admin/ai
 *   - content-role policy allows SUPER_ADMIN / ADMIN / EDITOR only
 *   - server actions re-check getCurrentContentAdmin before any write
 */

const SECRET = "test-secret-for-ai-admin-access-control-0123456789";
process.env.SESSION_SECRET = SECRET;

function token(role: string): string {
  return jwt.sign(
    { id: "u1", name: "Test Admin", email: "t@example.com", role },
    SECRET,
    { expiresIn: "1h" }
  );
}

async function hit(path: string, role?: string) {
  const cookie = role ? `suzzmed_admin_session=${token(role)}` : undefined;
  const request = new NextRequest(`http://localhost:3100${path}`, {
    headers: cookie ? { cookie } : {},
  });
  const response = await middleware(request);
  return {
    status: response?.status ?? 200,
    location: response?.headers.get("location") ?? null,
  };
}

test("AI Management role policy allows content roles only", () => {
  assert.equal(canManageContent("SUPER_ADMIN"), true);
  assert.equal(canManageContent("ADMIN"), true);
  assert.equal(canManageContent("EDITOR"), true);
  assert.equal(canManageContent("SUPPORT"), false);
  assert.equal(canManageContent("DOCTOR"), false);
});

test("SUPPORT and DOCTOR cannot open AI Management pages", async () => {
  for (const path of ["/admin/ai", "/admin/ai/some-config-id"]) {
    const support = await hit(path, "SUPPORT");
    assert.equal(support.status, 307, `SUPPORT ${path}`);
    assert.equal(support.location, "http://localhost:3100/admin/leads", `SUPPORT ${path}`);

    const doctor = await hit(path, "DOCTOR");
    assert.equal(doctor.status, 307, `DOCTOR ${path}`);
    assert.equal(doctor.location, "http://localhost:3100/doctor", `DOCTOR ${path}`);
  }
});

test("content roles pass the middleware gate for AI Management", async () => {
  for (const role of ["SUPER_ADMIN", "ADMIN", "EDITOR"]) {
    const result = await hit("/admin/ai", role);
    assert.equal(result.status, 200, role);
    assert.equal(result.location, null, role);
  }
});

test("unauthenticated AI Management requests fall through to the server layout guard", async () => {
  // Middleware is defence in depth; the layout re-validates the admin session.
  const result = await hit("/admin/ai");
  assert.equal(result.status, 200);
  assert.equal(result.location, null);
});
