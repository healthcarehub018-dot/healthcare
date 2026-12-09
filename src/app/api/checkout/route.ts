/**
 * Checkout — creates an order from the current cart.
 * POST { address, paymentMethod, discountCode?, prescriptionId? }
 * Returns { order: { id, orderNumber, status, totalPaise, ... } }.
 */
import { NextRequest, NextResponse } from "next/server";
import { checkoutSchema } from "@/lib/shop/schemas";
import { createOrderFromCart } from "@/lib/shop/checkout";
import { CartError } from "@/lib/shop/cart";
import { getCurrentCustomer } from "@/lib/shop/customers";
import { enforceRateLimit, getClientIdentifier } from "@/lib/chatbot/rateLimit";
import { revalidatePublicContent } from "@/lib/revalidate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const limit = await enforceRateLimit({
      identifier: getClientIdentifier(request.headers),
      prefix: "rl_checkout",
      limit: 10,
      windowSec: 60,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many checkout attempts. Please wait a moment." },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = checkoutSchema.safeParse(body);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      return NextResponse.json(
        { error: first ? `${first.path.join(".")}: ${first.message}` : "Invalid checkout data." },
        { status: 400 }
      );
    }

    const customer = await getCurrentCustomer();
    const order = await createOrderFromCart(parsed.data, customer?.id ?? null);
    // Stock changed — refresh the ISR-cached catalog pages (60 s TTL is
    // only a backstop; this makes product pages accurate immediately).
    revalidatePublicContent();
    return NextResponse.json({ order }, { status: 201 });
  } catch (error) {
    if (error instanceof CartError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("checkout error:", error);
    return NextResponse.json(
      { error: "We could not place your order. Please try again." },
      { status: 500 }
    );
  }
}
