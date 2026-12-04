/**
 * Checkout quote — delivery serviceability + discount validation for a
 * given PIN code and cart subtotal. Used by the checkout address step.
 *
 * The subtotal used for totals/discounts is derived server-side from the
 * viewer's own cart; the client's figure is accepted only as a display
 * fallback when the cart has no sellable lines (checkout is blocked then
 * anyway) and is never trusted for anything authoritative.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDeliveryQuote, computeTotals, validateDiscount } from "@/lib/shop/pricing";
import { getCartView, getOrCreateCart } from "@/lib/shop/cart";
import { getCurrentCustomer } from "@/lib/shop/customers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const quoteSchema = z.object({
  pincode: z.string().trim().regex(/^[1-9][0-9]{5}$/, "Invalid PIN code"),
  subtotalPaise: z.coerce.number().int().min(0).max(100_000_000).optional(),
  discountCode: z.string().trim().max(32).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = quoteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Enter a valid PIN code." }, { status: 400 });
    }
    const { pincode, subtotalPaise: clientSubtotal, discountCode } = parsed.data;

    const delivery = await getDeliveryQuote(pincode);
    if (!delivery) {
      return NextResponse.json({
        serviceable: false,
        error: "We do not deliver to this PIN code yet.",
      });
    }

    // Server-derived subtotal (client value is display-only fallback).
    const customer = await getCurrentCustomer();
    const cart = await getOrCreateCart(customer?.id ?? null);
    const view = await getCartView(cart.id);
    const cartSubtotal = view.items
      .filter((item) => !item.unavailable && item.quantity > 0)
      .reduce((sum, item) => sum + item.lineTotalPaise, 0);
    const subtotalPaise = cartSubtotal > 0 ? cartSubtotal : clientSubtotal ?? 0;

    const totals = await computeTotals({ subtotalPaise, pincode, discountCode });
    let discount: { valid: boolean; reason?: string; discountPaise: number } = {
      valid: false,
      discountPaise: 0,
    };
    if (discountCode && discountCode.trim()) {
      const result = await validateDiscount(discountCode, subtotalPaise);
      discount = result.ok
        ? { valid: true, discountPaise: result.discountPaise }
        : { valid: false, reason: result.reason, discountPaise: 0 };
    }

    return NextResponse.json({ serviceable: true, delivery, totals, discount });
  } catch (error) {
    console.error("quote error:", error);
    return NextResponse.json({ error: "Could not calculate delivery." }, { status: 500 });
  }
}
