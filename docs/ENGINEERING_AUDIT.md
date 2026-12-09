# Engineering Audit — Suzzmed Healthcare

**Audited:** 2026-12-08
**Commit:** `43191d9` (branch `main`)
**Type:** Read-only audit. No code was changed while producing this document.
**Companion:** measured numbers live in [`PERFORMANCE_BASELINE.md`](./PERFORMANCE_BASELINE.md).

---

## 1. Method

- Full static review of `src/` (206 TS/TSX files, ~35,300 lines), `prisma/schema.prisma`, configs, and `tests/`.
- Production build (`next build` + `next start`) measured with curl and Lighthouse 13.7.0 (mobile + desktop presets).
- Production site `https://suzzmed.netlify.app` probed for TTFB and response headers.
- Read-only database inspection: row counts, `pg_indexes`, `pg_stat_user_tables` (SELECT only).
- Four specialized audits were planned; one (database/query) ran to completion. Free-usage limits stopped the other three agents, so security, frontend and code-quality findings below were performed directly and are evidence-cited.

### Verification baseline (all green at audit time)

| Command | Result |
|---|---|
| `npx tsc --noEmit` | Pass, 0 errors |
| `npm run lint` | Pass, no warnings |
| `npm test` | Pass, 125/125 (23.5 s) |
| `npm run build` | Pass |

These four commands are the regression gate for every later phase.

---

## 2. Findings summary

| ID | Sev | Area | Finding |
|---|---|---|---|
| P0-1 | **P0** | Performance | Every marketing page re-renders per request; HTML never cached → prod TTFB 1.0–9.4 s |
| P0-2 | **P0** | Performance | Unoptimized images: raw `<img>`, no dimensions, 425 kB heroes → `/shop` mobile LCP 6.55 s |
| P1-1 | P1 | Performance | `lenis` + `framer-motion` in root layout → loaded on every route incl. `/admin`, `/doctor`; home mobile TBT 5,013 ms |
| P1-2 | P1 | UX/Perf | Zero `loading.tsx` route boundaries while TTFB is 1–9 s |
| P1-3 | P1 | Perf/A11y | CLS failures: `/assessment` 0.765, `/cart` 0.299, `/checkout` 0.210 |
| P1-4 | P1 | Backend | `claimGuestCart` N+1 loop, no transaction (`src/lib/shop/cart.ts:364-391`) |
| P1-5 | P1 | Backend | Unbounded admin lists: prescriptions (no `take`), leads (`take: 500`, no pagination) |
| P1-6 | P1 | Performance | Sequential DB round trips in `/api/shop/quote` and `/api/shop/search` → 0.77–1.25 s |
| P1-7 | P1 | Security | No Content-Security-Policy header anywhere |
| P1-8 | P1 | Reliability | No tests for the money path: `checkout.ts`, `cart.ts`, `pricing.ts`, `middleware.ts`, upload |
| P2-1 | P2 | Backend | `getCurrentAdmin` not memoized → duplicate auth query per admin page render |
| P2-2 | P2 | Backend | `getSiteSettings` full-table scan including `rl_*` rate-limit rows, on every dynamic render |
| P2-3 | P2 | Backend | Settings saves: 11 sequential upserts, no transaction (partial-save risk) |
| P2-4 | P2 | Backend | Checkout reads `DeliveryZone` twice, `Discount` twice on the error path |
| P2-5 | P2 | A11y | 7 of 11 pages score < 95 on Lighthouse accessibility (contrast, headings, landmarks, ARIA, touch targets) |
| P2-6 | P2 | Performance | ~254 kB of unused fonts + 26 kB favicon; fonts not preloaded |
| P2-7 | P2 | Backend | Rate limiter: 2 sequential queries, non-atomic, pollutes `SiteSetting` table |
| P2-8 | P2 | Reliability | Audit-log write not in the same transaction as its mutation (`appointments-admin.ts:94-104`) |
| P3-1 | P3 | Quality | ESLint `no-unused-vars` and `no-explicit-any` disabled |
| P3-2 | P3 | Quality | Money/status formatting duplicated across ~37 sites and 2 status-label systems |
| P3-3 | P3 | Quality | Dead code: unused `Image` import, unused Geist fonts, 4 unreferenced woff2 |
| P3-4 | P3 | Performance | 46 `"use client"` files; `checkout/page.tsx` (1,705 lines) is entirely client |
| P3-5 | P3 | Security | `x-powered-by: Next.js` exposed |
| P3-6 | P3 | Quality | 62 bare `catch` blocks with no logging convention |

**No P0 security vulnerabilities were found.** The authentication, authorization and payment paths are notably well built (section 5).

---

## 3. P0 — Critical

### P0-1. Every marketing page renders per request and HTML is never cached

- **File:** 52 files export `revalidate = 0`, including `src/app/page.tsx:18`, `src/app/programs/page.tsx`, `src/app/faq/page.tsx`, `src/app/terms/page.tsx`, `src/app/services/[slug]/page.tsx`, `src/app/weight-loss/page.tsx`; response header observed in production: `cache-control: private,no-cache,no-store,max-age=0,must-revalidate`.
- **Problem:** Each view re-runs 3–4 CMS queries against remote Supabase and re-serialises a 46–257 kB HTML document. Nothing anywhere (edge, CDN, browser) may reuse it.
- **Why it matters:** Production TTFB measured 9,351 ms / 3,896 ms for `/`, 3.6 s for `/shop`, 2.2 s for `/programs`, 1.5 s for `/faq`. Lighthouse reports *"Reduce initial server response time — 3,075 ms, potential savings 2,975 ms"* on `/`. This single issue caps the Lighthouse performance score of every page and dominates real-user LCP.
- **Solution:** Convert CMS-backed public pages to ISR: replace `revalidate = 0` with a short TTL (60–300 s) and add on-demand revalidation — the CMS save actions in `src/actions/cms.ts` call `revalidatePath()` / `revalidateTag()` so admin edits still appear immediately. Keep `force-dynamic` only where cookies are read (cart, checkout, account, admin, doctor). Optionally add Netlify stale-while-revalidate for anonymous HTML.
- **Expected improvement:** TTFB from 1.0–9.4 s → typically 50–400 ms for cache hits; Lighthouse "initial server response" opportunity (~3 s) largely eliminated; every page's performance score rises.
- **Regression risk:** **Medium.** CMS edits could show up stale if an action forgets to revalidate. Mitigate with a short TTL as backstop, add a test asserting every CMS mutation calls `revalidatePath`, and verify each admin save flow manually after the change.

### P0-2. Images are unoptimized: raw `<img>`, no dimensions, oversized sources

- **File:** all 29 `<img>` tags in `src/` (e.g. `src/components/home/HomeHero.tsx:128`, `src/components/home/FeatureSection.tsx:117-220`, `src/app/page.tsx` IMAGES map, `src/app/(store)/shop/page.tsx`); `next/image` is imported once (`src/components/marketing/HeroDark.tsx:3`) and **never rendered** (`<Image` count = 0). `public/shop/hero/shop-hero.jpg` = 424.5 kB, `produce.jpg` = 380.8 kB; 0 files have WebP/AVIF variants.
- **Problem:** No `width`/`height` on any of the 44 production `<img>` tags (CLS risk), no responsive sizes, no modern formats, no `fetchpriority` on the LCP image, and 29 raw tags where `next/image` would do lazy-load + resize + format negotiation. Lighthouse: *"Improve image delivery — potential savings 217 kB"* on `/shop`.
- **Why it matters:** `/shop` mobile LCP = **6,555 ms** (worst measured), page weight 1,515 kB with a single 425 kB hero. Homepage transfers 293 kB + 128 kB + 116 kB + 112 kB of Unsplash photos.
- **Solution:** (a) Convert the 29 `<img>` tags to `next/image` (remotePatterns for `images.unsplash.com` already configured in `next.config.mjs`), or minimally add explicit `width`/`height`, `loading="lazy"` below the fold, and `fetchpriority="high"` on the LCP image; (b) re-encode `public/shop/**` JPGs to WebP/AVIF at the actual display sizes (target < 120 kB hero); (c) add `sizes` attributes.
- **Expected improvement:** `/shop` LCP 6.6 s → roughly 2.5–3 s; −200–400 kB page weight on image-heavy pages; CLS from image reflow eliminated.
- **Regression risk:** **Low–medium.** `next/image` can crop/change rendering if aspect ratios differ; verify every page visually (shop, home, weight-loss, meals) after conversion. Keep a manual screenshot pass.

---

## 4. P1 — Major

### P1-1. Smooth-scroll and motion libraries ship on every route

- **File:** `src/components/SmoothScrollProvider.tsx:4-5` imports `lenis` and `framer-motion`, and is rendered by the **root** `src/app/layout.tsx:3` — so `/admin/*`, `/doctor/*`, `/api` docs pages and every marketing page all download and hydrate them.
- **Problem:** Lighthouse on `/` (mobile): *Reduce JavaScript execution time 5,198 ms*, *Minimize main-thread work 18,311 ms*, TBT **5,013 ms**. Desktop `/` scores 91 with TBT 123 ms — the cost is CPU-bound and hits low-end/mobile hardest.
- **Why it matters:** TBT is the INP proxy; 5 s of blocked main thread makes the page feel dead after load, and admin/doctor staff pay this cost on every internal page.
- **Solution:** Move `SmoothScrollProvider` out of the root layout into the public marketing route groups (`src/app/(store)/layout.tsx` and the marketing pages' shared layout), keeping `MotionConfig` only where framer-motion is actually used. Alternatively dynamic-import Lenis and only initialise on routes that scroll long-form content.
- **Expected improvement:** Home mobile TBT 5,013 ms → likely < 2,000 ms; removes ~60–90 kB from admin/doctor first-load JS.
- **Regression risk:** **Low.** Behaviour difference: admin pages lose smooth scroll (they never needed it) and `MotionConfig reducedMotion="user"` must remain wherever framer-motion components render — verify admin/doctor pages for motion components before removing globally.

### P1-2. No loading states anywhere

- **File:** `find src -name "loading.tsx"` → **0 files** (only `error.tsx`, `global-error.tsx`, `not-found.tsx` exist at root).
- **Problem:** With 1–9 s server responses and no `loading.tsx`, client-side navigations show the old page with no feedback.
- **Why it matters:** Users perceive the site as frozen/hanging; inflates perceived latency far beyond actual TTFB.
- **Solution:** Add `loading.tsx` skeletons to `src/app/(store)/`, `src/app/admin/(dashboard)/`, `src/app/doctor/(panel)/` and the slow public routes (`/shop`, `/weight-loss`, `/programs`).
- **Expected improvement:** Perceived navigation latency near-instant; pairs with P0-1 (real latency also drops).
- **Regression risk:** **Very low.** Purely additive UI.

### P1-3. Layout shift failures on assessment, cart, checkout

- **File:** measured — `/assessment` CLS **0.765**, `/cart` 0.299, `/checkout` 0.210 (target ≤ 0.1). Contributors: images without dimensions (P0-2) and client-side content resolving above the footer in `src/app/assessment/page.tsx` (whole page is `"use client"` at line 1).
- **Why it matters:** CLS is a Core Web Vital; 0.765 means content jumps under the user's finger mid-interaction — on a health-assessment form this risks mis-taps and abandoned leads.
- **Solution:** Reserve space for late-rendering blocks (min-height / aspect-ratio), add image dimensions, render the footer after content resolves or pin layout with grid.
- **Expected improvement:** CLS < 0.1 on all three pages.
- **Regression risk:** **Low.** Visual check of the three pages.

### P1-4. Guest-cart merge is an N+1 loop without a transaction

- **File:** `src/lib/shop/cart.ts:364-391` (`claimGuestCart`): `findMany` guest items, then per item `findUnique` → `update`/`create`, then `cart.delete` — sequential, no `$transaction`.
- **Problem:** For *n* cart lines this is `3n + 2` round trips on the **login path**, non-atomic (a crash leaves a half-merged cart), and concurrent claims can race on `@@unique([cartId, itemType, itemId])` (`prisma/schema.prisma:551`) and throw.
- **Why it matters:** Login is the moment a guest converts to a customer; latency and data loss here directly cost orders.
- **Solution:** Wrap in `prisma.$transaction` and replace the loop with one raw statement: `INSERT INTO "CartItem" ... SELECT ... FROM guest cart ON CONFLICT ... DO UPDATE SET quantity = LEAST(...)` then delete the guest cart — all inside the transaction.
- **Expected improvement:** `3n + 2` queries → 2, atomic, race-free.
- **Regression risk:** **Medium.** Cart merge is money-adjacent; add unit/integration tests for merge, overflow clamp and conflict cases before changing (see P1-8).

### P1-5. Unbounded admin list queries

- **File:** `src/lib/shop/prescriptions.ts:256-272` — `findMany({ orderBy: { createdAt: "asc" } })` with no `take`/`skip`; `src/app/admin/(dashboard)/leads/page.tsx:30` — `take: 500` with no `skip`/page control (after 500 leads the oldest silently vanish from the UI).
- **Why it matters:** Both tables grow monotonically; the prescriptions queue degrades linearly forever, and leads pagination is a data-visibility bug, not just perf.
- **Solution:** Paginate both like `adminListOrders` already does (`src/lib/shop/orders.ts`) — `page`/`pageSize`, `take: 50`, `skip`, plus `count()`.
- **Expected improvement:** Bounded query cost regardless of table size; fixes silent lead loss.
- **Regression risk:** **Low** (UI-only change; existing `Prescription_status_createdAt_idx` supports the sort).

### P1-6. Sequential database round trips in shop APIs

- **File:** `src/app/api/shop/quote/route.ts:41-60` — `getDeliveryQuote` → `getCurrentCustomer` → `getOrCreateCart` → `getCartView` → `computeTotals` awaited one after another (and `computeTotals` re-reads the zone, see P2-4); `src/app/api/shop/search/route.ts`.
- **Measured:** `POST /api/shop/quote` 767–1,112 ms; `GET /api/shop/search` 877–1,248 ms for a 193-byte response (remote Supabase, ~150–250 ms per round trip).
- **Why it matters:** The quote drives the checkout address step; the search drives type-ahead. Both feel broken at ~1 s.
- **Solution:** `Promise.all` the independent reads (customer + zone + cart), pass the already-fetched quote into `computeTotals` (P2-4), and narrow the search query with `select` (already partly done at `catalog.ts:458`).
- **Expected improvement:** Quote 0.8–1.1 s → ~0.3–0.4 s; search −40–50 %.
- **Regression risk:** **Low** — reordering independent reads only.

### P1-7. No Content-Security-Policy

- **File:** `next.config.mjs` sets `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `X-XSS-Protection`; Netlify adds HSTS (verified in production headers). **No CSP anywhere** (grep across `src`, `next.config.mjs`, `netlify.toml` → none).
- **Why it matters:** The site handles health assessments, prescriptions and payment proofs. CSP is the standard mitigation for XSS and third-party script injection; it's the one meaningful header gap.
- **Solution:** Add CSP in `next.config.mjs` — start with `Content-Security-Policy-Report-Only` to avoid breakage: default-src 'self'; img-src 'self' https://images.unsplash.com data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'. Next.js inline bootstrap scripts require `'unsafe-inline'` for script-src (or nonces via middleware).
- **Expected improvement:** Defence-in-depth for all injection-class bugs; closes the last header gap.
- **Regression risk:** **Medium.** An over-strict CSP breaks inline scripts, fonts, Unsplash images or the chatbot. Must ship report-only first, watch reports, then enforce.

### P1-8. No tests covering the money path or the role gate

- **File:** `tests/` = 15 files, 125 tests — chatbot (66), shop helpers (43: money, orders helpers, upi, validation, whatsapp), auth access, doctor access. **Zero tests** for `src/lib/shop/checkout.ts` (order creation, stock guards, discount redemption, idempotency), `src/lib/shop/cart.ts`, `src/lib/shop/pricing.ts`, `src/middleware.ts` (role gate), `src/app/api/prescriptions/route.ts` (upload validation), and any server action.
- **Why it matters:** Every P1/P2 backend fix (P1-4, P2-3, P2-4) touches these files. Without tests, the optimization phases cannot prove they didn't break checkout.
- **Solution:** Before Phase 3/4 changes, add tests for: totals/discount/delivery math, checkout idempotency + stock guard, cart merge, middleware role matrix (all 5 roles × `/admin`/`/doctor` paths), prescription MIME/size validation.
- **Expected improvement:** Makes the rest of the plan safe; catches regressions in the highest-value flow.
- **Regression risk:** **None** (test-only).

---

## 5. P2 — Medium

### P2-1. `getCurrentAdmin` performs duplicate auth queries

- **File:** `src/lib/auth.ts:74-86` — no React `cache()`; called by `src/app/admin/(dashboard)/layout.tsx:13` **and** again by pages (`users/page.tsx:12`, `doctors/[id]/page.tsx:29`, …). The codebase already has the right pattern: `src/lib/doctor/auth.ts:10,66` memoizes with `cache()`.
- **Fix:** `export const getCurrentAdmin = cache(async () => { ... })`.
- **Expected:** −1 PK lookup + 1 JWT verify per admin page render.
- **Risk:** **Low** — React `cache()` is request-scoped; verify logout still revokes instantly (re-read from DB remains per-request).

### P2-2. Settings reads scan rate-limit rows on every render

- **File:** `src/lib/data.ts:3-15` — `prisma.siteSetting.findMany()` with no `where`. The same table stores `rl_*` rate-limit counters (`src/lib/chatbot/rateLimit.ts:99-125`; live DB: 12 of 37 rows are `rl_*`). Runs on every dynamic render via `src/app/(store)/layout.tsx:23-26` plus marketing pages.
- **Fix:** `where: { key: { not: { startsWith: "rl_" } } }`, wrap in `cache()`, and long-term move rate-limit counters to their own table.
- **Expected:** Cleaner config reads that no longer grow with distinct client IPs; removes an operational-data/correctness smell (a settings save iterates `formData.keys()` at `src/actions/cms.ts:414-423`).
- **Risk:** **Low.**

### P2-3. Settings saves are non-transactional sequential upserts

- **File:** `src/actions/shop.ts:514-537` (11 `siteSetting.upsert` in a `for` loop), `src/actions/cms.ts:416-423` (same pattern).
- **Why it matters:** Failure at key 7 leaves storefront settings half-applied (payment UPI updated, bank name stale) — a correctness risk on the payments page.
- **Fix:** `await prisma.$transaction([...upserts])`.
- **Expected:** 11 round trips → 1 transaction, atomic saves.
- **Risk:** **Low.**

### P2-4. Checkout duplicate reads

- **File:** `src/lib/shop/checkout.ts:200` fetches the delivery zone via `getDeliveryQuote`, then `checkout.ts:266-270` calls `computeTotals` which fetches it **again** (`src/lib/shop/pricing.ts:95`); invalid discounts are validated twice (`pricing.ts:110` and `checkout.ts:271-274`).
- **Fix:** Let `computeTotals` accept an optional pre-fetched quote; return the discount failure reason instead of re-querying.
- **Expected:** −2 queries per checkout, −1 on the bad-code path.
- **Risk:** **Low** — same values, single source.

### P2-5. Accessibility regressions on 7 of 11 pages

- **Evidence (Lighthouse):** `/admin/login` a11y 87 (buttons without accessible name, no `main` landmark, touch targets), `/weight-loss` 88, `/` 91 (`aria-hidden="true"` contains focusable descendants, prohibited ARIA attributes, heading order), `/contact` 93 (contrast, heading order, no `main` landmark), `/assessment` 94, `/cart` 96 (contrast).
- **Fix:** Per-page remediation — accessible names on icon buttons, single `<main>` landmark, sequential headings, contrast fixes, remove focusable elements inside `aria-hidden`.
- **Expected:** All pages ≥ 95 a11y.
- **Risk:** **Low** — but aria-hidden/heading changes can affect layout; visual pass needed.

### P2-6. Dead weight in fonts and favicon

- **Evidence:** `src/app/fonts/GeistVF.woff` + `GeistMonoVF.woff` (134 kB) are referenced **nowhere**; of `public/fonts/`'s 6 files only `red-hat-text-400.woff2` and `onest-500.woff2` are used by `src/app/globals.css:12,20` (4 unused files ≈ 120 kB); `src/app/favicon.ico` is 26 kB; 0 `<link rel="preload">` for fonts (font request starts 823 ms into the assessment run).
- **Fix:** Delete unreferenced fonts (grep-verified), compress/replace the favicon, preload the two used woff2 files.
- **Expected:** −254 kB repo/deploy weight, faster first text render.
- **Risk:** **Very low** (verify with grep before deleting).

### P2-7. Rate limiter costs two queries and pollutes the settings table

- **File:** `src/lib/chatbot/rateLimit.ts:100` (`findUnique`) then `:105`/`:121` (`upsert`/`update`) — read-then-write, non-atomic (a concurrent request can lose a count → soft limit), plus `deleteMany` cleanup every 40th consume. Used by checkout, cart, payment, prescriptions, chat and all login/contact/assessment actions.
- **Fix:** Single atomic upsert (`INSERT ... ON CONFLICT ... DO UPDATE` with the window check), and move counters out of `SiteSetting`.
- **Expected:** 2 queries → 1, hard-enforced limits, clean settings table.
- **Risk:** **Medium** — the limiter protects auth and payments; keep the existing in-memory fallback and fail-open behaviour, test 429 paths.

### P2-8. Audit log not written atomically with its mutation

- **File:** `src/actions/appointments-admin.ts:94-104` — appointment `update` and `auditLog.create` run sequentially without `$transaction`.
- **Why it matters:** Audit trails are compliance-adjacent; a crash between the two writes loses the record of a status change on a patient appointment.
- **Fix:** `prisma.$transaction([update, create])`.
- **Risk:** **Low.**

---

## 6. P3 — Minor

| ID | File / evidence | Problem | Fix | Risk |
|---|---|---|---|---|
| P3-1 | `.eslintrc.json` | `@typescript-eslint/no-unused-vars` and `no-explicit-any` are **off** (only 3 `any` exist today: `leads/page.tsx:17`, `catalog.ts:364,369`) | Re-enable both rules; fix the 3 sites | Low — may surface new warnings |
| P3-2 | 37 money-formatting sites; `src/components/shop/ui.tsx:330` `STATUS_LABELS` vs `APPOINTMENT_STATUS_LABELS` in `src/lib/doctor/access` | Duplicate currency/date/status presentation logic | Extract `formatINR`/date helpers and one status-map module | Low — visual regression check |
| P3-3 | `src/components/marketing/HeroDark.tsx:3` (imports `Image`, never renders it), unused fonts (P2-6) | Dead imports/assets | Delete | None |
| P3-4 | 46 `"use client"` files; `src/app/(store)/checkout/page.tsx` = 1,705 lines entirely client; `assessment/page.tsx`, `contact/page.tsx`, `cart/page.tsx` likewise | Whole pages are client components when only one child needs interactivity — inflates hydration cost | Split into server page shells + small client children (checkout wizard extracted) | Medium — large refactor, do last with tests |
| P3-5 | Production header `x-powered-by: Next.js` | Version/framework disclosure | Strip via `poweredByHeader: false` in `next.config.mjs` | None |
| P3-6 | 62 bare `catch {`/`catch (e) {` blocks across `src/` | No logging convention; silent fallbacks are mostly intentional but inconsistent | Adopt a small `logError(context, err)` helper; audit the empty ones | Low |

---

## 7. What is already done well

**Security (no P0/P1 auth vulnerabilities found):**

- Login: per-IP DB-backed rate limit (10 / 5 min, `src/actions/auth.ts:24-38`), constant-time comparison via `DUMMY_HASH` (`auth.ts:47-50`) against email enumeration, bcrypt cost 10, generic error messages, `LOGIN` audit entry.
- Session: JWT httpOnly + `secure` in production + `sameSite=lax`, 7-day expiry, secret enforced ≥ 32 chars (`src/lib/auth.ts:6-11`), **and** every request re-verifies the admin row is `active` in the database (`auth.ts:84-90`) — instant revocation.
- Defence in depth: edge middleware verifies the JWT HMAC with Web Crypto and gates `/admin` + `/doctor` per role (`src/middleware.ts`), with `/doctor` closed by default for patient data.
- RBAC policy is explicit and documented (`auth.ts:47-64`); SUPPORT is restricted to three routes; doctors can never enter `/admin`.
- Payments: idempotency key with unique-constraint collision recovery (`src/lib/shop/checkout.ts:177-188, 388-390`), stock guards inside an interactive transaction with conditional `updateMany` (anti-oversell), atomic `usedCount + 1` discount redemption, order-number retry loop.
- Uploads: MIME whitelist + 5 MB cap + non-empty validation, stored **privately** as base64 in Postgres, never public (`src/app/api/prescriptions/route.ts`).
- CSV export sanitises spreadsheet formula injection (`leads/export/route.ts:32-40`).
- Payment proofs: admin-only, filename sanitised, `Cache-Control: private, no-store`.
- Secrets: none hardcoded in the repo; `.env` untracked; only `NEXT_PUBLIC_SITE_URL/SITE_NAME` reach the client.
- Security headers present (X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy); HSTS + preload set by Netlify (verified live).
- Error boundaries (`error.tsx`, `global-error.tsx`) never leak stack traces or digests to users.
- Chatbot widget is code-split with `ssr: false` and excluded from `/admin` (`src/components/chatbot/ChatbotMount.tsx`).

**Engineering:**

- Single `PrismaClient` singleton (`src/lib/db.ts`) — zero stray instantiations.
- Transactions on all money paths; `select`-disciplined catalog layer with `take` bounds; parallel `Promise.all` reads on dashboard and shop listing; React `cache()` memoization already used on the doctor auth path.
- 125 green tests; strict TypeScript; clean lint; pagination already exists on orders/appointments/patients.
- Rate limiting on every mutating route and action; hashed identifiers, no raw IPs stored.

---

## 8. Suggested phase mapping

| Phase | Covers |
|---|---|
| 2 — Critical fixes | P0-1 (ISR + revalidation), P0-2 (images), P1-2 (loading states), P3-5 |
| 3 — Frontend | P1-1 (motion/lenis scope), P1-3 (CLS), P2-6 (fonts), P3-4 (client-boundary splits, last) |
| 4 — Backend/DB | P1-4, P1-5, P1-6, P2-1 … P2-4, P2-7, P2-8 |
| 5 — Code quality | P3-1, P3-2, P3-3, P3-6 |
| 6 — Accessibility | P2-5 |
| 7 — Regression | Re-run baseline commands + identical Lighthouse/curl/API probes vs `PERFORMANCE_BASELINE.md` |
| 8 — Docs | This file, baseline, results, changelog, `CONTEXT.md` |

Security hardening (P1-7 CSP) is scheduled inside Phase 2 because it is a header-only change, but it must ship report-only first.
