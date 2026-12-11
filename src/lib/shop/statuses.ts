/**
 * Status labels for every shop-managed entity — one copy (P3-2).
 *
 * The three maps previously lived in three places (lib/shop/orders.ts,
 * components/shop/ui.tsx, and the admin order detail page). Label text and
 * tone keys are data; the Tailwind classes a tone maps to stay in
 * components/shop/ui.tsx because Tailwind only scans pages/components/app.
 *
 * Tones: pending | progress | success | danger | muted | amber.
 */
import type { StatusMeta } from "./types";

/** Order lifecycle (also re-exported from lib/shop/orders). */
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

/**
 * Review-queue states shared by prescription uploads and payment
 * verification (both use PENDING / SUBMITTED_FOR_VERIFICATION / VERIFIED /
 * REJECTED). REJECTED_PAYMENT is kept for label parity with the old flat
 * map even though no current status emits it.
 */
export const PRESCRIPTION_STATUS_META: Record<string, StatusMeta> = {
  PENDING: { label: "Awaiting review", tone: "pending" },
  APPROVED: { label: "Approved", tone: "success" },
  REJECTED: { label: "Rejected", tone: "danger" },
  REUPLOAD_REQUESTED: { label: "Re-upload needed", tone: "amber" },
  SUBMITTED_FOR_VERIFICATION: { label: "Awaiting verification", tone: "progress" },
  VERIFIED: { label: "Verified", tone: "success" },
  REJECTED_PAYMENT: { label: "Rejected", tone: "muted" },
};

/** Support ticket states. */
export const SUPPORT_STATUS_META: Record<string, StatusMeta> = {
  OPEN: { label: "Open", tone: "pending" },
  IN_PROGRESS: { label: "In progress", tone: "progress" },
  RESOLVED: { label: "Resolved", tone: "success" },
  CLOSED: { label: "Closed", tone: "muted" },
};
