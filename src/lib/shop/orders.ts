/**
 * Order queries and the status machine.
 *
 * Ownership: every customer-facing read verifies `Order.customerId` matches
 * the session. Guest orders (customerId null) are addressed by their
 * unguessable cuid — documented as a possession-based access model.
 *
 * Status transitions are explicit: only the states listed in ORDER_TRANSITIONS
 * can move to a given target, so admin misuse (e.g. skipping prescription
 * approval) is rejected server-side.
 */
import { prisma } from "@/lib/db";
import type { Prisma } from "@prisma/client";
import { notify, ShopEvents } from "./notifications";
import { grantEntitlementsForVerifiedOrder, unlockPlansForOrder } from "@/lib/ai/engine";
import { ensureAIConfigs } from "@/lib/ai/catalog";
import type { OrderDetail, OrderSummary, StatusMeta } from "./types";

export class OrderError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

/** Allowed transitions. Keys are the current status. */
export const ORDER_TRANSITIONS: Record<string, string[]> = {
  pending: ["payment_pending", "cancelled"],
  // WhatsApp orders are created here and must be able to move forward:
  // payment_verification once the customer submits a UTR, payment_pending if
  // the admin restarts the standard payment flow, confirmed when the payment
  // is settled outside the system, cancelled if the order is dropped.
  pending_confirmation: ["payment_pending", "payment_verification", "confirmed", "cancelled"],
  payment_pending: ["payment_verification", "cancelled"],
  payment_verification: [
    "payment_pending", // admin rejected the payment reference
    "prescription_pending", // payment verified, Rx review needed
    "confirmed", // payment verified, no Rx items
    "cancelled",
  ],
  prescription_pending: ["prescription_approved", "prescription_rejected", "cancelled"],
  prescription_approved: ["confirmed", "prescription_pending", "cancelled"],
  prescription_rejected: ["prescription_pending", "cancelled"],
  confirmed: ["preparing", "cancelled"],
  preparing: ["packed", "cancelled"],
  packed: ["shipped"],
  shipped: ["out_for_delivery"],
  out_for_delivery: ["delivered"],
  delivered: ["refund_pending"],
  refund_pending: ["refunded"],
  cancelled: ["refund_pending", "refunded"],
};

/** Statuses that count towards best-seller aggregates. */
export const FULFILLED_STATUSES = [
  "confirmed",
  "preparing",
  "packed",
  "shipped",
  "out_for_delivery",
  "delivered",
];

export const ORDER_STATUS_META: Record<string, StatusMeta> = {
  pending: { label: "Pending", tone: "muted" },
  pending_confirmation: { label: "Pending confirmation", tone: "pending" },
  payment_pending: { label: "Awaiting payment", tone: "pending" },
  payment_verification: { label: "Payment verification", tone: "progress" },
  prescription_pending: { label: "Prescription review", tone: "progress" },
  prescription_approved: { label: "Prescription approved", tone: "progress" },
  prescription_rejected: { label: "Prescription rejected", tone: "danger" },
  confirmed: { label: "Confirmed", tone: "success" },
  preparing: { label: "Preparing", tone: "progress" },
  packed: { label: "Packed", tone: "progress" },
  shipped: { label: "Shipped", tone: "progress" },
  out_for_delivery: { label: "Out for delivery", tone: "progress" },
  delivered: { label: "Delivered", tone: "success" },
  cancelled: { label: "Cancelled", tone: "danger" },
  refund_pending: { label: "Refund pending", tone: "pending" },
  refunded: { label: "Refunded", tone: "muted" },
};

export function canTransition(from: string, to: string): boolean {
  return (ORDER_TRANSITIONS[from] ?? []).includes(to);
}

/** True when the order contains at least one prescription item. */
export async function orderHasRxItems(orderId: string): Promise<boolean> {
  const count = await prisma.orderItem.count({
    where: { orderId, rxRequired: true },
  });
  return count > 0;
}

export interface TransitionOptions {
  internalNotes?: string;
  cancelReason?: string;
  actorName?: string;
  actorId?: string;
}

/**
 * Move an order to a new status with side effects:
 *   * cancelled -> restock product lines
 *   * delivered -> stamp deliveredAt
 *   * confirmed -> stamp confirmedAt
 * Every change writes an AuditLog row.
 */
export async function transitionOrder(
  orderId: string,
  to: string,
  options: TransitionOptions = {}
): Promise<{ from: string; to: string }> {
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) throw new OrderError("Order not found.", 404);
  if (order.status === to) return { from: order.status, to };
  if (!canTransition(order.status, to)) {
    throw new OrderError(
      `Cannot move an order from "${ORDER_STATUS_META[order.status]?.label ?? order.status}" to "${ORDER_STATUS_META[to]?.label ?? to}".`,
      409
    );
  }

  const now = new Date();
  if (to === "confirmed" && order.paymentStatus === "VERIFIED") {
    try {
      await ensureAIConfigs();
    } catch {
      // never block order confirmation if mapping fails
    }
  }
  await prisma.$transaction(async (tx) => {
    await tx.order.update({
      where: { id: orderId },
      data: {
        status: to,
        ...(options.internalNotes ? { internalNotes: options.internalNotes } : {}),
        ...(options.cancelReason ? { cancelReason: options.cancelReason } : {}),
        ...(to === "confirmed" ? { confirmedAt: now } : {}),
        ...(to === "delivered" ? { deliveredAt: now } : {}),
      },
    });

    // A goal-first plan attached to this order unlocks in the same
    // transaction as the confirmation, guarded by the database payment state.
    if (order.paymentStatus === "VERIFIED") {
      await unlockPlansForOrder(tx, orderId);
    }

    // Restock on cancellation (only stock-managed products).
    if (to === "cancelled" || to === "refunded") {
      const items = await tx.orderItem.findMany({
        where: { orderId, itemType: "PRODUCT" },
        select: { itemId: true, quantity: true },
      });
      for (const item of items) {
        await tx.product.updateMany({
          where: { id: item.itemId, manageStock: true },
          data: { stock: { increment: item.quantity } },
        });
      }
    }

    await tx.auditLog.create({
      data: {
        adminUserId: options.actorId ?? null,
        adminName: options.actorName ?? null,
        entityType: "Order",
        entityId: orderId,
        action: "STATUS_CHANGE",
        summary: `Order ${order.orderNumber}: ${order.status} → ${to}${
          options.cancelReason ? ` (${options.cancelReason})` : ""
        }`,
      },
    });
  });

  // Verified paid orders confirmed through any path (e.g. Rx approval)
  // receive their idempotent AI guidance entitlements outside the order
  // transaction so AI mapping can never block or roll back confirmation.
  if (to === "confirmed" && order.paymentStatus === "VERIFIED") {
    try {
      await grantEntitlementsForVerifiedOrder(prisma, order.id);
    } catch {
      // Entitlements can be reconciled from Admin → AI.
    }
  }

  // Notification intents (skipped when no provider is configured).
  const eventMap: Record<string, string> = {
    confirmed: ShopEvents.ORDER_CONFIRMED,
    shipped: ShopEvents.ORDER_DISPATCHED,
    delivered: ShopEvents.ORDER_DELIVERED,
    cancelled: ShopEvents.ORDER_CANCELLED,
  };
  if (eventMap[to]) {
    await notify({
      channel: "EMAIL",
      event: eventMap[to],
      recipient: order.contactEmail,
      subject: `Order ${order.orderNumber}: ${ORDER_STATUS_META[to]?.label ?? to}`,
      body: `Your order ${order.orderNumber} is now: ${ORDER_STATUS_META[to]?.label ?? to}.`,
      orderId: order.id,
    });
  }

  return { from: order.status, to };
}

/**
 * Attach guest orders (placed before the account existed) to this customer.
 * Same idea as claimGuestCart: checkout stores the contact email, so orders
 * with a null customerId and a matching email become visible in the account
 * order history the moment the guest registers or signs in.
 */
// --- Historical guest-order linking ----------------------------------------
//
// Policy (see the auth overhaul notes):
//   * Only runs AFTER the customer's email is verified (or proven via Google).
//   * A guest order is auto-linked only when it is a CLEAR match: same name
//     (case/space-insensitive) or same phone. Conflicting name AND phone is
//     treated as AMBIGUOUS and is never auto-linked — it is surfaced in the
//     customer dashboard for an explicit one-click claim instead.
//   * Every actual link (auto or manual) is written to the AuditLog with the
//     exact order ids, so the operation is auditable and reversible
//     (UPDATE "Order" SET "customerId" = NULL WHERE id IN (...)).

function normalizeName(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function normalizePhone(value: string): string {
  const digits = value.replace(/\D/g, "");
  // Tolerate country/trunk prefixes (+91, 0…) — the site only serves
  // 10-digit Indian mobile numbers.
  return digits.length > 10 ? digits.slice(-10) : digits;
}

/** Pure classifier — unit tested in tests/auth/claim-linking.test.ts. */
export function classifyGuestOrder(
  order: { contactName: string; contactPhone: string },
  customer: { name: string; phone: string | null }
): "clear" | "ambiguous" {
  if (normalizeName(order.contactName) === normalizeName(customer.name)) {
    return "clear";
  }
  if (order.contactPhone && customer.phone) {
    const orderPhone = normalizePhone(order.contactPhone);
    const customerPhone = normalizePhone(customer.phone);
    if (orderPhone && orderPhone === customerPhone) return "clear";
  }
  return "ambiguous";
}

export interface ClaimGuestOrdersResult {
  linked: string[];
  flagged: string[];
}

async function auditGuestOrderLink(input: {
  customerId: string;
  customerName: string;
  linked: string[];
  flagged: string[];
  trigger: "auto" | "manual";
}): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        adminUserId: null,
        adminName: input.customerName,
        entityType: "Customer",
        entityId: input.customerId,
        action: "LINK_GUEST_ORDERS",
        summary: JSON.stringify({
          trigger: input.trigger,
          linked: input.linked,
          flagged: input.flagged,
          reversible:
            'UPDATE "Order" SET "customerId" = NULL WHERE id IN (' +
            input.linked.map((id) => `'${id}'`).join(", ") +
            ");",
        }),
      },
    });
  } catch {
    // Auditing must never break sign-in; the link itself already succeeded.
  }
}

/**
 * Link CLEAR-matching guest orders for a verified customer. Ambiguous matches
 * are returned in `flagged` and left untouched (customerId stays null).
 */
export async function claimGuestOrders(
  customerId: string,
  email: string
): Promise<ClaimGuestOrdersResult> {
  const empty: ClaimGuestOrdersResult = { linked: [], flagged: [] };
  const normalized = email.trim().toLowerCase();
  if (!normalized) return empty;
  const customer = await prisma.customer.findUnique({
    where: { id: customerId },
    select: { name: true, phone: true },
  });
  if (!customer) return empty;

  const candidates = await prisma.order.findMany({
    where: {
      customerId: null,
      contactEmail: { equals: normalized, mode: "insensitive" },
    },
    select: { id: true, contactName: true, contactPhone: true },
  });

  const linked: string[] = [];
  const flagged: string[] = [];
  for (const order of candidates) {
    if (classifyGuestOrder(order, customer) === "clear") linked.push(order.id);
    else flagged.push(order.id);
  }

  if (linked.length > 0) {
    await prisma.order.updateMany({
      where: { id: { in: linked }, customerId: null },
      data: { customerId },
    });
    await auditGuestOrderLink({
      customerId,
      customerName: customer.name,
      linked,
      flagged,
      trigger: "auto",
    });
  }
  return { linked, flagged };
}

/**
 * Explicit claim of specific (ambiguous) orders from the dashboard.
 * Re-validates ownership conditions server-side: the order must still be a
 * guest order AND its contact email must match the signed-in customer.
 */
export async function claimSpecificOrders(
  customerId: string,
  orderIds: string[]
): Promise<{ claimed: string[]; rejected: string[] }> {
  const claimed: string[] = [];
  const rejected: string[] = [];
  if (orderIds.length === 0) return { claimed, rejected };

  const customer = await prisma.customer.findUnique({
    where: { id: customerId },
    select: { email: true, name: true },
  });
  if (!customer) return { claimed, rejected };

  const guestOrders = await prisma.order.findMany({
    where: { id: { in: orderIds }, customerId: null },
    select: { id: true, contactEmail: true },
  });

  const claimable: string[] = [];
  for (const order of guestOrders) {
    if (
      order.contactEmail.trim().toLowerCase() === customer.email.trim().toLowerCase()
    ) {
      claimable.push(order.id);
    }
  }
  const claimableSet = new Set(claimable);
  for (const id of orderIds) {
    if (!claimableSet.has(id)) rejected.push(id);
  }

  if (claimable.length > 0) {
    await prisma.order.updateMany({
      where: { id: { in: claimable }, customerId: null },
      data: { customerId },
    });
    // Re-read: an order that gained a different customer in the meantime was
    // not claimed by us and must not be reported as claimed.
    const linkedNow = new Set(
      (
        await prisma.order.findMany({
          where: { id: { in: claimable }, customerId },
          select: { id: true },
        })
      ).map((row) => row.id)
    );
    for (const id of claimable) {
      if (linkedNow.has(id)) claimed.push(id);
      else rejected.push(id);
    }
    if (claimed.length > 0) {
      await auditGuestOrderLink({
        customerId,
        customerName: customer.name,
        linked: claimed,
        flagged: [],
        trigger: "manual",
      });
    }
  }
  return { claimed, rejected };
}

/**
 * Guest orders that match this customer's email but were NOT auto-linked
 * (ambiguous name/phone) — shown in the dashboard for explicit claiming.
 */
export async function findPossibleGuestOrders(customerId: string): Promise<
  Array<{
    id: string;
    orderNumber: string;
    contactName: string;
    totalPaise: number;
    createdAt: string;
  }>
> {
  const customer = await prisma.customer.findUnique({
    where: { id: customerId },
    select: { name: true, phone: true, email: true },
  });
  if (!customer) return [];
  const normalized = customer.email.trim().toLowerCase();
  if (!normalized) return [];

  const candidates = await prisma.order.findMany({
    where: {
      customerId: null,
      contactEmail: { equals: normalized, mode: "insensitive" },
    },
    select: {
      id: true,
      orderNumber: true,
      contactName: true,
      contactPhone: true,
      totalPaise: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
    take: 20,
  });

  return candidates
    .filter((order) => classifyGuestOrder(order, customer) === "ambiguous")
    .map((order) => ({
      id: order.id,
      orderNumber: order.orderNumber,
      contactName: order.contactName,
      totalPaise: order.totalPaise,
      createdAt: order.createdAt.toISOString(),
    }));
}

/** Order summary list for a signed-in customer (ownership enforced). */
export async function listCustomerOrders(customerId: string): Promise<OrderSummary[]> {
  const orders = await prisma.order.findMany({
    where: { customerId },
    orderBy: { createdAt: "desc" },
    include: { items: { select: { quantity: true, rxRequired: true } } },
  });
  return orders.map((order) => ({
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    paymentStatus: order.paymentStatus,
    paymentMethod: order.paymentMethod,
    totalPaise: order.totalPaise,
    itemCount: order.items.reduce((sum, item) => sum + item.quantity, 0),
    createdAt: order.createdAt.toISOString(),
    hasPrescriptionItems: order.items.some((item) => item.rxRequired),
  }));
}

function shapeOrderDetail(order: {
  id: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  paymentMethod: string | null;
  subtotalPaise: number;
  deliveryFeePaise: number;
  discountPaise: number;
  totalPaise: number;
  discountCode: string | null;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  state: string;
  pincode: string;
  landmark: string | null;
  createdAt: Date;
  internalNotes?: string | null;
  cancelReason?: string | null;
  items: Array<{
    id: string;
    itemType: string;
    name: string;
    image: string | null;
    unitPricePaise: number;
    quantity: number;
    lineTotalPaise: number;
    rxRequired: boolean;
  }>;
  payment: {
    method: string;
    status: string;
    utr: string | null;
    verifiedAt: Date | null;
    rejectionReason: string | null;
  } | null;
  prescriptions: Array<{
    id: string;
    status: string;
    filename: string;
    reviewNotes: string | null;
    createdAt: Date;
  }>;
}): OrderDetail {
  const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    paymentStatus: order.paymentStatus,
    paymentMethod: order.paymentMethod,
    subtotalPaise: order.subtotalPaise,
    deliveryFeePaise: order.deliveryFeePaise,
    discountPaise: order.discountPaise,
    totalPaise: order.totalPaise,
    discountCode: order.discountCode,
    itemCount,
    createdAt: order.createdAt.toISOString(),
    hasPrescriptionItems: order.items.some((item) => item.rxRequired),
    contactName: order.contactName,
    contactEmail: order.contactEmail,
    contactPhone: order.contactPhone,
    addressLine1: order.addressLine1,
    addressLine2: order.addressLine2,
    city: order.city,
    state: order.state,
    pincode: order.pincode,
    landmark: order.landmark,
    items: order.items.map((item) => ({
      id: item.id,
      itemType: item.itemType as "MEAL" | "PRODUCT",
      name: item.name,
      image: item.image,
      unitPricePaise: item.unitPricePaise,
      quantity: item.quantity,
      lineTotalPaise: item.lineTotalPaise,
      rxRequired: item.rxRequired,
    })),
    payment: order.payment
      ? {
          method: order.payment.method,
          status: order.payment.status,
          utr: order.payment.utr,
          verifiedAt: order.payment.verifiedAt?.toISOString() ?? null,
          rejectionReason: order.payment.rejectionReason,
        }
      : null,
    prescription: order.prescriptions[0]
      ? {
          id: order.prescriptions[0].id,
          status: order.prescriptions[0].status,
          filename: order.prescriptions[0].filename,
          reviewNotes: order.prescriptions[0].reviewNotes,
          createdAt: order.prescriptions[0].createdAt.toISOString(),
        }
      : null,
    internalNotes: order.internalNotes ?? null,
    cancelReason: order.cancelReason ?? null,
  };
}

const ORDER_DETAIL_INCLUDE = {
  items: true,
  payment: true,
  prescriptions: { orderBy: { createdAt: "desc" as const }, take: 1 },
};

/**
 * Fetch an order for a signed-in customer. Ownership is enforced: returns
 * null unless the order belongs to this customer.
 */
export async function getCustomerOrder(
  orderId: string,
  customerId: string
): Promise<OrderDetail | null> {
  const order = await prisma.order.findFirst({
    where: { id: orderId, customerId },
    include: ORDER_DETAIL_INCLUDE,
  });
  return order ? shapeOrderDetail(order) : null;
}

/**
 * Fetch an order for the checkout confirmation page.
 * Customer orders require ownership; guest orders are addressed by cuid.
 */
export async function getCheckoutOrder(
  orderId: string,
  customerId?: string | null
): Promise<OrderDetail | null> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: ORDER_DETAIL_INCLUDE,
  });
  if (!order) return null;
  if (order.customerId && order.customerId !== customerId) return null;
  return shapeOrderDetail(order);
}

/** Admin list with filters. */
export async function adminListOrders(filters: {
  status?: string;
  paymentStatus?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}) {
  const page = Math.max(filters.page ?? 1, 1);
  const pageSize = Math.min(Math.max(filters.pageSize ?? 20, 1), 100);
  const query: Prisma.OrderWhereInput = {};
  if (filters.status) query.status = filters.status;
  if (filters.paymentStatus) query.paymentStatus = filters.paymentStatus;
  if (filters.search) {
    query.OR = [
      { orderNumber: { contains: filters.search, mode: "insensitive" } },
      { contactName: { contains: filters.search, mode: "insensitive" } },
      { contactEmail: { contains: filters.search, mode: "insensitive" } },
      { contactPhone: { contains: filters.search, mode: "insensitive" } },
      { pincode: { contains: filters.search } },
    ];
  }
  const [orders, total] = await Promise.all([
    prisma.order.findMany({
      where: query,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { items: true, payment: true, prescriptions: { take: 1 } },
    }),
    prisma.order.count({ where: query }),
  ]);
  return {
    items: orders.map((order) => ({
      ...shapeOrderDetail(order),
      paymentStatus: order.paymentStatus,
      hasRx: order.items.some((item) => item.rxRequired),
    })),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

/** Admin fetch (no ownership restriction). */
export async function adminGetOrder(orderId: string): Promise<OrderDetail | null> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: ORDER_DETAIL_INCLUDE,
  });
  return order ? shapeOrderDetail(order) : null;
}
