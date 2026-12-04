import { NextRequest, NextResponse } from "next/server";

/**
 * Admin role gate (defence in depth).
 *
 * The dashboard layout already validates the session against the database,
 * and every mutating server action re-checks the role. This middleware adds
 * an early, path-aware check so SUPPORT accounts cannot even load the
 * content / shop / settings screens they are not meant to use
 * (see the role descriptions on Admin → Users).
 *
 * The JWT signature is verified with Web Crypto (edge-safe). If anything is
 * inconclusive — no secret configured, malformed token — the request is
 * allowed through so a legitimate admin is never locked out by this layer;
 * the layout/actions remain the authoritative check.
 */

const ADMIN_COOKIE = "suzzmed_admin_session";

/** The only admin screens the SUPPORT role may open. */
const SUPPORT_ALLOWED = new Set([
  "/admin",
  "/admin/leads",
  "/admin/appointments",
  "/admin/messages",
]);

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
  // Belt and braces with the matcher below: never touch non-admin routes.
  if (!pathname.startsWith("/admin")) return;

  const token = request.cookies.get(ADMIN_COOKIE)?.value;
  const role = token ? await verifyRole(token) : null;
  if (!role) return; // layout performs the authoritative session check

  if (role === "SUPPORT" && !SUPPORT_ALLOWED.has(pathname)) {
    return NextResponse.redirect(new URL("/admin/leads", request.url));
  }
  if (role !== "SUPER_ADMIN" && pathname === "/admin/users") {
    return NextResponse.redirect(new URL("/admin", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*"],
};
