import { NextRequest, NextResponse } from "next/server";
import { canAccessDoctorPanel } from "./lib/doctor/access";

/**
 * Role gate (defence in depth).
 *
 * The dashboard layouts already validate the session against the database,
 * and every server action re-checks the role. This middleware adds an early,
 * path-aware check:
 *
 *   /admin   — SUPPORT is limited to leads/appointments/messages, DOCTOR is
 *              sent to /doctor, only SUPER_ADMIN may open Admin Staff.
 *   /doctor  — only DOCTOR and SUPER_ADMIN may enter. Unauthenticated users
 *              go to /doctor/login, other authenticated roles to the
 *              unauthorized page.
 *
 * The JWT signature is verified with Web Crypto (edge-safe). For /admin, if
 * anything is inconclusive the request is allowed through so a legitimate
 * admin is never locked out by this layer; the layout/actions remain the
 * authoritative check. /doctor is closed by default because it exposes
 * patient data.
 */

const ADMIN_COOKIE = "suzzmed_admin_session";

/** The only admin screens the SUPPORT role may open. */
const SUPPORT_ALLOWED = new Set([
  "/admin",
  "/admin/leads",
  "/admin/appointments",
  "/admin/messages",
]);

/** Pages under /doctor that must stay reachable without a valid session. */
const DOCTOR_PUBLIC = new Set(["/doctor/login", "/doctor/unauthorized"]);

async function verifyRole(token: string): Promise<string | null> {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) return null;

  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, signatureB64] = parts;

  try {
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    const mac = await crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(`${headerB64}.${payloadB64}`)
    );
    const macBytes = new Uint8Array(mac);
    let binary = "";
    for (let i = 0; i < macBytes.length; i++) binary += String.fromCharCode(macBytes[i]);
    const expected = btoa(binary)
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    if (expected !== signatureB64) return null;

    const payload = JSON.parse(
      atob(payloadB64.replace(/-/g, "+").replace(/_/g, "/"))
    ) as { role?: unknown; exp?: unknown };
    if (typeof payload.role !== "string") return null;
    if (typeof payload.exp === "number" && payload.exp * 1000 < Date.now()) {
      return null;
    }
    return payload.role;
  } catch {
    return null;
  }
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/doctor")) {
    if (DOCTOR_PUBLIC.has(pathname)) return NextResponse.next();

    const token = request.cookies.get(ADMIN_COOKIE)?.value;
    if (!token) {
      const login = new URL("/doctor/login", request.url);
      login.searchParams.set("next", pathname);
      return NextResponse.redirect(login);
    }

    const role = await verifyRole(token);
    if (!role) {
      return NextResponse.redirect(new URL("/doctor/login", request.url));
    }
    if (!canAccessDoctorPanel(role)) {
      return NextResponse.redirect(new URL("/doctor/unauthorized", request.url));
    }
    return NextResponse.next();
  }

  // Belt and braces with the matcher below: never touch non-admin routes.
  if (!pathname.startsWith("/admin")) return;

  const token = request.cookies.get(ADMIN_COOKIE)?.value;
  const role = token ? await verifyRole(token) : null;
  if (!role) return; // layout performs the authoritative session check

  // Doctors are confined to the Doctor Panel.
  if (role === "DOCTOR") {
    return NextResponse.redirect(new URL("/doctor", request.url));
  }

  if (role === "SUPPORT" && !SUPPORT_ALLOWED.has(pathname)) {
    return NextResponse.redirect(new URL("/admin/leads", request.url));
  }
  if (role !== "SUPER_ADMIN" && pathname === "/admin/users") {
    return NextResponse.redirect(new URL("/admin", request.url));
  }
  if (role !== "SUPER_ADMIN" && pathname.startsWith("/admin/doctors")) {
    return NextResponse.redirect(new URL("/admin", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/doctor/:path*"],
};
