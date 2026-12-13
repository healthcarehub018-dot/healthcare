# Customer Authentication — Setup Guide

The unified customer auth system (email/password + Google OAuth, email
verification, password reset, mandatory checkout login, My Suzzmed dashboard)
runs with **zero configuration** out of the box. This document explains what
each optional piece does, how to enable it, and how to reverse the database
migration if ever needed.

---

## 1. What works with no configuration

- Sign up / sign in / sign out with email + password (bcrypt, httpOnly cookie).
- Server-side revocable sessions (`CustomerSession` row checked every request).
- Guest checkout is **disabled** — `/api/checkout` returns `401 auth_required`
  for guests and `403 email_unverified` for unverified accounts.
- Email verification + password reset flows execute fully, but the email is
  **not sent** when SMTP is unset: the `Notification` ledger records
  `SKIPPED_NO_PROVIDER` and the UI shows an honest "email sending is not
  configured — contact support" message (never a false "email sent").
- The **Continue with Google** button is hidden; visiting
  `/api/auth/google` redirects to `/account?error=google_not_configured`.

## 2. Email (SMTP) — recommended

Set these environment variables (any SMTP provider: Gmail app password,
Brevo, Mailgun, SES SMTP, Postmark SMTP, …):

| Variable | Example | Notes |
| --- | --- | --- |
| `EMAIL_SERVER_HOST` | `smtp.gmail.com` | SMTP server hostname |
| `EMAIL_SERVER_PORT` | `465` | `465` = implicit TLS, `587` = STARTTLS |
| `EMAIL_SERVER_USER` | `no-reply@suzzmed.com` | SMTP login (often the from-address) |
| `EMAIL_SERVER_PASSWORD` | `••••••••` | App password / SMTP credential — server-side only, never sent to the browser |
| `EMAIL_FROM` | `Suzzmed <no-reply@suzzmed.com>` | From header (must be an address your provider allows) |

Behaviour:

- Every send writes a `Notification` row with the **real** status
  (`SENT`, `FAILED`, or `SKIPPED_NO_PROVIDER`) — no fake claims anywhere.
- Emails are branded HTML + plain text: verification (24 h, single-use),
  password reset (60 min, single-use), password-changed security notice,
  "use Google sign-in" (Google-only accounts), welcome.
- Tokens are stored **hashed** (SHA-256) in `AuthToken`, single-use via an
  atomic `consumedAt` flip.

### Local testing

A capture sink ships with the repo history of this feature: run any local
SMTP sink (e.g. `python -m aiosmtpd -n -l localhost:2525`) and set
`EMAIL_SERVER_HOST=127.0.0.1`, `EMAIL_SERVER_PORT=2525`.

## 3. Google OAuth (optional)

1. <https://console.cloud.google.com> → **APIs & Services → Credentials →
   Create credentials → OAuth client ID → Web application**.
2. **Authorized redirect URI** (exact match required):
   - Production: `https://suzzmed.netlify.app/api/auth/google/callback`
   - Local: `http://localhost:3100/api/auth/google/callback`
3. Set the env vars:
   - `GOOGLE_CLIENT_ID` — ends with `.apps.googleusercontent.com`
   - `GOOGLE_CLIENT_SECRET`
4. Configure the OAuth consent screen (External, add your domain) and add
   yourself as a test user while the app is in "Testing" mode.

Security properties (all enforced server-side, see
`src/lib/shop/google-auth.ts` + `src/app/api/auth/google/callback/route.ts`):

- `state` (CSRF) and `nonce` (replay) are single-use, 10-minute, stored in
  an httpOnly cookie and compared with `timingSafeEqual`.
- ID token verified manually (RS256 against Google's JWKS,6 h cache):
  `iss`, `aud`, `exp`, `alg`, `nonce` and **`email_verified` must all pass**.
- Linking rules: a Google sign-in only auto-links when the local account's
  email is already **verified** and matches. An unverified local account is
  rejected with `verify_first` guidance — **no silent account merging**.
- Link mode requires the signed-in session email == Google email.

## 4. Netlify deployment

```bash
netlify env:set EMAIL_SERVER_HOST "smtp.example.com" --site suzzmed
netlify env:set EMAIL_SERVER_PORT "465" --site suzzmed
netlify env:set EMAIL_SERVER_USER "no-reply@suzzmed.com" --site suzzmed
netlify env:set EMAIL_SERVER_PASSWORD "..." --site suzzmed        # prompts for value
netlify env:set EMAIL_FROM "Suzzmed <no-reply@suzzmed.com>" --site suzzmed
netlify env:set GOOGLE_CLIENT_ID "....apps.googleusercontent.com" --site suzzmed
netlify env:set GOOGLE_CLIENT_SECRET "..." --site suzzmed          # prompts for value
```

`NEXT_PUBLIC_SITE_URL` must be `https://suzzmed.netlify.app` in production —
it is used to build the absolute verification/reset links in emails.

Redeploy after setting variables (they are read at runtime for SMTP, but the
build must be newer than the schema migration — see below).

## 5. Database migration (already applied)

Migration: `prisma/migrations/20261213000000_customer_auth_sessions_tokens`

- `Customer`: + `emailVerified`, `provider`, `providerAccountId`,
  `passwordHash` (nullable for Google-only accounts).
- New `CustomerSession` (revocable server-side sessions) and `AuthToken`
  (hashed, single-use verification/reset tokens) tables — additive only, no
  existing columns changed or dropped.

Applied with `npx prisma migrate deploy` (safe on every deploy; Netlify build
runs it as part of the normal flow).

### Reversal (if ever needed)

`prisma/migrations/20261213000000_customer_auth_sessions_tokens/down.sql`
drops only the two new tables and the four new columns. It does **not**
touch existing Customer/Order/Appointment data. Run it manually via the
`DIRECT_URL` connection if a rollback is ever required — never as part of a
normal deploy.

## 6. Rate limits & abuse controls

| Prefix | Limit |
| --- | --- |
| `rl_customer_auth` (login/register) | 10 / 15 min per client |
| `rl_verify_resend` | 5 / 15 min |
| `rl_forgot_password` | 5 / 15 min |
| `rl_reset_password` | 10 / 15 min |
| `rl_google_oauth` | 20 / 15 min |
| `rl_checkout` | 10 / min |
| `rl_rx` (prescription upload) | 12 / min |

Login and forgot-password return **uniform** messages regardless of whether
the account exists (no user enumeration). All sensitive actions are written
to `AuditLog`.

## 7. Where things live

| Concern | File |
| --- | --- |
| Session/cookie logic | `src/lib/shop/customers.ts` |
| Verification/reset tokens | `src/lib/shop/auth-tokens.ts` |
| Google OAuth verify/URL | `src/lib/shop/google-auth.ts` |
| Guest-order claiming policy | `src/lib/shop/orders.ts` (`classifyGuestOrder`) |
| SMTP + honest ledger | `src/lib/email.ts` |
| Branded templates | `src/lib/email-templates.ts` |
| Server actions | `src/actions/customer.ts`, `auth-email.ts`, `account.ts` |
| OAuth start/callback | `src/app/api/auth/google*/route.ts` |
| Verify endpoint | `src/app/api/auth/verify-email/route.ts` |
| Checkout enforcement | `src/app/api/checkout/route.ts` + `checkout/layout.tsx` |
| Dashboard | `src/app/(store)/my-account/**` |
| Tests | `tests/auth/**` |
