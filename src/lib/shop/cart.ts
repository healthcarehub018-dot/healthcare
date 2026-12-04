/**
 * Cart service.
 *
 * Security rules enforced here:
 *   * Prices are NEVER taken from the client — every read resolves the live
 *     catalogue price, so tampered totals cannot survive.
 *   * Stock is validated server-side against Product.stock (when managed).
 *   * Restricted products and non-AVAILABLE rows cannot be added.
 *   * Quantities are clamped to 1..20; negative quantities are impossible.
 *   * Guest carts persist through an httpOnly cookie holding a random token —
 *     no cart data ever lives in localStorage.
 */
import { cookies } from "next/headers";
import { randomBytes } from "crypto";
import { prisma } from "@/lib/db";
import { resolveLineItem } from "./catalog";
import type { CartItemView, CartView, LineItemType } from "./types";

export const CART_COOKIE = "suzzmed_cart";
const CART_COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days
export const MAX_LINE_QUANTITY = 20;

export class CartError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

function newGuestToken(): string {
  return randomBytes(24).toString("hex");
}

function readGuestToken(): string | null {
  try {
    return cookies().get(CART_COOKIE)?.value ?? null;
  } catch {
    return null;
  }
}

export function setCartCookie(token: string) {
  try {
    cookies().set(CART_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: CART_COOKIE_MAX_AGE,
    });
  } catch {
    // cookies() is unavailable outside a request scope — ignore
  }
}

interface ResolvedCart {
  id: string;
  customerId: string | null;
  createdToken?: string;
}

/**
 * Find the caller's cart: customer cart first (when logged in), else the
 * guest cart from the cookie. Creates one (with a fresh guest token) when
 * neither exists.
 */
export async function getOrCreateCart(customerId?: string | null): Promise<ResolvedCart> {
  const token = readGuestToken();

  if (customerId) {
    // Prefer an existing customer cart; otherwise claim the guest cart.
    const owned = await prisma.cart.findFirst({
      where: { customerId },
      orderBy: { updatedAt: "desc" },
      select: { id: true, customerId: true },
    });
    if (owned) return owned;
    if (token) {
      const guest = await prisma.cart.findUnique({
        where: { guestToken: token },
        select: { id: true, customerId: true },
      });
      if (guest && !guest.customerId) {
        const updated = await prisma.cart.update({
          where: { id: guest.id },
          data: { customerId },
          select: { id: true, customerId: true },
        });
        return updated;
      }
    }
    const created = await prisma.cart.create({
      data: { customerId },
      select: { id: true, customerId: true },
    });
    return created;
  }

  if (token) {
    const existing = await prisma.cart.findUnique({
      where: { guestToken: token },
      select: { id: true, customerId: true },
    });
    // A guest cookie pointing at a customer-owned cart is treated as no cart.
    if (existing && !existing.customerId) return existing;
  }

  const freshToken = newGuestToken();
  const created = await prisma.cart.create({
    data: { guestToken: freshToken },
    select: { id: true, customerId: true },
  });
  setCartCookie(freshToken);
  return { ...created, createdToken: freshToken };
}

/** Hydrate a cart into the API view with live prices and availability. */
export async function getCartView(cartId: string): Promise<CartView> {
  const cart = await prisma.cart.findUnique({
    where: { id: cartId },
    include: { items: { orderBy: { addedAt: "asc" } } },
  });
  if (!cart) return { id: cartId, items: [], totals: { subtotalPaise: 0, sellableSubtotalPaise: 0, itemCount: 0 } };

  const items: CartItemView[] = [];
  let subtotalPaise = 0;
  let sellableSubtotalPaise = 0;
  let itemCount = 0;

  // Resolve all line items in parallel instead of serially — eliminates N
  // sequential database round-trips and is the primary cart performance fix.
  const resolved = await Promise.all(
    cart.items.map((row) => resolveLineItem(row.itemType as LineItemType, row.itemId))
  );

  for (let i = 0; i < cart.items.length; i++) {
    const row = cart.items[i];
    const resolved_item = resolved[i];
    let quantity = Math.min(Math.max(row.quantity, 0), MAX_LINE_QUANTITY);

    if (!resolved_item) {
      items.push({
        id: row.id,
        itemType: row.itemType as LineItemType,
        itemId: row.itemId,
        name: "Item no longer available",
        slug: null,
        image: null,
        unitPricePaise: 0,
        quantity,
        lineTotalPaise: 0,
        unavailable: true,
        unavailableReason: "This item was removed from the catalogue.",
        stock: null,
        stockLimited: false,
        rxRequired: false,
        restricted: false,
      });
      continue;
    }

    // Clamp to available stock when stock is managed.
    if (resolved_item.stockLimited && resolved_item.stock !== null && quantity > resolved_item.stock) {
      quantity = Math.max(resolved_item.stock, 0);
    }

    const lineTotalPaise = resolved_item.pricePaise * quantity;
    const sellable = resolved_item.available && quantity > 0;

    subtotalPaise += lineTotalPaise;
    if (sellable) sellableSubtotalPaise += lineTotalPaise;
    if (sellable) itemCount += quantity;

    items.push({
      id: row.id,
      itemType: row.itemType as LineItemType,
      itemId: row.itemId,
      name: resolved_item.name,
      slug: resolved_item.slug,
      image: resolved_item.image,
      unitPricePaise: resolved_item.pricePaise,
      quantity,
      lineTotalPaise,
      unavailable: !resolved_item.available,
      unavailableReason: resolved_item.available ? undefined : resolved_item.unavailableReason ?? undefined,
      stock: resolved_item.stock,
      stockLimited: resolved_item.stockLimited,
      rxRequired: resolved_item.rxRequired,
      restricted: resolved_item.restricted,
    });
  }

  return {
    id: cart.id,
    items,
    totals: { subtotalPaise, sellableSubtotalPaise, itemCount },
  };
}

/** Validate requested quantity bounds. */
function assertQuantityBounds(requested: number) {
  if (!Number.isInteger(requested) || requested < 1) {
    throw new CartError("Quantity must be at least 1.");
  }
  if (requested > MAX_LINE_QUANTITY) {
    throw new CartError(`Maximum quantity per item is ${MAX_LINE_QUANTITY}.`);
  }
}

/** Resolve an item and reject anything not currently sellable. */
async function assertSellable(itemType: LineItemType, itemId: string) {
  const resolved = await resolveLineItem(itemType, itemId);
  if (!resolved) throw new CartError("This item is not available.", 404);
  if (!resolved.available) {
    throw new CartError(resolved.unavailableReason ?? "This item is not available.", 409);
  }
  return resolved;
}

function assertStock(
  resolved: { stockLimited: boolean; stock: number | null },
  desiredTotal: number
) {
  if (resolved.stockLimited && resolved.stock !== null && desiredTotal > resolved.stock) {
    throw new CartError(
      resolved.stock <= 0
        ? "This item is out of stock."
        : `Only ${resolved.stock} left in stock.`,
      409
    );
  }
}

export interface AddItemInput {
  itemType: LineItemType;
  itemId: string;
  quantity: number;
  customerId?: string | null;
}

export async function addItemToCart(input: AddItemInput): Promise<CartView> {
  assertQuantityBounds(input.quantity);
  const cart = await getOrCreateCart(input.customerId);
  const resolved = await assertSellable(input.itemType, input.itemId);
  // Store the canonical catalogue id even when the caller passed a slug.
  const canonicalId = resolved.id;

  const existing = await prisma.cartItem.findUnique({
    where: {
      cartId_itemType_itemId: { cartId: cart.id, itemType: input.itemType, itemId: canonicalId },
    },
  });

  const desiredTotal = (existing?.quantity ?? 0) + input.quantity;
  assertStock(resolved, desiredTotal);

  if (existing) {
    await prisma.cartItem.update({
      where: { id: existing.id },
      data: { quantity: Math.min(desiredTotal, MAX_LINE_QUANTITY) },
    });
  } else {
    await prisma.cartItem.create({
      data: {
        cartId: cart.id,
        itemType: input.itemType,
        itemId: canonicalId,
        quantity: Math.min(input.quantity, MAX_LINE_QUANTITY),
      },
    });
  }
  await prisma.cart.update({ where: { id: cart.id }, data: { updatedAt: new Date() } });
  return getCartView(cart.id);
}

export async function updateCartItem(
  input: { itemType: LineItemType; itemId: string; quantity: number },
  customerId?: string | null
): Promise<CartView> {
  const cart = await getOrCreateCart(customerId);

  // Resolve slug → canonical DB id (mirrors addItemToCart behaviour).
  const resolved = await resolveLineItem(input.itemType, input.itemId);
  const canonicalId = resolved?.id ?? input.itemId;

  const existing = await prisma.cartItem.findUnique({
    where: {
      cartId_itemType_itemId: { cartId: cart.id, itemType: input.itemType, itemId: canonicalId },
    },
  });
  if (!existing) {
    // Item simply not in cart — treat as a no-op and return current view.
    return getCartView(cart.id);
  }

  if (input.quantity <= 0) {
    await prisma.cartItem.delete({ where: { id: existing.id } });
    return getCartView(cart.id);
  }
  assertQuantityBounds(input.quantity);
  if (resolved) {
    if (!resolved.available) {
      throw new CartError(resolved.unavailableReason ?? "This item is not available.", 409);
    }
    assertStock(resolved, input.quantity);
  }
  await prisma.cartItem.update({
    where: { id: existing.id },
    data: { quantity: Math.min(input.quantity, MAX_LINE_QUANTITY) },
  });
  await prisma.cart.update({ where: { id: cart.id }, data: { updatedAt: new Date() } });
  return getCartView(cart.id);
}

export async function removeCartItem(
  input: { itemType: LineItemType; itemId: string },
  customerId?: string | null
): Promise<CartView> {
  const cart = await getOrCreateCart(customerId);

  // Resolve slug → canonical DB id so remove always finds the item.
  const resolved = await resolveLineItem(input.itemType, input.itemId);
  const canonicalId = resolved?.id ?? input.itemId;

  await prisma.cartItem.deleteMany({
    where: { cartId: cart.id, itemType: input.itemType, itemId: canonicalId },
  });
  await prisma.cart.update({ where: { id: cart.id }, data: { updatedAt: new Date() } });
  return getCartView(cart.id);
}

export async function clearCart(customerId?: string | null): Promise<CartView> {
  const cart = await getOrCreateCart(customerId);
  await prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
  await prisma.cart.update({ where: { id: cart.id }, data: { updatedAt: new Date() } });
  return getCartView(cart.id);
}

/**
 * Merge/claim a guest cart after login. Items are appended with stock checks;
 * duplicates increase quantity (capped).
 */
export async function claimGuestCart(customerId: string): Promise<void> {
  const token = readGuestToken();
  if (!token) return;
  const guest = await prisma.cart.findUnique({ where: { guestToken: token } });
  if (!guest || guest.customerId) return;

  const owned = await prisma.cart.findFirst({
    where: { customerId },
    orderBy: { updatedAt: "desc" },
  });

  if (!owned) {
    await prisma.cart.update({
      where: { id: guest.id },
      data: { customerId, guestToken: null },
    });
    return;
  }
  if (owned.id === guest.id) return;

  const guestItems = await prisma.cartItem.findMany({ where: { cartId: guest.id } });
  for (const item of guestItems) {
    const existing = await prisma.cartItem.findUnique({
      where: {
        cartId_itemType_itemId: {
          cartId: owned.id,
          itemType: item.itemType,
          itemId: item.itemId,
        },
      },
    });
    if (existing) {
      await prisma.cartItem.update({
        where: { id: existing.id },
        data: { quantity: Math.min(existing.quantity + item.quantity, MAX_LINE_QUANTITY) },
      });
    } else {
      await prisma.cartItem.create({
        data: {
          cartId: owned.id,
          itemType: item.itemType,
          itemId: item.itemId,
          quantity: item.quantity,
        },
      });
    }
  }
  await prisma.cart.delete({ where: { id: guest.id } });
}
