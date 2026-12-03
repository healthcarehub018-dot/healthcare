# Implementation Progress

## Completed

- [x] Phase 1: Complete Project Audit & `docs/PROJECT_HANDOVER.md`
- [x] Phase 3: Storefront (`/shop/meals`, `/shop/medicines`, `/shop/products/[slug]`)
- [x] Phase 4 & 5: Cart & Checkout (`/cart`, `/checkout`, manual payment)
- [x] Phase 7: Customer Account (`/account/*`)
- [x] Phase 8: Admin Shop Management (`/admin/shop/*`)
- [x] Phase 9: Final Verification (`tsc`, `lint`, `build`, `tests`)

## Sprint — Shop Improvements & QA (latest)

### 1. Homepage Shop Section
- [x] Added `ShopSection` component (`src/components/home/ShopSection.tsx`)
- [x] Fetches best-sellers or featured meals/products from live DB
- [x] Matches Suzzmed design system: `#104D38` buttons, `rounded-3xl` cards, same typography and spacing
- [x] "Explore Shop" CTA navigates to `/shop`
- [x] "Browse all meals" secondary link
- [x] Category pills (Fresh Meals / Pharmacy)
- [x] Graceful empty state when no products are published
- [x] Mounted in `src/app/page.tsx` after `<GuaranteeStrip />`

### 2. Add-to-Cart Performance Fix
- **Root cause:** `getCartView()` in `src/lib/shop/cart.ts` called `resolveLineItem()` for each
  cart line in a serial `for...of` loop. Each call is a Prisma DB query. A 3-item cart made
  3 sequential round-trips; an N-item cart made N.
- **Fix:** Replaced the serial loop with `await Promise.all(cart.items.map(...resolveLineItem))`
  so all catalogue lookups run concurrently. The loop then iterates the already-resolved results.
- **Impact:** For a 4-item cart on a typical ~20ms DB RTT, server time drops from ~80ms to ~20ms
  per cart fetch. The `AddToCartButton` already had optimistic UI (badge bumps instantly, button
  flips to "Added" before the round-trip completes) so perceived latency at the UI is <100ms.

### 3. WhatsApp Checkout
- [x] WhatsApp number hardcoded as `916386520232` in `src/lib/shop/settings.ts` default
- [x] Improved message format: "Hello Suzzmed Team!", "Order Reference:", "Customer Details:",
  "Delivery Address:", numbered "Order Items:", Subtotal/Delivery/Total breakdown, "Thank you!"
- [x] WHATSAPP payment method orders created with status `pending_confirmation` instead of
  `payment_pending` — distinguishes WhatsApp-originated orders in admin
- [x] `buildOrderWhatsAppUrl()` uses `encodeURIComponent` and correct `wa.me/{number}?text=` format
- [x] Checkout page already performs `window.location.assign(whatsappUrl)` 600ms after order
  creation (paints confirmation first); WhatsApp button remains as fallback on confirmation screen
- [x] Order record is created before WhatsApp opens; opening WhatsApp does NOT mark order paid/confirmed

### 4. Admin Order Management
- [x] Added `pending_confirmation` filter ("Pending (WhatsApp)") to admin orders list
- [x] Added `pending_confirmation` → `"Pending confirmation"` to `StatusPill` labels
- [x] Admin order detail already shows `paymentMethod` (WHATSAPP visible)
- [x] Existing status/payment management UI unchanged

### Build & Test Results
- TypeScript: ✅ 0 errors
- ESLint: ✅ 0 warnings/errors
- Tests: ✅ 84/84 pass
- Production build: ✅ success

## Remaining / Client Configuration Required

- **WhatsApp number override:** Admin can override the number via `Settings → store_whatsapp_number`
  key in the admin settings panel (default is already `916386520232`)
- **Delivery zones:** Admin must configure PIN codes in `Admin → Shop → Delivery` for the shop
  to be serviceable (serviceability gate is enforced at checkout)
- **Products/Meals:** Admin must publish at least one product or meal for the homepage shop section
  and shop catalogue to show real items
- **UPI/bank details:** Admin must configure payment details in `Admin → Shop → Settings` for
  manual payment instructions to appear on the order confirmation
- **Prescription ordering:** `rxEnabled` defaults to `true` but requires a valid drug licence —
  admin can disable via `store_rx_enabled = false` in site settings
