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
      const fresh = JSON.stringify({ count: 1, resetAt: now + windowSec * 1000 });

      // One atomic statement (P2-7): the old code ran findUnique then
      // upsert/update — two round trips per rate-limited request, and a
      // read-then-write race that let concurrent requests both read the same
      // count and both write count+1 (under-counting bursts).
      //
      // Blocked is signalled unambiguously by "no row returned": the
      // ON CONFLICT WHERE is re-checked against the latest committed row
      // after any conflict wait, so concurrent requests serialise on the row
      // and can no longer over-admit or corrupt the counter:
      //   missing / stale / unparseable -> fresh window (count 1)
      //   active window, count < limit  -> count + 1 (row returned: allowed)
      //   active window, count >= limit -> WHERE fails, no row: blocked
      const rows = await prisma.$queryRawUnsafe<
        { value: string | null; old_value: string | null }[]
      >(
        String.raw`WITH old AS (
           SELECT value FROM "SiteSetting" WHERE key = $2
         ),
         up AS (
           INSERT INTO "SiteSetting" (id, key, value, "updatedAt")
           VALUES ($1, $2, $3, NOW())
           ON CONFLICT (key) DO UPDATE SET
             "updatedAt" = NOW(),
             value = CASE
               WHEN "SiteSetting".value ~ '^\{"count":[0-9]+,"resetAt":[0-9]+\}$'
                 AND ("SiteSetting".value::jsonb ->> 'resetAt')::bigint > $4::bigint
                 THEN '{"count":' || (((("SiteSetting".value::jsonb ->> 'count'))::int + 1)::text)
                   || ',"resetAt":' || ("SiteSetting".value::jsonb ->> 'resetAt')::text || '}'
               ELSE $3
             END
           WHERE NOT (
             "SiteSetting".value ~ '^\{"count":[0-9]+,"resetAt":[0-9]+\}$'
             AND ("SiteSetting".value::jsonb ->> 'resetAt')::bigint > $4::bigint
             AND ("SiteSetting".value::jsonb ->> 'count')::int >= $5::int
           )
           RETURNING value
         )
         SELECT (SELECT value FROM up) AS value,
                (SELECT value FROM old) AS old_value`,
        randomBytes(12).toString("hex"),
        fullKey,
        fresh,
        String(now),
        String(limit)
      );

      const row = rows[0];
      if (row?.value) {
        const record = parseRecord(row.value);
        if (record) {
          return {
            allowed: true,
            remaining: Math.max(0, limit - record.count),
            retryAfterSec: 0,
          };
        }
        // Unreachable in practice (we only ever write valid JSON); fail open
        // the same way the memory fallback does.
        return { allowed: true, remaining: limit - 1, retryAfterSec: 0 };
      }

      // Blocked: the row exists, is inside its window and is at the limit.
      // The snapshot taken by `old` shares this window whenever it shows an
      // active resetAt (a reset can only happen once the window has expired),
      // which covers the normal path with no extra query; otherwise (rare
      // concurrent reset/insert race) read the row once for an exact retry.
      let resetAt: number | null = null;
      const previous = row?.old_value ? parseRecord(row.old_value) : null;
      if (previous && previous.resetAt > now) {
        resetAt = previous.resetAt;
      } else {
        try {
          const current = await prisma.siteSetting.findUnique({
            where: { key: fullKey },
            select: { value: true },
          });
          const parsed = current ? parseRecord(current.value) : null;
          if (parsed && parsed.resetAt > now) resetAt = parsed.resetAt;
        } catch {
          // fall through to the conservative bound below
        }
      }
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.max(
          1,
          Math.ceil(((resetAt ?? now + windowSec * 1000) - now) / 1000)
        ),
      };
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
  } catch (_error) {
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
