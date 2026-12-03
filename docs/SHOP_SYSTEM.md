# Suzzmed Meals & Pharmacy — Shop System Documentation

Status: **built and verified locally.** Storefront, cart, 6-step checkout, manual
payments, prescriptions, customer accounts and the admin panel are all live on
routes under `(store)` and `admin/(dashboard)/shop`.

---

## 1. What was built

| Area | Routes |
| --- | --- |
| Storefront | `/shop`, `/shop/meals`, `/shop/medicines`, `/shop/meals/[slug]`, `/shop/products/[slug]` |
| Cart & checkout | `/cart`, `/checkout` (6-step wizard) |
| Customer account | `/account`, `/account/orders`, `/account/orders/[id]`, `/account/addresses`, `/account/prescriptions` |
| API | `/api/cart`, `/api/checkout`, `/api/shop/search`, `/api/shop/quote`, `/api/orders/payment`, `/api/prescriptions`, `/api/prescriptions/[id]` (owner/admin), `/api/admin/payments/[id]/proof` (admin only) |
| Admin | `/admin/shop/orders`, `/admin/shop/orders/[id]`, `/admin/shop/prescriptions`, `/admin/shop/payments`, `/admin/shop/meals`, `/admin/shop/products`, `/admin/shop/delivery`, `/admin/shop/settings` |
| Services | `src/lib/shop/*` (money, settings, pricing, catalog, cart, checkout, orders, payments, prescriptions, customers, notifications, schemas, types) |
| Actions | `src/actions/shop.ts` (admin), `src/actions/customer.ts` (register/login/logout/address/support) |

Design: everything reuses the original Suzzmed tokens (`#104D38` forest,
`#779B7C` sage, `#F8F9F6` cream, `#242824` text, Red Hat Text/Onest), the
existing `marketing/Header`/`Footer` and the `max-w-medvi` container. No new
theme, no new fonts, no MEDVi branding.

## 2. Data model (19 models, additive migration)

Migration: `prisma/migrations/20261202175912_add_shop_models` — **applied only
to the local Docker Postgres** during development; production Supabase is
untouched.

Key models: `Meal`, `MealCategory`, `MealPlan`, `WeeklyMenu`, `WeeklyMenuItem`,
`Product`, `ProductCategory`, `Cart`, `CartItem`, `Order`, `OrderItem`,
`Payment`, `Prescription`, `Customer`, `DeliveryAddress`, `DeliveryZone`,
`Discount`, `SupportRequest`, `Notification` (+ `store_*` keys in the existing
`SiteSetting` table).

Conventions:

- **No Prisma enums** — statuses are `String` with documented values.
- **Money is integer paise** everywhere; totals are computed server-side only.
- `CartItem`/`OrderItem` are polymorphic (`itemType` = `MEAL` | `PRODUCT`,
  `itemId`) with snapshot columns (name, price, image) so catalogue edits never
  rewrite history. No Prisma relations on those pairs.
- `cuid()` primary keys.

## 3. Order state machine

```
payment_pending ──UTR submit──▶ payment_verification
payment_verification ──admin verify, no Rx──▶ confirmed
payment_verification ──admin verify, Rx──▶ prescription_pending
prescription_pending ──pharmacist approve──▶ prescription_approved ──▶ confirmed
prescription_pending ──reject──▶ prescription_rejected ──re-upload──▶ prescription_pending
confirmed ──▶ preparing ──▶ packed ──▶ shipped ──▶ out_for_delivery ──▶ delivered
any pre-delivery ──▶ cancelled (stock restocked) / refund_pending ──▶ refunded
```

- `ORDER_TRANSITIONS` in `src/lib/shop/orders.ts` is the single source of truth;
  `transitionOrder()` is the only writer and it writes an `AuditLog` row.
- **An Rx order can never reach `confirmed` without a pharmacist approval**
  (enforced by the graph and covered by tests).
- Prescriptions are **never auto-approved**.

## 4. Payments (manual)

1. Customer pays by UPI/bank transfer outside the app and submits a **UTR**
   with an optional screenshot (`/api/orders/payment`).
2. `utr` is **unique** across the `Payment` table — the same reference can
   never be attached to two orders.
3. Admin verifies in `/admin/shop/payments` or on the order page; verification
   moves the order forward, rejection returns it to `payment_pending` with a
   customer-visible reason.
4. Payment instructions (UPI ID, bank, IFSC) come from `store_payment_*`
   settings, editable in Admin → Store Settings.

## 5. Prescription flow

- Upload at checkout step 4 (or from `/account/prescriptions`): jpeg/png/webp/pdf,
  max 5 MB, stored as **base64 in Postgres** (no storage credentials needed).
- File download (`/api/prescriptions/[id]`) is restricted to **the owning
  signed-in customer or an admin** — guest uploads are reviewable only from the
  admin panel. Response is `Cache-Control: private, no-store`.
- Review actions: Approve / Reject / Ask re-upload, each with notes; every
  review writes an audit entry and a `Notification` intent.
- `store_rx_enabled` setting turns Rx checkout off entirely (orders containing
  prescription items are blocked at checkout).

## 6. Cart, quotes and checkout

- Guest cart lives in an **httpOnly cookie** (`suzzmed_cart`, random token) —
  never localStorage. On login the guest cart merges into the customer cart.
- Cart lines are re-resolved against the DB on every mutation: inactive or
  unsellable items are rejected with a reason.
- `/api/quote` returns server-derived delivery fee, free-delivery threshold,
  min order, ETA and discount result for a PIN + subtotal.
- `/checkout` is a 6-step wizard: **Cart → Address → Delivery/PIN →
  Prescription → Payment → Review**. Step 5 posts to `/api/checkout`, which
  validates everything again inside a transaction (stock, serviceability, Rx,
  discount) and increments `usedCount` with a guarded update.

## 7. Delivery, discounts, settings

- `DeliveryZone` rows (PIN → fee, min order, ETA, meals/medicines enabled) are
  managed in Admin → Delivery & Discounts. Demo seed ships 110001 / 400001 /
  560001.
- `Discount` codes: PERCENT or FLAT, min order, usage cap, date window,
  `usedCount` incremented atomically at checkout.
- Store settings (`store_*` keys): storefront on/off, Rx on/off, delivery days,
  cutoff time, min order, payment details, support phone.

## 8. Notifications honesty

Every send goes through `src/lib/shop/notifications.ts`. With no email/WhatsApp
provider configured the row is written with status **`SKIPPED_NO_PROVIDER`** —
the UI and admin never claim a message was sent when it was not.

## 9. Admin panel

New `SHOP & ORDERS` group in `AdminSidebar`. All mutations are server actions
in `src/actions/shop.ts`: session check → validate → write → `AuditLog` →
`revalidatePath`. The order detail page only offers **legal** next transitions,
payment verification/rejection, prescription review and internal notes.
Payment proofs are admin-only (`/api/admin/payments/[id]/proof`).

## 10. Images & seed

- 27 free Unsplash images in `public/shop/` (meals, products, heroes), all
  verified reachable.
- `npm run seed:shop` (`prisma/seed-shop.ts`) is idempotent: 14 meals, 3 meal
  plans, weekly menu, 7 product categories, 16 products (3 Rx + 1 restricted),
  3 delivery zones, 2 discount codes, 10 `store_*` settings, shop navigation
  items. Demo data is clearly demo — no fake reviews or medical claims.

## 11. Tests & gates

- `npm test` → `tsx --test tests/chatbot/*.test.ts tests/shop/*.test.ts`
  — **84 passing** (money/paise arithmetic, discount clamping, order status
  machine including "Rx cannot skip review", fulfilment sets).
- `npx tsc --noEmit` → clean.
- `next lint` → clean.
- `npm run build` → clean, all shop/admin/account routes generated.

## 12. Local development / verification

```bash
docker start pg-shop-dev   # postgres on 127.0.0.1:55432, db suzzmed_shop
export DATABASE_URL="postgresql://postgres:shopdev@127.0.0.1:55432/suzzmed_shop"
export DIRECT_URL="$DATABASE_URL"
npm run build && npx next start -p 3111
```

**Always export the override above before prisma/seed/next-start so the
production Supabase database is never touched.**

E2E verified locally: add to cart → 422 without prescription for Rx items →
422 for unserviceable PIN → upload prescription → checkout → UTR submit →
admin verify → prescription approve → confirmed → preparing; illegal
transition blocked; prescription file 404 without auth, 200 for admin/owner;
notification rows `SKIPPED_NO_PROVIDER`; account pages 307 without session,
200 with session.

## 13. Production rollout checklist (not done — needs approval)

1. Run `prisma migrate deploy` against Supabase (migration is additive only).
2. Run `npm run seed:shop` (or curate the catalogue first).
3. Set `SESSION_SECRET`/`DIRECT_URL` etc. on Netlify (already configured).
4. Replace demo payment details in Admin → Store Settings.
5. Add real delivery PINs and disable demo discount codes.
6. Configure an email/WhatsApp provider before claiming any notification send.
7. Push to `main` (Netlify auto-deploy) — **only with explicit approval**.
