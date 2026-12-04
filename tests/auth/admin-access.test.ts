/**
 * Admin access-control tests — the role policy added during finalisation.
 * Covers the pure policy helpers and the edge middleware redirect behaviour
 * (signature verified with a real HS256 token, tampered tokens rejected).
 */
import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { NextRequest } from "next/server";
import { canManageContent, isSupportRole } from "../../src/lib/auth";
import { middleware } from "../../src/middleware";

const SECRET = "test-secret-for-admin-access-control-0123456789";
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

test("role policy: SUPPORT cannot manage content, everyone else can", () => {
  assert.equal(isSupportRole("SUPPORT"), true);
  assert.equal(isSupportRole("EDITOR"), false);
  assert.equal(isSupportRole("SUPER_ADMIN"), false);
  assert.equal(canManageContent("SUPPORT"), false);
  assert.equal(canManageContent("EDITOR"), true);
  assert.equal(canManageContent("SUPER_ADMIN"), true);
  // Legacy/unknown roles keep full access — never locked out by this layer.
  assert.equal(canManageContent("ADMIN"), true);
});

test("SUPPORT is redirected away from content, shop and system screens", async () => {
  for (const path of [
    "/admin/shop/orders",
    "/admin/settings",
    "/admin/audit",
    "/admin/users",
    "/admin/homepage",
    "/admin/chatbot",
  ]) {
    const res = await run(path, token("SUPPORT"));
    assert.equal(res.status, 307, path);
    assert.equal(res.location, "http://localhost:3100/admin/leads", path);
  }
});

test("SUPPORT may open its own screens", async () => {
  for (const path of ["/admin", "/admin/leads", "/admin/appointments", "/admin/messages"]) {
    const res = await run(path, token("SUPPORT"));
    assert.equal(res.status, 200, path);
    assert.equal(res.location, null, path);
  }
});

test("content roles pass the middleware gate", async () => {
  for (const role of ["SUPER_ADMIN", "EDITOR"]) {
    const res = await run("/admin/shop/orders", token(role));
    assert.equal(res.status, 200, role);
    assert.equal(res.location, null, role);
  }
});

test("only SUPER_ADMIN may reach /admin/users", async () => {
  assert.equal((await run("/admin/users", token("EDITOR"))).location, "http://localhost:3100/admin");
  assert.equal((await run("/admin/users", token("SUPER_ADMIN"))).status, 200);
});

test("missing, tampered or expired tokens fall through to the layout check", async () => {
  const tampered = token("SUPPORT").replace(/.$/, (c) => (c === "A" ? "B" : "A"));
  assert.equal((await run("/admin/shop/orders")).status, 200);
  assert.equal((await run("/admin/shop/orders", tampered)).status, 200);
  const expired = jwt.sign({ id: "u1", role: "SUPPORT" }, SECRET, { expiresIn: "-10s" });
  assert.equal((await run("/admin/shop/orders", expired)).status, 200);
});

test("middleware ignores non-admin routes", async () => {
  const res = await run("/shop", token("SUPPORT"));
  assert.equal(res.status, 200);
  assert.equal(res.location, null);
});
