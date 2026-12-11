/**
 * Pricing — delivery zones, discounts and totals.
 *
 * Every figure is derived server-side from the database. Client-supplied
 * amounts are never trusted: callers pass a subtotal they computed from a
 * CartView (which itself came from live catalogue prices), and this module
 * re-validates discount + delivery rules against stored configuration.
 */
import { prisma } from "@/lib/db";
import { applyDiscount } from "./money";
import type { DeliveryQuote, TotalsQuote } from "./types";

const PINCODE_RE = /^[1-9][0-9]{5}$/;

/** Look up serviceability for a PIN code. */
export async function getDeliveryQuote(pincode: string): Promise<DeliveryQuote | null> {
  if (!PINCODE_RE.test(pincode)) return null;
  const zone = await prisma.deliveryZone.findUnique({ where: { pincode } });
  if (!zone || !zone.active) return null;
  return {
    pincode: zone.pincode,
    serviceable: true,
    deliveryFeePaise: zone.deliveryFeePaise,
    freeDeliveryThresholdPaise: zone.freeDeliveryThresholdPaise,
    minOrderPaise: zone.minOrderPaise,
    etaDays: zone.etaDays,
    mealsEnabled: zone.mealsEnabled,
    medicinesEnabled: zone.medicinesEnabled,
    area: zone.area,
  };
}

export interface DiscountResult {
  ok: boolean;
  code: string;
  discountPaise: number;
  reason?: string;
}

/** Validate a coupon against the subtotal. */
export async function validateDiscount(
  code: string,
  subtotalPaise: number
): Promise<DiscountResult> {
  const normalized = code.trim().toUpperCase();
  if (!normalized) return { ok: false, code: "", discountPaise: 0, reason: "Enter a discount code." };

  const discount = await prisma.discount.findUnique({ where: { code: normalized } });
  const now = new Date();
  if (!discount || !discount.active) {
    return { ok: false, code: normalized, discountPaise: 0, reason: "This code is not valid." };
  }
  if (discount.startsAt && discount.startsAt > now) {
    return { ok: false, code: normalized, discountPaise: 0, reason: "This code is not active yet." };
  }
  if (discount.endsAt && discount.endsAt < now) {
    return { ok: false, code: normalized, discountPaise: 0, reason: "This code has expired." };
  }
  if (discount.maxUses !== null && discount.usedCount >= discount.maxUses) {
    return { ok: false, code: normalized, discountPaise: 0, reason: "This code has been fully redeemed." };
  }
  if (subtotalPaise < discount.minOrderPaise) {
    return {
      ok: false,
      code: normalized,
      discountPaise: 0,
      reason: `Minimum order for this code is ₹${Math.round(discount.minOrderPaise / 100).toLocaleString("en-IN")}.`,
    };
  }
  const discountPaise = applyDiscount(
    subtotalPaise,
    discount.type === "FLAT" ? "FLAT" : "PERCENT",
    discount.value
  );
  if (discountPaise <= 0) {
    return { ok: false, code: normalized, discountPaise: 0, reason: "This code does not apply." };
  }
  return { ok: true, code: normalized, discountPaise };
}

export interface TotalsInput {
  subtotalPaise: number;
  pincode: string;
  discountCode?: string | null;
  /**
   * Pre-fetched serviceability quote. Passing it avoids a duplicate
   * `DeliveryZone` lookup (the caller already fetched it to check
   * serviceability); omit to fetch inside.
   */
  delivery?: DeliveryQuote | null;
  /**
   * Pre-validated discount result. Passing it avoids a duplicate `Discount`
   * lookup (the caller needs the failure reason for its own error message);
   * omit to validate `discountCode` inside.
   */
  discount?: DiscountResult;
}

/**
 * Compute the final order totals. Delivery fee comes from the zone;
 * free delivery applies when the zone threshold is met; the discount is
 * validated against the database. Total never goes below zero.
 */
export async function computeTotals(input: TotalsInput): Promise<TotalsQuote> {
  const { subtotalPaise, pincode, discountCode } = input;

  const quote = input.delivery !== undefined ? input.delivery : await getDeliveryQuote(pincode);
  let deliveryFeePaise = 0;
  if (quote) {
    deliveryFeePaise = quote.deliveryFeePaise;
    if (
      quote.freeDeliveryThresholdPaise !== null &&
      subtotalPaise >= quote.freeDeliveryThresholdPaise
    ) {
      deliveryFeePaise = 0;
    }
  }

  let discountPaise = 0;
  let appliedCode: string | null = null;
  const result =
    input.discount !== undefined
      ? input.discount
      : discountCode && discountCode.trim()
        ? await validateDiscount(discountCode, subtotalPaise)
        : null;
  if (result && result.ok) {
    discountPaise = result.discountPaise;
    appliedCode = result.code;
  }

  const totalPaise = Math.max(0, subtotalPaise - discountPaise) + deliveryFeePaise;

  return {
    subtotalPaise,
    deliveryFeePaise,
    discountPaise,
    totalPaise,
    discountCode: appliedCode,
  };
}
