# Suzzmed Healthcare — CONTEXT.md

**Last generated:** 2026-12-06

---

## 0. Project Overview

Suzzmed Healthcare is a full-stack Next.js 14.2.35 (App Router, TypeScript strict, React 18) application for healthcare product ordering. It features a storefront for meals and pharmacy items, a 6-step checkout wizard, customer account management, and an admin dashboard for shop and delivery zone management.

- **Framework:** Next.js 14.2.35 (App Router, TypeScript strict, React 18)
- **Styling:** Tailwind CSS 3.4.1 with custom `medvi` palette and self-hosted `Red Hat Text` & `Onest` fonts
- **Database:** Supabase PostgreSQL via Prisma 5.22 (`prisma/schema.prisma`)
- **Hosting:** Netlify (`netlify.toml`)
- **Auth:**
  - Admin / Doctor: `AdminUser` + `AdminSession` + JWT cookie (`suzzmed_admin_session`). Roles: `SUPER_ADMIN`, `ADMIN`, `EDITOR`, `SUPPORT`, `DOCTOR`.
  - Doctor Panel access: `DoctorProfile.accessEnabled`, re-checked from the database on every request.
  - Customer: `Customer` + `src/lib/shop/customers.ts` + `src/actions/customer.ts`
- **Layout:**
  - Marketing pages: `src/components/marketing/Header.tsx` & `Footer.tsx`
  - Storefront pages: `src/app/(store)/layout.tsx` (wraps `Header`, `ShopSubnav`, `CartProvider`, `Footer`)
  - Admin pages: `src/app/admin/(dashboard)/layout.tsx`

---

## 1. Design System

- **Page background:** `#F8F9F6` (`medvi.cream`)
- **Primary brand green:** `#104D38` (`medvi.dark`), hover `#175840` (`medvi.forest`)
- **Soft fill:** `#E9F1E8` (`medvi.soft`), `#F5EDE6` (`medvi.sand`)
- **Text:** `#242824` (`medvi.text`), muted `#6F7770` (`medvi.muted`)
- **Radii:** `rounded-full` for pills/CTAs, `rounded-3xl` for cards/sections, `rounded-2xl` for inputs
- **Components:** `ShopButton`, `ShopSection`, `EmptyState`, `SectionHeading`, `Price` — all matching the visual identity

---

## 2. Key Files and Their Roles

### 2.1 Core Checkout Flow

- **`src/app/(store)/checkout/page.tsx`** (1206 lines → 2148 lines after enhancement): Main checkout page — 6-step wizard
  - Steps 1–6: Cart review → Contact & address → Serviceability (PIN + discount) → Prescription → Payment method → Review & place order
  - Quote API (`/api/shop/quote`) drives delivery serviceability, fees, and ETA
  - Final order created via `/api/checkout`; WhatsApp flow with pre-filled order details

### 2.2 Admin Delivery Zone Management

- **`src/app/admin/(dashboard)/shop/delivery/page.tsx`** (289 lines): Admin panel for managing delivery zones
  - CRUD on `DeliveryZone` model via `saveDeliveryZone` and `toggleDeliveryZone` actions
  - Table with search, filters, bulk toggle, and delete actions
  - Each zone: pincode, area, deliveryFeePaise, minOrderPaise, etaDays, enabled flags

### 2.3 Pricing and Quote Logic

- **`src/lib/shop/pricing.ts`**: Delivery quote computation (base fee, min order, ETA, area filtering)
- **`src/app/api/shop/quote/route.ts`**: POST endpoint that queries `prisma.deliveryZone` and returns serviceability + fee details
- Validation is server-authoritative; client never sets delivery charges

### 2.4 Address and Validation

- **`src/lib/shop/validation.ts`**: Shared client/server address validation rules
- **`src/lib/shop/types.ts`**: Type definitions (address fields, quote result, order creation)

### 2.5 Actions

- **`src/actions/shop.ts`**: `saveDeliveryZone`, `toggleDeliveryZone` — admin actions for delivery zones
- **`src/actions/customer.ts`**: `loginCustomer`, `registerCustomer`, `authRateLimit` — rate-limited auth

### 2.6 UI Components

- All components in `src/components/shop/ui/` — styled with the medvi design system
- `lucide-react` for icons
- Responsive layout: mobile-first with `max-w-medvi` container

---

## 3. Database Schema (Key Models)

### DeliveryZone

| Field | Type | Description |
|---|---|---|
| pincode | String (primary) | 6-digit PIN code |
| area | String | Delivery area name/locality |
| deliveryFeePaise | Int | Fee in paise (always integer) |
| minOrderPaise | Int | Minimum order amount in paise |
| etaDays | Int | Estimated delivery days |
| mealsEnabled | Boolean | Whether meals are deliverable |
| medicinesEnabled | Boolean | Whether pharmacy items are deliverable |
| active | Boolean | Whether the zone is active |

---

## 4. User Workflows

### 4.1 Customer Checkout

1. Cart review (step 1) — displays items and subtotal
2. **Contact & address (step 2)** — three address source options:
   - **Search address**: Type PIN code, area, or landmark → debounced lookup via `/api/shop/quote` → autocomplete suggestions from delivery zone data
   - **Use current location**: Browser geolocation → detect location (with proper error handling) → user can then manually enter PIN or select from suggestions
   - **Enter address manually**: Traditional form with fullName, phone, email, line1, line2, city, state, pincode
3. **Serviceability (step 3)** — PIN code validation + `/api/shop/quote` check → shows delivery availability, fee, ETA, and min order
4. Prescription upload (step 4) — only if cart contains Rx items
5. Payment method selection (step 5) — UPI ID, UPI QR, bank transfer, or WhatsApp assistance
6. Review & place order (step 6) — order summary, UTR submission, WhatsApp continuation

### 4.2 Admin Delivery Zone Management

1. View all delivery zones in a table with search, filters, and bulk operations
2. Add new zone: pincode + area + delivery fee + min order + ETA + enable/disable for meals/medicines
3. Edit existing zone: update any field
4. Toggle active status: enable/disable delivery for a zone
5. Delete zone: remove from the system

---

## 5. Recent Enhancements — Address Autocomplete & Location Detection

This section documents the smart address autocomplete, live location detection, and pincode delivery management features added to the checkout flow.

### 5.1 New Features

#### 5.1.1 Three Address Source Options (Step 2)

Customers now have three ways to provide their delivery address:

1. **Search address** — Type an area name, landmark, or PIN code. The system performs a debounced lookup via the existing `/api/shop/quote` API, which queries the `DeliveryZone` model. When a serviceable PIN is found, autocomplete suggestions are displayed showing the area name and confirming serviceability.

2. **Use current location** — Browser geolocation API with proper error handling (permission denied, unavailable, timeout). When location is detected, the system shows a detection indicator. Since geolocation doesn't directly provide a PIN code, the user can then either manually enter their PIN or benefit from the search suggestions that appear based on the general area.

3. **Enter address manually** — Traditional form fields for full name, phone, email, address lines, city, state, and PIN code. This is the default option.

#### 5.1.2 Smart Address Autofill

After a PIN code is selected (via search or manual entry), the `/api/shop/quote` response provides:
- Delivery area name
- Estimated delivery time (ETA in days)
- Delivery fee in paise
- Minimum order amount

This information is displayed in a delivery availability summary below the form, giving customers confidence that their address is serviceable before proceeding.

#### 5.1.3 Automatic PIN Code Identification

- The pincode field accepts only valid 6-digit Indian PIN codes (regex: `/^[1-9][0-9]{5}$/`)
- Serviceability is checked server-side via `/api/shop/quote` — never trusted from client input
- When serviceable, a "✓ Deliverable" badge appears with the area name
- When not serviceable, a clear error message explains the situation

#### 5.1.4 Delivery Availability Summary

When a valid quote is available, a summary section shows:
- ✓ Deliverable badge
- Area name (e.g., "to Whitefield")
- ETA (e.g., "· 2 days")
- Delivery fee (e.g., "· Fee: ₹50")
- Minimum order amount (e.g., "· Minimum order: ₹300")

### 5.2 Technical Implementation Details

#### 5.2.1 State Management

- `addressSource` state tracks which address option is active: "search", "location", or "manual"
- `pincode` state holds the entered/selected PIN code
- `quote` state holds the delivery serviceability result
- `searchSuggestions` state holds autocomplete suggestions from the quote API
- `location` state holds geolocation data (enabled, loading, error, coordinates)

#### 5.2.2 Debounced API Calls

- PIN code search uses a 300ms debounce to avoid excessive API calls
- The quote effect also debounces at 350ms
- Search suggestions are cleared when pincode changes

#### 5.2.3 Geolocation Handling

- Checks if `geolocation` is supported in the browser
- Requests permission with `enableHighAccuracy: true`
- 10-second timeout, 60-second maximumAge for cached position
- Proper error handling for: PERMISSION_DENIED, POSITION_UNAVAILABLE, TIMEOUT
- Location state is cached so repeated checks don't re-request unnecessarily

#### 5.2.4 Server-Authoritative Validation

- All delivery serviceability checks go through `/api/shop/quote`
- Client-side PIN format validation only (regex check)
- Server re-validates on order placement via `/api/checkout`
- Money is always integer paise; prices are server-derived

#### 5.2.5 Address Source UI

The address source selection UI renders three option cards in a grid:
- Each card shows an icon, label, and description
- Active option is highlighted with `#104D38` border and `#E9F1E8` background
- Clicking any option switches the form mode
- Cancel button returns to manual mode
- Search overlay appears when "Search" is selected
- Location detection UI shows spinner/error messages

#### 5.2.6 Manual Address Form

When "Manual" is selected, the full address form is displayed with:
- Pincode input with search icon (numeric only, max 6 digits)
- Full name, phone (Indian format), email
- Address line 1 (required), line 2 (optional)
- City, state
- PIN code hint showing deliverability status
- Delivery availability summary from quote result
- Continue/Place order button (disabled if invalid or not serviceable)

---

## 6. API Endpoints

| Endpoint | Method | Description |
|---|---|---|
| `/api/shop/quote` | POST | Check delivery serviceability by PIN code + subtotal + optional discount code. Returns serviceable flag, delivery fee, ETA, area, and discount validity. |
| `/api/checkout` | POST | Create order with address, payment method, prescription, and idempotency key. Server-validates address and delivers charges. |
| `/api/orders/payment` | POST | Submit UTR/reference for an existing order. |
| `/api/prescriptions` | POST | Upload prescription file. |

---

## 7. Key Design Decisions

- **Reuse existing delivery zone model** (`prisma.deliveryZone`) and admin actions (`saveDeliveryZone`, `toggleDeliveryZone`)
- **Reuse existing quote API** (`/api/shop/quote`) for serviceability checks — no new API needed
- **Mapbox/Google Places not integrated** — using existing `/api/shop/quote` which queries `DeliveryZone` by PIN code
- **Geolocation via browser Geolocation API** with proper error handling and user consent
- **All three address options coexist** — customers can choose whichever is most convenient
- **Server remains authoritative** — client never sets delivery charges; all totals re-verified on order placement
- **Preserve existing 6-step checkout flow** — steps 2-3 enhanced, not replaced
- **WhatsApp order flow remains functional** — pre-filled wa.me links still work
- **Mobile-first design** — preserving existing Suzzmed visual identity (#104D38 teal, #6F7770 sage, #F8F9F6 cream, Red Hat Text font)

---

## 8. Testing

- All 168 tests pass (`npm test`), including the Doctor Panel role matrix, middleware redirects, resource ownership, status transitions and date helpers, the middleware role matrix, checkout idempotency/response shaping, prescription upload validation, cart merge planning and pricing math
- `npx tsc --noEmit` reports 0 errors
- `next build` compiles successfully
- `next lint` shows no warnings or errors
- Build output shows optimized routes with proper sizes

---

## 9. Migration Notes for Future Agents

Whenever architecture, schema, APIs, workflows, or major components change:

1. Update this CONTEXT.md document
2. Verify `next build` compiles cleanly
3. Run `npm test` to confirm no regressions
4. Check that admin delivery zone management still works
5. Verify WhatsApp order flow remains functional
6. Ensure server-authoritative validation is preserved
7. Update PROJECT_HANDOVER.md if significant workflow changes occur

---

## 10. Doctor Panel (2026-12-06)

### 10.1 Scope and roles

The Doctor Panel lives at `/doctor` and is available only to `DOCTOR` and
`SUPER_ADMIN`. `ADMIN`, `EDITOR`, `SUPPORT` and customers are denied even with
a direct URL. Doctors are confined to `/doctor`; `SUPER_ADMIN` may use both
panels. Doctor accounts are managed by `SUPER_ADMIN` at `/admin/doctors`.

### 10.2 Key files

- `src/lib/doctor/access.ts` — pure role/resource/status policy.
- `src/lib/doctor/auth.ts` — DB-backed doctor session and `accessEnabled` check.
- `src/lib/doctor/data.ts` — scoped appointment/patient/dashboard/schedule queries.
- `src/lib/doctor/dates.ts` — defensive parsing of free-text appointment dates/times.
- `src/lib/doctor/patients.ts` — `PatientProfile` creation/linking.
- `src/actions/doctor.ts` — status, reschedule, notes, profile, password, logout.
- `src/actions/doctor-admin.ts` — `SUPER_ADMIN` doctor-account management.
- `src/actions/appointments-admin.ts` — assignment/unassignment and admin status changes.
- `src/middleware.ts` — early `/admin` and `/doctor` route gates.
- `src/app/doctor/` — login, unauthorized, overview, appointments, patients, schedule, profile.
- `src/app/admin/(dashboard)/doctors/` — doctor account list/create/detail.
- `src/app/api/doctor/` — doctor-scoped appointment list and status API.
- `src/components/doctor/` — shell, UI primitives, appointment/profile forms.

### 10.3 Schema additions

- `DoctorProfile` (1:1 `AdminUser`) — clinician fields + `accessEnabled`.
- `PatientProfile` — normalised email identity, optional `Customer` link.
- `ClinicalNote` — patient/appointment/doctor with author snapshot.
- `Appointment.doctorId` / `Appointment.patientId` and supporting indexes.

Migration: `prisma/migrations/20261206000000_doctor_panel` (additive, applied).

### 10.4 Workflow summary

1. A `SUPER_ADMIN` creates a doctor at `/admin/doctors` with an initial password.
2. Staff assign appointments from `/admin/appointments`; assignment creates or
   links the patient profile.
3. The doctor sees only assigned appointments/patients, updates status,
   reschedules, adds notes and reviews audit activity.
4. Deactivating the account blocks sign-in; revoking panel access blocks
   `/doctor` while preserving all historical data.
5. Every mutation is written to `AuditLog`.

### 10.5 Security

- Middleware is defence in depth; layouts and every server action re-check the
  database-backed session.
- Ownership is enforced in Prisma queries, not only in the UI.
- Doctors see only their own clinical notes; `SUPER_ADMIN` sees all.
- Doctor APIs return `401`/`403` and use `Cache-Control: no-store, private`.
- No destructive doctor/patient/note deletion; the last active `SUPER_ADMIN`
  is protected from deletion.

### 10.6 Known limitations

- `preferredDate`/`preferredTime` remain free text; the schedule derives from
  parseable values only.
- No availability-slot/working-hours model, no public appointment-creation flow.
- Profile photo is an HTTPS URL, not an upload.
- No email/SMS/WhatsApp notifications; the activity feed is `AuditLog`.
- No MFA; password reset does not revoke an already-issued JWT.
- Single clinic timezone (`DOCTOR_TIME_ZONE`, default `Asia/Kolkata`).

Full reference: `docs/doctor-portal/README.md`; progress/deviations:
`docs/doctor-portal/PROGRESS.md`.

---

## 11. Optimization Program (2026-12-08 → 2026-12-11)

All optimization work lives on branch **`feature/optimization`** (cut from
`43191d9`, which is what production runs). Nothing has been deployed — a
production deploy requires explicit approval.

- **Audit-first:** `docs/ENGINEERING_AUDIT.md` (26 findings, P0–P3) and
  `docs/PERFORMANCE_BASELINE.md` (measured before any change). Results in
  `docs/PERFORMANCE_RESULTS.md`; DB work in `docs/DATABASE_OPTIMIZATION.md`;
  every change traced to a finding in `docs/REFACTORING_CHANGELOG.md`.
- **All 26 findings are implemented** (P0-1 … P3-6), 19 small commits,
  each independently verified with tsc / lint / tests / build.
- **Headline changes:** ISR + on-demand revalidation for public pages
  (P0-1), WebP + `next/image` + sharp (P0-2), strict CSP (P1-7), deferred
  `lenis` (P1-1), CLS fixes on cart/checkout (P1-3), transactional cart
  merge and settings saves (P1-4, P2-3), atomic rate limiter (P2-7),
  WCAG AA contrast — all tested pages now score 100 (P2-5), strict lint
  rules as errors (P3-1), single-source date/status/money formatting
  (P3-2), server/client boundary splits on `/contact` + `/assessment`
  (P3-4), and 27 new tests (125 → 168).
- **Guard rails kept:** no schema changes (zero migrations), no
  destructive DB commands, no dependency upgrades (only `sharp` added,
  required by Next for production image optimization), auth/business
  logic/brand unchanged, no public caching of sensitive data.

Rules for future agents: keep status labels in `src/lib/shop/statuses.ts`,
dates through `src/lib/format.ts`, money through `formatINR`, and never
run `next dev` and `next start` against the same `.next` directory
simultaneously (dev clobbers the production build).