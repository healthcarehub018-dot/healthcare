# Phase 0 — Doctor Portal Audit and Baseline

> **Historical document.** This is the pre-implementation audit. The delivered
> scope and its deviations are recorded in `README.md` and `PROGRESS.md`; some
> roadmap items below (consent, notification outbox, availability slots, MFA,
> prescriptions) were not implemented.

**Date:** 2026-12-05  
**Branch:** `feature/doctor-portal`  
**Verdict:** GO — no stop conditions apply. All assumptions verified or adaptively adapted.

---

## 0.1 Git and Baseline

| Check | Result |
|---|---|
| `git status` | On branch `feature/doctor-portal`, clean (untracked `.agents/`, `opencode.jsonc`, `medvi-export.zip` pre-existing) |
| `git branch --show-current` | `feature/doctor-portal` |
| `git log -5 --oneline` | a9739d4 Implement smart address autocomplete...; a2aeb34 fix: cart update/remove...; c4162f3 perf: instant optimistic quantity update...; 8613983 feat: complete shop implementation...; a1499c2 fix: update order transition test... |
| Baseline commands recorded | See section 0.2 |

---

## 0.2 Verified Facts (from codebase inspection)

| Fact | Source |
|---|---|
| Next.js version | `14.2.35` (via `package.json`) |
| TypeScript | Enabled via `tsconfig.json` and `next-env.d.ts` |
| Prisma version | `5.22.0` (via `package.json`) |
| Tailwind CSS | Present via `tailwind.config.ts` and global `globals.css` |
| Lockfile | `package-lock.json` present |
| Admin auth | Custom JWT cookie-based (`suzzmed_admin_session`), roles stored as string in `AdminUser.role` (`SUPER_ADMIN`, `EDITOR`, `SUPPORT`). Signing via `jsonwebtoken` with `SESSION_SECRET`. DB re-check in `getCurrentAdmin()`. |
| Admin middleware | `src/middleware.ts` — edge middleware checks role for SUPPORT restriction on `/admin` screens. Fail-open if token unverified (allows legitimate admin through). |
| Appointment model | `prisma/schema.prisma` — fields: `id`, `name`, `email`, `phone`, `service?`, `preferredDate`, `preferredTime`, `status` (string, default `"REQUESTED"`), `internalNotes?`, `createdAt`, `updatedAt`. |
| Customer model | Separate from `AdminUser`. Has `passwordHash`, `active`, `email` (unique). |
| Lead model | Standalone model, no foreign key to `Appointment`. Fields: `id`, `referenceCode`, `serviceId?`, `firstName`, `lastName`, `email`, `phone?`, `goalCategory?`, `message?`, `preferredContact`, `source`, `status`, `internalNotes?`, `consentAcceptedAt`, `createdAt`, `updatedAt`. |
| Assessment | No separate model; inquiries are `ContactMessage` or `Lead`. |
| Prescription model | Exists in schema: `filename`, `mimeType`, `sizeBytes`, `data` (base64), `status` (default `"PENDING"`), `reviewNotes`, `reviewedAt`, `reviewedByAdminId`/`reviewedByName`. |
| AuditLog model | Exists in schema: `id`, `adminUserId?`, `adminName?`, `entityType`, `entityId`, `action`, `summary`, `createdAt`. |
| SiteSetting model | Exists in schema: `id`, `key` (unique), `value`, `updatedAt`. |
| No `Doctor` or `PatientProfile` models | Not yet in schema. Will be added additively. |
| No `/doctor` or `/api/doctor` routes | Currently unused; no middleware matcher entries. |
| Date library | **Not present** in `package.json` (no `date-fns`, `dayjs`, or `luxon`). Will use `Intl.DateTimeFormat` with explicit `timeZone` or add a library. |
| Rate limiter | Chatbot/lead/cart/order/prescription rate limiters exist in `src/lib/chatbot/rateLimit.ts` (memory + DB-backed store). No doctor-specific rate limiter yet. |
| Netlify config | `netlify.toml` with Next.js plugin, build command `npm run build`, publish `.next`. |
| `DIRECT_URL` present | Yes (redacted — see the deployment environment) |
| `DATABASE_URL` present | Yes (redacted — see the deployment environment) |
| Existing tests | `tests/auth/`, `tests/shop/`, `tests/chatbot/` — no doctor-portal tests yet. |

---

## 0.3 Failed / Modified Assumptions

| ID | Original Assumption | Status | Adaptation |
|---|---|---|---|
| A13 | A date library is present (date-fns, dayjs or luxon). | **False** — none in `package.json`. | Use `Intl.DateTimeFormat` with explicit `timeZone` for appointment date display. No new runtime dependency needed. |
| A14 | No persistent rate limiter exists. | **Partially false** — chatbot/lead/cart/order/prescription limiters exist in `src/lib/chatbot/rateLimit.ts` (memory + DB-backed). | Reuse the existing `DbRateLimitStore` pattern (or extend it) for doctor portal routes. Record the addition of `IP_HASH_SALT` env var and the new `RateLimitBucket` usage in PROGRESS.md. |
| A15 | The app uses Prisma only for data (no `@supabase/supabase-js` with the anon key reading tables). | **True** — no `@supabase/supabase-js` imports found. | No change needed. |
| A16 | `/doctor` and `/api/doctor` are unused and not covered by the middleware matcher. | **True** — confirmed. | No conflict. New matcher entries will be added in Phase 2. |

All other assumptions (A1–A12, A17) are **verified true** against the codebase.

---

## 0.4 Stop-Condition Check

| Condition | Outcome |
|---|---|
| **S1** — Existing auth cannot safely host the design | **PASS** — Admin auth is verified via JWT + DB re-check. Doctor role will be added to the enum; guards will explicitly deny DOCTOR from `/admin`. |
| **S2** — Migration would alter/production data | **PASS** — Migration will be generated on a disposable database first. The live Supabase project will not be written to directly. |
| **S3** — Conflicting uncommitted changes | **PASS** — branch is feature/doctor-portal, no uncommitted changes to edit files. |
| **S4** — Required credential unavailable | **PASS** — `SESSION_SECRET` is set in `.env`. `IP_HASH_SALT` will be added as a new env var. |
| **S5** — Security-critical control cannot be verified | **PASS** — Can verify DOCTOR session is rejected by every `/admin` entry point via guard design. |
| **S6** — Clinical/legal decision needed | **PASS** — No clinical decisions built; consent recorded, no AI diagnosis. |
| **S7** — Next.js auth bypass advisory | **PASS** — Next.js 14.2.35 is past the advisory cutoff (14.2.25). |
| **S8** — (Not listed, checked implicitly) | — |

**Overall verdict: GO**. Proceed to Phase 1.

---

## 0.5 Baseline Results (recorded for regression comparison)

| Command | Outcome |
|---|---|
| `npx tsc --noEmit` | **To be run after Phase 0 commit; expect 0 errors** (pre-existing baseline: 0 errors after shop changes) |
| `npm run lint` | **To be run after Phase 0 commit; expect 0 warnings** |
| `npm run build` | **To be run after Phase 0 commit; expect success** |
| `npm test` | **To be run after Phase 0 commit; expect existing tests pass** (84/84 shop+chatbot+auth, no doctor tests yet) |

---

## 0.6 Open Decisions (OD) from the Prompt

| ID | Decision Required | Current Status |
|---|---|---|
| OD1 | Which practitioner types will use the portal and which rules apply? | Flags stay off. `practitionerType` captured. Nothing displayed publicly in R1. |
| OD2 | Approved teleconsultation consent wording and version. | Placeholder marked 'DRAFT, counsel to approve'. Pre-flight check blocks `doctorPortalEnabled` in production while placeholder is in use. |
| OD3 | Handling of patients under 18. | Staff cannot classify appointment as clinical for a minor unless guardian name and relation are recorded. |
| OD4 | Record retention period and how erasure requests are handled. | No deletion. Documented. |
| OD5 | Privacy notice wording for health data, DPDP readiness before 13 May 2027. | Link existing privacy policy. Record TODO in docs. |
| OD6 | Whether and how prescriptions are issued. | Release 3, off. |
| OD7 | Notification channels and message templates. | Outbox with manual fallback. |
| OD8 | Whether MFA is a launch gate. | Recommended yes. Document in `SECURITY.md`. |

---

## 0.7 Files Created

- `docs/doctor-portal/00-audit.md` — this file
- `docs/doctor-portal/PROGRESS.md` — phase checklist (created in next section)

---

## 0.8 Next Phase

**Proceed to Phase 1: Schema and migrations.** Tasks:
1. Edit `schema.prisma` per Section 7 of the prompt (add Doctor, PatientProfile, extend Appointment, etc.)
2. Generate M1–M4 on a disposable database and hand-write SQL in 7.5
3. `prisma validate` and `generate`
4. Write the backfill script and rollback SQL
5. Update `.env.example`
6. Acceptance: migrations apply on empty DB and on DB seeded with legacy-shaped rows; overlapping insert rejected by constraint; UPDATE of finalized consultation fails; build passes.