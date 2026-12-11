import React from "react";
import { formatDateTime } from "@/lib/format";
import Link from "next/link";
import { CreditCard } from "lucide-react";
import { prisma } from "@/lib/db";
import { Price, Badge, EmptyState } from "@/components/shop/ui";
import { ShopActionForm } from "@/components/admin/shop/ShopActionForm";
import { adminVerifyPayment, adminRejectPayment } from "@/actions/shop";

export const revalidate = 0;

export default async function AdminPaymentsPage() {
  const payments = await prisma.payment.findMany({
    orderBy: [{ status: "asc" }, { submittedAt: "desc" }],
    take: 100,
    include: {
      order: {
        select: { orderNumber: true, status: true, contactName: true, contactPhone: true },
      },
    },
  });

  const pending = payments.filter((p) => p.status === "SUBMITTED_FOR_VERIFICATION");

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-black/5">
        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-[#5C775F] block">
            STOREFRONT
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#242824] tracking-tight flex items-center gap-3">
            <CreditCard className="w-6 h-6 text-[#104D38]" /> Payments
          </h1>
          <p className="text-xs sm:text-sm text-[#6A716B] mt-0.5">
            {pending.length} reference{pending.length === 1 ? "" : "s"} waiting for
            verification.
          </p>
        </div>
      </div>

      {payments.length === 0 ? (
        <EmptyState
          title="No payment references yet"
          description="UTR submissions from checkout appear here."
        />
      ) : (
        <div className="bg-white rounded-3xl border border-black/5 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[10px] font-bold uppercase tracking-wider text-[#6A716B] border-b border-black/5">
                  <th className="px-5 py-3.5">UTR</th>
                  <th className="px-5 py-3.5">Order</th>
                  <th className="px-5 py-3.5 text-right">Amount</th>
                  <th className="px-5 py-3.5">Method</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/5">
                {payments.map((payment) => (
                  <tr key={payment.id} className="hover:bg-[#F8F9F6] transition-colors align-top">
                    <td className="px-5 py-4">
                      <p className="font-mono font-bold text-[#242824]">{payment.utr}</p>
                      <p className="text-xs text-[#6A716B]">
                        {payment.submittedAt
                          ? formatDateTime(payment.submittedAt)
                          : "—"}
                      </p>
                    </td>
                    <td className="px-5 py-4">
                      <Link
                        href={`/admin/shop/orders/${payment.orderId}`}
                        className="font-bold text-[#104D38] hover:underline"
                      >
                        {payment.order?.orderNumber ?? "—"}
                      </Link>
                      <p className="text-xs text-[#6A716B]">
                        {payment.order?.contactName} · {payment.order?.contactPhone}
                      </p>
                    </td>
                    <td className="px-5 py-4 text-right">
                      <Price paise={payment.amountPaise} className="text-sm" />
                    </td>
                    <td className="px-5 py-4 text-xs font-bold uppercase tracking-wider text-[#6A716B]">
                      {payment.method.replace(/_/g, " ")}
                    </td>
                    <td className="px-5 py-4">
                      <Badge
                        tone={
                          payment.status === "VERIFIED"
                            ? "green"
                            : payment.status === "REJECTED"
                            ? "red"
                            : "amber"
                        }
                      >
                        {payment.status}
                      </Badge>
                      {payment.rejectionReason && (
                        <p className="text-xs text-red-700 mt-1">
                          {payment.rejectionReason}
                        </p>
                      )}
                      {payment.verifiedByName && (
                        <p className="text-xs text-[#6A716B] mt-1">
                          by {payment.verifiedByName}
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex flex-col gap-2 items-start">
                        {payment.proofData && (
                          <a
                            href={`/api/admin/payments/${payment.id}/proof`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-xs font-bold text-[#104D38] hover:underline"
                          >
                            Proof ↗
                          </a>
                        )}
                        {payment.status === "SUBMITTED_FOR_VERIFICATION" && (
                          <>
                            <ShopActionForm
                              action={adminVerifyPayment.bind(null, payment.orderId)}
                              submitLabel="Verify"
                              confirmMessage="Confirm this amount appears in your bank/UPI statement?"
                              variant="success"
                              doneLabel="Verified ✓"
                            />
                            <ShopActionForm
                              action={adminRejectPayment.bind(null, payment.orderId)}
                              submitLabel="Reject"
                              variant="danger"
                            >
                              <input
                                name="reason"
                                required
                                placeholder="Reason"
                                className="mb-2 w-40 rounded-full border border-black/10 px-3 py-1.5 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-[#104D38]"
                              />
                            </ShopActionForm>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
