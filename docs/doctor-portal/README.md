# Doctor Panel — Implementation Reference

**Status:** implemented on `feature/doctor-portal`  
**Last updated:** 2026-12-06  
**Scope:** Doctor Panel at `/doctor`, doctor-account management at `/admin/doctors`, appointment assignment, patient records, clinical notes, schedule and profile.

---

## 1. What was built

The panel reuses the existing Suzzmed authentication, Prisma models, appointment
statuses and design system. It does not introduce a second login system, a
second patient database, or a parallel appointment model.

| Area | Route | Who can use it |
|---|---|---|
| Doctor sign-in | `/doctor/login` | Public (redirects an authorised user to `/doctor`) |
| Access denied | `/doctor/unauthorized` | Public |
| Overview | `/doctor` | `DOCTOR`, `SUPER_ADMIN` |
| Appointments | `/doctor/appointments` | `DOCTOR` (own only), `SUPER_ADMIN` (all) |
| Appointment detail | `/doctor/appointments/[id]` | Same ownership rule |
| Patients | `/doctor/patients` | `DOCTOR` (own only), `SUPER_ADMIN` (all) |
| Patient detail | `/doctor/patients/[id]` | Same ownership rule |
| Schedule | `/doctor/schedule` | `DOCTOR` (own only), `SUPER_ADMIN` (all) |
| Profile / password | `/doctor/profile` | `DOCTOR`, `SUPER_ADMIN` |
| Doctor accounts | `/admin/doctors` | `SUPER_ADMIN` only |
| Add doctor | `/admin/doctors/new` | `SUPER_ADMIN` only |
| Doctor account detail | `/admin/doctors/[id]` | `SUPER_ADMIN` only |

### APIs

| Endpoint | Method | Purpose |
|---|---|---|
| `/api/doctor/appointments` | `GET` | Doctor-scoped appointment list for future client/API consumers. Returns `401` without a session, `403` for a non-doctor admin. |
| `/api/doctor/appointments/[id]/status` | `PATCH` | Doctor-scoped status change with ownership and transition checks, audit logging and `no-store` responses. |

The UI itself is server-rendered and calls server actions; the API routes exist
so the same authorization rules apply to any future client integration.

---

## 2. Roles and access matrix

| Role | `/admin` | `/admin/doctors` | `/doctor` | Notes |
|---|---|---|---|---|
| `SUPER_ADMIN` | Yes | Yes | Yes | Sees every doctor's appointments and patients in the Doctor Panel. |
| `ADMIN` | Yes | No | **No** | Administrative account only. |
| `EDITOR` | Yes (content areas) | No | **No** | Content/CMS/shop work. |
| `SUPPORT` | Limited paths | No | **No** | Leads, appointments, messages. |
| `DOCTOR` | **No** | No | Yes | Scoped to their own assigned appointments and patients. |
| Customer | No | No | No | Separate `Customer` session. |

`DOCTOR` is stored as `AdminUser.role`, so login credentials, active status and
password hashing stay in one place. A `DoctorProfile` adds clinician fields and
the separate `accessEnabled` flag used to revoke panel access without deleting
the account.

---

## 3. Data model

The additive migration is `prisma/migrations/20261206000000_doctor_panel`.

### `DoctorProfile` (1:1 with `AdminUser`)

`phone`, `photoUrl`, `qualification`, `specialization`, `registrationNumber`,
`yearsExperience`, `bio`, `accessEnabled`.

- Created with every doctor account.
- `accessEnabled = false` blocks every `/doctor` page immediately, while the
  account and its historical appointments/notes remain intact.
- Admin can edit all fields; a doctor can edit only phone, photo URL and bio.

### `PatientProfile`

Keyed by normalised email, optionally linked to an existing `Customer` by
`customerId`. Created or reused when an appointment is assigned to a doctor.
No customer credentials are copied.

### `ClinicalNote`

Links a patient, an optional appointment and the authoring doctor. `authorName`
is a snapshot so the note remains attributable if the account is later removed.
Doctors see only their own notes; `SUPER_ADMIN` sees all notes.

### `Appointment` additions

`doctorId` (nullable, `SetNull` on delete) and `patientId` (nullable,
`SetNull` on delete), plus indexes for doctor/date and patient lookups.

---

## 4. Admin workflow — managing doctors

1. Sign in as `SUPER_ADMIN` and open **Admin → Doctors**.
2. **Add doctor** creates the `AdminUser` with role `DOCTOR`, an initial
   password and a `DoctorProfile` with panel access enabled.
3. The doctor detail page lets a super admin:
   - edit the professional profile,
   - deactivate/reactivate the account (blocks sign-in),
   - revoke/grant Doctor Panel access (keeps the account active),
   - reset the password,
   - review the account audit history.
4. Search by name, email or specialization; filter by active, deactivated or
   revoked access.
5. Doctor accounts are excluded from **Admin → Admin Staff** so they cannot be
   deleted from the wrong screen. The last active `SUPER_ADMIN` is protected
   from deletion.

## 5. Appointment workflow

1. An appointment arrives through the existing intake/admin data (the current
   public app has no appointment-creation screen).
2. A staff member opens **Admin → Appointments**, selects an active doctor with
   panel access and assigns the appointment. Assignment creates or links the
   patient profile.
3. The doctor sees only assigned appointments and linked patients.
4. The doctor can:
   - move an appointment through the existing statuses
     (`REQUESTED → CONFIRMED → COMPLETED`, plus cancellation and
     reschedule-request paths),
   - reschedule to a date/time (with a server-side doctor/date/time collision
     guard),
   - add clinical notes,
   - view the appointment's audit activity.
5. Admin can reassign/unassign and override status from the same appointment
   table. Every change is written to `AuditLog`.

---

## 6. Security controls

| Control | Implementation |
|---|---|
| Route gate | `src/middleware.ts` verifies the JWT signature/expiry and gates `/admin` and `/doctor`. `/doctor` is closed by default. |
| Authoritative session | `getCurrentAdmin()` re-reads `AdminUser.active` and role from the database on every request. |
| Doctor access | `getDoctorAccess()` additionally requires `DoctorProfile.accessEnabled`; a revoked doctor is redirected to `/doctor/unauthorized`. |
| Server actions | Every mutation calls `requireDoctor()` or `getCurrentAdmin()` and re-checks the role. |
| IDOR / ownership | Appointment and patient queries are scoped with `doctorId`; detail loaders return `null` for another doctor's record. |
| Clinical notes | Queried with `doctorId` for doctors; super admin only sees all. |
| Admin-only management | `/admin/doctors` and every doctor-account action require `SUPER_ADMIN`. |
| Audit trail | Create/update/activate/deactivate/revoke/reset, assignment, status, reschedule, notes, profile and password changes are logged in `AuditLog`. |
| Passwords | bcrypt (cost 10), minimum 8 characters, current-password check for self-service change, rate-limited. |
| Cookies | Existing httpOnly, `SameSite=Lax`, `Secure` in production JWT cookie. |
| API caching | Doctor API responses send `Cache-Control: no-store, private`. |
| Destructive operations | No doctor/patient/note deletion. Deactivation and access revocation preserve history. |

---

## 7. Verification

Commands run on 2026-12-06:

| Command | Result |
|---|---|
| `npx tsc --noEmit` | Pass, 0 errors |
| `npm run lint` | Pass, 0 warnings/errors |
| `npm run build` | Pass |
| `npm test` | Pass, 125 tests |
| `npx prisma migrate status` | 4 migrations, database up to date |

The test suite includes the role matrix, middleware redirects (anonymous,
`ADMIN`, `EDITOR`, `SUPPORT`, `DOCTOR`, `SUPER_ADMIN`), resource ownership,
appointment status transitions and date/time normalisation.

---

## 8. Manual configuration

- `SESSION_SECRET` — required, at least 32 characters (existing requirement).
- `DATABASE_URL` / `DIRECT_URL` — existing Supabase configuration.
- `DOCTOR_TIME_ZONE` — optional IANA timezone for schedule/day boundaries;
  defaults to `Asia/Kolkata`.
- Create the first doctor from **Admin → Doctors** while signed in as an
  existing `SUPER_ADMIN`. There is no seed script and no default doctor
  password.
- Deploy the additive migration with `npx prisma migrate deploy` in the target
  environment before serving the new routes.
- No production deployment was performed as part of this implementation.

---

## 9. Known limitations

1. **Free-text dates.** The existing `Appointment.preferredDate` and
   `preferredTime` are strings, not typed timestamps. The schedule and filters
   normalise ISO and common `DD/MM/YYYY` values, but legacy free-text values
   that cannot be parsed fall back to raw display and may not appear in a
   day/week bucket.
2. **No availability-slot model.** The schedule is derived from appointments;
   there is no clinic calendar, working-hours configuration or slot locking.
   The reschedule guard checks doctor/date/time collisions only.
3. **No appointment creation flow.** The current public app has no booking
   submission path; appointments must be created through existing/legacy
   admin data before they can be assigned.
4. **Photo is a URL.** The profile accepts an HTTPS photo URL; there is no
   image-upload/storage workflow in this implementation.
5. **Notes are plain text.** There is no rich text, attachment, e-signature or
   prescription issuance. Notes are visible only to the authoring doctor and
   super administrators.
6. **Notifications.** The overview shows real `AuditLog` activity. No email,
   SMS or WhatsApp notification is sent for assignment, reschedule or status
   changes.
7. **Session revocation.** Deactivation, role change and access revocation are
   effective on the next request because the database is re-read. A password
   reset does not invalidate an already-issued JWT; the token expires after
   seven days or when the account is deactivated.
8. **No MFA.** Authentication remains the existing password + JWT flow.
9. **No integration test database.** Tests cover pure policy, date helpers and
   middleware. Ownership and mutation paths are enforced in code and verified
   by type/build checks, not by a seeded end-to-end database suite.
10. **Timezone.** One clinic timezone is used for every doctor; per-doctor
    timezones are not modelled.
