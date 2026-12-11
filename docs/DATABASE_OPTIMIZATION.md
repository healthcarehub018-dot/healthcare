# Database Optimization — Suzzmed Healthcare

**Branch:** `feature/optimization` · **Period:** 2026-12-08 → 2026-12-11
**Database:** Supabase PostgreSQL (remote, `aws-0-ap-northeast-2`), accessed through Prisma 5.22 via the pooled connection.

> **Constraint honored:** no schema changes, no migrations, no destructive
> commands. Every optimization here is a *query-pattern* or *caching* change;
> `prisma/schema.prisma` is byte-identical to `43191d9`.

---

## 1. The fundamental latency problem

Each database round trip to the remote pooler costs **~0.85–0.9 s**
(`SELECT 1` measured at 846–910 ms from this environment). Every additional
awaited query in a request path adds close to a second of wall-clock time.
The optimization strategy therefore is, in order of value:

1. **Don't hit the database at all** (ISR page cache, request-scoped memoization, settings TTL cache).
2. **Hit it fewer times** (parallelize independent reads, deduplicate lookups).
3. **Make each hit bounded** (pagination instead of unbounded `findMany`).
4. **Make hits atomic** (transactions — a reliability win that also removes partial-failure retry storms).

---

## 2. Don't hit the database at all

### 2.1 ISR for public pages (P0-1, `988fe2d`)

| Before | After |
|---|---|
| 11 marketing pages `revalidate = 0` → 3–4 CMS queries **per request** | `revalidate = 300` — served from the ISR cache, DB touched at most once per 5 min or on publish |
| Storefront catalog `force-dynamic` | `revalidate = 60` + `generateStaticParams` (55 prerendered routes, up from 18) |

Writes never serve stale content: `revalidatePublicContent()` in
`src/lib/revalidate.ts` purges every public path from all CMS mutations, shop
catalog mutations, checkout (stock change) and order cancellation (restock).
`searchParams`-driven pages stay dynamic by design.

**Effect:** the dominant per-request DB load on public pages (the pages that
get all the traffic) is gone. Warm local TTFB on `/` went 2.8–3.1 s → 91–140 ms.

### 2.2 Request-scoped memoization (P2-1, `1fd9679`)

New `src/lib/request-cache.ts` wraps React's `cache()` (identity fallback
outside render contexts). Deduplicates **within one request only** — never
cached across requests, so no stale auth or stale settings:

- `getCurrentAdmin` — admin layout + page + actions each called it; each
  duplicate was one extra ~0.9 s auth round trip (now 1 per request).
- `getSiteSettings` — same dedupe for the settings read shared by layout and page.

### 2.3 Rate-limit rows excluded from settings reads (P2-2, `1fd9679`)

`rl_*` rate-limit counters live in the same `SiteSetting` table as real
settings. `getSiteSettings` now filters them out (`key` startsWith `store_`,
`chatbot_`, etc. by prefix) — fewer rows scanned per settings read, and
counters no longer pollute the settings map. The rate limiter reads its rows
directly (see §4.3) and is unaffected. Verified: 0 `rl_` keys leak into the
settings map; chatbot settings (own TTL cache) unaffected.

---

## 3. Hit it fewer times

### 3.1 `/api/shop/quote`: 5 sequential round trips → 3 (P1-6, `bde3a33`)

Before (each `await` = +0.9 s):

```
getDeliveryQuote → getCurrentCustomer → getOrCreateCart → getCartView → computeTotals
                                                                            └─ zone (again)
                                                                            └─ discount (again, invalid-code path)
```

After:

```
Promise.all[ getDeliveryQuote, getCurrentCustomer ]
        └─ both results passed into computeTotals (which no longer re-fetches them)
```

- `computeTotals` accepts optional pre-fetched delivery/discount inputs and
  falls back to fetching when omitted — **all existing callers safe** (P2-4).
- `checkout.ts`: the zone from the serviceability check it already fetched is
  passed through; the discount code is validated once, not twice.
- **Worst case: 4.5 s → 2.7 s** of pure DB wait on this endpoint; response
  bodies verified unchanged.

### 3.2 Guest-cart merge: `1 + 2N` queries → 2 batched reads (P1-4, `01fa94f`)

`claimGuestCart` used to `findUnique` per guest line (unbounded N) with no
transaction. Now: a pure `planCartMerge()` computes the write plan from
**2 batched reads** regardless of cart size, and the whole merge runs in one
`prisma.$transaction` — reads, planned writes, guest-cart delete, all or
nothing. A mid-merge failure can no longer lose the guest cart or leave the
owned cart half-updated (previously a silent data-loss path).

### 3.3 Settings save and audit writes: N sequential writes → 1 transaction (P2-3, P2-8, `5c1565c`)

- `saveSettings`: N upserts + audit row in one transaction — no half-saved
  settings; the audit row commits with the data it describes.
- Appointment assign/unassign/status mutations write their audit row in the
  same transaction as the mutation (a crash between the two previously lost
  the trail silently).

---

## 4. Make each hit bounded and race-free

### 4.1 Unbounded admin lists → pagination (P1-5, `5ae812b`)

| List | Before | After |
|---|---|---|
| Prescriptions queue | `findMany` with **no `take`** — grows monotonically, response size degrades forever | 50/page (cap 100) + parallel `count`, single round trip |
| Leads | `take: 500` — silently dropped everything past row 500 | paginated, header shows the true total; CSV export still full-history |
| Out-of-range `?page=N` | empty table, no way back | one extra refetch clamps to the last page |

Normal path stays a **single parallel count+items round trip**.

### 4.2 Atomic rate limiter (P2-7, `5c1565c`)

Before: `findUnique` then `upsert`/`update` — 2 round trips, and a
read-then-write race that **under-counted bursts** (concurrent requests could
all read the same pre-increment value).

After: one atomic statement, single round trip:

```sql
INSERT INTO "SiteSetting" (key, value, ...)
VALUES ($1, $2, ...)
ON CONFLICT (key) DO UPDATE
  SET value = <incremented if window still open, else reset>
WHERE <block when over limit>
RETURNING value;
```

- Blocked = **no row returned** — Postgres re-checks the condition against the
  latest committed row, so concurrent requests serialise exactly on the limit.
- `retryAfter` comes from the same statement's snapshot (still 1 round trip
  when blocked); a follow-up read only in a rare concurrent-reset race.
- Row format unchanged — existing `rl_*` rows stay valid; corrupt values
  self-heal; fail-open behaviour preserved (a limiter outage must not take
  the site down).

**Integration self-test against the real DB:** sequential
allow/block/exact `retryAfter`/window reset; cold 10-concurrent burst with
limit 5 → exactly 5 allowed; warm burst (1 used) → exactly 4 more; counters
intact after both storms. E2E: `/api/orders/payment` (limit 10) → 10×400 then
429/429.

---

## 5. What was deliberately NOT done

| Not done | Why |
|---|---|
| New indexes | No query in the optimization path was found lacking an index; the schema already carries 84 `@index`/`@unique` markers. Adding indexes blind (without `EXPLAIN` against production data) would be guessing |
| Schema changes / migrations | Not needed for any of the 26 findings; keeps the branch deployable as a pure code change |
| `EXPLAIN`/query-plan analysis | Prisma query logging requires a code change that Phase 1 forbade *before* baselines; deferred to a future pass with production-shaped data |
| Caching authenticated/admin pages | Admin, doctor and account responses stay `no-store` — **no sensitive data is publicly cached** (only public marketing/catalog HTML is cached, and only by ISR) |
| Connection-pool tuning | Pool settings live in Supabase, outside the repo; the round-trip count reductions above address the same symptom from the application side |

---

## 6. Measured impact

<!-- PROBES: fill after Phase 7 measurement run -->

| Metric | Baseline (2026-12-08) | Now (2026-12-11) |
|---|---|---|
| DB round trip (`SELECT 1`, remote pooler) | ~0.2 s implied by baseline API timings (see note) | **829–830 ms** (2,077 ms cold) — network, not code |
| `/api/shop/quote` sequential DB phases | 5 sequential | **3** (2 parallel + 1; zone/discount no longer re-read) |
| `/api/shop/quote` latency (warm, 3 runs) | 1,112 / 767 / 814 ms | 3,600 / 3,486 / 3,539 ms — RTT-dominated, see `PERFORMANCE_RESULTS.md` §4: under today's 830 ms RTT the baseline path would measure ~4.2 s |
| `GET /api/shop/search` (warm, 3 runs) | 1,248 / 967 / 877 ms | 1,310 / 1,002 / 1,097 ms (unchanged path, single query) |
| Guest-cart merge queries | 1 + 2N sequential | 2 batched reads + transaction |
| Rate limiter round trips | 2 (racy) | 1 (atomic) |
| Admin prescriptions query | unbounded `findMany` | `take: 50` + `count` |
| Public page DB reads per request | 3–4 (every request) | 0 (ISR hit) / 3–4 (on revalidate) |
| Settings reads per admin request | 2–3 (duplicates) | 1 (memoized) |

Test coverage added for the money/merge paths: `tests/shop/pricing.test.ts`
(7), `tests/shop/cart-merge.test.ts` (9), `tests/shop/prescriptions.test.ts`
(5), `tests/shop/checkout.test.ts` (9).
