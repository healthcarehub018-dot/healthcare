/**
 * Prescription handling.
 *
 * Privacy: files are stored as base64 inside Postgres (this project has no
 * object-storage credentials) and are served ONLY through an authenticated
 * route that verifies owner-or-admin. Nothing about a prescription is ever
 * exposed publicly, logged to analytics, or sent to an AI provider.
 *
 * Uploading never implies approval — approval always requires an explicit
 * pharmacist/admin decision; there is no automatic or OCR-based approval.
 */
import { prisma } from "@/lib/db";
import { notify, ShopEvents } from "./notifications";
import { MAX_PRESCRIPTION_BYTES, PRESCRIPTION_MIME_TYPES } from "./schemas";

export class PrescriptionError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export interface UploadInput {
  file: {
    filename: string;
    mimeType: string;
    sizeBytes: number;
    dataBase64: string;
  };
  customerId?: string | null;
  orderId?: string | null;
}

export async function uploadPrescription(
  input: UploadInput
): Promise<{ id: string; status: string; filename: string }> {
  const { file } = input;
  if (!(PRESCRIPTION_MIME_TYPES as readonly string[]).includes(file.mimeType)) {
    throw new PrescriptionError(
      "Upload a JPEG, PNG, WebP image or a PDF document.",
      415
    );
  }
  if (file.sizeBytes <= 0) {
    throw new PrescriptionError("The uploaded file is empty.", 400);
  }
  if (file.sizeBytes > MAX_PRESCRIPTION_BYTES) {
    throw new PrescriptionError("File must be 5 MB or smaller.", 413);
  }

  if (input.orderId) {
    const order = await prisma.order.findUnique({
      where: { id: input.orderId },
      select: { id: true, customerId: true, contactEmail: true },
    });
    if (!order) throw new PrescriptionError("Order not found.", 404);
    if (order.customerId && order.customerId !== input.customerId) {
      throw new PrescriptionError("You do not have access to this order.", 403);
    }
  }

  const prescription = await prisma.prescription.create({
    data: {
      customerId: input.customerId ?? null,
      orderId: input.orderId ?? null,
      filename: file.filename.slice(0, 120) || "prescription",
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
      data: file.dataBase64,
      status: "PENDING",
    },
  });

  // Link to a pending order that asked for it (checkout passes orderId
  // explicitly; this covers re-uploads on an existing Rx order).
  if (!input.orderId && input.customerId) {
    // no-op: unclaimed uploads are claimed at checkout time
  }

  const recipient = input.orderId
    ? (
        await prisma.order.findUnique({
          where: { id: input.orderId },
          select: { contactEmail: true },
        })
      )?.contactEmail ?? null
    : null;

  await notify({
    channel: "EMAIL",
    event: ShopEvents.PRESCRIPTION_SUBMITTED,
    recipient: recipient ?? "",
    subject: "Prescription received",
    body: "Your prescription was uploaded and is awaiting pharmacist review.",
    orderId: input.orderId ?? undefined,
  });

  return { id: prescription.id, status: prescription.status, filename: prescription.filename };
}

/** Admin: decide on a prescription and advance the linked order. */
export async function reviewPrescription(input: {
  prescriptionId: string;
  decision: "APPROVED" | "REJECTED" | "REUPLOAD_REQUESTED";
  reviewNotes?: string;
  actor: { id?: string; name?: string };
}): Promise<{ prescriptionStatus: string; orderStatus: string | null }> {
  const prescription = await prisma.prescription.findUnique({
    where: { id: input.prescriptionId },
    include: { order: { include: { payment: true } } },
  });
  if (!prescription) throw new PrescriptionError("Prescription not found.", 404);

  const now = new Date();
  let orderStatus: string | null = null;

  await prisma.$transaction(async (tx) => {
    await tx.prescription.update({
      where: { id: prescription.id },
      data: {
        status: input.decision,
        reviewNotes: input.reviewNotes ?? null,
        reviewedAt: now,
        reviewedByAdminId: input.actor.id ?? null,
        reviewedByName: input.actor.name ?? null,
      },
    });

    if (prescription.orderId && prescription.order) {
      const order = prescription.order;
      if (input.decision === "APPROVED") {
        // Payment must already be verified before the order can be confirmed.
        const paymentVerified = order.payment?.status === "VERIFIED";
        const next = paymentVerified ? "confirmed" : "prescription_approved";
        await tx.order.update({
          where: { id: order.id },
          data: { status: next, ...(next === "confirmed" ? { confirmedAt: now } : {}) },
        });
        orderStatus = next;
      } else if (input.decision === "REJECTED") {
        await tx.order.update({
          where: { id: order.id },
          data: { status: "prescription_rejected" },
        });
        orderStatus = "prescription_rejected";
      } else {
        // Re-upload requested: order waits for a fresh file.
        await tx.order.update({
          where: { id: order.id },
          data: { status: "prescription_rejected" },
        });
        orderStatus = "prescription_rejected";
      }
    }

    await tx.auditLog.create({
      data: {
        adminUserId: input.actor.id ?? null,
        adminName: input.actor.name ?? null,
        entityType: "Prescription",
        entityId: prescription.id,
        action: `PRESCRIPTION_${input.decision}`,
        summary: `Prescription ${prescription.filename} marked ${input.decision}${
          prescription.orderId
            ? ` for order ${(prescription.order as { orderNumber?: string } | null)?.orderNumber ?? ""}`
            : ""
        }`,
      },
    });
  });

  const orderContact = prescription.order?.contactEmail ?? "";
  if (orderContact) {
    const event =
      input.decision === "APPROVED"
        ? ShopEvents.PRESCRIPTION_APPROVED
        : ShopEvents.PRESCRIPTION_REJECTED;
    await notify({
      channel: "EMAIL",
      event,
      recipient: orderContact,
      subject:
        input.decision === "APPROVED"
          ? "Prescription approved"
          : "Prescription needs attention",
      body:
        input.decision === "APPROVED"
          ? `Your prescription for order ${prescription.order?.orderNumber ?? ""} was approved.`
          : `Your prescription for order ${prescription.order?.orderNumber ?? ""} was not approved. ${input.reviewNotes ?? ""}`.trim(),
      orderId: prescription.orderId ?? undefined,
    });
  }

  return { prescriptionStatus: input.decision, orderStatus };
}

/**
 * Fetch a prescription file for download. Access: the owning customer, or
 * any admin (checked by the caller).
 */
export async function getPrescriptionFile(
  prescriptionId: string,
  viewer: { customerId?: string | null; isAdmin?: boolean }
): Promise<{ data: string; mimeType: string; filename: string } | null> {
  const prescription = await prisma.prescription.findUnique({
    where: { id: prescriptionId },
    select: {
      id: true,
      customerId: true,
      orderId: true,
      data: true,
      mimeType: true,
      filename: true,
      order: { select: { customerId: true } },
    },
  });
  if (!prescription) return null;

  if (viewer.isAdmin) {
    return { data: prescription.data, mimeType: prescription.mimeType, filename: prescription.filename };
  }

  const ownerIds = [prescription.customerId, prescription.order?.customerId].filter(
    Boolean
  );
  // Strict rule: only the owning signed-in customer, or an admin. Guest
  // uploads (no customer anywhere) are not downloadable — the pharmacist
  // reviews them from the admin panel instead.
  if (viewer.customerId && ownerIds.includes(viewer.customerId)) {
    return { data: prescription.data, mimeType: prescription.mimeType, filename: prescription.filename };
  }
  return null;
}

/** Prescriptions belonging to a customer (history page). */
export async function listCustomerPrescriptions(customerId: string) {
  const rows = await prisma.prescription.findMany({
    where: { customerId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      filename: true,
      status: true,
      reviewNotes: true,
      sizeBytes: true,
      createdAt: true,
      orderId: true,
      order: { select: { orderNumber: true } },
    },
  });
  return rows;
}

/**
 * Admin queue: prescriptions awaiting review.
 *
 * Paginated (default 50) — the table grows monotonically, so an unbounded
 * findMany would degrade forever. Returns the same shape as adminListOrders.
 */
export async function adminListPrescriptions(
  status?: string,
  page = 1,
  pageSize = 50
) {
  const current = Math.max(page, 1);
  const size = Math.min(Math.max(pageSize, 1), 100);
  const where = status ? { status } : {};
  const [items, total] = await Promise.all([
    prisma.prescription.findMany({
      where,
      orderBy: { createdAt: "asc" },
      skip: (current - 1) * size,
      take: size,
      select: {
        id: true,
        filename: true,
        status: true,
        reviewNotes: true,
        sizeBytes: true,
        mimeType: true,
        createdAt: true,
        orderId: true,
        customer: { select: { name: true, email: true } },
        order: { select: { orderNumber: true, contactName: true, contactPhone: true } },
      },
    }),
    prisma.prescription.count({ where }),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / size));
  // Out-of-range page (stale link / manual URL): refetch the last page so
  // the queue is never silently empty with no pager to navigate back.
  const effectivePage = items.length === 0 && current > 1 && total > 0
    ? Math.min(current, totalPages)
    : current;
  const rows =
    effectivePage === current
      ? items
      : await prisma.prescription.findMany({
          where,
          orderBy: { createdAt: "asc" },
          skip: (effectivePage - 1) * size,
          take: size,
          select: {
            id: true,
            filename: true,
            status: true,
            reviewNotes: true,
            sizeBytes: true,
            mimeType: true,
            createdAt: true,
            orderId: true,
            customer: { select: { name: true, email: true } },
            order: { select: { orderNumber: true, contactName: true, contactPhone: true } },
          },
        });
  return {
    items: rows,
    total,
    page: effectivePage,
    pageSize: size,
    totalPages,
  };
}
