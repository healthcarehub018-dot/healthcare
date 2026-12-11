# Performance Results — `feature/optimization`

**Captured:** 2026-12-11
**Commit measured:** `b310728` (branch `feature/optimization`, all 26 audit findings implemented)
**Compared against:** `docs/PERFORMANCE_BASELINE.md` (commit `43191d9`, 2026-12-08)
**Production:** still runs `43191d9` — nothing here is deployed (deploy requires explicit approval)

---

## 1. Measurement conditions (mirrors the baseline)

| Item | Baseline | This run |
|---|---|---|
| Server | `next build` + `next start`, `http://localhost:3100` | same |
| Database | Supabase Postgres (remote) | same |
| Lighthouse | 13.7.0, headless Chrome, simulated mobile | **13.8.0** (minor version delta; same presets, flags and categories) |
| Runs | 1 per page | 1 per page (11 mobile + 2 desktop), **plus a 2nd run** on the 4 pages that looked regressed, to separate signal from noise |
| Curl TTFB | 2 sequential runs, warm | same |
| API timing | 3 runs each | same |

Known noise sources: Lighthouse **TBT** varies ±30–100 % between identical runs here (documented where relevant); Supabase **RTT drifts by day** (see §4) so cross-day absolute API latency is not comparable — round-trip *count* is.

---

## 2. Build and test (must not regress) — improved

| Check | Baseline | Now |
|---|---|---|
| `npx tsc --noEmit` | Pass, 0 errors | **Pass, 0 errors** |
| `npm run lint` | Pass | **Pass** — now with 2 strict rules *enabled as errors* (`no-unused-vars`, `no-explicit-any`) |
| `npm test` | 125 / 125 | **168 / 168** (+43: money path, middleware role matrix, cart merge, pricing, prescription validation) |
| `npm run build` | Pass | **Pass** |
| First Load JS shared | 87.3 kB | 87.4 kB (flat — JS was never the bottleneck) |
| Total client JS chunks | 1,257,565 B | 1,251,722 B (flat) |
| Marketing routes | `ƒ` (rendered per request) | **`○` ISR** (`/`, `/about`, `/faq`, `/programs`, `/shop`, `/terms`, `/privacy`, `/reviews`, `/weight-loss`, `/how-it-works`, `/medical-disclaimer`, …) |
| Prerendered routes | 18 | **55** (`generateStaticParams` for slugs) |

---

## 3. Server response time (TTFB) — the headline win

Local production server, 2 runs each (baseline §3.2):

| Route | Baseline | Now | Change |
|---|---:|---:|---|
| `/` | 3,078 / 2,798 ms | **87 / 180 ms** | **−94 %** |
| `/shop` | 1,971 / 1,602 ms | **35 / 37 ms** | **−98 %** |
| `/weight-loss` | 1,625 / 1,373 ms | **22 / 18 ms** | **−99 %** |
| `/programs` | 1,238 / 1,333 ms | **18 / 24 ms** | **−98 %** |
| `/terms` | 999 / 981 ms | **10 / 9 ms** | **−99 %** |
| `/faq` | 995 / 999 ms | **23 / 18 ms** | **−98 %** |
| `/cart` | 252 / 26 ms | **17 / 18 ms** | flat (was already static) |

Every page is now far inside the ≤800 ms target; cacheable HTML is in the ≤200 ms band. Lighthouse's own TTFB breakdown agrees (ISR-hit pages: 98–364 ms under simulated slow-4G; baseline was flagged at 3,075 ms on `/`).

### Response headers (verified on the running server)

```
/            cache-control: s-maxage=300, stale-while-revalidate   ← public ISR, edge-cacheable
/shop        cache-control: s-maxage=60,  stale-while-revalidate   ← public ISR
/admin       cache-control: private, no-cache, no-store, max-age=0, must-revalidate  ← never cached
Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; … frame-ancestors 'none'
X-Frame-Options: DENY · X-Content-Type-Options: nosniff · Referrer-Policy: strict-origin-when-cross-origin
```

Sensitive pages remain explicitly non-cacheable; only public marketing/catalog HTML is cached.

---

## 4. API response times (local, warm, 3 runs) — with RTT context

| Endpoint | Baseline (2026-12-08) | Now (2026-12-11) |
|---|---|---|
| `POST /api/shop/quote` | 1,112 / 767 / 814 ms | 3,600 / 3,486 / 3,539 ms |
| `GET /api/shop/search?q=chicken` | 1,248 / 965 / 877 ms | 1,310 / 1,002 / 1,097 ms |

**Context — this is RTT drift, not a code regression.** `SELECT 1` to the same database measures **829–830 ms today** (2,077 ms cold). The baseline's ≤1.1 s total for a path the audit counted as 5 sequential round trips implies a baseline-day RTT of roughly 0.2 s — the network path to Supabase was ~4× faster on 2026-12-08. Under *today's* RTT the baseline path (5 sequential RTTs) would take ~4.2 s; the current path measures ~3.5 s.

What is code-verifiable and stable across days:

| Fact | Baseline | Now |
|---|---|---|
| `/api/shop/quote` sequential DB phases | 5 (delivery → customer → cart → cart view → totals, zone + discount re-read) | **3**: `Promise.all[delivery, customer]` → cart → cart view; zone/discount passed into `computeTotals` (0 re-reads) |
| Guest-cart merge | 1 + 2N sequential, no transaction | 2 batched reads, 1 transaction |
| Rate limiter | 2 queries (racy read-then-write) | 1 atomic statement |
| Settings reads per admin request | 2–3 (duplicates) | 1 (request-scoped memo) |
| Public page DB reads per request | 3–4 | **0** on ISR hit |

`search` is essentially unchanged (it was already a single query; the round-trip count did not change).

---

## 5. Lighthouse results

### 5.1 Simulated mobile — baseline vs now (11 pages, same preset)

| Page | Perf (base → now) | A11y (base → now) | LCP (base → now) | TBT (base → now) | CLS (base → now) | Weight (base → now) |
|---|---|---|---|---|---|---|
| `/` | 62 → **58 / 67**† | 91 → **100** | 1,133 → 1,784–2,571 | 5,013 → 3,832–4,947 | 0.000 → 0.000 | 1,237 → **694 kB** |
| `/shop` | 45 → **56** | 97 → **100** | 6,555 → **3,674** | 1,789 → 3,800 | 0.000 → 0.000 | 1,515 → **602 kB** |
| `/shop/meals` | 69 → **54 / 58**† | 96 → **100** | 1,019 → 4,377–4,417 ⚠ | 1,616 → 1,425–2,135 | 0.000 → 0.000 | 1,192 → **469 kB** |
| `/assessment` | 48 → **72** | 94 → **100** | 1,592 → **837** | 1,790 → 1,984 | **0.765 → 0.000** | 246 → 276 kB |
| `/cart` | 56 → **75** | 96 → **100** | 1,062 → **814** | 1,930 → **1,406** | **0.299 → 0.000** | 234 → 292 kB |
| `/checkout` | 64 → **53 / 62**† | 96 → **100** | 868 → 3,937–4,588 ⚠ | 1,282 → 1,447–2,696 | **0.210 → 0.000** | 242 → 300 kB |
| `/contact` | 72 → **71 / 80**† | 93 → **100** | 1,025 → **805–861** | 2,045 → 856–2,403 | 0.000 → 0.000 | 233 → 275 kB |
| `/faq` | 74 → **76** | 94 → **100** | 1,225 → **854** | 1,448 → **1,241** | 0.000 → 0.000 | 211 → 274 kB |
| `/weight-loss` | 67 → **68** | 88 → **100** | 1,013 → 1,430 | 2,924 → 3,884 | 0.000 → 0.000 | 937 → **521 kB** |
| `/admin/login` | 83 → **83** | 87 → **100** | 1,011 → **806** | 680 → 677 | 0.000 → 0.000 | 189 → 204 kB |
| `/doctor/login` | 84 → **85** | 94 → **100** | 1,006 → **841** | 642 → **581** | 0.001 → 0.000 | 205 → 222 kB |

† Two runs (see §1). **Bold** = improved vs baseline. ⚠ = regression, diagnosed in §6.

### 5.2 Desktop preset

| Page | Perf | A11y | FCP | LCP | TBT | CLS | Weight |
|---|---|---|---|---|---|---|---|
| `/` | 91 → **96** | 91 → **100** | 528 → **391** | 528 → **391** | 123 → 162 | 0.023 → **0.000** | 1,905 → **1,079 kB** |
| `/shop` | 64 → **77** | 97 → **100** | 582 → **398** | 1,482 → **1,001** | 642 → **488** | 0.000 → 0.000 | 1,620 → **821 kB** |

### 5.3 Score against the same targets

| Metric | Target | Baseline worst | Now worst | Verdict |
|---|---|---:|---:|---|
| CLS | ≤ 0.1 | **0.765** | **0.000 (13/13 pages)** | ✅ **Pass — fixed** |
| Lighthouse Accessibility | 95+ | 87 (7 of 11 pages < 95) | **100 (13/13 pages)** | ✅ **Pass — fixed** |
| Best Practices | 95+ | 100 | 100 | ✅ Pass |
| SEO | 95+ (public) | 92 (`/`) | 92 (`/`) — unchanged; login/cart pages 63–66 are `noindex` by design | ✅ Pass (unchanged) |
| LCP (mobile) | ≤ 2.5 s | 6.55 s (`/shop`) | **4.59 s** (`/checkout`, run 1) | ❌ Still failing — improved (−31 % worst-case) but not at target |
| TBT (INP proxy) | — | up to 5,013 ms | 3,832–4,947 ms on `/` | ⚠ Improved but noisy; not claimed as a pass |
| Lighthouse Perf ≥ 90 | 90+ | 0 of 11 mobile | 0 of 11 mobile (max 85); **desktop `/` 96** | ⚠ Mobile perf not yet at target |

---

## 6. Regressions and trade-offs (honest list)

1. **LCP on `/checkout` (868 → ~3.9–4.6 s) and `/shop/meals` (1,019 → ~4.4 s).**
   Diagnosed from Lighthouse's own breakdown: **not image loading** — it is
   `elementRenderDelay` (checkout: 5,011 ms of the LCP is the text paragraph
   appearing *after* hydration; TTFB was 98 ms).
   - `/checkout`: this is the direct trade-off of **P1-3**. The baseline
     rendered the full wizard immediately and then shifted (CLS 0.210); the
     fix renders a skeleton until the client cart fetch resolves (CLS 0.000),
     so the LCP-eligible text now appears post-hydration. CLS was the audit
     target; the honest cost is later LCP. A future fix is server-side cart
     hydration for checkout (out of scope here).
   - `/shop/meals`: still a dynamic `searchParams` page (TTFB 1,112 ms in
     Lighthouse) plus client-rendered content. A `Suspense` + static shell
     with client filter (same pattern used for `/programs`) is the follow-up.
2. **Perf scores on `/shop/meals` (69 → 54–58) and `/checkout` (64 → 53–62).**
   Same causes as #1. Home is within run noise (58–67 vs 62 baseline).
3. **Page weight rose ~40–60 kB on light pages** (`/faq` 211 → 274 kB,
   `/cart`, `/contact`, logins +15–60 kB). Not fully isolated; the plausible
   contributors are the now-eager preloaded fonts (previously fetched late,
   often after Lighthouse's collection window), the `next/image` loader and
   new shared chunks (loading skeletons, statuses/format modules). Total
   client JS across all routes is *flat* (−5.8 kB) and heavy pages dropped
   300–900 kB, so net transfer is far lower. Flagged as a follow-up to
   isolate per-page.
4. **`/api/shop/quote` absolute latency** appears worse — this is Supabase
   RTT drift (§4), not the code; round trips went 5 → 3.
5. **Lighthouse version delta** 13.7.0 → 13.8.0 (unavailable at 13.7.0 in
   this environment). Same presets/flags; treat ±few points as noise.

## 7. What clearly improved

- **TTFB: −94 % to −99 % on every marketing page** (3,078 ms → 87 ms on `/`).
- **CLS: 3 failing pages → 13/13 at 0.000.**
- **Accessibility: 7 of 11 pages below 95 → 13/13 at 100.**
- **Image weight: home −44 %, shop −60 %, meals −61 %, weight-loss −44 %,
  desktop home −43 %, desktop shop −49 %.**
- **Desktop perf: `/` 91 → 96, `/shop` 64 → 77.**
- Mobile perf improved on 6 pages (`/assessment` 48 → 72, `/cart` 56 → 75,
  `/shop` 45 → 56, `/faq`, `/doctor/login`, `/weight-loss`), flat on 3,
  regressed on 2 (§6).
- **Security/quality side-effects:** enforced CSP, no `X-Powered-By`, strict
  lint rules, 43 new tests, ISR + on-demand purge on every content mutation.

## 8. Reproducing this run

```bash
npm run build && PORT=3100 npm start          # fresh build, no dev server on the same .next
npx lighthouse http://localhost:3100/ --chrome-path=/usr/bin/google-chrome \
  --only-categories=performance,accessibility,best-practices,seo \
  --output=json --output-path=out.json --quiet --chrome-flags="--headless=new --no-sandbox"
bash /tmp/opencode/probes7.sh                 # curl TTFB + API timings + headers (recreate as needed)
```

Raw Lighthouse JSON for this run: `/tmp/opencode/lh7/` (pass 1 + pass 2).
Numbers that could not be reproduced under the same conditions are reported
as ranges or marked ⚠ rather than claimed as improvements.
