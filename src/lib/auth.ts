import { cookies } from "next/headers";
import jwt from "jsonwebtoken";
import { prisma } from "./db";
import { requestCache } from "./request-cache";

function getJwtSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET must be set to a value of at least 32 characters");
  }
  return secret;
}

const COOKIE_NAME = "suzzmed_admin_session";

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: "SUPER_ADMIN" | "ADMIN" | "EDITOR" | "SUPPORT" | "DOCTOR" | string;
}

export function signToken(user: SessionUser): string {
  return jwt.sign(
    {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    },
    getJwtSecret(),
    { expiresIn: "7d" }
  );
}

export function verifyToken(token: string): SessionUser | null {
  try {
    return jwt.verify(token, getJwtSecret()) as SessionUser;
  } catch {
    return null;
  }
}

/**
 * Role policy — mirrors the roles documented on the Admin → Users page:
 *   SUPER_ADMIN : everything, including the Doctor Panel
 *   ADMIN       : admin panel only (no Doctor Panel)
 *   EDITOR      : content, CMS, shop management (everything except Admin Staff)
 *   SUPPORT     : leads, appointments and contact messages only
 *   DOCTOR      : Doctor Panel only; never the admin panel
 *
 * "SUPPORT" and "DOCTOR" are the restricted roles; any other/legacy role
 * keeps full admin access so existing staff are never locked out.
 */
export function isSupportRole(role: string): boolean {
  return role === "SUPPORT";
}

/** True when the role may perform content/shop/settings mutations. */
export function canManageContent(role: string): boolean {
  return !isSupportRole(role) && role !== "DOCTOR";
}

/**
 * Returns the admin when a session exists AND the role is allowed to manage
 * content/shop/settings. Used by every mutating server action outside the
 * leads / appointments / messages flows.
 */
export async function getCurrentContentAdmin(): Promise<SessionUser | null> {
  const admin = await getCurrentAdmin();
  if (!admin || !canManageContent(admin.role)) return null;
  return admin;
}

/**
 * Session lookup for the current request. Memoized per request (P2-1): the
 * admin dashboard layout and the page/actions under it each call this, which
 * previously meant one duplicate auth round trip per extra caller. Never
 * cached across requests — every request re-reads the cookie and the DB.
 */
export const getCurrentAdmin = requestCache(
  async (): Promise<SessionUser | null> => {
    const cookieStore = cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!token) return null;

    const payload = verifyToken(token);
    if (!payload?.id) return null;

    // Verify in database that admin is active
    const admin = await prisma.adminUser.findUnique({
      where: { id: payload.id },
      select: { id: true, name: true, email: true, role: true, active: true },
    });

    if (!admin || !admin.active) {
      return null;
    }

    return {
      id: admin.id,
      name: admin.name,
      email: admin.email,
      role: admin.role,
    };
  }
);

export async function setAdminSessionCookie(token: string) {
  const cookieStore = cookies();
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7, // 7 days
  });
}

export async function clearAdminSessionCookie() {
  const cookieStore = cookies();
  cookieStore.delete(COOKIE_NAME);
}
