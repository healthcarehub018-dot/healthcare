/**
 * Customer authentication — mirrors the existing admin auth implementation
 * (JWT in an httpOnly cookie, bcrypt password hash, re-checked against the
 * database on every request).
 *
 * Cookie: suzzmed_customer_session (httpOnly, sameSite lax, 30 days).
 */
import { cookies } from "next/headers";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { claimGuestCart } from "./cart";
import { claimGuestOrders } from "./orders";
import { notify, ShopEvents } from "./notifications";

export const CUSTOMER_COOKIE = "suzzmed_customer_session";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

export interface CustomerSession {
  id: string;
  name: string;
  email: string;
  phone: string | null;
}

function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET must be at least 32 characters.");
  }
  return secret;
}

function signToken(customer: CustomerSession): string {
  return jwt.sign(
    { sub: customer.id, name: customer.name, email: customer.email, type: "customer" },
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

export class CustomerAuthError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export async function registerCustomer(input: {
  name: string;
  email: string;
  phone?: string;
  password: string;
}): Promise<CustomerSession> {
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
      active: true,
    },
  });
  const session: CustomerSession = {
    id: customer.id,
    name: customer.name,
    email: customer.email,
    phone: customer.phone,
  };
  setSessionCookie(signToken(session));
  await claimGuestCart(customer.id);
  await claimGuestOrders(customer.id, email);
  await notify({
    channel: "EMAIL",
    event: ShopEvents.ACCOUNT_CREATED,
    recipient: email,
    subject: "Your Suzzmed account",
    body: `Welcome, ${customer.name}. Your Suzzmed account is ready.`,
  });
  return session;
}

export async function loginCustomer(
  email: string,
  password: string
): Promise<CustomerSession> {
  const normalized = email.trim().toLowerCase();
  const customer = await prisma.customer.findUnique({ where: { email: normalized } });
  if (!customer || !customer.active) {
    throw new CustomerAuthError("Invalid email or password.", 401);
  }
  const valid = await bcrypt.compare(password, customer.passwordHash);
  if (!valid) {
    throw new CustomerAuthError("Invalid email or password.", 401);
  }
  const session: CustomerSession = {
    id: customer.id,
    name: customer.name,
    email: customer.email,
    phone: customer.phone,
  };
  setSessionCookie(signToken(session));
  await claimGuestCart(customer.id);
  await claimGuestOrders(customer.id, customer.email);
  return session;
}

export async function logoutCustomer(): Promise<void> {
  try {
    cookies().delete(CUSTOMER_COOKIE);
  } catch {
    // no active request scope
  }
}

/** Verify the session cookie against the database. Null when not logged in. */
export async function getCurrentCustomer(): Promise<CustomerSession | null> {
  let token: string | undefined;
  try {
    token = cookies().get(CUSTOMER_COOKIE)?.value;
  } catch {
    return null;
  }
  if (!token) return null;
  try {
    const payload = jwt.verify(token, getSessionSecret()) as jwt.JwtPayload;
    if (payload.type !== "customer" || typeof payload.sub !== "string") return null;
    const customer = await prisma.customer.findUnique({
      where: { id: payload.sub },
      select: { id: true, name: true, email: true, phone: true, active: true },
    });
    if (!customer || !customer.active) return null;
    return {
      id: customer.id,
      name: customer.name,
      email: customer.email,
      phone: customer.phone,
    };
  } catch {
    return null;
  }
}
