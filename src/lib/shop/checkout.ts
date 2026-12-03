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
 */
import { prisma } from "@/lib/db";
import { getCartView, getOrCreateCart, CartError, type AddItemInput } from "./cart";
import { computeTotals, getDeliveryQuote, validateDiscount } from "./pricing";
import { getStoreSettings, normalizeWhatsAppNumber } from "./settings";
import { formatINR } from "./money";
import { notify } from "./notifications";
import type { CheckoutInput, LineItemType } from "./types";

export interface CreatedOrder {
  id: string;
  orderNumber: string;
  status: string;
  totalPaise: number;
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

/**
 * Build the wa.me hand-off link for a placed order. The message is assembled
 * from the authoritative order rows (never client input) and includes items,
 * totals, delivery address, contact details and the payment instructions, so
 * the store can fulfil the order straight from the WhatsApp thread.
 */
function buildOrderWhatsAppUrl(params: {
  whatsappNumber: string;
  orderNumber: string;
  items: Array<{ name: string; quantity: number; lineTotalPaise: number }>;
  subtotalPaise: number;
  discountPaise: number;
  discountCode?: string | null;
  deliveryFeePaise: number;
  totalPaise: number;
  paymentMethod?: string | null;
  address: CheckoutInput["address"];
  prescriptionRequired: boolean;
  upiId?: string;
  bankDetails?: string;
}): string | undefined {
  const number = normalizeWhatsAppNumber(params.whatsappNumber);
  if (!number) return undefined;

  const lines: string[] = [
    "Hello Suzzmed Team!",
    "",
    "I would like to place an order.",
    "",
    `Order Reference: ${params.orderNumber}`,
    "",
    "Customer Details:",
    `Name: ${params.address.fullName}`,
    `Phone: ${params.address.phone}`,
    `Email: ${params.address.email}`,
    "",
    "Delivery Address:",
    `${params.address.line1}${params.address.line2 ? `, ${params.address.line2}` : ""}`,
    `${params.address.city}, ${params.address.state}`,
    `PIN Code: ${params.address.pincode}`,
    ...(params.address.landmark ? [`Landmark: ${params.address.landmark}`] : []),
    "",
    "Order Items:",
    ...params.items.map(
      (item, idx) =>
        `${idx + 1}. ${item.name} \u00d7 ${item.quantity} \u2014 ${formatINR(item.lineTotalPaise)}`
    ),
    "",
    `Subtotal: ${formatINR(params.subtotalPaise)}`,
  ];

  if (params.discountPaise > 0) {
    lines.push(
      `Discount${params.discountCode ? ` (${params.discountCode})` : ""}: -${formatINR(params.discountPaise)}`
    );
  }

  lines.push(
    `Delivery: ${formatINR(params.deliveryFeePaise)}`,
    `Total: ${formatINR(params.totalPaise)}`,
  );

  if (params.paymentMethod) {
    lines.push(`Payment Method: ${params.paymentMethod.replace(/_/g, " ")}`);
  }

  if (params.upiId || params.bankDetails) {
    lines.push("", "Payment Details:");
    if (params.upiId) lines.push(`UPI ID: ${params.upiId}`);
    if (params.bankDetails) lines.push(params.bankDetails);
  }

  lines.push(
    "",
    params.prescriptionRequired
      ? "Note: Prescription has been uploaded \u2014 please review before dispatch."
      : "Please confirm product availability and the order.",
    "",
    "Thank you!"
  );

  return `https://wa.me/${number}?text=${encodeURIComponent(lines.join("\n"))}`;
}

export async function createOrderFromCart(
  input: CheckoutInput,
  customerId?: string | null
): Promise<CreatedOrder> {
  const settings = await getStoreSettings();
  if (!settings.enabled) throw new CartError("The storefront is currently unavailable.", 503);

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
      `Minimum order value is ₹${Math.round(minOrder / 100).toLocaleString("en-IN")}.`,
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
  const totals = await computeTotals({
    subtotalPaise,
    pincode: input.address.pincode,
    discountCode: input.discountCode,
  });
  if (input.discountCode && input.discountCode.trim() && !totals.discountCode) {
    const check = await validateDiscount(input.discountCode, subtotalPaise);
    throw new CartError(check.reason ?? "This discount code is not valid.", 422);
  }

  // --- Transaction ---------------------------------------------------------
  const orderNumber = await generateOrderNumber();

  const order = await prisma.$transaction(async (tx) => {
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

    return created;
  });

  // --- Post-commit: clear cart, log notification intent --------------------
  await prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
  await prisma.cart.update({ where: { id: cart.id }, data: { updatedAt: new Date() } });

  await notify({
    channel: "EMAIL",
    event: "ORDER_SUBMITTED",
    recipient: input.address.email,
    subject: `Order ${order.orderNumber} received`,
    body: `We have received your order ${order.orderNumber} for ₹${Math.round(order.totalPaise / 100).toLocaleString("en-IN")}.`,
    orderId: order.id,
  });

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

  const whatsappUrl = buildOrderWhatsAppUrl({
    whatsappNumber: settings.whatsappNumber,
    orderNumber: order.orderNumber,
    items: sellable.map((item) => ({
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
    address: input.address,
    prescriptionRequired: rxItems.length > 0,
    upiId,
    bankDetails,
  });

  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    totalPaise: order.totalPaise,
    paymentMethod: order.paymentMethod,
    prescriptionRequired: rxItems.length > 0,
    prescriptionLinked: prescriptionId !== null,
    // Manual payment instructions come from admin-configured store settings.
    paymentInstructions: {
      upiId,
      bankDetails,
      whatsappNumber: settings.supportPhone || undefined,
    },
    whatsappUrl,
  };
}

export type { AddItemInput, LineItemType };
