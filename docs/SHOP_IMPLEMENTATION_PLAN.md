# Suzzmed Meals & Pharmacy — Implementation Plan (Phase 1 Deliverable)

Status: **audit complete, plan ready, implementation not yet started.**

---

## 1. Existing design system discovered

Source of truth: `tailwind.config.ts` + `src/app/globals.css`.

### Colors (verbatim)

| Token | Hex | Usage |
| --- | --- | --- |
| `medvi.dark` | `#104D38` | primary brand green, dark bands, active pills |
| `medvi.forest` | `#175840` | hover green, promo bar |
| `forest` | `#112111` | deep forest |
| `forest-light` | `#1B6549` | secondary green |
| `medvi.sage` / `sage` | `#779B7C` / `#779D7C` | logo mark, eyebrows on dark, CTA on dark |
| `accent` | `#2E936F` | selection bg, accents |
| `medvi.cream` | `#F8F9F6` | **page background** |
| `cream` | `#FAF9F7` | alt background |
| `medvi.soft` | `#E9F1E8` | soft green fills, hover bg |
| `medvi.sand` | `#F5EDE6` | warm fill |
| `medvi.blue` / `blush` | `#EAF2F5` / `#F7EDF1` | category tints |
| `medvi.gold` | `#C8AC72` | highlight |
| `medvi.text` / `ink` | `#242824` / `#242220` | body + headings |
| `medvi.muted` / `muted` | `#6F7770` / `#545454` | secondary text |

### Typography
- Body/display: **Red Hat Text** (self-hosted variable woff2, 300–800)
- Eyebrow: **Onest** (self-hosted)
- Component classes: `.eyebrow` / `.section-eyebrow` (10px, ls 1.6px, uppercase),
  `.display-heading` (600, -1px tracking), `.cta-pill` (12px, 600, uppercase, pill),
  `.body-copy` (14px / 22.4px)

### Layout
- Containers: `max-w-medvi` 1280 · `content` 1120 · `feature` 1060 · `copy` 600
- Gutter: `px-4 sm:px-6 lg:px-8`
- Page shell: `min-h-screen bg-[#F8F9F6] text-[#242824] flex flex-col font-sans`
- Dark band: `bg-[#104D38] text-white py-16 sm:py-20`
- Radius: `rounded-full` pills everywhere; `rounded-2xl`/`rounded-3xl` cards
- Custom breakpoint: `xs: 480px`

### Key conventions observed
- Homepage uses `home/HomeHeader` + `home/HomeFooter`; **every other page** uses
  `marketing/Header` + `marketing/Footer`.
- Header nav is **CMS-driven** via `getNavigation("HEADER")` (model `NavigationItem`).
- Header accepts `navItems`, `siteName`, `ctaLabel`, `ctaHref`, `promoBanner`,
  `transparentOnHero` props — **no design change needed to add shop nav**.
- Filter pills pattern: `px-5 py-2.5 rounded-full text-sm font-semibold`, active
  `bg-[#104D38] text-white shadow-sm`, idle `bg-white border border-black/5`.
- CTA pattern: `rounded-full bg-[#104D38] text-white hover:bg-[#175840] shadow-sm`.
- Server actions: `"use server"` + `getCurrentAdmin()` + `prisma` + `revalidatePath`.

### Gaps found by audit
- **No reusable primitives** (Button/Card/Input/Modal/Badge) — styling is inline everywhere.
- **No enums** — all status/role fields are `String` with a comment listing values.
- **No customer auth** — only `AdminUser` + JWT cookie (`suzzmed_admin_session`).
- **No file upload** — `MediaAsset` only stores pasted external URLs.
- **No money fields** — `Program.priceDisplay` is free text (`"$199/mo"`).
- **No middleware** — protection is per-layout / per-action.
- `Footer` ignores its `footerNav` prop (hardcoded link columns).
- No `error.tsx` / `loading.tsx` / `not-found.tsx` anywhere.

---

## 2. How the original Suzzmed design is preserved

1. Shop pages import the **existing** `marketing/Header` and `marketing/Footer`
   unchanged. Shop nav items are passed through the existing `navItems` prop and/or
   added as `NavigationItem` rows through the existing admin navigation page.
2. All new styles use **only** the tokens and conventions listed in §1. No new
   palette, no new fonts, no new radii/shadow scale.
3. New primitives are **derived** from existing inline patterns (`.cta-pill`, the
   pill filter, the program card), not invented.
4. Existing pages, header, footer, homepage components are **not modified** except
   where an additive optional prop is required (defaulted, so output is identical).
5. No MEDVi branding, copy, pricing or US-specific policy text is reused.

---

## 3. Routes

### Storefront (new)
| Route | Purpose |
| --- | --- |
| `/shop` | shop homepage: hero, categories, weekly menu, featured, how it works, delivery, FAQ |
| `/shop/meals` | meal catalogue + filters |
| `/shop/medicines` | healthcare products + medicine filters |
| `/shop/products/[slug]` | product / meal detail |
| `/cart` | cart |
| `/checkout` | 6-step checkout |
| `/account` | customer dashboard |
| `/account/orders` | order history |
| `/account/orders/[id]` | order detail + invoice |
| `/account/addresses` | saved addresses |
| `/account/prescriptions` | prescription history |

### API (new)
`/api/cart`, `/api/checkout`, `/api/orders/[id]`, `/api/prescriptions`,
`/api/prescriptions/[id]` (private file serve), `/api/search/suggest`,
`/api/customer/auth/*`.

### Admin (new, under existing `(dashboard)` route group)
`/admin/shop` (overview), `meals`, `meal-categories`, `weekly-menu`, `meal-plans`,
`products`, `product-categories`, `inventory`, `orders`, `prescriptions`,
`payments`, `customers`, `delivery`, `discounts`, `store-settings`.

---

## 4. Database changes

**Convention followed:** no Prisma `enum`s (matches existing schema), `cuid()` ids,
`createdAt`/`updatedAt`, explicit `@@index`, status fields are `String` with a
comment listing allowed values.

**Money:** every price is an `Integer` of **paise** (₹1 = 100 paise). No `Float`,
no `Decimal` arithmetic in JS — all totals computed server-side in integers.

### Reused existing models (no changes)
`AdminUser`, `AuditLog`, `SiteSetting` (store settings key/value, same trick as the
chatbot), `FAQ` (shop categories), `LegalPage` (policies), `MediaAsset`,
`NavigationItem`, `Lead` (non-binding medicine enquiry), `ContactMessage`.

### New models
| Model | Purpose |
| --- | --- |
| `Customer` | customer auth (name, email unique, phone, passwordHash, active) |
| `MealCategory`, `Meal` | meal catalogue + nutrition/allergen/ingredient JSON fields |
| `MealPlan` | admin-configured bundles (meals count, price, schedule) |
| `WeeklyMenu`, `WeeklyMenuItem` | weekly menu publish/cutoff/delivery window |
| `ProductCategory`, `Product` | medicines & wellness catalogue (Rx flag, stock, composition) |
| `Cart`, `CartItem` | guest + authenticated cart (type MEAL/PRODUCT, quantity only — price always server-derived) |
| `Order`, `OrderItem` | order with snapshot pricing and status flow |
| `Payment` | manual payment (method, UTR unique, proof, verification audit) |
| `Prescription` | prescription file + review status + reviewer audit |
| `DeliveryAddress` | saved addresses per customer |
| `DeliveryZone` | PIN code serviceability, fee, free threshold, ETA, meal/medicine flags |
| `Discount` | coupon codes with limits and expiry |
| `SupportRequest` | customer support threads |

### Safety
- Migration will be **generated** and reviewed first. It will **not** be applied to
  the production Supabase database without explicit approval.
- Development and testing run against a **local Docker PostgreSQL 16**
  (`127.0.0.1:55432`), never against production.
- No destructive operation: only `CREATE TABLE` / `CREATE INDEX` / `ALTER TABLE ADD
  COLUMN` with defaults. No drops, no resets, no `db push`.

---

## 5. Security measures planned
- Customer auth: separate JWT cookie (httpOnly, secure, sameSite lax), bcrypt hash,
  mirroring the existing admin implementation.
- Ownership checks on every order/address/prescription read and write.
- Server-side price, stock, quantity, discount and delivery-fee computation on
  every cart/checkout mutation (client totals are never trusted).
- Prescription files stored privately and served only through an authenticated
  route that verifies the owner or an admin. Never publicly indexed.
- Prescription-required products cannot reach `confirmed`/`shipped` without an
  explicit pharmacist approval record.
- Rate limiting reuses the existing `enforceRateLimit` helper (SiteSetting store).
- Input validation with zod (matches `contact`/`assessment`/chatbot usage).
- Every admin state change writes an `AuditLog` row.
- Private routes excluded from `robots.ts` and the sitemap.

---

## 6. Known open items / decisions needed

1. **Prescription file storage.** No object storage exists in this project and no
   Supabase Storage credentials are configured. Default plan: store the file as
   base64 in Postgres with a strict size cap, served only through the authenticated
   route. If Supabase Storage is preferred, a `SUPABASE_STORAGE_*` env var and a
   bucket are required.
2. **Catalogue data.** System + admin CRUD will be built, seeded with clearly
   labelled demo rows and free stock imagery. Real data comes from the admin panel.
3. **Delivery data.** Zones/fees are admin-configurable and start empty.
4. **Policies.** Legal copy must be reviewed by the client before publishing.
5. **Deploy.** No production deploy or production data change without approval.
