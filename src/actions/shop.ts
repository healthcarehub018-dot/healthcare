"use server";

/**
 * Shop admin server actions.
 *
 * Every mutation: admin session check → validate → write → AuditLog →
 * revalidate. Order/payment/prescription state changes go through the
 * service layer (transitionOrder / verifyPayment / reviewPrescription) so
 * the status machine and notification intents stay consistent.
 */
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { logError } from "@/lib/log-error";
import { getCurrentContentAdmin } from "@/lib/auth";
import { revalidatePublicContent } from "@/lib/revalidate";
import {
  transitionOrder,
  OrderError,
  canTransition,
} from "@/lib/shop/orders";
import { verifyPayment, rejectPayment } from "@/lib/shop/payments";
import { reviewPrescription, PrescriptionError } from "@/lib/shop/prescriptions";

export interface ActionResult {
  success: boolean;
  error?: string;
}

function requireAdmin() {
  // Shop mutations require a content-capable role (SUPPORT is read-only).
  return getCurrentContentAdmin();
}

function messageFor(error: unknown, fallback: string): string {
  if (
    error instanceof OrderError ||
    error instanceof PrescriptionError ||
    (error as { name?: string })?.name === "PaymentError"
  ) {
    return (error as Error).message;
  }
  return fallback;
}

/* ------------------------------------------------------------------ Orders */

/** Save the internal note without changing status. */
export async function adminSaveOrderNote(
  orderId: string,
  formData: FormData
): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return { success: false, error: "Unauthorized." };
  const notes = String(formData.get("internalNotes") ?? "").trim();
  try {
    await prisma.order.update({
      where: { id: orderId },
      data: { internalNotes: notes || null },
    });
    await logChange(
      admin,
      "Order",
      orderId,
      "NOTE_UPDATED",
      `Updated internal note for order ${orderId}`
    );
  } catch (error) {
    logError("shop.adminSaveOrderNote", error);
    return { success: false, error: "Could not save the note." };
  }
  revalidatePath(`/admin/shop/orders/${orderId}`);
  return { success: true };
}

export async function adminTransitionOrder(
  orderId: string,
  to: string,
  formData?: FormData
): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return { success: false, error: "Unauthorized." };

  try {
    const internalNotes = formData?.get("internalNotes");
    const cancelReason = formData?.get("cancelReason");
    await transitionOrder(orderId, to, {
      internalNotes:
        typeof internalNotes === "string" && internalNotes.trim()
          ? internalNotes.trim()
          : undefined,
      cancelReason:
        typeof cancelReason === "string" && cancelReason.trim()
          ? cancelReason.trim()
          : undefined,
      actorId: admin.id,
      actorName: admin.name,
    });
  } catch (error) {
    logError("shop.adminTransitionOrder", error);
    return { success: false, error: messageFor(error, "Could not update the order.") };
  }

  revalidatePath("/admin/shop/orders");
  revalidatePath(`/admin/shop/orders/${orderId}`);
  // Cancellations/refunds restock products — refresh catalog pages.
  revalidatePublicContent();
  return { success: true };
}

/** Allowed next statuses for the order detail page buttons. */
export async function getOrderAllowedTransitions(orderId: string): Promise<string[]> {
  const admin = await requireAdmin();
  if (!admin) return [];
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { status: true },
  });
  if (!order) return [];
  const all = [
    "payment_verification",
    "prescription_pending",
    "confirmed",
    "preparing",
    "packed",
    "shipped",
    "out_for_delivery",
    "delivered",
    "cancelled",
    "refund_pending",
    "refunded",
  ];
  return all.filter((target) => canTransition(order.status, target));
}

/* ---------------------------------------------------------------- Payments */

export async function adminVerifyPayment(orderId: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return { success: false, error: "Unauthorized." };
  try {
    await verifyPayment(orderId, { id: admin.id, name: admin.name });
  } catch (error) {
    logError("shop.adminVerifyPayment", error);
    return { success: false, error: messageFor(error, "Could not verify the payment.") };
  }
  revalidatePath("/admin/shop/payments");
  revalidatePath("/admin/shop/orders");
  revalidatePath(`/admin/shop/orders/${orderId}`);
  return { success: true };
}

export async function adminRejectPayment(
  orderId: string,
  formData: FormData
): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return { success: false, error: "Unauthorized." };
  const reason = String(formData.get("reason") ?? "").trim();
  if (reason.length < 3) {
    return { success: false, error: "Provide a reason for rejecting the payment." };
  }
  try {
    await rejectPayment(orderId, reason, { id: admin.id, name: admin.name });
  } catch (error) {
    logError("shop.adminRejectPayment", error);
    return { success: false, error: messageFor(error, "Could not reject the payment.") };
  }
  revalidatePath("/admin/shop/payments");
  revalidatePath("/admin/shop/orders");
  revalidatePath(`/admin/shop/orders/${orderId}`);
  return { success: true };
}

/* ----------------------------------------------------------- Prescriptions */

export async function adminReviewPrescription(
  prescriptionId: string,
  decision: "APPROVED" | "REJECTED" | "REUPLOAD_REQUESTED",
  formData?: FormData
): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return { success: false, error: "Unauthorized." };

  const notes = formData?.get("reviewNotes");
  try {
    await reviewPrescription({
      prescriptionId,
      decision,
      reviewNotes:
        typeof notes === "string" && notes.trim() ? notes.trim() : undefined,
      actor: { id: admin.id, name: admin.name },
    });
  } catch (error) {
    logError("shop.adminReviewPrescription", error);
    return { success: false, error: messageFor(error, "Could not review the prescription.") };
  }

  revalidatePath("/admin/shop/prescriptions");
  revalidatePath("/admin/shop/orders");
  return { success: true };
}

/* -------------------------------------------------- Meals & product fields */

async function logChange(
  admin: { id: string; name: string },
  entityType: string,
  entityId: string,
  action: string,
  summary: string
) {
  await prisma.auditLog.create({
    data: {
      adminUserId: admin.id,
      adminName: admin.name,
      entityType,
      entityId,
      action,
      summary,
    },
  });
}

export async function toggleMealActive(mealId: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return { success: false, error: "Unauthorized." };
  try {
    const current = await prisma.meal.findUnique({
      where: { id: mealId },
      select: { id: true, name: true, active: true },
    });
    if (!current) return { success: false, error: "Meal not found." };
    const meal = await prisma.meal.update({
      where: { id: mealId },
      data: { active: !current.active },
      select: { id: true, name: true, active: true },
    });
    await logChange(
      admin,
      "Meal",
      meal.id,
      meal.active ? "MEAL_ENABLED" : "MEAL_DISABLED",
      `${meal.active ? "Enabled" : "Disabled"} meal ${meal.name}`
    );
  } catch (error) {
    logError("shop.toggleMealActive", error);
    return { success: false, error: "Could not update the meal." };
  }
  revalidatePath("/admin/shop/meals");
  revalidatePath("/shop/meals");
  revalidatePublicContent();
  return { success: true };
}

export async function setMealAvailability(
  mealId: string,
  availability: string
): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return { success: false, error: "Unauthorized." };
  if (!["AVAILABLE", "SOLD_OUT", "PAUSED", "DRAFT"].includes(availability)) {
    return { success: false, error: "Invalid availability value." };
  }
  try {
    const meal = await prisma.meal.update({
      where: { id: mealId },
      data: { availability },
      select: { id: true, name: true },
    });
    await logChange(
      admin,
      "Meal",
      meal.id,
      "MEAL_AVAILABILITY",
      `Set ${meal.name} availability to ${availability}`
    );
  } catch (error) {
    logError("shop.setMealAvailability", error);
    return { success: false, error: "Could not update the meal." };
  }
  revalidatePath("/admin/shop/meals");
  revalidatePath("/shop/meals");
  revalidatePublicContent();
  return { success: true };
}

export async function toggleProductActive(productId: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return { success: false, error: "Unauthorized." };
  try {
    const current = await prisma.product.findUnique({
      where: { id: productId },
      select: { id: true, name: true, active: true },
    });
    if (!current) return { success: false, error: "Product not found." };
    const product = await prisma.product.update({
      where: { id: productId },
      data: { active: !current.active },
      select: { id: true, name: true, active: true },
    });
    await logChange(
      admin,
      "Product",
      product.id,
      product.active ? "PRODUCT_ENABLED" : "PRODUCT_DISABLED",
      `${product.active ? "Enabled" : "Disabled"} product ${product.name}`
    );
  } catch (error) {
    logError("shop.toggleProductActive", error);
    return { success: false, error: "Could not update the product." };
  }
  revalidatePath("/admin/shop/products");
  revalidatePath("/shop/medicines");
  revalidatePublicContent();
  return { success: true };
}

export async function updateProductStock(
  productId: string,
  formData: FormData
): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return { success: false, error: "Unauthorized." };
  const raw = String(formData.get("stock") ?? "");
  const stock = Number.parseInt(raw, 10);
  if (!Number.isFinite(stock) || stock < 0 || stock > 1_000_000) {
    return { success: false, error: "Stock must be a whole number between 0 and 1,000,000." };
  }
  try {
    const product = await prisma.product.update({
      where: { id: productId },
      data: { stock },
      select: { id: true, name: true },
    });
    await logChange(
      admin,
      "Product",
      product.id,
      "PRODUCT_STOCK",
      `Set stock for ${product.name} to ${stock}`
    );
  } catch (error) {
    logError("shop.updateProductStock", error);
    return { success: false, error: "Could not update stock." };
  }
  revalidatePath("/admin/shop/products");
  revalidatePath("/shop/medicines");
  revalidatePublicContent();
  return { success: true };
}

/* ------------------------------------------------- Delivery zones & discounts */

export async function saveDeliveryZone(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return { success: false, error: "Unauthorized." };

  const pincode = String(formData.get("pincode") ?? "").trim();
  const area = String(formData.get("area") ?? "").trim();
  const deliveryFeePaise = Number.parseInt(String(formData.get("deliveryFeePaise") ?? ""), 10);
  const minOrderPaise = Number.parseInt(String(formData.get("minOrderPaise") ?? "0"), 10);
  const etaDays = Number.parseInt(String(formData.get("etaDays") ?? "3"), 10);

  if (!/^[1-9][0-9]{5}$/.test(pincode)) {
    return { success: false, error: "Enter a valid 6-digit PIN code." };
  }
  if (!Number.isFinite(deliveryFeePaise) || deliveryFeePaise < 0) {
    return { success: false, error: "Delivery fee must be 0 or more (in paise)." };
  }

  try {
    const existing = await prisma.deliveryZone.findUnique({ where: { pincode } });
    const data = {
      area: area || null,
      deliveryFeePaise,
      minOrderPaise: Number.isFinite(minOrderPaise) ? minOrderPaise : 0,
      etaDays: Number.isFinite(etaDays) ? etaDays : 3,
      active: formData.get("active") === "true",
      mealsEnabled: formData.get("mealsEnabled") === "true",
      medicinesEnabled: formData.get("medicinesEnabled") === "true",
    };
    if (existing) {
      await prisma.deliveryZone.update({ where: { pincode }, data });
    } else {
      await prisma.deliveryZone.create({ data: { pincode, ...data } });
    }
    await logChange(
      admin,
      "DeliveryZone",
      pincode,
      existing ? "ZONE_UPDATED" : "ZONE_CREATED",
      `${existing ? "Updated" : "Created"} delivery zone ${pincode}`
    );
  } catch (error) {
    logError("shop.saveDeliveryZone", error);
    return { success: false, error: "Could not save the delivery zone." };
  }
  revalidatePath("/admin/shop/delivery");
  return { success: true };
}

export async function toggleDeliveryZone(pincode: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return { success: false, error: "Unauthorized." };
  try {
    const current = await prisma.deliveryZone.findUnique({
      where: { pincode },
      select: { pincode: true, active: true },
    });
    if (!current) return { success: false, error: "Delivery zone not found." };
    const zone = await prisma.deliveryZone.update({
      where: { pincode },
      data: { active: !current.active },
      select: { pincode: true, active: true },
    });
    await logChange(
      admin,
      "DeliveryZone",
      zone.pincode,
      "ZONE_TOGGLED",
      `${zone.active ? "Activated" : "Deactivated"} zone ${zone.pincode}`
    );
  } catch (error) {
    logError("shop.toggleDeliveryZone", error);
    return { success: false, error: "Could not update the zone." };
  }
  revalidatePath("/admin/shop/delivery");
  return { success: true };
}

export async function saveDiscount(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return { success: false, error: "Unauthorized." };

  const code = String(formData.get("code") ?? "").trim().toUpperCase();
  const type = String(formData.get("type") ?? "PERCENT");
  const value = Number.parseInt(String(formData.get("value") ?? ""), 10);
  const minOrderPaise = Number.parseInt(
    String(formData.get("minOrderPaise") ?? "0"),
    10
  );
  const maxUsesRaw = String(formData.get("maxUses") ?? "").trim();
  const maxUses = maxUsesRaw ? Number.parseInt(maxUsesRaw, 10) : null;

  if (!/^[A-Z0-9_-]{3,32}$/.test(code)) {
    return { success: false, error: "Code must be 3–32 characters (A–Z, 0–9, - or _)." };
  }
  if (!["PERCENT", "FLAT"].includes(type)) {
    return { success: false, error: "Invalid discount type." };
  }
  if (!Number.isFinite(value) || value <= 0) {
    return { success: false, error: "Value must be greater than 0." };
  }
  if (type === "PERCENT" && value > 100) {
    return { success: false, error: "Percentage cannot exceed 100." };
  }

  try {
    const existing = await prisma.discount.findUnique({ where: { code } });
    const data = {
      type,
      value,
      minOrderPaise: Number.isFinite(minOrderPaise) ? minOrderPaise : 0,
      maxUses,
      active: formData.get("active") === "true",
      startsAt: formData.get("startsAt")
        ? new Date(String(formData.get("startsAt")))
        : undefined,
      endsAt: formData.get("endsAt") ? new Date(String(formData.get("endsAt"))) : undefined,
    };
    if (existing) {
      await prisma.discount.update({ where: { code }, data });
    } else {
      await prisma.discount.create({ data: { code, ...data } });
    }
    await logChange(
      admin,
      "Discount",
      code,
      existing ? "DISCOUNT_UPDATED" : "DISCOUNT_CREATED",
      `${existing ? "Updated" : "Created"} discount ${code}`
    );
  } catch (error) {
    if ((error as { code?: string })?.code === "P2002") {
      return { success: false, error: "A discount with this code already exists." };
    }
    logError("shop.saveDiscount", error);
    return { success: false, error: "Could not save the discount." };
  }
  revalidatePath("/admin/shop/delivery");
  return { success: true };
}

export async function toggleDiscount(code: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return { success: false, error: "Unauthorized." };
  try {
    const current = await prisma.discount.findUnique({
      where: { code },
      select: { code: true, active: true },
    });
    if (!current) return { success: false, error: "Discount not found." };
    const discount = await prisma.discount.update({
      where: { code },
      data: { active: !current.active },
      select: { code: true, active: true },
    });
    await logChange(
      admin,
      "Discount",
      discount.code,
      "DISCOUNT_TOGGLED",
      `${discount.active ? "Activated" : "Deactivated"} discount ${discount.code}`
    );
  } catch (error) {
    logError("shop.toggleDiscount", error);
    return { success: false, error: "Could not update the discount." };
  }
  revalidatePath("/admin/shop/delivery");
  return { success: true };
}

/* ------------------------------------------------------------ Store settings */

export async function saveStoreSettings(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return { success: false, error: "Unauthorized." };

  const minOrderPaise = Number.parseInt(
    String(formData.get("minOrderPaise") ?? "0"),
    10
  );

  const values: Record<string, string> = {
    store_enabled: formData.get("enabled") === "true" ? "true" : "false",
    store_rx_enabled: formData.get("rxEnabled") === "true" ? "true" : "false",
    store_delivery_days: String(formData.get("deliveryDays") ?? "").slice(0, 60),
    store_cutoff_time: String(formData.get("cutoffTime") ?? "").slice(0, 10),
    store_min_order_paise: Number.isFinite(minOrderPaise)
      ? String(Math.max(0, minOrderPaise))
      : "0",
    store_payment_upi_id: String(formData.get("paymentUpiId") ?? "").slice(0, 80),
    store_payment_bank_name: String(formData.get("paymentBankName") ?? "").slice(0, 80),
    store_payment_account: String(formData.get("paymentAccount") ?? "").slice(0, 40),
    store_payment_ifsc: String(formData.get("paymentIfsc") ?? "").slice(0, 20),
    store_support_phone: String(formData.get("supportPhone") ?? "").slice(0, 20),
    store_whatsapp_number: String(formData.get("whatsappNumber") ?? "").slice(0, 20),
  };

  try {
    for (const [key, value] of Object.entries(values)) {
      await prisma.siteSetting.upsert({
        where: { key },
        update: { value },
        create: { key, value },
      });
    }
    await logChange(
      admin,
      "ShopSettings",
      "store",
      "UPDATE_SETTINGS",
      "Updated storefront settings"
    );
  } catch (error) {
    logError("shop.saveStoreSettings", error);
    return { success: false, error: "Could not save the settings." };
  }

  revalidatePath("/admin/shop/settings");
  revalidatePath("/", "layout");
  return { success: true };
}

/* ------------------------------------------------------------- Support inbox */

export async function setSupportRequestStatus(
  requestId: string,
  status: string
): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return { success: false, error: "Unauthorized." };
  if (!["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"].includes(status)) {
    return { success: false, error: "Invalid status." };
  }
  try {
    await prisma.supportRequest.update({
      where: { id: requestId },
      data: { status },
    });
    await logChange(
      admin,
      "SupportRequest",
      requestId,
      "STATUS_CHANGE",
      `Support request marked ${status}`
    );
  } catch (error) {
    logError("shop.setSupportRequestStatus", error);
    return { success: false, error: "Could not update the request." };
  }
  revalidatePath("/admin/shop/orders");
  return { success: true };
}
