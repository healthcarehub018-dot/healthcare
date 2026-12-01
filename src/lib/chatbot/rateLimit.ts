import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";

/**
 * Database-backed rate limiting.
 *
 * Netlify functions are stateless and ephemeral, so in-memory counters alone
 * would reset on every cold start and differ between instances. Counters are
 * therefore stored as short-lived rows in the existing SiteSetting table
 * (no schema migration needed). Identifiers are only ever stored as a salted
 * hash — raw IPs are never written or logged.
 *
 * If the database is unreachable the limiter fails OPEN (availability first);
 * this is documented in docs/CHATBOT_SETUP.md.
 */

export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

export interface RateLimitStore {
  consume(
    key: string,
    limit: number,
    windowSec: number,
    now: number
  ): Promise<RateLimitDecision>;
}

export function createMemoryRateLimitStore(): RateLimitStore {
  const buckets = new Map<string, { count: number; resetAt: number }>();

  return {
    async consume(key, limit, windowSec, now) {
      if (buckets.size > 1000) {
        for (const entryKey of Array.from(buckets.keys())) {
          const entry = buckets.get(entryKey);
          if (entry && entry.resetAt <= now) buckets.delete(entryKey);
        }
      }
      const existing = buckets.get(key);
      if (!existing || existing.resetAt <= now) {
        buckets.set(key, { count: 1, resetAt: now + windowSec * 1000 });
        return { allowed: true, remaining: limit - 1, retryAfterSec: 0 };
      }
      if (existing.count >= limit) {
        return {
          allowed: false,
          remaining: 0,
          retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
        };
      }
      existing.count += 1;
      return { allowed: true, remaining: limit - existing.count, retryAfterSec: 0 };
    },
  };
}

const memoryStore = createMemoryRateLimitStore();

interface BucketRecord {
  count: number;
  resetAt: number;
}

function parseRecord(value: string): BucketRecord | null {
  try {
    const parsed = JSON.parse(value) as BucketRecord;
    if (typeof parsed?.count !== "number" || typeof parsed?.resetAt !== "number") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function createDbRateLimitStore(prefix: string): RateLimitStore {
  let cleanupCounter = 0;

  return {
    async consume(key, limit, windowSec, now) {
      // Occasional cleanup of stale counters (24h old) so the table stays small.
      if (cleanupCounter++ % 40 === 0) {
        try {
          await prisma.siteSetting.deleteMany({
            where: {
              key: { startsWith: prefix },
              updatedAt: { lt: new Date(now - 24 * 60 * 60 * 1000) },
            },
          });
        } catch {
          // best effort
        }
      }

      const fullKey = `${prefix}${key}`;
      const row = await prisma.siteSetting.findUnique({ where: { key: fullKey } });
      const record = row ? parseRecord(row.value) : null;
      const resetAt = record && record.resetAt > now ? record.resetAt : now + windowSec * 1000;

      if (!record || record.resetAt <= now) {
        await prisma.siteSetting.upsert({
          where: { key: fullKey },
          update: { value: JSON.stringify({ count: 1, resetAt }) },
          create: { key: fullKey, value: JSON.stringify({ count: 1, resetAt }) },
        });
        return { allowed: true, remaining: limit - 1, retryAfterSec: 0 };
      }

      if (record.count >= limit) {
        return {
          allowed: false,
          remaining: 0,
          retryAfterSec: Math.max(1, Math.ceil((resetAt - now) / 1000)),
        };
      }

      await prisma.siteSetting.update({
        where: { key: fullKey },
        data: { value: JSON.stringify({ count: record.count + 1, resetAt }) },
      });
      return { allowed: true, remaining: limit - (record.count + 1), retryAfterSec: 0 };
    },
  };
}

let salt: string | null = null;

/** One store per prefix so the periodic cleanup counter survives requests. */
const dbStores = new Map<string, RateLimitStore>();

function getDbStore(prefix: string): RateLimitStore {
  const existing = dbStores.get(prefix);
  if (existing) return existing;
  const store = createDbRateLimitStore(prefix);
  dbStores.set(prefix, store);
  return store;
}

function getSalt(): string {
  if (salt) return salt;
  const secret = process.env.SESSION_SECRET;
  salt = secret && secret.length >= 32 ? secret : randomBytes(16).toString("hex");
  return salt;
}

/** Salted, non-reversible bucket identifier (never log the result). */
export function hashBucket(identifier: string): string {
  return createHash("sha256").update(`${getSalt()}::${identifier}`).digest("hex").slice(0, 32);
}

export interface RateLimitOptions {
  /** e.g. client IP — hashed before use, never stored raw. */
  identifier: string;
  limit: number;
  windowSec: number;
  prefix: string;
  /** Injectable for tests. */
  store?: RateLimitStore;
}

export async function enforceRateLimit(options: RateLimitOptions): Promise<RateLimitDecision> {
  const store = options.store ?? getDbStore(options.prefix);
  const key = hashBucket(options.identifier);
  try {
    return await store.consume(key, options.limit, options.windowSec, Date.now());
  } catch (error) {
    // DB unavailable: fall back to a per-instance counter rather than failing.
    console.error("Rate limit store unavailable; using in-memory fallback.");
    return memoryStore.consume(key, options.limit, options.windowSec, Date.now());
  }
}

/** Best-effort client identifier from request headers. */
export function getClientIdentifier(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return (
    headers.get("x-nf-client-connection-ip") ||
    headers.get("client-ip") ||
    "unknown"
  );
}
