/**
 * Cart API — GET view, POST actions (add / update / remove / clear).
 * All prices and stock are resolved server-side; the client never sends money.
 */
import { NextRequest, NextResponse } from "next/server";
import { cartActionSchema } from "@/lib/shop/schemas";
import {
  addItemToCart,
  updateCartItem,
  removeCartItem,
  clearCart,
  getCartView,
  getOrCreateCart,
  CartError,
} from "@/lib/shop/cart";
import { getCurrentCustomer } from "@/lib/shop/customers";
import { enforceRateLimit, getClientIdentifier } from "@/lib/chatbot/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function viewerCustomerId(): Promise<string | null> {
  const customer = await getCurrentCustomer();
  return customer?.id ?? null;
}

export async function GET() {
  try {
    const customerId = await viewerCustomerId();
    const cart = await getOrCreateCart(customerId);
    const view = await getCartView(cart.id);
    return NextResponse.json({ cart: view });
  } catch (error) {
    console.error("cart GET error:", error);
    return NextResponse.json({ error: "Could not load your cart." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const limit = await enforceRateLimit({
      identifier: getClientIdentifier(request.headers),
      prefix: "rl_cart",
      limit: 60,
      windowSec: 60,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many requests. Please slow down." },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = cartActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid cart request." }, { status: 400 });
    }

    const customerId = await viewerCustomerId();
    const action = parsed.data;

    let view;
    switch (action.action) {
      case "add":
        view = await addItemToCart({
          itemType: action.itemType,
          itemId: action.itemId,
          quantity: action.quantity,
          customerId,
        });
        break;
      case "update":
        view = await updateCartItem(
          { itemType: action.itemType, itemId: action.itemId, quantity: action.quantity },
          customerId
        );
        break;
      case "remove":
        view = await removeCartItem(
          { itemType: action.itemType, itemId: action.itemId },
          customerId
        );
        break;
      case "clear":
        view = await clearCart(customerId);
        break;
    }

    return NextResponse.json({ cart: view });
  } catch (error) {
    if (error instanceof CartError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("cart POST error:", error);
    return NextResponse.json({ error: "Could not update your cart." }, { status: 500 });
  }
}
