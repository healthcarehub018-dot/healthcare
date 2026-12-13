/**
 * Customer authentication.
 *
 * Design (mirrors the admin auth implementation, extended for customers):
 *   * JWT in an httpOnly cookie (`suzzmed_customer_session`, 30 days) whose
 *     payload carries `sid` — the id of a server-side CustomerSession row.
 *   * Every request re-checks that row: expired, revoked or deleted sessions
 *     are rejected immediately (logout / logout-everywhere / password reset
 *     take effect before the cookie itself expires).
 *   * Passwords: bcrypt. Google-only accounts have passwordHash = null.
 *   * Email verification: emailVerified is null until the emailed link is
 *     used. Checkout requires a verified email (enforced server-side).
 *   * Historical guest orders are linked ONLY after verification, only clear
 *     matches are auto-linked, and every run is audited (see ./orders.ts).
 */
import { cookies, headers } from "next/headers";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { claimGuestCart } from "./cart";
import { claimGuestOrders } from "./orders";
import { sendEmail, siteBaseUrl } from "@/lib/email";
import {
  verificationEmail,
  welcomeEmail,
} from "@/lib/email-templates";
import { issueAuthToken, AUTH_TOKEN_TTL_SECONDS } from "./auth-tokens";

export const CUSTOMER_COOKIE = "suzzmed_customer_session";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days — matches session rows

export interface CustomerSession {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  /** Required at checkout — null/false until the emailed link is used. */
  emailVerified: boolean;
  /** "local" | "google" */
  provider: string;
  /** False for Google-only accounts (no password set). */
  hasPassword: boolean;
  /** True once a Google account is linked to this customer. */
  googleLinked: boolean;
}

function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET must be at least 32 characters.");
  }
  return secret;
}

function signToken(session: CustomerSession, sid: string): string {
  return jwt.sign(
    {
      sub: session.id,
      name: session.name,
      email: session.email,
      type: "customer",
      sid,
    },
    getSessionSecret(),
    { expiresIn: "30d" }
  );
}

function setSessionCookie(token: string) {
  cookies().set(CUSTOMER_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: COOKIE_MAX_AGE,
  });
}

function readSessionCookie(): string | null {
  try {
    return cookies().get(CUSTOMER_COOKIE)?.value ?? null;
  } catch {
    return null;
  }
}

function clearSessionCookie(): void {
  try {
    cookies().delete(CUSTOMER_COOKIE);
  } catch {
    // no active request scope
  }
}

function currentUserAgent(): string | null {
  try {
    const ua = headers().get("user-agent");
    return ua ? ua.slice(0, 200) : null;
  } catch {
    return null;
  }
}

export class CustomerAuthError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

/** Create the server-side session row and set the cookie. */
async function startSession(customer: {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  emailVerified: Date | null;
  provider: string;
  passwordHash?: string | null;
  providerAccountId?: string | null;
}): Promise<CustomerSession> {
  const row = await prisma.customerSession.create({
    data: {
      customerId: customer.id,
      userAgent: currentUserAgent(),
      expiresAt: new Date(Date.now() + COOKIE_MAX_AGE * 1000),
    },
  });
  const session: CustomerSession = {
    id: customer.id,
    name: customer.name,
    email: customer.email,
    phone: customer.phone,
    emailVerified: customer.emailVerified !== null,
    provider: customer.provider,
    hasPassword: Boolean(customer.passwordHash),
    googleLinked: Boolean(customer.providerAccountId),
  };
  setSessionCookie(signToken(session, row.id));
  return session;
}

export interface RegisterResult {
  session: CustomerSession;
  /** True only when the verification email actually left the server. */
  verificationEmailSent: boolean;
}

export async function registerCustomer(input: {
  name: string;
  email: string;
  phone?: string;
  password: string;
}): Promise<RegisterResult> {
  const email = input.email.trim().toLowerCase();
  const existing = await prisma.customer.findUnique({ where: { email } });
  if (existing) {
    throw new CustomerAuthError("An account with this email already exists.", 409);
  }
  const passwordHash = await bcrypt.hash(input.password, 10);
  const customer = await prisma.customer.create({
    data: {
      name: input.name.trim(),
      email,
      phone: input.phone?.trim() || null,
      passwordHash,
      provider: "local",
      emailVerified: null,
      active: true,
    },
  });

  const session = await startSession(customer);

  // Guest cart merging is cookie-based and safe before verification.
  await claimGuestCart(customer.id);

  // Guest orders are NOT linked here — only after the email is verified
  // (see verifyEmailToken / loginCustomer).
  const verification = await sendVerificationEmail(customer.id, customer.name, email);

  await sendEmail({
    to: email,
    ...welcomeEmail(customer.name),
    event: "ACCOUNT_CREATED",
  });

  return { session, verificationEmailSent: verification };
}

/** Send (or resend) the verification email. Honest about the outcome. */
export async function sendVerificationEmail(
  customerId: string,
  name: string,
  email: string
): Promise<boolean> {
  const raw = await issueAuthToken(customerId, "EMAIL_VERIFICATION");
  const hours = Math.round(AUTH_TOKEN_TTL_SECONDS.EMAIL_VERIFICATION / 3600);
  const url = `${siteBaseUrl()}/api/auth/verify-email?token=${encodeURIComponent(raw)}`;
  const result = await sendEmail({
    to: email,
    ...verificationEmail(name, url, hours),
    event: "EMAIL_VERIFICATION",
  });
  return result.sent;
}

export async function loginCustomer(
  email: string,
  password: string
): Promise<CustomerSession> {
  const normalized = email.trim().toLowerCase();
  const customer = await prisma.customer.findUnique({ where: { email: normalized } });
  // Same generic error whether the account is missing, inactive, Google-only
  // (no password) or the password is wrong — no account enumeration.
  if (!customer || !customer.active || !customer.passwordHash) {
    throw new CustomerAuthError("Invalid email or password.", 401);
  }
  const valid = await bcrypt.compare(password, customer.passwordHash);
  if (!valid) {
    throw new CustomerAuthError("Invalid email or password.", 401);
  }
  const session = await startSession(customer);
  await claimGuestCart(customer.id);
  // Link historical guest orders only for verified emails (audited inside).
  if (customer.emailVerified) {
    await claimGuestOrders(customer.id, customer.email);
  }
  return session;
}

/** Sign in a customer who proved ownership via Google (already verified). */
export async function signInGoogleCustomer(customer: {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  emailVerified: Date | null;
  provider: string;
  passwordHash?: string | null;
  providerAccountId?: string | null;
}): Promise<CustomerSession> {
  const session = await startSession(customer);
  await claimGuestCart(customer.id);
  if (customer.emailVerified) {
    await claimGuestOrders(customer.id, customer.email);
  }
  return session;
}

/** Revoke the current session (server row + cookie). */
export async function logoutCustomer(): Promise<void> {
  const token = readSessionCookie();
  if (token) {
    try {
      const payload = jwt.verify(token, getSessionSecret()) as jwt.JwtPayload;
      if (typeof payload.sid === "string") {
        await prisma.customerSession.updateMany({
          where: { id: payload.sid, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
    } catch {
      // Invalid/expired token — nothing to revoke.
    }
  }
  clearSessionCookie();
}

/** Revoke every active session for a customer (logout-everywhere). */
export async function revokeAllCustomerSessions(
  customerId: string,
  exceptSessionId?: string
): Promise<number> {
  const result = await prisma.customerSession.updateMany({
    where: {
      customerId,
      revokedAt: null,
      ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}),
    },
    data: { revokedAt: new Date() },
  });
  return result.count;
}

/** Active (not revoked, not expired) sessions for the settings page. */
export async function listActiveCustomerSessions(customerId: string): Promise<
  Array<{
    id: string;
    userAgent: string | null;
    createdAt: string;
    expiresAt: string;
    current: boolean;
  }>
> {
  const now = new Date();
  const rows = await prisma.customerSession.findMany({
    where: { customerId, revokedAt: null, expiresAt: { gt: now } },
    orderBy: { createdAt: "desc" },
  });
  const currentSid = getCurrentSessionId();
  return rows.map((row) => ({
    id: row.id,
    userAgent: row.userAgent,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    current: row.id === currentSid,
  }));
}

/** Revoke one specific session of the signed-in customer (ownership checked). */
export async function revokeCustomerSession(
  customerId: string,
  sessionId: string
): Promise<boolean> {
  const result = await prisma.customerSession.updateMany({
    where: { id: sessionId, customerId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (result.count === 1 && sessionId === getCurrentSessionId()) {
    clearSessionCookie();
  }
  return result.count === 1;
}

/** The sid of the session cookie currently on this request, if any. */
export function getCurrentSessionId(): string | null {
  const token = readSessionCookie();
  if (!token) return null;
  try {
    const payload = jwt.verify(token, getSessionSecret()) as jwt.JwtPayload;
    return typeof payload.sid === "string" ? payload.sid : null;
  } catch {
    return null;
  }
}

/**
 * Verify the cookie against the database: JWT signature → session row
 * (not revoked, not expired) → customer row (active). Null when not signed in.
 * Cookies issued before the session rows existed carry no `sid` and are
 * treated as signed out (one-time re-login after this deploy).
 */
export async function getCurrentCustomer(): Promise<CustomerSession | null> {
  const token = readSessionCookie();
  if (!token) return null;
  let payload: jwt.JwtPayload;
  try {
    payload = jwt.verify(token, getSessionSecret()) as jwt.JwtPayload;
  } catch {
    return null;
  }
  if (payload.type !== "customer" || typeof payload.sub !== "string") return null;
  if (typeof payload.sid !== "string") return null;

  try {
    const row = await prisma.customerSession.findUnique({
      where: { id: payload.sid },
      include: {
        customer: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            active: true,
            emailVerified: true,
            provider: true,
            passwordHash: true,
            providerAccountId: true,
          },
        },
      },
    });
    if (!row) return null;
    if (row.customerId !== payload.sub) return null;
    if (row.revokedAt !== null) return null;
    if (row.expiresAt.getTime() <= Date.now()) return null;
    const customer = row.customer;
    if (!customer || !customer.active || customer.id !== payload.sub) return null;
    return {
      id: customer.id,
      name: customer.name,
      email: customer.email,
      phone: customer.phone,
      emailVerified: customer.emailVerified !== null,
      provider: customer.provider,
      hasPassword: Boolean(customer.passwordHash),
      googleLinked: Boolean(customer.providerAccountId),
    };
  } catch {
    return null;
  }
}
