/**
 * Middleware role-gate matrix (P1-8).
 *
 * `src/middleware.ts` is the early, path-aware check in front of /admin and
 * /doctor: HS256 JWT verified with Web Crypto, SUPPORT confined to four
 * screens, DOCTOR confined to the Doctor Panel, and /admin deliberately
 * fail-open when the token is missing or inconclusive (the dashboard layout
 * remains the authoritative session check). This is security code with no
 * other runtime coverage — every branch is asserted here with real signed
 * tokens. No database access happens in this module.
 *
 * Return-shape contract asserted below:
 *   - /admin + valid role + allowed path  -> NextResponse.next()
 *   - /admin + no/invalid token           -> undefined (fail open)
 *   - /admin + role restriction hit       -> 307 redirect
 *   - /doctor + allowed                   -> NextResponse.next()
 *   - /doctor + anything else             -> 307 redirect
 *   - non-admin path                      -> undefined
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { NextRequest } from "next/server";
import { middleware, config } from "../../src/middleware";

process.env.SESSION_SECRET ??= "middleware-role-matrix-test-secret-0123456789";
const SECRET = process.env.SESSION_SECRET;
const COOKIE = "suzzmed_admin_session";

function sign(role: string, options: jwt.SignOptions = {}): string {
  return jwt.sign(
    { id: "cmw6d0g3500006272mgknzkqs", name: "Test", email: "test@suzzmed.local", role },
    SECRET,
    { expiresIn: "1h", ...options }
  );
}

function request(path: string, token?: string): NextRequest {
  const headers = new Headers();
  if (token) headers.set("cookie", `${COOKIE}=${token}`);
  return new NextRequest(`http://localhost:3100${path}`, { headers });
}

/** No middleware decision at all: undefined (fail-open or non-admin path). */
async function expectNoDecision(path: string, token?: string): Promise<void> {
  const response = await middleware(request(path, token));
  assert.equal(response, undefined, `${path} should produce no middleware decision`);
}

/** Explicit allow: NextResponse.next() — 200, no Location header. */
async function expectAllowed(path: string, token: string): Promise<void> {
  const response = await middleware(request(path, token));
  assert.ok(response, `${path} should return a response`);
  assert.equal(response.status, 200, `${path} should be allowed`);
  assert.equal(response.headers.get("location"), null, `${path} must not redirect`);
}

/** /doctor allow — same as expectAllowed but token is optional. */
async function expectNext(path: string, token?: string): Promise<void> {
  const response = await middleware(request(path, token));
  assert.ok(response, `${path} should return a response`);
  assert.equal(response.status, 200, `${path} should be allowed`);
  assert.equal(response.headers.get("location"), null, `${path} must not redirect`);
}

async function expectRedirect(path: string, token: string | undefined, to: string): Promise<void> {
  const response = await middleware(request(path, token));
  assert.ok(response, `${path} should return a redirect response`);
  assert.equal(response.status, 307, `${path} should redirect with 307`);
  const location = response.headers.get("location") ?? "";
  assert.ok(location.includes(to), `${path} should redirect to ${to}, got ${location || "(none)"}`);
}

test("matcher only ever touches /admin and /doctor routes", () => {
  assert.deepEqual(config.matcher, ["/admin/:path*", "/doctor/:path*"]);
});

test("public doctor pages pass without a session", async () => {
  await expectNext("/doctor/login");
  await expectNext("/doctor/unauthorized");
});

test("/doctor without a token redirects to login carrying the next param", async () => {
  const response = await middleware(request("/doctor/appointments"));
  assert.ok(response);
  const location = response.headers.get("location") ?? "";
  assert.ok(location.includes("/doctor/login"), `expected login redirect, got ${location}`);
  assert.ok(
    location.includes("next=%2Fdoctor%2Fappointments"),
    `expected next param preserved, got ${location}`
  );
});

test("/doctor rejects invalid, expired and wrong-secret tokens", async () => {
  await expectRedirect("/doctor", "not-a-jwt", "/doctor/login");
  await expectRedirect("/doctor", "a.b.c", "/doctor/login");

  const expired = jwt.sign(
    { id: "u1", role: "DOCTOR", exp: Math.floor(Date.now() / 1000) - 60 },
    SECRET
  );
  await expectRedirect("/doctor", expired, "/doctor/login");

  const wrongSecret = jwt.sign(
    { id: "u1", role: "DOCTOR" },
    "a-completely-different-secret-that-is-long-enough",
    { expiresIn: "1h" }
  );
  await expectRedirect("/doctor", wrongSecret, "/doctor/login");
});

test("/doctor admits only DOCTOR and SUPER_ADMIN, others go to unauthorized", async () => {
  await expectNext("/doctor", sign("DOCTOR"));
  await expectNext("/doctor", sign("SUPER_ADMIN"));

  for (const role of ["SUPPORT", "EDITOR", "ADMIN"]) {
    await expectRedirect("/doctor", sign(role), "/doctor/unauthorized");
  }
});

test("/admin without a token produces no decision (layout decides)", async () => {
  await expectNoDecision("/admin");
  await expectNoDecision("/admin/shop/orders");
  await expectNoDecision("/admin/users");
});

test("/admin fails open on invalid or expired tokens by design", async () => {
  await expectNoDecision("/admin", "garbage-token");
  await expectNoDecision("/admin", "a.b.c");

  const expired = jwt.sign(
    { id: "u1", role: "SUPER_ADMIN", exp: Math.floor(Date.now() / 1000) - 60 },
    SECRET
  );
  await expectNoDecision("/admin", expired);
});

test("DOCTOR is sent from /admin to the Doctor Panel", async () => {
  await expectRedirect("/admin", sign("DOCTOR"), "/doctor");
  await expectRedirect("/admin/shop/orders", sign("DOCTOR"), "/doctor");
});

test("SUPPORT may open exactly its four allowed screens", async () => {
  const support = sign("SUPPORT");
  await expectAllowed("/admin", support);
  await expectAllowed("/admin/leads", support);
  await expectAllowed("/admin/appointments", support);
  await expectAllowed("/admin/messages", support);

  await expectRedirect("/admin/users", support, "/admin/leads");
  await expectRedirect("/admin/shop/orders", support, "/admin/leads");
  await expectRedirect("/admin/doctors", support, "/admin/leads");
  await expectRedirect("/admin/audit", support, "/admin/leads");
});

test("non-super-admin roles are blocked from Admin Staff screens", async () => {
  // SUPPORT is handled by its own test (it redirects to /admin/leads first).
  for (const role of ["EDITOR", "ADMIN"]) {
    await expectRedirect("/admin/users", sign(role), "/admin");
    await expectRedirect("/admin/doctors/abc123", sign(role), "/admin");
  }
  // ...but ordinary shop/content screens stay open to them.
  await expectAllowed("/admin/shop/orders", sign("EDITOR"));
  await expectAllowed("/admin/shop/orders", sign("ADMIN"));
});

test("SUPER_ADMIN reaches every admin screen", async () => {
  const superAdmin = sign("SUPER_ADMIN");
  await expectAllowed("/admin", superAdmin);
  await expectAllowed("/admin/users", superAdmin);
  await expectAllowed("/admin/doctors/abc123", superAdmin);
  await expectAllowed("/admin/shop/orders", superAdmin);
  await expectAllowed("/admin/audit", superAdmin);
});

test("non-admin routes are never touched by the middleware", async () => {
  await expectNoDecision("/shop");
  await expectNoDecision("/");
  await expectNoDecision("/account/orders");
});
