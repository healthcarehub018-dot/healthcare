import React from "react";
import { formatDateTime } from "@/lib/format";
import Link from "next/link";
import { FileText} from "lucide-react";
import { adminListPrescriptions } from "@/lib/shop/prescriptions";
import { Badge, EmptyState } from "@/components/shop/ui";
import { ShopActionForm } from "@/components/admin/shop/ShopActionForm";
import { adminReviewPrescription } from "@/actions/shop";

export const revalidate = 0;

const FILTERS = [
  { value: "", label: "All" },
  { value: "PENDING", label: "Awaiting review" },
  { value: "APPROVED", label: "Approved" },
  { value: "REJECTED", label: "Rejected" },
  { value: "REUPLOAD_REQUESTED", label: "Re-upload asked" },
];

const TONE: Record<string, "green" | "amber" | "red" | "gray"> = {
  APPROVED: "green",
  PENDING: "amber",
  REJECTED: "red",
  REUPLOAD_REQUESTED: "amber",
};

export default async function AdminPrescriptionsPage({
  searchParams,
}: {
  searchParams?: { status?: string; page?: string };
}) {
  const status = searchParams?.status || undefined;
  const page = Math.max(Number.parseInt(searchParams?.page ?? "1", 10) || 1, 1);
  const result = await adminListPrescriptions(status, page, 50);
  const prescriptions = result.items;

  const query = (value: string, patch: Record<string, string | undefined>) => {
    const params = new URLSearchParams();
    const merged = { status: searchParams?.status, page: searchParams?.page, ...patch };
    for (const [key, val] of Object.entries(merged)) {
      if (val) params.set(key, val);
    }
    const qs = params.toString();
    return value + (qs ? `?${qs}` : "");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-black/5">
        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-[#5C775F] block">
            STOREFRONT
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#242824] tracking-tight flex items-center gap-3">
            <FileText className="w-6 h-6 text-[#104D38]" /> Prescriptions
          </h1>
          <p className="text-xs sm:text-sm text-[#6A716B] mt-0.5">
            Every prescription is reviewed by a human. Approving here is the only
            way an Rx order can be confirmed.
          </p>
        </div>
        <Link
          href="/admin/shop/orders"
          className="text-xs font-bold text-[#104D38] hover:underline shrink-0"
        >
          ← Orders
        </Link>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
        {FILTERS.map((filter) => {
          const active = (status ?? "") === filter.value;
          return (
            <Link
              key={filter.value}
              href={`/admin/shop/prescriptions${filter.value ? `?status=${filter.value}` : ""}`}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-colors ${
                active
                  ? "bg-[#104D38] text-white"
                  : "bg-white border border-black/5 text-[#242824] hover:border-[#104D38]/40"
              }`}
            >
              {filter.label}
            </Link>
          );
        })}
      </div>

      {prescriptions.length === 0 ? (
        <EmptyState
          title="No prescriptions"
          description="Uploaded prescriptions appear here for pharmacist review."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {prescriptions.map((rx) => (
            <div
              key={rx.id}
              className="bg-white rounded-3xl border border-black/5 shadow-sm overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-black/5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#242824] truncate">{rx.filename}</p>
                  <p className="text-xs text-[#6A716B]">
                    {formatDateTime(rx.createdAt)} ·{" "}
                    {Math.max(1, Math.round(rx.sizeBytes / 1024))} KB
                  </p>
                </div>
                <Badge tone={TONE[rx.status] ?? "gray"}>{rx.status}</Badge>
              </div>

              <div className="p-5 space-y-4 text-sm">
                <div className="space-y-1 text-xs text-[#6A716B]">
                  {rx.order && (
                    <p>
                      Order:{" "}
                      <Link
                        href={`/admin/shop/orders/${rx.orderId}`}
                        className="font-bold text-[#104D38] hover:underline"
                      >
                        {rx.order.orderNumber}
                      </Link>{" "}
                      · {rx.order.contactName} · {rx.order.contactPhone}
                    </p>
                  )}
                  {rx.customer && (
                    <p>
                      Account: {rx.customer.name} ({rx.customer.email})
                    </p>
                  )}
                  {!rx.order && !rx.customer && <p>Guest upload (no linked order yet)</p>}
                </div>

                <a
                  href={`/api/prescriptions/${rx.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#E9F1E8] text-[#104D38] text-xs font-bold hover:bg-[#104D38] hover:text-white transition-colors"
                >
                  Open prescription ↗
                </a>

                {rx.reviewNotes && (
                  <p className="rounded-2xl bg-[#F8F9F6] p-3 text-xs text-[#6A716B]">
                    Previous notes: {rx.reviewNotes}
                  </p>
                )}

                {rx.status !== "APPROVED" && (
                  <div className="pt-3 border-t border-black/5 flex flex-wrap gap-2">
                    <ShopActionForm
                      action={adminReviewPrescription.bind(null, rx.id, "APPROVED")}
                      submitLabel="Approve"
                      confirmMessage="Approve this prescription? Verify it is valid and matches the customer first."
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
                      action={adminReviewPrescription.bind(null, rx.id, "REJECTED")}
                      submitLabel="Reject"
                      variant="danger"
                    >
                      <input
                        name="reviewNotes"
                        placeholder="Reason"
                        className="mb-2 w-full rounded-full border border-black/10 px-4 py-2 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-[#104D38]"
                      />
                    </ShopActionForm>
                    <ShopActionForm
                      action={adminReviewPrescription.bind(
                        null,
                        rx.id,
                        "REUPLOAD_REQUESTED"
                      )}
                      submitLabel="Ask re-upload"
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
              </div>
            </div>
          ))}
        </div>
      )}

      {result.totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          {result.page > 1 && (
            <Link
              href={query("/admin/shop/prescriptions", { page: String(result.page - 1) })}
              className="px-4 py-2 rounded-full bg-white border border-black/5 text-xs font-bold"
            >
              ← Prev
            </Link>
          )}
          <span className="text-xs text-[#6A716B]">
            Page {result.page} of {result.totalPages} ({result.total} total)
          </span>
          {result.page < result.totalPages && (
            <Link
              href={query("/admin/shop/prescriptions", { page: String(result.page + 1) })}
              className="px-4 py-2 rounded-full bg-white border border-black/5 text-xs font-bold"
            >
              Next →
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
