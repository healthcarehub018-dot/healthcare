/**
 * Manual payment flow.
 *
 * Customer submits a UTR/reference (optionally with proof). An admin then
 * verifies against the actual bank credit before the order can advance.
 * A screenshot alone never marks a payment verified — verification always
 * goes through the admin action, which stamps who verified and when.
 *
 * Duplicate prevention: Payment.utr is UNIQUE in the database, so the same
 * reference cannot be attached to two orders.
 */
import { prisma } from "@/lib/db";
import { OrderError, orderHasRxItems } from "./orders";
import { notify, ShopEvents } from "./notifications";
import { getCurrentCustomer } from "./customers";
import {
  grantEntitlementsForVerifiedOrder,
  unlockPlansForOrder,
} from "@/lib/ai/engine";
import { ensureAIConfigs } from "@/lib/ai/catalog";

export const MAX_PROOF_BYTES = 2 * 1024 * 1024; // 2 MB
export const PROOF_MIME_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

export interface SubmitPaymentInput {
  orderId: string;
  utr: string;
  proof?: { filename: string; mimeType: string; dataBase64: string } | null;
  customerId?: string | null;
}

/**
 * Customer submits their payment reference.
 * Access rule: signed-in customers must own the order; guest orders are
 * addressed by the unguessable order cuid.
 */
export async function submitPaymentReference(
  input: SubmitPaymentInput
): Promise<{ ok: true }> {
  const order = await prisma.order.findUnique({
    where: { id: input.orderId },
    select: {
      id: true,
      orderNumber: true,
      customerId: true,
      status: true,
      paymentMethod: true,
      totalPaise: true,
      contactEmail: true,
    },
  });
  if (!order) throw new OrderError("Order not found.", 404);
  if (order.customerId && order.customerId !== input.customerId) {
    throw new OrderError("You do not have access to this order.", 403);
  }
  // WhatsApp orders (pending_confirmation) accept UTR submissions too — the
  // customer pays after the WhatsApp exchange and reports the reference here.
  if (
    !["payment_pending", "payment_verification", "pending_confirmation"].includes(
      order.status
    )
  ) {
    throw new OrderError(
      "This order is not accepting payment references right now.",
      409
    );
  }

  const utr = input.utr.trim().toUpperCase();

  // Duplicate UTR check with a clear message (DB unique constraint backstops).
  const existing = await prisma.payment.findUnique({ where: { utr } });
  if (existing && existing.orderId !== order.id) {
    throw new OrderError(
      "This reference number is already linked to another order.",
      409
    );
  }

  if (input.proof) {
    if (!PROOF_MIME_TYPES.includes(input.proof.mimeType)) {
      throw new OrderError("Proof must be a JPEG, PNG, WebP or PDF file.", 400);
    }
    if (input.proof.dataBase64.length * 0.75 > MAX_PROOF_BYTES) {
      throw new OrderError("Payment proof must be 2 MB or smaller.", 400);
    }
  }

  const now = new Date();
  await prisma.$transaction(async (tx) => {
    if (existing) {
      await tx.payment.update({
        where: { utr },
        data: {
          status: "SUBMITTED_FOR_VERIFICATION",
          submittedAt: now,
          proofFilename: input.proof?.filename ?? existing.proofFilename,
          proofMimeType: input.proof?.mimeType ?? existing.proofMimeType,
          proofData: input.proof?.dataBase64 ?? existing.proofData,
          rejectionReason: null,
        },
      });
    } else {
      await tx.payment.create({
        data: {
          orderId: order.id,
          method: order.paymentMethod ?? "UPI_ID",
          amountPaise: order.totalPaise,
          utr,
          proofFilename: input.proof?.filename ?? null,
          proofMimeType: input.proof?.mimeType ?? null,
          proofData: input.proof?.dataBase64 ?? null,
          status: "SUBMITTED_FOR_VERIFICATION",
          submittedAt: now,
        },
      });
    }
    await tx.order.update({
      where: { id: order.id },
      data: { status: "payment_verification", paymentStatus: "SUBMITTED" },
    });
  });

  await notify({
    channel: "EMAIL",
    event: ShopEvents.PAYMENT_REFERENCE_SUBMITTED,
    recipient: order.contactEmail,
    subject: `Payment reference received for ${order.orderNumber}`,
    body: `We received your payment reference for order ${order.orderNumber}. It will be verified shortly.`,
    orderId: order.id,
  });

  return { ok: true };
}

/** Admin: verify the payment against real bank credit. */
export async function verifyPayment(
  orderId: string,
  actor: { id?: string; name?: string }
): Promise<{ status: string }> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { payment: true },
  });
  if (!order) throw new OrderError("Order not found.", 404);
  if (!order.payment || order.payment.status !== "SUBMITTED_FOR_VERIFICATION") {
    throw new OrderError("There is no submitted payment reference for this order.", 409);
  }
  if (order.payment.amountPaise !== order.totalPaise) {
    throw new OrderError(
      `Submitted amount does not match the order total (₹${Math.round(order.totalPaise / 100).toLocaleString("en-IN")}).`,
      409
    );
  }

  const now = new Date();
  const hasRx = await orderHasRxItems(order.id);
  // Make sure every existing service/program has an AI config before the
  // transaction grants entitlements for matched items.
  try {
    await ensureAIConfigs();
  } catch {
    // Entitlement mapping failure must never block payment verification.
  }

  await prisma.$transaction(async (tx) => {
    await tx.payment.update({
      where: { id: order.payment!.id },
      data: {
        status: "VERIFIED",
        verifiedAt: now,
        verifiedByAdminId: actor.id ?? null,
        verifiedByName: actor.name ?? null,
        rejectionReason: null,
      },
    });
    await tx.order.update({
      where: { id: order.id },
      data: {
        paymentStatus: "VERIFIED",
        // Rx orders wait for the pharmacist; others move straight to confirmed.
        status: hasRx ? "prescription_pending" : "confirmed",
        ...(hasRx ? {} : { confirmedAt: now }),
      },
    });
    // Goal-first plans linked to this order unlock here, in the same
    // transaction as the payment confirmation — never from a client flag.
    await unlockPlansForOrder(tx, order.id);
    await tx.auditLog.create({
      data: {
        adminUserId: actor.id ?? null,
        adminName: actor.name ?? null,
        entityType: "Payment",
        entityId: order.payment!.id,
        action: "PAYMENT_VERIFIED",
        summary: `Payment verified for order ${order.orderNumber} (UTR ${order.payment!.utr})`,
      },
    });
  });

  // Create AI guidance entitlements for eligible services in this verified
  // paid order. Kept outside the payment transaction so AI mapping latency or
  // errors can never abort/roll back payment verification; idempotent via
  // the order/config unique key, and admins can reconcile from Admin → AI.
  try {
    await grantEntitlementsForVerifiedOrder(prisma, order.id);
  } catch {
    // Payment verification stands; entitlements can be granted from admin.
  }

  await notify({
    channel: "EMAIL",
    event: ShopEvents.PAYMENT_VERIFIED,
    recipient: order.contactEmail,
    subject: `Payment verified — ${order.orderNumber}`,
    body: hasRx
      ? `Your payment for order ${order.orderNumber} is verified. Prescription review is in progress.`
      : `Your payment for order ${order.orderNumber} is verified and the order is confirmed.`,
    orderId: order.id,
  });

  return { status: hasRx ? "prescription_pending" : "confirmed" };
}

/** Admin: reject a payment reference and let the customer resubmit. */
export async function rejectPayment(
  orderId: string,
  reason: string,
  actor: { id?: string; name?: string }
): Promise<void> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { payment: true },
  });
  if (!order) throw new OrderError("Order not found.", 404);
  if (!order.payment) throw new OrderError("No payment record for this order.", 409);

  await prisma.$transaction(async (tx) => {
    await tx.payment.update({
      where: { id: order.payment!.id },
      data: { status: "REJECTED", rejectionReason: reason },
    });
    await tx.order.update({
      where: { id: order.id },
      data: { status: "payment_pending", paymentStatus: "REJECTED" },
    });
    await tx.auditLog.create({
      data: {
        adminUserId: actor.id ?? null,
        adminName: actor.name ?? null,
        entityType: "Payment",
        entityId: order.payment!.id,
        action: "PAYMENT_REJECTED",
        summary: `Payment rejected for order ${order.orderNumber}: ${reason}`,
      },
    });
  });

  await notify({
    channel: "EMAIL",
    event: ShopEvents.PAYMENT_REJECTED,
    recipient: order.contactEmail,
    subject: `Payment could not be verified — ${order.orderNumber}`,
    body: `We could not verify the payment reference for order ${order.orderNumber}. Reason: ${reason}. Please submit a new reference.`,
    orderId: order.id,
  });
}

/** Convenience: is the current viewer allowed to see this order? */
export async function canAccessOrder(orderId: string): Promise<boolean> {
  const customer = await getCurrentCustomer();
  if (!customer) return false;
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { customerId: true },
  });
  return Boolean(order && order.customerId === customer.id);
}
