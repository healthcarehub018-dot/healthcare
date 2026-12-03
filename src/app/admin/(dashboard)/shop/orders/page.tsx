import React from "react";
import Link from "next/link";
import { Search, ShoppingBag, Filter } from "lucide-react";
import { adminListOrders } from "@/lib/shop/orders";
import { StatusPill, Badge, Price, EmptyState } from "@/components/shop/ui";

export const revalidate = 0;

const STATUS_FILTERS = [
  { value: "", label: "All" },
  { value: "pending_confirmation", label: "Pending (WhatsApp)" },
  { value: "payment_pending", label: "Awaiting payment" },
  { value: "payment_verification", label: "Payment check" },
  { value: "prescription_pending", label: "Rx review" },
  { value: "confirmed", label: "Confirmed" },
  { value: "shipped", label: "Shipped" },
  { value: "delivered", label: "Delivered" },
  { value: "cancelled", label: "Cancelled" },
];

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams?: { status?: string; q?: string; page?: string };
}) {
  const page = Math.max(Number.parseInt(searchParams?.page ?? "1", 10) || 1, 1);
  const result = await adminListOrders({
    status: searchParams?.status || undefined,
    search: searchParams?.q || undefined,
    page,
    pageSize: 20,
  });

  const query = (value: string, patch: Record<string, string | undefined>) => {
    const params = new URLSearchParams();
    const merged = {
      status: searchParams?.status,
      q: searchParams?.q,
      page: searchParams?.page,
      ...patch,
    };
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
          <span className="text-xs font-bold uppercase tracking-widest text-[#779B7C] block">
            STOREFRONT
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#242824] tracking-tight">
            Orders
          </h1>
          <p className="text-xs sm:text-sm text-[#6F7770] mt-0.5">
            {result.total} order{result.total === 1 ? "" : "s"} total.
          </p>
        </div>

        <form action="/admin/shop/orders" method="GET" className="relative w-full sm:w-72">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#6F7770]" />
          <input
            type="search"
            name="q"
            defaultValue={searchParams?.q ?? ""}
            placeholder="Order #, name, phone…"
            className="w-full pl-10 pr-4 py-2.5 rounded-full border border-black/10 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#104D38]"
          />
          {searchParams?.status && (
            <input type="hidden" name="status" value={searchParams.status} />
          )}
        </form>
      </div>

      {/* Status filters */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
        <Filter className="w-4 h-4 text-[#6F7770] shrink-0" />
        {STATUS_FILTERS.map((filter) => (
          <Link
            key={filter.value}
            href={query("/admin/shop/orders", {
              status: filter.value || undefined,
              page: undefined,
            })}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-colors ${
              (searchParams?.status ?? "") === filter.value
                ? "bg-[#104D38] text-white"
                : "bg-white border border-black/5 text-[#242824] hover:border-[#104D38]/40"
            }`}
          >
            {filter.label}
          </Link>
        ))}
      </div>

      {result.items.length === 0 ? (
        <EmptyState
          title="No orders found"
          description="Orders appear here as customers check out."
        />
      ) : (
        <div className="bg-white rounded-3xl border border-black/5 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[10px] font-bold uppercase tracking-wider text-[#6F7770] border-b border-black/5">
                  <th className="px-5 py-3.5">Order</th>
                  <th className="px-5 py-3.5">Customer</th>
                  <th className="px-5 py-3.5">Items</th>
                  <th className="px-5 py-3.5 text-right">Total</th>
                  <th className="px-5 py-3.5">Payment</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-black/5">
                {result.items.map((order) => (
                  <tr key={order.id} className="hover:bg-[#F8F9F6] transition-colors">
                    <td className="px-5 py-4">
                      <p className="font-bold text-[#242824]">{order.orderNumber}</p>
                      <p className="text-xs text-[#6F7770]">
                        {new Date(order.createdAt).toLocaleDateString("en-IN", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}
                      </p>
                    </td>
                    <td className="px-5 py-4">
                      <p className="font-semibold text-[#242824]">{order.contactName}</p>
                      <p className="text-xs text-[#6F7770]">
                        {order.contactPhone} · {order.pincode}
                      </p>
                    </td>
                    <td className="px-5 py-4">
                      <span className="text-[#242824]">{order.itemCount}</span>
                      {order.hasRx && (
                        <Badge tone="amber" className="ml-2">
                          Rx
                        </Badge>
                      )}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <Price paise={order.totalPaise} className="text-sm" />
                    </td>
                    <td className="px-5 py-4">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#6F7770]">
                        {order.paymentStatus}
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      <StatusPill status={order.status} />
                    </td>
                    <td className="px-5 py-4 text-right">
                      <Link
                        href={`/admin/shop/orders/${order.id}`}
                        className="text-xs font-bold text-[#104D38] hover:underline"
                      >
                        Open →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {result.totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          {page > 1 && (
            <Link
              href={query("/admin/shop/orders", { page: String(page - 1) })}
              className="px-4 py-2 rounded-full bg-white border border-black/5 text-xs font-bold"
            >
              ← Prev
            </Link>
          )}
          <span className="text-xs text-[#6F7770]">
            Page {result.page} of {result.totalPages}
          </span>
          {page < result.totalPages && (
            <Link
              href={query("/admin/shop/orders", { page: String(page + 1) })}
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
