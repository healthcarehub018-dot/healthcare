import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Package, MapPin, Phone, Mail, CreditCard, FileText } from "lucide-react";
import { adminGetOrder, ORDER_STATUS_META, ORDER_TRANSITIONS } from "@/lib/shop/orders";
import { prisma } from "@/lib/db";
import { StatusPill, Badge, Price, EmptyState } from "@/components/shop/ui";
import { ShopActionForm } from "@/components/admin/shop/ShopActionForm";
import {
  adminTransitionOrder,
  adminVerifyPayment,
  adminRejectPayment,
  adminReviewPrescription,
  adminSaveOrderNote,
} from "@/actions/shop";

export const revalidate = 0;

const ACTION_LABELS: Record<string, string> = {
  payment_verification: "Mark payment submitted",
  prescription_pending: "Move to Rx review",
  confirmed: "Confirm order",
  preparing: "Start preparing",
  packed: "Mark packed",
  shipped: "Mark shipped",
  out_for_delivery: "Out for delivery",
  delivered: "Mark delivered",
  cancelled: "Cancel order",
  refund_pending: "Start refund",
  refunded: "Mark refunded",
};

export default async function AdminOrderDetailPage({
  params,
}: {
  params: { id: string };
}) {
  const order = await adminGetOrder(params.id);
  if (!order) notFound();

  const [allowed, prescription, paymentRecord] = await Promise.all([
    prisma.order
      .findUnique({ where: { id: order.id }, select: { status: true } })
      .then((row) =>
        row
          ? Object.keys(ORDER_TRANSITIONS[row.status] ?? {}).length >= 0
            ? (ORDER_TRANSITIONS[row.status] ?? [])
            : []
          : []
      ),
    prisma.prescription.findFirst({
      where: { orderId: order.id },
      orderBy: { createdAt: "desc" },
    }),
    prisma.payment.findUnique({ where: { orderId: order.id } }),
  ]);

  const nextTargets = allowed.filter((target) => target !== "payment_pending");

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-black/5">
        <div>
          <Link
            href="/admin/shop/orders"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#6A716B] hover:text-[#104D38] mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> All orders
          </Link>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#242824] tracking-tight flex items-center gap-3 flex-wrap">
            {order.orderNumber}
            <StatusPill status={order.status} />
          </h1>
          <p className="text-xs sm:text-sm text-[#6A716B] mt-0.5">
            Placed {new Date(order.createdAt).toLocaleString("en-IN")}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* ------------------------------------------------------- Main column */}
        <div className="lg:col-span-2 space-y-6">
          {/* Items */}
          <div className="bg-white rounded-3xl border border-black/5 shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-black/5 flex items-center gap-2">
              <Package className="w-4 h-4 text-[#104D38]" />
              <h2 className="text-sm font-bold uppercase tracking-wider text-[#242824]">
                Items
              </h2>
            </div>
            <ul className="divide-y divide-black/5">
              {order.items.map((item) => (
                <li key={item.id} className="px-5 py-4 flex items-center gap-4">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-[#242824] truncate">
                      {item.name}
                    </p>
                    <p className="text-xs text-[#6A716B]">
                      {item.itemType === "MEAL" ? "Meal" : "Product"} · qty {item.quantity}
                    </p>
                  </div>
                  {item.rxRequired && <Badge tone="amber">Rx</Badge>}
                  <div className="text-right shrink-0">
                    <Price paise={item.lineTotalPaise} className="text-sm" />
                    <p className="text-[11px] text-[#6A716B]">
                      <Price paise={item.unitPricePaise} className="text-[11px]" /> each
                    </p>
                  </div>
                </li>
              ))}
            </ul>
            <div className="px-5 py-4 border-t border-black/5 bg-[#F8F9F6] space-y-1.5 text-sm">
              <div className="flex justify-between text-[#6A716B]">
                <span>Subtotal</span>
                <Price paise={order.subtotalPaise} />
              </div>
              {order.discountPaise > 0 && (
                <div className="flex justify-between text-[#104D38]">
                  <span>
                    Discount {order.discountCode ? `(${order.discountCode})` : ""}
                  </span>
                  <span>
                    -<Price paise={order.discountPaise} />
                  </span>
                </div>
              )}
              <div className="flex justify-between text-[#6A716B]">
                <span>Delivery</span>
                <Price paise={order.deliveryFeePaise} />
              </div>
              <div className="flex justify-between font-bold text-[#242824] pt-1.5 border-t border-black/5">
                <span>Total</span>
                <Price paise={order.totalPaise} className="text-[#104D38]" />
              </div>
            </div>
          </div>

          {/* Payment */}
          <div className="bg-white rounded-3xl border border-black/5 shadow-sm">
            <div className="px-5 py-4 border-b border-black/5 flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[#242824]">
                <CreditCard className="w-4 h-4 text-[#104D38]" /> Payment
              </span>
              <Badge tone={order.paymentStatus === "VERIFIED" ? "green" : "amber"}>
                {order.paymentStatus}
              </Badge>
            </div>
            <div className="p-5 space-y-4 text-sm">
              <p className="text-[#6A716B]">
                Method:{" "}
                <span className="font-semibold text-[#242824]">
                  {(order.paymentMethod ?? "—").replace(/_/g, " ")}
                </span>
              </p>

              {paymentRecord ? (
                <div className="rounded-2xl bg-[#F8F9F6] p-4 space-y-2">
                  <div className="flex justify-between gap-4">
                    <span className="text-[#6A716B]">UTR</span>
                    <span className="font-mono font-bold text-[#242824]">
                      {paymentRecord.utr}
                    </span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-[#6A716B]">Amount</span>
                    <Price paise={paymentRecord.amountPaise} />
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-[#6A716B]">Status</span>
                    <span className="font-semibold">{paymentRecord.status}</span>
                  </div>
                  {paymentRecord.verifiedByName && (
                    <div className="flex justify-between gap-4">
                      <span className="text-[#6A716B]">Verified by</span>
                      <span className="font-semibold">
                        {paymentRecord.verifiedByName}{" "}
                        {paymentRecord.verifiedAt &&
                          `· ${new Date(paymentRecord.verifiedAt).toLocaleString("en-IN")}`}
                      </span>
                    </div>
                  )}
                  {paymentRecord.rejectionReason && (
                    <p className="text-xs text-red-700">
                      Rejected: {paymentRecord.rejectionReason}
                    </p>
                  )}
                  {paymentRecord.proofData && (
                    <a
                      href={`/api/admin/payments/${paymentRecord.id}/proof`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-block text-xs font-bold text-[#104D38] hover:underline"
                    >
                      View payment proof ↗
                    </a>
                  )}

                  {paymentRecord.status === "SUBMITTED_FOR_VERIFICATION" && (
                    <div className="pt-2 flex flex-wrap gap-2">
                      <ShopActionForm
                        action={adminVerifyPayment.bind(null, order.id)}
                        submitLabel="Verify payment"
                        confirmMessage="Confirm the amount appears in your bank/UPI statement?"
                        variant="success"
                        doneLabel="Verified ✓"
                      />
                      <ShopActionForm
                        action={adminRejectPayment.bind(null, order.id)}
                        submitLabel="Reject"
                        variant="danger"
                      >
                        <input
                          name="reason"
                          required
                          placeholder="Reason (shown to customer)"
                          className="mb-2 w-full rounded-full border border-black/10 px-4 py-2 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-[#104D38]"
                        />
                      </ShopActionForm>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-[#6A716B]">No payment reference submitted yet.</p>
              )}
            </div>
          </div>

          {/* Prescription */}
          <div className="bg-white rounded-3xl border border-black/5 shadow-sm">
            <div className="px-5 py-4 border-b border-black/5 flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[#242824]">
                <FileText className="w-4 h-4 text-[#104D38]" /> Prescription
              </span>
              <Badge
                tone={
                  prescription?.status === "APPROVED"
                    ? "green"
                    : prescription?.status === "REJECTED" ||
                      prescription?.status === "REUPLOAD_REQUESTED"
                    ? "red"
                    : prescription
                    ? "amber"
                    : "gray"
                }
              >
                {prescription?.status ?? (order.hasPrescriptionItems ? "Missing" : "Not required")}
              </Badge>
            </div>
            <div className="p-5 space-y-4 text-sm">
              {prescription ? (
                <>
                  <div className="flex flex-wrap items-center gap-3">
                    <a
                      href={`/api/prescriptions/${prescription.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#E9F1E8] text-[#104D38] text-xs font-bold hover:bg-[#104D38] hover:text-white transition-colors"
                    >
                      Open file ↗
                    </a>
                    <span className="text-xs text-[#6A716B]">
                      {prescription.filename} · uploaded{" "}
                      {new Date(prescription.createdAt).toLocaleString("en-IN")}
                    </span>
                  </div>
                  {prescription.reviewedByName && (
                    <p className="text-xs text-[#6A716B]">
                      Reviewed by {prescription.reviewedByName}
                      {prescription.reviewedAt &&
                        ` · ${new Date(prescription.reviewedAt).toLocaleString("en-IN")}`}
                    </p>
                  )}
                  {prescription.reviewNotes && (
                    <p className="rounded-2xl bg-[#F8F9F6] p-3 text-xs">
                      Notes: {prescription.reviewNotes}
                    </p>
                  )}
                  {prescription.status !== "APPROVED" && (
                    <div className="flex flex-wrap gap-2">
                      <ShopActionForm
                        action={adminReviewPrescription.bind(
                          null,
                          prescription.id,
                          "APPROVED"
                        )}
                        submitLabel="Approve"
                        confirmMessage="Approve this prescription? Only do so after verifying it is valid and matches the order."
                        variant="success"
                        doneLabel="Approved ✓"
                      >
                        <input
                          name="reviewNotes"
                          placeholder="Notes (optional)"
                          className="mb-2 w-full rounded-full border border-black/10 px-4 py-2 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-[#104D38]"
                        />
                      </ShopActionForm>
                      <ShopActionForm
                        action={adminReviewPrescription.bind(
                          null,
                          prescription.id,
                          "REJECTED"
                        )}
                        submitLabel="Reject"
                        variant="danger"
                      >
                        <input
                          name="reviewNotes"
                          placeholder="Reason (required by policy)"
                          className="mb-2 w-full rounded-full border border-black/10 px-4 py-2 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-[#104D38]"
                        />
                      </ShopActionForm>
                      <ShopActionForm
                        action={adminReviewPrescription.bind(
                          null,
                          prescription.id,
                          "REUPLOAD_REQUESTED"
                        )}
                        submitLabel="Ask for re-upload"
                        variant="outline"
                      >
                        <input
                          name="reviewNotes"
                          placeholder="What is unclear?"
                          className="mb-2 w-full rounded-full border border-black/10 px-4 py-2 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-[#104D38]"
                        />
                      </ShopActionForm>
                    </div>
                  )}
                </>
              ) : order.hasPrescriptionItems ? (
                <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                  This order needs a prescription but none is attached yet.
                </p>
              ) : (
                <p className="text-[#6A716B]">No prescription needed for this order.</p>
              )}
            </div>
          </div>
        </div>

        {/* ------------------------------------------------------- Side column */}
        <div className="space-y-6">
          {/* Status actions */}
          <div className="bg-white rounded-3xl border border-black/5 shadow-sm p-5 space-y-4">
            <h2 className="text-sm font-bold uppercase tracking-wider text-[#242824]">
              Status actions
            </h2>
            <p className="text-xs text-[#6A716B]">
              Current:{" "}
              <span className="font-bold text-[#242824]">
                {ORDER_STATUS_META[order.status]?.label ?? order.status}
              </span>
              . Only legal transitions are offered.
            </p>

            {nextTargets.length === 0 ? (
              <p className="text-xs text-[#6A716B]">No further transitions available.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {nextTargets.map((target) => (
                  <ShopActionForm
                    key={target}
                    action={adminTransitionOrder.bind(null, order.id, target)}
                    submitLabel={ACTION_LABELS[target] ?? target}
                    variant={target === "cancelled" ? "danger" : "primary"}
                    confirmMessage={
                      target === "cancelled"
                        ? "Cancel this order? Stock will be restocked."
                        : undefined
                    }
                    doneLabel="Done ✓"
                  />
                ))}
              </div>
            )}

            <div className="pt-3 border-t border-black/5 space-y-2">
              <ShopActionForm
                action={adminSaveOrderNote.bind(null, order.id)}
                submitLabel="Save internal note"
                variant="outline"
                doneLabel="Saved ✓"
              >
                <textarea
                  name="internalNotes"
                  defaultValue={order.internalNotes ?? ""}
                  rows={3}
                  placeholder="Internal note (customer never sees this)"
                  className="mb-2 w-full rounded-2xl border border-black/10 px-3.5 py-2.5 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-[#104D38]"
                />
              </ShopActionForm>
            </div>
          </div>

          {/* Customer & address */}
          <div className="bg-white rounded-3xl border border-black/5 shadow-sm p-5 space-y-4">
            <h2 className="text-sm font-bold uppercase tracking-wider text-[#242824]">
              Customer
            </h2>
            <div className="space-y-2.5 text-sm">
              <p className="font-bold text-[#242824]">{order.contactName}</p>
              <p className="flex items-center gap-2 text-[#6A716B]">
                <Phone className="w-3.5 h-3.5" /> {order.contactPhone}
              </p>
              <p className="flex items-center gap-2 text-[#6A716B] break-all">
                <Mail className="w-3.5 h-3.5" /> {order.contactEmail}
              </p>
            </div>
            <div className="pt-3 border-t border-black/5 space-y-1 text-sm">
              <p className="flex items-start gap-2 text-[#242824]">
                <MapPin className="w-3.5 h-3.5 mt-0.5 text-[#104D38] shrink-0" />
                <span>
                  {order.addressLine1}
                  {order.addressLine2 ? `, ${order.addressLine2}` : ""}
                  <br />
                  {order.city}, {order.state} — {order.pincode}
                  {order.landmark ? (
                    <>
                      <br />
                      Landmark: {order.landmark}
                    </>
                  ) : null}
                </span>
              </p>
            </div>
          </div>

          {order.cancelReason && (
            <div className="bg-red-50 border border-red-200 rounded-3xl p-5 text-sm text-red-800">
              <span className="font-bold">Cancelled:</span> {order.cancelReason}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
