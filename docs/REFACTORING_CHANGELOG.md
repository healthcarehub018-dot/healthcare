# Refactoring & Optimization Changelog — `feature/optimization`

**Branch:** `feature/optimization` (cut from `43191d9`, the commit running in production)
**Period:** 2026-12-08 → 2026-12-11
**Scope:** All 26 findings from `docs/ENGINEERING_AUDIT.md` (P0-1 … P3-6). Audit-then-improve: every change is traced to a measured finding; no redesigns, no rewrites, no dependency upgrades, no schema changes.

Each entry lists the finding ID(s), the commit hash, what changed, and how it was verified. Verification for every commit: `npx tsc --noEmit`, `npm run lint`, `npm test`, `npm run build` unless noted otherwise.

---

## 1. Performance

### P0-1 — ISR for public pages (`988fe2d`)

Marketing pages were `revalidate = 0` (rendered on every request, 1.0–9.4 s TTFB in production) and storefront catalog pages were `force-dynamic`.

- `revalidate = 300` on 11 marketing pages, `revalidate = 60` on shop catalog pages; `generateStaticParams` for `services/[slug]`, `meals/[slug]`, `products/[slug]` (55 prerendered routes, up from 18).
- New `src/lib/revalidate.ts` — `revalidatePublicContent()` purges every public ISR path; wired into all CMS mutations, shop catalog mutations, checkout (stock change) and order cancellation (restock), so published content is never stale after a write.
- `searchParams`-driven pages (`/shop/meals`, `/shop/medicines`) stay dynamic by design.
- `/programs`: category filter extracted into a `ProgramCatalog` client child (`useSearchParams` under `Suspense`) so the page itself can be static.
- **Measured:** warm local `/` 2.8–3.1 s → 91–140 ms; production-style TTFB path no longer re-renders per request.

### P0-2 — Image pipeline (`a5aa127`, `5b55f1e`)

- All 27 `public/shop` JPGs re-encoded to WebP (cwebp q82; heroes q75/55–68): `public/` 3.5 MB → 2.0 MB. References updated in code **and** in the database (14 meals + 16 products in one transaction, 0 `.jpg` URLs remaining; reversible by suffix swap).
- 23 of 29 raw `<img>` converted to `next/image` with `fill` + `sizes` (6 admin-only thumbnails in fixed-size boxes deliberately left as-is — no CLS there). Remote Unsplash images now served resized through `/_next/image`.
- `sharp` ^0.35.6 added as a dependency (Next.js production image optimizer; without it the slow fallback path is used).
- **Measured:** `/shop` weight 929 → 585 KB, LCP 4522 → 3278 ms; `/` weight 1332 → 711 KB; CLS 0.000 on both.

### P1-1 — Defer and scope smooth-scroll (`bb6940b`)

`SmoothScrollProvider` imported `lenis` statically in the root layout, so every route (including `/admin`, `/doctor`) downloaded and executed it (~3.4 s of layout-chunk bootup on throttled mobile).

- `lenis` loads as an async chunk after hydration (`requestIdleCallback`); skipped on `/admin`, `/doctor`, `/account`, `/cart`, `/checkout`, on touch devices, and under `prefers-reduced-motion`.
- **Measured:** home TBT 5,013 → 2,275 ms; layout chunk no longer among the top offenders.

### P1-2 + P3-5 — Loading skeletons, hide `X-Powered-By` (`3e88cd9`)

- `loading.tsx` for the storefront, admin dashboard and doctor panel route groups so 1–3 s dynamic navigations show feedback instead of appearing frozen.
- `poweredByHeader: false` — framework version no longer in response headers.

### P1-3 — Eliminate CLS on cart and checkout (`35d4b27`)

Root cause traced with a buffered `PerformanceObserver`: React reuses the loading skeleton's div when data resolves, so the geometry change was reported as a shift.

- `/cart`: loading branch renders the same structure as the resolved empty state (identical `SectionHeading` node + a placeholder sized to `EmptyState`'s measured 348 px) — the swap is pixel-identical.
- `/checkout`: new loading branch sized like the empty state replaces rendering the full wizard during hydration.
- **Measured:** `/cart` CLS 0.299 → 0.000, `/checkout` 0.210 → 0.000 (3 runs); `/assessment` 0.765 → 0.000 after the ISR work (re-verified).

### P1-6 + P2-4 — Parallelize quote reads, deduplicate lookups (`bde3a33`)

- `/api/shop/quote` ran 5 sequential DB round trips (each ~0.9 s to the remote Supabase pooler). Now 3: `getDeliveryQuote` + `getCurrentCustomer` in `Promise.all`; delivery quote and discount result passed into `computeTotals`.
- `computeTotals` accepts optional pre-fetched delivery/discount inputs (falls back to fetching — all existing callers safe).
- `checkout.ts`: zone passed through from the serviceability check it already fetched; discount validated once (was read twice on the invalid-code path).
- **Tests:** new `tests/shop/pricing.test.ts` (7 tests) covers `computeTotals` math.

### P1-5 — Paginate unbounded admin lists (`5ae812b`)

- Prescriptions queue: `findMany` had no `take` at all — the table grows monotonically. Now 50/page (cap 100) with count + pager.
- Leads: `take: 500` silently dropped everything past row 500. Now paginated with a true total in the header; CSV export still covers full history.
- Out-of-range `?page=N` clamps with one extra refetch so the table is never silently empty.

### P2-1 + P2-2 — Request-scoped memoization, settings reads slimmed (`1fd9679`)

- New `src/lib/request-cache.ts`: wraps React `cache()` when available, identity fallback otherwise — dedupes within one request, never crosses requests.
- `getCurrentAdmin` memoized (admin layout + page + actions each called it → one duplicate auth round trip per extra caller).
- `getSiteSettings` memoized and now excludes the `rl_*` rate-limit counters sharing the `SiteSetting` table (they are not settings; rate limiter reads them directly — unaffected).

### P2-6 + P3-3 — Dead fonts, font preload, favicon (`1b09918`)

- Deleted 6 grep-verified unreferenced font files (134 kB `Geist*.woff` + 4 unused `public/fonts` woff2 ≈ 254 kB total).
- The two used woff2 files preloaded from the root layout (verified in served HTML) — font fetch starts with HTML parse instead of ~823 ms after CSS.
- Favicon recompressed 25,931 → 8,328 B (−68%) by decoding all ICO frames with sharp and re-encoding PNG-backed; verified visually side-by-side.

### P3-4 — Client/server boundary splits (`b310728`)

- `/contact`: form state + submit handler extracted to `src/app/contact/ContactForm.tsx`; the page (hero, channels, privacy notice, chrome) is now a **server** component.
- `/assessment`: the 470-line wizard extracted to `src/app/assessment/AssessmentWizard.tsx` (`useSearchParams` stays under the `Suspense` boundary the shell owns); page is a server shell.
- **Measured:** First Load JS `/contact` 105 → 102 kB, `/assessment` 107 → 104 kB; rendered text byte-identical to pre-split snapshots (verified by diff).
- **Deliberately not split:** `/cart` and `/checkout`. Every branch of their render trees reads cart/step state, so a server parent would change nothing measurable — cosmetic churn on the two riskiest pages. The audit's "extract the checkout wizard" idea is a maintainability refactor with no hydration win; deferred rather than faked.

---

## 2. Security

### P1-7 — Content-Security-Policy and hardened headers (`ece0f07`)

- `next.config.mjs` had been corrupted by a partial edit (malformed `images` block); rewritten with the original headers preserved plus a strict CSP: `default-src 'self'`, `script/style 'self'` + inline (App Router bootstrap), `img` self + `data:`/`blob:` + `images.unsplash.com`, `object-src 'none'`, `base-uri/form-action 'self'`, `frame-ancestors 'none'`.
- `unsafe-eval` only in dev (webpack dev server); production header verified without it. `REPORT_ONLY` flag available for auditing violations.
- The app has zero third-party scripts/analytics/embeds, so enforcement costs nothing.
- Kept: `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`.

### P2-7 — Atomic rate limiter (`5c1565c`, part)

2 sequential queries (findUnique + upsert/update) replaced by one atomic `INSERT … ON CONFLICT DO UPDATE … WHERE` in a single round trip. Blocked = no row returned (Postgres re-checks against the latest committed row), so concurrent requests serialise exactly on the limit instead of racing. Row format unchanged; existing `rl_*` rows stay valid; fail-open behaviour preserved.
**Verified by integration self-test:** sequential allow/block/exact retryAfter/window reset; cold 10-concurrent burst with limit 5 → exactly 5 allowed; warm burst → exactly 4 more; E2E `/api/orders/payment` → 10×400 then 429.

---

## 3. Reliability

### P1-4 — Transactional, batched guest-cart merge (`01fa94f`)

- `claimGuestCart` merged with `1 + 2N` sequential queries and **no transaction** — a mid-merge failure could lose the guest cart or leave the owned cart half-updated.
- New pure `planCartMerge()` decides quantity increases (capped at `MAX_LINE_QUANTITY`, min 1) vs fresh creates in one pass; the whole merge now runs in one `prisma.$transaction`: 2 batched reads for any cart size, then planned writes, then guest-cart delete — all or nothing.
- **Tests:** `tests/shop/cart-merge.test.ts` (9 tests: cap, min clamp, duplicates, type collision, mixed plans, no-ops).

### P2-3 + P2-8 — Atomic settings save and audit trail (`5c1565c`)

- `saveSettings`: N sequential upserts + audit row → one transaction (no half-saved settings; audit commits with the data it describes).
- Appointments admin: assign/unassign/status mutations write their audit row in the same transaction as the mutation (previously a crash between the two silently lost the trail).

### P2-8 — see above (same commit)

---

## 4. Accessibility

### P2-5 — WCAG AA contrast, landmarks, heading order, labels (`5a989f4`)

- Muted text `#6F7770` → `#6A716B` (4.36 → 4.75 on `#F8F9F6`), 400+ uses.
- Brand green split by context: light backgrounds → `#5C775F` (4.67–4.93), dark cards → `#A7D9AE` (≥4.63 worst case), classified per occurrence including icons (non-text 3:1).
- CTA buttons 3.10 → 4.93 with darkened hovers; nav CTA + admin role badge fixed; landmarks/heading order/labels corrected.
- **Measured:** Lighthouse accessibility — 7 of 11 baseline pages <95 → **all 15 tested pages score 100** (admin/login 87 → 100, weight-loss 88 → 100, home 91 → 100, contact 93 → 100, faq/assessment/doctor-login 94 → 100).

---

## 5. Code quality & maintainability

### P3-1 — Strict lint rules as errors (`4b4fba1`)

- `.eslintrc.json`: `@typescript-eslint/no-unused-vars` (error, `^_` escape hatch) and `@typescript-eslint/no-explicit-any` (error); plugin registered.
- Surfaced 78 violations, all fixed: ~60 dead import specifiers across actions/app/admin/store/components, 8 dead catch bindings renamed `_error`.

### P3-3 — Dead code removal (`4b4fba1`)

- checkout: never-called `mapAutofillFromPincodeResult`, `AddressAutofill` interface and the `detectCurrentLocation` handler (definition-only refs; the "Use current location" card never invoked it).
- `lib/utils` `formatCurrency`/`formatDate` (en-US), `money.ts` `formatINRFlexible` — grep-verified 0 consumers.
- Audit note: `HeroDark` `Image` import flagged as dead is actually used — audit entry stale, kept.

### P3-2 — Single-source formatting (`f87cdd7`)

- **Dates:** new `src/lib/format.ts` (`formatDate`/`formatDateTime`/`formatTime`, fixed `en-IN`, invalid input → `""` instead of throwing). Migrated 29 ad-hoc `toLocale*` sites across store/admin/doctor/marketing/chatbot (16 `formatDateTime`, 11 `formatDate`, 2 `formatTime`); chatbot's local `formatTime` helper deleted. Mixed en-US/en-IN/default locales now render consistently.
- **Status labels:** new `src/lib/shop/statuses.ts` (`ORDER_STATUS_META` moved from `lib/shop/orders.ts` and re-exported for back-compat, `PRESCRIPTION_STATUS_META`, `SUPPORT_STATUS_META` incl. `REJECTED_PAYMENT` parity). Duplicate `STATUS_LABELS` + `STATUS_TONE_BY_KEY` maps deleted from `components/shop/ui.tsx`; `StatusPill` derives label+tone from the shared maps (identical output, same muted fallback). `StatusMeta.tone` union gains `'amber'` (was smuggled via cast).
- **Money:** 4 hand-rolled paise→rupee sites now use `formatINR` (checkout min-order error + order-received email, pricing min-order reason, payments mismatch error).
- **Verified visually** on the flagship page (`/admin/shop/orders` + order detail): pill labels correct, dates render `4 Dec 2026` / `4 Dec 2026, 09:33 pm`.

### P3-6 — Log silent failures (`4b4fba1`)

Previously swallowed `catch {}` blocks now log with context (no behaviour change; no secrets or PII logged).

---

## 6. Testing (P1-8)

### `1b6a1d6` — 141 → 168 tests, zero DB dependency

| File | Tests | Covers |
|---|---:|---|
| `tests/auth/middleware.test.ts` | 14 | Full role matrix with real HS256 tokens: matcher scope; `/doctor` public paths, login redirect with `next` param, invalid/expired/wrong-secret rejection, role admission; `/admin` documented fail-open, `DOCTOR` → `/doctor`, `SUPPORT` on exactly four screens, `EDITOR`/`ADMIN` blocked from Admin Staff, `SUPER_ADMIN` unrestricted; non-admin paths untouched |
| `tests/shop/checkout.test.ts` | 9 | `isIdempotencyCollision` (P2002-on-`idempotencyKey` = replay branch; other targets/meta shapes are not) and `shapeCreatedOrder` (stored money passes through untouched, discount preserved, Rx flags, payment instructions from admin settings, WhatsApp hand-off) |
| `tests/shop/prescriptions.test.ts` | 5 | Upload validation before any DB write: MIME whitelist exactly JPEG/PNG/WebP/PDF (SVG/HTML never), 415 checked before size, empty → 400, >5 MB → 413, all as `PrescriptionError` with the status the route maps |

Test-only exports added: `isIdempotencyCollision`, `shapeCreatedOrder` (`checkout.ts`), `DEFAULTS` (`settings.ts`).

---

## 7. Intentionally not changed

| Item | Reason |
|---|---|
| `prisma/schema.prisma` / migrations | No schema change was needed for any finding; **zero migrations** added, no destructive DB commands run |
| `/cart`, `/checkout` server shells | Fully state-driven render trees — a server parent would be cosmetic (P3-4 entry) |
| Admin orders filter chips ("Rx review", "Payment check") | Curated filter copy, not status-label duplication — deduping them would change UX wording |
| `APPOINTMENT_STATUS_LABELS` in `doctor/access.ts` | Already single-copy, different domain from shop statuses |
| Dependency upgrades | Out of scope by instruction (no blind upgrades); only `sharp` added (P0-2, required by Next for production image optimization) |
| Auth system, business logic, brand/design | Preserved throughout; all changes are additive or behaviour-preserving |

---

## 8. Verification summary

Every commit: `npx tsc --noEmit` (0 errors), `npm run lint` (clean), `npm run build` (compiled), `npm test`.

| Checkpoint | Result |
|---|---|
| Tests at baseline | 125 |
| Tests now | **168 / 168 pass** |
| Lint rules | 2 strict rules enabled as errors, 78 violations fixed, 0 remaining |
| Build | All routes compile; marketing pages `○` (ISR) instead of `ƒ` |
| First Load JS shared | 87.3 → 87.4 kB (flat — JS was never the bottleneck; see `PERFORMANCE_RESULTS.md`) |
| Admin smoke | 9 admin routes 200 with a real session, correct labels/dates |
| Public smoke | 12 public routes 200, no error markers |
| Visual/content parity | `/contact`, `/assessment`, `/cart`, `/checkout` render byte-identical visible text vs pre-change snapshots |

**Production deployment has NOT been performed** — it requires explicit approval. Production still runs `43191d9`.
