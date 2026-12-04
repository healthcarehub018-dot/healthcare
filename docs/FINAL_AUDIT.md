# FINAL_AUDIT — Suzzmed Healthcare (finalisation phase)

Date: 2026-12-04 · Branch: `main` · Baseline commit: `3d41fa6`

Scope: audit + fix of the existing codebase. No rebuilds, no schema changes, no
production deployment. Every item below was verified by running code (tests,
HTTP requests against a local server, or browser interaction), not by reading
alone.

---

## 1. Baseline (before changes)

| Check | Result |
|---|---|
| `tsc --noEmit` | 0 errors |
| `next lint` | 0 warnings/errors |
| `npm test` | 84/84 pass (chatbot + shop) |
| `next build` | success |
| Git status | clean except pre-existing untracked `.agents/`, `opencode.jsonc` (left untouched) |

## 2. Issues found and fixed

### P0 / P1 — Security & authorization

| # | Finding | Fix |
|---|---|---|
| 1 | **Admin login had no brute-force protection** — unlimited password attempts against the server action. | `loginAdmin` now enforces a per-IP limit (10 attempts / 5 min) using the existing DB-backed limiter (`rl_admin_login`). Verified live: attempt 11 returns "Too many sign-in attempts". |
| 2 | **Customer login/register had no rate limiting.** | Shared `authRateLimit()` in `src/actions/customer.ts` (10 / 5 min per IP, `rl_customer_auth`). |
| 3 | **No role enforcement outside the Users page.** The role model documents `SUPPORT = Leads, Appointments, Messages only`, but a SUPPORT session could open every admin screen and call every mutating server action (shop, CMS, settings, staff). | Three-layer fix: (a) `src/middleware.ts` (edge, Web-Crypto HS256 verification) redirects SUPPORT away from non-SUPPORT screens and non-SUPER_ADMIN away from `/admin/users`; (b) `getCurrentContentAdmin()` role gate added to all mutating actions in `cms.ts` (except `updateLead`), `chatbot.ts`, `shop.ts`; (c) sidebar hides content/shop/system groups for SUPPORT. Verified with signed tokens: 6 restricted paths redirect, 4 allowed paths pass, tampered/expired/absent tokens fall through to the authoritative layout check, `EDITOR` blocked from `/admin/users`. |
| 4 | **Admin login timing oracle** — unknown email skipped bcrypt, allowing account enumeration by response time. | Constant work: unknown accounts run `bcrypt.compare` against a fixed dummy hash. |
| 5 | **Contact + assessment forms had no spam/abuse protection.** | Per-IP server-side limits (`rl_contact`, `rl_assessment` — 5 / 5 min each). |

### P1 — Correctness / user journeys

| # | Finding | Fix |
|---|---|---|
| 6 | **`CartProvider.run()` could reject on network failure**, so add-to-cart could show "Added" for a request that never reached the server, and cart buttons could stick in a busy state. | Network errors are caught, surfaced as a friendly message, and returned to callers (`src/components/shop/CartProvider.tsx`). |
| 7 | **"Clear cart" ignored failures** (silently swallowed). | Now awaits the result and shows the error; button disables while clearing. |
| 8 | **No 404 / error boundaries anywhere** — Next's default error page leaked technical details and there was no branded not-found page. | Added `src/app/not-found.tsx` (branded 404), `src/app/error.tsx` (route boundary, generic message + retry, logs technical detail), `src/app/global-error.tsx` (root boundary). Verified: unknown URL returns the branded 404 with HTTP 404. |

### P2 — SEO / accessibility

| # | Finding | Fix |
|---|---|---|
| 9 | **Every page shared one `<title>`** — no per-page titles, descriptions, canonicals or Open Graph data anywhere. | Root layout now has a title template; new `src/lib/seo.ts` `pageMetadata()` helper applied to all public pages (server pages) and to layouts for the client pages (`/assessment`, `/contact`, `/cart`, `/checkout`, `/account`, `/admin/login`). Dynamic detail pages (`/services/[slug]`, `/shop/meals/[slug]`, `/shop/products/[slug]`) use `generateMetadata`. Verified in HTML: `<title>About | Suzzmed Healthcare</title>`, `rel=canonical`, `og:title`. |
| 10 | **Private areas indexable** — `/cart`, `/checkout`, `/account`, `/assessment/success` had no `noindex`; sitemap omitted shop routes. | `robots.txt` now disallows `/cart`, `/checkout`, `/account`, `/assessment/success` (plus existing `/admin/`, `/api/`); account/cart/checkout/success carry `noindex` metadata; sitemap adds `/shop`, `/shop/meals`, `/shop/medicines`. |

### P2 — Performance / robustness

| # | Finding | Fix |
|---|---|---|
| 11 | **Unbounded admin queries** — leads, messages and appointment lists loaded every row (`findMany` with no `take`). | Bounded to the 500 newest rows (leads remain fully exportable via the existing CSV export). |

## 3. Verified working (actually exercised)

**Public site (HTTP 200, correct titles):** home, about, programs,
how-it-works, reviews, faq, contact, assessment (+success), privacy, terms,
medical-disclaimer, weight-loss, services detail, shop, shop/meals,
shop/medicines, cart, checkout, account, sitemap.xml, robots.txt.
Account sub-routes correctly redirect (307) when signed out. Unknown URL → 404.

**Browser-tested (no console errors on any page visited):**
- Admin login form: wrong password → "Invalid credentials"; 11th attempt →
  rate-limited message.
- Admin session (real DB admin, signed JWT): `/admin`, `/admin/shop/orders`,
  `/admin/users`, `/admin/audit`, `/admin/leads` all render the dashboard.
- Add-to-cart: instant "Added" feedback, cart badge, item persisted
  server-side, cart page shows it with quantity controls, "Clear cart" returns
  to the empty state.
- Checkout: empty-cart state, six-step wizard, serviceability quote API
  (`POST /api/shop/quote` → 200), `POST /api/checkout` with no payload → 400.
- Contact form: native + server validation preserves input on error.
- Assessment wizard renders Step 1 of 6 with all category options.

**Backend / API:** `GET /api/cart` 200, `GET /api/shop/search` 200,
`POST /api/shop/quote` 200, `POST /api/checkout` 400 on invalid body,
admin export/proof/prescription routes all check authentication (code + HTTP
verified for the gate paths).

**CMS-driven links:** all 20 navigation items and every content-section CTA
resolve to existing routes/service slugs (queried live from the DB).

**Authorization matrix (new tests, `tests/auth/admin-access.test.ts`, 7/7):**
role policy + middleware redirects for SUPPORT/EDITOR/SUPER_ADMIN, tampered,
expired and missing tokens, non-admin routes untouched.

## 4. Security review notes (what was checked, not claimed as "secure")

- Password hashing: bcrypt (10 rounds) for admins and customers — unchanged.
- Sessions: JWT in `httpOnly` + `SameSite=Lax` + `Secure` (production) cookies,
  7d (admin) / 30d (customer), **re-verified against the DB on every request**
  (deactivated/deleted accounts lose access immediately).
- Admin mutations re-check the session server-side; customers can only read
  their own orders/prescriptions (`getCustomerOrder`, owner-or-admin file
  access with `Cache-Control: private, no-store` + `X-Robots-Tag`).
- Server-derived money: prices, stock, discounts, delivery and totals are
  computed in `src/lib/shop/*`; the client never supplies a price. Stock
  decrements and discount redemptions are guarded inside one transaction
  (no overselling).
- Rate limiting: chat, cart, checkout, payment, prescriptions, contact,
  assessment, customer auth, admin login (DB-backed, IP-hashed identifiers,
  in-memory fallback when the DB is down).
- Error responses are generic; internal errors are logged server-side only.
  No `console.log` of secrets/sensitive data found in `src/`.
- Security headers (X-Frame-Options DENY, nosniff, Referrer-Policy,
  Permissions-Policy, X-XSS-Protection) already set in `next.config.mjs`.
- Prescriptions: MIME whitelist + 5 MB cap, stored privately, admin/owner-only
  download, checkout links them transactionally.

**Not covered / not claimed:** penetration testing, dependency CVE audit,
WAF/rate-limit at the CDN edge, and live payment-gateway behaviour (payments
are manual UTR-based by design).

## 5. Database

- **No schema changes, no migrations, no destructive operations.**
- Schema review: foreign keys, cascades, unique constraints (cart lines,
  weekly menu) and indexes on hot paths (`Order.status+createdAt`,
  `Order.customerId`, `CartItem` unique, `Lead.status+createdAt`, etc.) are
  present. New code adds no tables; rate-limit counters reuse `SiteSetting`.

## 6. Test / build results (final)

| Check | Result |
|---|---|
| `tsc --noEmit` | 0 errors |
| `next lint` | 0 warnings/errors |
| `npm test` | 91/91 pass (84 existing + 7 new auth tests) |
| `next build` | see `docs/IMPLEMENTATION_PROGRESS.md` for the recorded run |

## 7. Remaining blockers / client configuration

1. **`NEXT_PUBLIC_SITE_URL`** must be the production domain before deploy
   (canonicals/OG/sitemap currently read it; `.env` has `http://localhost:3000`).
2. **Delivery zones** must be configured in Admin → Shop → Delivery or
   checkout rejects every PIN code (serviceability gate is intentional).
3. **Products/meals** must be published for the shop sections to show items.
4. **UPI/bank details** must be entered in Admin → Shop → Settings for manual
   payment instructions to appear.
5. **`store_rx_enabled`** requires a valid drug licence — disable in settings
   if not held.
6. **WhatsApp number** defaults to `916386520232` and can be overridden in
   Admin → Shop → Settings.
7. Pre-existing (unchanged, documented): `AdminSession` model exists but is
   unused (JWT approach is used instead); the marketing footer shows seeded
   demo contact details that the client should replace via Admin → Settings.
