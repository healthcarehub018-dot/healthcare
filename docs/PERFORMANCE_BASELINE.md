# Performance Baseline — Suzzmed Healthcare

**Captured:** 2026-12-08
**Commit measured:** `43191d9` (branch `main`)
**Purpose:** Pre-optimization baseline. No optimization changes had been made when these numbers were recorded.

---

## 1. Measurement conditions

| Item | Value |
|---|---|
| Local server | `next build` + `next start` on `http://localhost:3100` (Node 22, production build, no dev mode) |
| Production site | `https://suzzmed.netlify.app` (Netlify, commit `43191d9`) |
| Database | Supabase PostgreSQL `aws-0-ap-northeast-2` (remote, same instance used in production) |
| Lighthouse | 13.7.0, headless Chrome (`--headless=new`), default simulated mobile (Moto G Power, 4x CPU throttle, slow-4G) |
| Desktop runs | Lighthouse `--preset=desktop` for `/` and `/shop` |
| Curl timing | 2–3 sequential requests per URL, warm process, `time_starttransfer` used as TTFB |

**Not measured / unavailable:**

- **INP (field)** — no Real User Monitoring or CrUX data available for this property; Lighthouse reports lab INP as `n/a`. Lab TBT is used as the interaction proxy.
- **TTFB inside Lighthouse** — audit returned `n/a` in this Lighthouse version; TTFB was measured separately with `curl` (section 3).
- **Database query durations** — Prisma query logging was not enabled during baseline (enabling it requires a code change, which Phase 1 forbids). Query counts were derived from static code reading instead.
- **Bundle-analyzer treemap** — not run; chunk sizes were read from `.next/static/chunks` and from Lighthouse transfer sizes.
- **Older/larger pages behind login** (admin dashboard, doctor panel, account, order history) — not measured; they require a session and were excluded from the lab runs.

---

## 2. Build and test baseline (must not regress)

| Command | Result |
|---|---|
| `npx tsc --noEmit` | **Pass** — 0 errors |
| `npm run lint` | **Pass** — no warnings or errors |
| `npm test` | **Pass** — 125 tests, 125 pass, 0 fail (23.5 s) |
| `npm run build` | **Pass** — all routes compiled |
| First Load JS shared by all | **87.3 kB** |
| Middleware bundle | 27 kB |
| Total client JS chunks (all routes, uncompressed) | **1,257,565 bytes (~1.23 MB)** |

Route rendering modes from the build output: most marketing pages are **dynamic (`ƒ`)** even though they read only CMS data (see section 6). Only `/assessment`, `/cart`, `/checkout`, `/contact` and `/robots.txt` / `/sitemap.xml` are static (`○`).

---

## 3. Server response time (TTFB) — the dominant problem

### 3.1 Production (`https://suzzmed.netlify.app`)

| Route | TTFB run 1 | TTFB run 2 | HTML bytes |
|---|---:|---:|---:|
| `/` | **9,351 ms** | **3,896 ms** | 257,660 |
| `/shop` | 3,667 ms | 3,455 ms | 98,604 |
| `/weight-loss` | 2,862 ms | 2,680 ms | 134,186 |
| `/programs` | 2,189 ms | 2,126 ms | 85,755 |
| `/faq` | 1,500 ms | 1,816 ms | 46,905 |
| `/admin/login` | 3,407 ms | 1,141 ms | 13,090 |

### 3.2 Local production server (`localhost:3100`)

| Route | TTFB (2 runs) | HTML bytes |
|---|---|---:|
| `/` | 3,078 ms / 2,798 ms | 257,113 |
| `/shop` | 1,971 ms / 1,602 ms | 98,045 |
| `/weight-loss` | 1,625 ms / 1,373 ms | 133,627 |
| `/programs` | 1,238 ms / 1,333 ms | 85,196 |
| `/terms` | 999 ms / 981 ms | 33,605 |
| `/faq` | 995 ms / 999 ms | 46,346 |
| `/cart` (static) | 252 ms / **26 ms** | 37,725 |
| `/services` | 67 ms / 35 ms | 404 (route does not exist, only `/services/[slug]`) |

**Target:** TTFB ≤ 800 ms (good) / ≤ 200 ms for cacheable HTML.
**Actual:** every dynamic marketing page is 1.0–9.4 s. The static `/cart` at 26 ms shows what the same stack delivers when a page is not re-rendered per request.

Lighthouse independently flags this: *"Reduce initial server response time — 3,075 ms, potential savings 2,975 ms"* on `/`.

### 3.3 Response headers (production)

```
cache-control: private,no-cache,no-store,max-age=0,must-revalidate
cache-status:  "Netlify Durable"; fwd=bypass
```

HTML is explicitly **never cached** at the edge. Static assets are correct:

```
cache-control: public,max-age=31536000,immutable
```

---

## 4. API response times (local, warm, 3 runs)

| Endpoint | Run 1 | Run 2 | Run 3 | Bytes |
|---|---:|---:|---:|---:|
| `POST /api/shop/quote` | 1,112 ms | 767 ms | 814 ms | 71 |
| `GET /api/shop/search?q=chicken` | 1,248 ms | 965 ms | 877 ms | 193 |

**Target:** ≤ 300 ms for a type-ahead search. **Actual:** 0.8–1.25 s. Both endpoints perform multiple round trips to the remote Supabase instance (`getDeliveryQuote` → `getCurrentCustomer` → `getOrCreateCart` → `getCartView` → `computeTotals` are awaited sequentially in `/api/shop/quote`).

---

## 5. Lighthouse results

### 5.1 Simulated mobile (default preset)

| Page | Perf | A11y | BP | SEO | FCP | LCP | TBT | CLS | Weight | Req |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `/` (home) | **62** | 91 | 100 | 92 | 1,133 | 1,133 | **5,013** | 0.000 | 1,237 kB | 47 |
| `/shop` | **45** | 97 | 100 | 100 | 1,080 | **6,555** | 1,789 | 0.000 | 1,515 kB | 31 |
| `/shop/meals` | 69 | 96 | 100 | 100 | 1,019 | 1,019 | 1,616 | 0.000 | 1,192 kB | 41 |
| `/assessment` | **48** | 94 | 100 | 100 | 1,592 | 1,592 | 1,790 | **0.765** | 246 kB | 35 |
| `/cart` | **56** | 96 | 100 | 66 | 1,062 | 1,062 | 1,930 | **0.299** | 234 kB | 32 |
| `/checkout` | 64 | 96 | 100 | 66 | 868 | 868 | 1,282 | **0.210** | 242 kB | 28 |
| `/contact` | 72 | 93 | 100 | 100 | 1,025 | 1,025 | 2,045 | 0.000 | 233 kB | 22 |
| `/faq` | 74 | 94 | 100 | 100 | 1,225 | 1,225 | 1,448 | 0.000 | 211 kB | 17 |
| `/weight-loss` | 67 | **88** | 100 | 100 | 1,013 | 1,013 | 2,924 | 0.000 | 937 kB | 35 |
| `/admin/login` | 83 | **87** | 100 | 66 | 1,011 | 1,011 | 680 | 0.000 | 189 kB | 15 |
| `/doctor/login` | 84 | 94 | 100 | 63 | 1,006 | 1,006 | 642 | 0.001 | 205 kB | 18 |

### 5.2 Desktop preset

| Page | Perf | A11y | FCP | LCP | TBT | CLS | Weight | Req |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `/` | **91** | 91 | 528 | 528 | 123 | 0.023 | 1,905 kB | 53 |
| `/shop` | **64** | 97 | 582 | 1,482 | 642 | 0.000 | 1,620 kB | 44 |

### 5.3 Score against targets

| Metric | Target | Worst measured | Verdict |
|---|---:|---:|---|
| LCP (mobile) | ≤ 2.5 s | **6.55 s** (`/shop`) | **Fail** |
| CLS | ≤ 0.1 | **0.765** (`/assessment`) | **Fail** |
| INP | ≤ 200 ms | n/a (lab TBT up to **5,013 ms**) | **Fail** (proxy) |
| Lighthouse Performance | 90+ | **45** (`/shop`) | **Fail** (1 of 11 pages ≥ 90) |
| Lighthouse Accessibility | 95+ | **87** (`/admin/login`) | **Fail** (7 of 11 pages < 95) |
| Lighthouse Best Practices | 95+ | 100 | Pass |
| Lighthouse SEO | 95+ (public pages) | 92 (`/`) | Marginal |

**Desktop `/` already scores 91 with LCP 528 ms and TBT 123 ms** — the stack is fast when CPU/network are unconstrained. The failure is concentrated on mobile/low-end conditions, which is exactly where the site is used.

---

## 6. Root causes identified from measurements

1. **Every marketing page is rendered on every request.** `/`, `/faq`, `/programs`, `/terms`, `/privacy`, `/about`, `/how-it-works`, `/reviews`, `/medical-disclaimer`, `/weight-loss` and `/services/[slug]` all declare `export const revalidate = 0`. Each view re-runs 3–4 CMS queries against a remote Supabase and re-serialises a 46–257 kB HTML document. Production TTFB 1.0–9.4 s follows directly.
2. **No edge caching of HTML.** `cache-control: private,no-cache,no-store` on every page.
3. **Large, unoptimised images.** `/shop` ships a 425 kB and a 381 kB JPG hero; Lighthouse reports *"Improve image delivery — potential savings 217 kB"*. All 29 images in the codebase are raw `<img>`; `next/image` is imported once and never rendered (`<Image` count = 0).
4. **No image dimensions.** 0 of 44 `<img>` tags on the production homepage carry `width`/`height`.
5. **Heavy JavaScript.** Main-thread work 18,311 ms and JS execution 5,198 ms on `/` (mobile). `lenis` and `framer-motion` are imported by `SmoothScrollProvider` in the **root** layout, so every route — including `/admin` and `/doctor` — downloads them.
6. **No route-level `loading.tsx`.** With 1–3.5 s server responses and no loading UI, navigation appears frozen.
7. **Sequential DB round trips** in `/api/shop/quote` (5 awaited calls) and `GET /api/shop/search` (0.88–1.25 s).
8. **CLS on `/assessment` (0.765)** caused by the footer shifting when client-side content resolves above it; `/cart` 0.299 and `/checkout` 0.210 also fail.

---

## 7. Asset inventory

| Asset | Size | Notes |
|---|---:|---|
| `public/` total | 3.6 MB | 27 JPG, 6 woff2 |
| `public/shop/hero/shop-hero.jpg` | 424.5 kB | LCP image on `/shop` |
| `public/shop/hero/produce.jpg` | 380.8 kB | |
| `src/app/fonts/GeistVF.woff` + `GeistMonoVF.woff` | 134 kB | **Never referenced anywhere** |
| `public/fonts/` | 6 files, 192 kB | Only `red-hat-text-400.woff2` and `onest-500.woff2` are used by `globals.css`; the other 4 are unreferenced |
| `src/app/favicon.ico` | 26 kB | Large for a favicon |
| WebP/AVIF variants | **0** | No modern-format images anywhere |

Fonts are self-hosted (good) with `font-display: swap` and no preload links (0 `<link rel=preload>` for fonts).

---

## 8. How this baseline will be used

Phase 7 re-runs the identical Lighthouse configuration, the same curl TTFB probes and the same API timings, then compares against this document. Any number that cannot be reproduced under the same conditions will be reported as "not verified" rather than claimed as an improvement.
