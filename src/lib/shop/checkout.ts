/**
 * Checkout — converts a validated cart into an Order.
 *
 * Server-side guarantees:
 *   * Every price comes from the live catalogue (never from the client).
 *   * Stock is re-checked and decremented inside one transaction with a
 *     conditional update, so concurrent checkouts cannot oversell.
 *   * Prescription-required carts cannot be placed without a prescription
 *     record; restricted products are rejected outright.
 *   * Serviceability, minimum order and discount rules come from the
 *     database (DeliveryZone / Discount / store settings).
 *   * The cart is only cleared after the order transaction commits.
 *   * An optional client idempotency key makes repeated submissions resolve
 *     to the SAME order (never a duplicate).
 */
import { prisma } from "@/lib/db";
import { Prisma } from "@prisma/client";
import { getCartView, getOrCreateCart, CartError, type AddItemInput } from "./cart";
import { computeTotals, getDeliveryQuote, validateDiscount, type DiscountResult } from "./pricing";
import { getStoreSettings, type StoreSettings } from "./settings";
import { formatINR } from "./money";
import { buildWhatsAppOrderMessage, buildWhatsAppUrl } from "./whatsapp";
import { formatIndianMobileDisplay } from "./validation";
import { notify } from "./notifications";
import type { CheckoutInput, LineItemType } from "./types";

export interface CreatedOrder {
  id: string;
  orderNumber: string;
  status: string;
  totalPaise: number;
  subtotalPaise: number;
  deliveryFeePaise: number;
  discountPaise: number;
  items: Array<{
    name: string;
    quantity: number;
    unitPricePaise: number;
    lineTotalPaise: number;
  }>;
  paymentMethod?: string | null;
  prescriptionRequired: boolean;
  prescriptionLinked: boolean;
  paymentInstructions?: {
    upiId?: string;
    bankDetails?: string;
    whatsappNumber?: string;
  };
  /**
   * Pre-filled wa.me link carrying the whole order, so the browser can hand
   * the customer straight to WhatsApp with nothing left to type. Undefined
   * when no WhatsApp number is configured.
   */
  whatsappUrl?: string;
}

const ORDER_INCLUDE = {
  items: true,
  prescriptions: { orderBy: { createdAt: "desc" as const }, take: 1 },
} satisfies Prisma.OrderInclude;

type OrderWithRelations = Prisma.OrderGetPayload<{ include: typeof ORDER_INCLUDE }>;

async function generateOrderNumber(): Promise<string> {
  const year = new Date().getFullYear();
  for (let attempt = 0; attempt < 5; attempt++) {
    const suffix = Math.random().toString(36).slice(2, 8).toUpperCase();
    const candidate = `SZ-${year}-${suffix}`;
    const existing = await prisma.order.findUnique({ where: { orderNumber: candidate } });
    if (!existing) return candidate;
  }
  throw new CartError("Could not allocate an order number. Please retry.", 500);
}

/** True when a unique-constraint collision was on Order.idempotencyKey.
 *  Exported for tests — this is the branch that makes a retried checkout
 *  replay the original order instead of creating a second one. */
export function isIdempotencyCollision(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002" &&
    Array.isArray((error.meta as Record<string, unknown> | undefined)?.target) &&
    ((error.meta as { target?: unknown }).target as string[]).includes("idempotencyKey")
  );
}

/**
 * Shape an already-persisted order into the checkout response: payment
 * instructions (admin settings), the wa.me hand-off link and Rx flags —
 * used both for a freshly created order and for an idempotent replay.
 * Exported for tests: the response must pass stored money through untouched. */
export function shapeCreatedOrder(
  order: OrderWithRelations,
  settings: StoreSettings
): CreatedOrder {
  const upiId = settings.paymentUpiId || undefined;
  const bankDetails = settings.paymentBankName
    ? [
        settings.paymentBankName,
        settings.paymentAccount ? `A/C: ${settings.paymentAccount}` : null,
        settings.paymentIfsc ? `IFSC: ${settings.paymentIfsc}` : null,
      ]
        .filter(Boolean)
        .join("\n")
    : undefined;
  const prescriptionRequired = order.items.some((item) => item.rxRequired);

  const whatsappUrl = buildWhatsAppUrl(
    settings.whatsappNumber,
    buildWhatsAppOrderMessage({
      whatsappNumber: settings.whatsappNumber,
      orderNumber: order.orderNumber,
      items: order.items.map((item) => ({
        name: item.name,
        quantity: item.quantity,
        lineTotalPaise: item.lineTotalPaise,
      })),
      subtotalPaise: order.subtotalPaise,
      discountPaise: order.discountPaise,
      discountCode: order.discountCode,
      deliveryFeePaise: order.deliveryFeePaise,
      totalPaise: order.totalPaise,
      paymentMethod: order.paymentMethod,
      address: {
        fullName: order.contactName,
        phone: order.contactPhone,
        email: order.contactEmail,
        line1: order.addressLine1,
        line2: order.addressLine2,
        city: order.city,
        state: order.state,
        pincode: order.pincode,
        landmark: order.landmark,
      },
      prescriptionRequired,
      upiId,
      bankDetails,
    })
  );

  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    totalPaise: order.totalPaise,
    subtotalPaise: order.subtotalPaise,
    deliveryFeePaise: order.deliveryFeePaise,
    discountPaise: order.discountPaise,
    items: order.items.map((item) => ({
      name: item.name,
      quantity: item.quantity,
      unitPricePaise: item.unitPricePaise,
      lineTotalPaise: item.lineTotalPaise,
    })),
    paymentMethod: order.paymentMethod,
    prescriptionRequired,
    prescriptionLinked: (order.prescriptions?.length ?? 0) > 0,
    // Manual payment instructions come from admin-configured store settings.
    paymentInstructions: {
      upiId,
      bankDetails,
      whatsappNumber: formatIndianMobileDisplay(
        settings.supportPhone || settings.whatsappNumber
      ),
    },
    whatsappUrl,
  };
}

export async function createOrderFromCart(
  input: CheckoutInput,
  customerId?: string | null
): Promise<CreatedOrder> {
  const settings = await getStoreSettings();
  if (!settings.enabled) throw new CartError("The storefront is currently unavailable.", 503);

  // --- Idempotent replay ---------------------------------------------------
  // A retried/duplicated submission with the same key resolves to the order
  // that key already created (no second order, no stock double-decrement).
  if (input.idempotencyKey) {
    const existing = await prisma.order.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
      include: ORDER_INCLUDE,
    });
    if (existing) {
      if (existing.customerId === (customerId ?? null)) {
        return shapeCreatedOrder(existing, settings);
      }
      // Someone else's key: reject without leaking the other order.
      throw new CartError("This checkout session has already placed an order.", 409);
    }
  }

  const cart = await getOrCreateCart(customerId);
  const view = await getCartView(cart.id);

  const sellable = view.items.filter((item) => !item.unavailable && item.quantity > 0);
  if (sellable.length === 0) {
    throw new CartError("Your cart is empty.");
  }

  // --- Serviceability ------------------------------------------------------
  const quote = await getDeliveryQuote(input.address.pincode);
  if (!quote) {
    throw new CartError(
      "We do not deliver to this PIN code yet. Please choose a different address.",
      422
    );
  }
  const hasMeals = sellable.some((item) => item.itemType === "MEAL");
  const hasProducts = sellable.some((item) => item.itemType === "PRODUCT");
  if (hasMeals && !quote.mealsEnabled) {
    throw new CartError("Meals are not deliverable to this PIN code.", 422);
  }
  if (hasProducts && !quote.medicinesEnabled) {
    throw new CartError("Products are not deliverable to this PIN code.", 422);
  }

  // --- Minimum order -------------------------------------------------------
  const subtotalPaise = sellable.reduce((sum, item) => sum + item.lineTotalPaise, 0);
  const minOrder = Math.max(quote.minOrderPaise, settings.minOrderPaise);
  if (subtotalPaise < minOrder) {
    throw new CartError(
      `Minimum order value is ${formatINR(minOrder)}.`,
      422
    );
  }

  // --- Prescription rules --------------------------------------------------
  const rxItems = sellable.filter((item) => item.rxRequired);
  const restrictedItems = sellable.filter((item) => item.restricted);
  if (restrictedItems.length > 0) {
    throw new CartError(
      `${restrictedItems[0].name} is a restricted product and cannot be ordered online.`,
      422
    );
  }

  let prescriptionId: string | null = null;
  if (rxItems.length > 0) {
    if (!input.prescriptionId) {
      throw new CartError(
        "This order contains prescription items. Please upload a prescription to continue.",
        422
      );
    }
    const prescription = await prisma.prescription.findUnique({
      where: { id: input.prescriptionId },
    });
    if (!prescription) throw new CartError("Prescription not found. Please upload it again.", 404);
    if (prescription.status === "REJECTED") {
      throw new CartError(
        "This prescription was rejected. Please upload a new one.",
        422
      );
    }
    // Ownership: customer prescriptions must match; unclaimed uploads (during
    // guest checkout) are addressed by their unguessable cuid.
    if (prescription.customerId && customerId && prescription.customerId !== customerId) {
      throw new CartError("This prescription belongs to another account.", 403);
    }
    if (prescription.orderId && prescription.orderId !== null) {
      throw new CartError("This prescription is already linked to another order.", 422);
    }
    prescriptionId = prescription.id;
  }

  // --- Totals (server-derived) --------------------------------------------
  // Validate the discount once; the same result feeds computeTotals and the
  // failure message (previously the discount row was read twice on the error
  // path and the delivery zone read twice overall).
  const discountResult: DiscountResult | null =
    input.discountCode && input.discountCode.trim()
      ? await validateDiscount(input.discountCode, subtotalPaise)
      : null;
  const totals = await computeTotals({
    subtotalPaise,
    pincode: input.address.pincode,
    discountCode: input.discountCode,
    delivery: quote,
    discount: discountResult ?? undefined,
  });
  if (discountResult && !discountResult.ok) {
    throw new CartError(discountResult.reason ?? "This discount code is not valid.", 422);
  }

  // --- Transaction ---------------------------------------------------------
  const orderNumber = await generateOrderNumber();

  let order: OrderWithRelations;
  try {
    order = await prisma.$transaction(async (tx) => {
      // Re-check stock with conditional updates (prevents overselling).
      for (const item of sellable) {
        if (item.itemType !== "PRODUCT" || !item.stockLimited || item.stock === null) continue;
        const updated = await tx.product.updateMany({
          where: { id: item.itemId, stock: { gte: item.quantity } },
          data: { stock: { decrement: item.quantity } },
        });
        if (updated.count === 0) {
          throw new CartError(
            `"${item.name}" no longer has enough stock. Please adjust your cart.`,
            409
          );
        }
      }

      // Discount redemption (only when actually applied). Atomic guarded
      // increment: safe against concurrent checkouts redeeming the last use.
      if (totals.discountCode) {
        const redeemed = await tx.$executeRaw`
          UPDATE "Discount"
          SET "usedCount" = "usedCount" + 1, "updatedAt" = NOW()
          WHERE "code" = ${totals.discountCode}
            AND "active" = true
            AND ("maxUses" IS NULL OR "usedCount" < "maxUses")`;
        if (redeemed === 0) {
          throw new CartError("This discount code has just been fully redeemed.", 409);
        }
      }

      const created = await tx.order.create({
        data: {
          orderNumber,
          customerId: customerId ?? null,
          contactName: input.address.fullName,
          contactEmail: input.address.email,
          contactPhone: input.address.phone,
          addressLine1: input.address.line1,
          addressLine2: input.address.line2 || null,
          city: input.address.city,
          state: input.address.state,
          pincode: input.address.pincode,
          landmark: input.address.landmark || null,
          subtotalPaise: totals.subtotalPaise,
          deliveryFeePaise: totals.deliveryFeePaise,
          discountPaise: totals.discountPaise,
          totalPaise: totals.totalPaise,
          discountCode: totals.discountCode,
          status: input.paymentMethod === "WHATSAPP" ? "pending_confirmation" : "payment_pending",
          paymentMethod: input.paymentMethod,
          paymentStatus: "PENDING",
          idempotencyKey: input.idempotencyKey || null,
          items: {
            create: sellable.map((item) => ({
              itemType: item.itemType,
              itemId: item.itemId,
              name: item.name,
              slug: item.slug,
              image: item.image,
              unitPricePaise: item.unitPricePaise,
              quantity: item.quantity,
              lineTotalPaise: item.lineTotalPaise,
              rxRequired: item.rxRequired,
            })),
          },
        },
      });

      if (prescriptionId) {
        await tx.prescription.update({
          where: { id: prescriptionId },
          data: { orderId: created.id },
        });
      }

      // Persist the address when the customer asked to.
      if (customerId && input.address.saveAddress) {
        const existingAddressCount = await tx.deliveryAddress.count({ where: { customerId } });
        await tx.deliveryAddress.create({
          data: {
            customerId,
            fullName: input.address.fullName,
            phone: input.address.phone,
            email: input.address.email,
            line1: input.address.line1,
            line2: input.address.line2 || null,
            city: input.address.city,
            state: input.address.state,
            pincode: input.address.pincode,
            landmark: input.address.landmark || null,
            isDefault: existingAddressCount === 0,
          },
        });
      }

      // Re-read with relations so the response (and replay path) share one shape.
      const full = await tx.order.findUnique({
        where: { id: created.id },
        include: ORDER_INCLUDE,
      });
      if (!full) throw new CartError("We could not place your order. Please try again.", 500);
      return full;
    });
  } catch (error) {
    // Concurrent duplicate submission: the other request won the unique
    // index — the whole transaction (including stock) rolled back, so hand
    // back the order that request created instead of failing.
    if (input.idempotencyKey && isIdempotencyCollision(error)) {
      const existing = await prisma.order.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
        include: ORDER_INCLUDE,
      });
      if (existing && existing.customerId === (customerId ?? null)) {
        return shapeCreatedOrder(existing, settings);
      }
    }
    throw error;
  }

  // --- Post-commit: clear cart, log notification intent --------------------
  await prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
  await prisma.cart.update({ where: { id: cart.id }, data: { updatedAt: new Date() } });

  await notify({
    channel: "EMAIL",
    event: "ORDER_SUBMITTED",
    recipient: input.address.email,
    subject: `Order ${order.orderNumber} received`,
    body: `We have received your order ${order.orderNumber} for ${formatINR(order.totalPaise)}.`,
    orderId: order.id,
  });

  return shapeCreatedOrder(order, settings);
}

export type { AddItemInput, LineItemType };
