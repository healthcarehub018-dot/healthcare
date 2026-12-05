# Doctor Portal — Implementation Progress

**Branch:** `feature/doctor-portal`  
**Started:** 2026-12-05  
**Last updated:** 2026-12-06  
**Status:** implementation complete; not deployed.

---

## Phase Status

- [x] **P0** Audit and baseline — verified assumptions, baseline recorded, GO verdict
- [x] **P1** Schema and additive migration
- [x] **P2** Identity, guards, middleware and sessions
- [x] **P3** Admin doctor management and appointment assignment
- [x] **P4** Doctor shell, overview, appointments and status/reschedule
- [x] **P5** Patients, clinical notes and data isolation
- [x] **P6** Schedule, profile and audit activity
- [x] **P7** Hardening, tests, build and documentation

The original audit listed a broader long-term roadmap (consent workflow,
notification outbox, availability slots, MFA, prescription issuance). Those are
**not** part of this implementation and are recorded as limitations in
`README.md`. This file records what was actually delivered.

---

## Delivered

### Schema and migration

- `DoctorProfile` — 1:1 with `AdminUser`, clinician fields and `accessEnabled`.
- `PatientProfile` — normalised email identity, optional `Customer` link.
- `ClinicalNote` — patient/appointment/doctor with author snapshot.
- `Appointment.doctorId` / `Appointment.patientId` plus indexes.
- Migration `prisma/migrations/20261206000000_doctor_panel` applied to the
  configured Supabase database; `prisma migrate status` reports up to date.

### Authentication and authorization

- Reused the existing `AdminUser` + JWT cookie (`suzzmed_admin_session`).
- Added `DOCTOR` and `ADMIN` to the documented role policy.
- `getCurrentAdmin()` remains the authoritative active-account check.
- New `getDoctorAccess()` re-checks role, active status and
  `DoctorProfile.accessEnabled` on every request.
- `src/middleware.ts` gates `/doctor` and `/admin`, redirects doctors away from
  `/admin`, and restricts `/admin/doctors` to `SUPER_ADMIN`.
- Server actions re-check authorization and ownership; detail loaders scope
  queries by `doctorId`.

### Admin doctor management

- `/admin/doctors` list with search and status filters.
- `/admin/doctors/new` creation form with initial password and profile fields.
- `/admin/doctors/[id]` edit, activate/deactivate, grant/revoke panel access,
  reset password and account audit history.
- Doctor accounts excluded from `/admin/users`; last active `SUPER_ADMIN`
  protected from deletion.
- Sidebar links for **Doctors** and **Doctor Panel**.

### Appointment and patient workflows

- `/admin/appointments` now shows the assigned doctor and supports assignment,
  unassignment and status changes.
- Assignment creates/links a `PatientProfile`.
- Doctor appointment list/detail with status transitions, reschedule and
  clinical notes.
- Doctor patient list/detail with ownership scoping and note visibility.
- Day/week schedule derived from appointment date/time fields.
- Profile page with phone/photo URL/bio and password change.
- Overview with real counts and recent `AuditLog` activity.
- Doctor-scoped API endpoints for appointment listing and status changes.

---

## Decisions and Deviations

| Item | Decision | Reason |
|---|---|---|
| Doctor identity | Reuse `AdminUser` with `role = DOCTOR` | Single login/password/active-status source; no duplicate auth. |
| Patient identity | `PatientProfile` keyed by normalised email, optional `Customer` link | Avoids copying customer credentials; links existing customers. |
| Assignment | Performed from existing Admin → Appointments | No appointment creation flow exists in the current public app. |
| Access revocation | `DoctorProfile.accessEnabled` separate from `AdminUser.active` | Revoke panel access without disabling the account or orphaning history. |
| Date handling | `Intl.DateTimeFormat`, `Asia/Kolkata` default, ISO normalisation | No new date dependency; existing fields are free text. |
| Notifications | Existing `AuditLog` as the real activity feed | No new notification provider or fake messages. |
| Photo | HTTPS URL field | No media-upload workflow was added in this scope. |
| Availability | Derived schedule only | No slot/working-hours model was added; documented as a limitation. |
| Double booking | Doctor/date/time collision check in reschedule action | The existing schema has no slot table or exclusion constraint. |
| Consent / MFA / prescriptions | Not implemented | Outside the delivered scope; see limitations. |

---

## Commands Run (final)

| Command | Outcome |
|---|---|
| `npx tsc --noEmit` | Pass, 0 errors |
| `npm run lint` | Pass, 0 warnings/errors |
| `npm run build` | Pass |
| `npm test` | Pass, 125 tests |
| `npx prisma migrate status` | 4 migrations, database up to date |

---

## Manual / deployment notes

- `SESSION_SECRET` must be at least 32 characters.
- `DOCTOR_TIME_ZONE` is optional (default `Asia/Kolkata`).
- Create the first doctor from **Admin → Doctors**; there is no seed account.
- Run `npx prisma migrate deploy` before serving the new routes.
- No production deployment was performed.
