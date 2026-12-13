/**
 * Single-use, expiring, hashed tokens for email verification and password
 * reset.
 *
 * * The raw token exists only in the emailed link — the database stores a
 *   SHA-256 hash, so a database leak cannot be replayed as a valid link.
 * * Single-use: consumption flips `consumedAt` with a conditional update, so
 *   two concurrent redemptions can never both succeed.
 * * Expiry is enforced on read; expired rows are swept opportunistically.
 */
import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";

export type AuthTokenType = "EMAIL_VERIFICATION" | "PASSWORD_RESET";

export const AUTH_TOKEN_TTL_SECONDS: Record<AuthTokenType, number> = {
  EMAIL_VERIFICATION: 60 * 60 * 24, // 24 hours
  PASSWORD_RESET: 60 * 60, // 1 hour
};

export function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export function generateRawToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Is a token row still usable at `now`? Pure — unit tested. */
export function isTokenUsable(
  token: { expiresAt: Date; consumedAt: Date | null },
  now: Date = new Date()
): boolean {
  return token.consumedAt === null && token.expiresAt.getTime() > now.getTime();
}

/**
 * Issue a fresh token for a customer. Any previous unconsumed token of the
 * same type is invalidated (delete) so only the newest link works.
 * Returns the RAW token (to embed in the email) — it is never stored.
 */
export async function issueAuthToken(
  customerId: string,
  type: AuthTokenType
): Promise<string> {
  const raw = generateRawToken();
  const ttl = AUTH_TOKEN_TTL_SECONDS[type];
  await prisma.$transaction([
    prisma.authToken.deleteMany({
      where: { customerId, type, consumedAt: null },
    }),
    // Opportunistic sweep of this customer's expired tokens.
    prisma.authToken.deleteMany({
      where: { customerId, expiresAt: { lt: new Date() } },
    }),
    prisma.authToken.create({
      data: {
        customerId,
        type,
        tokenHash: hashToken(raw),
        expiresAt: new Date(Date.now() + ttl * 1000),
      },
    }),
  ]);
  return raw;
}

/**
 * Consume a token (single-use). Returns the customerId on success, null when
 * the token is unknown, wrong type, already used, or expired.
 */
export async function consumeAuthToken(
  raw: string,
  type: AuthTokenType
): Promise<string | null> {
  if (!raw) return null;
  const hash = hashToken(raw);
  const token = await prisma.authToken.findUnique({ where: { tokenHash: hash } });
  if (!token || token.type !== type) return null;
  if (!isTokenUsable(token)) return null;
  // Atomic single-use: only one redemption can flip consumedAt from null.
  const consumed = await prisma.authToken.updateMany({
    where: { id: token.id, consumedAt: null },
    data: { consumedAt: new Date() },
  });
  if (consumed.count !== 1) return null;
  return token.customerId;
}
