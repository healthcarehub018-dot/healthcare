import React from "react";
import { formatDate } from "@/lib/format";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentCustomer } from "@/lib/shop/customers";
import { listCustomerOrders } from "@/lib/shop/orders";
import { Badge, EmptyState, Price, SectionHeading } from "@/components/shop/ui";

export const dynamic = "force-dynamic";

export default async function AccountOrdersPage() {
  const customer = await getCurrentCustomer();
  if (!customer) redirect("/account");

  const orders = await listCustomerOrders(customer.id);

  return (
    <div className="max-w-medvi mx-auto w-full px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8">
      <div className="flex items-center justify-between gap-4">
        <SectionHeading
          eyebrow="Order History"
          title="Your Orders"
          description="Track status, payment verification, and delivery progress."
        />
        <Link
          href="/account"
          className="text-sm font-semibold text-[#104D38] hover:underline"
        >
          ← Back to Account
        </Link>
      </div>

      {orders.length === 0 ? (
        <EmptyState
          title="No orders yet"
          description="When you place an order, it will appear here."
          action={
            <Link
              href="/shop"
              className="inline-flex items-center px-6 py-3 rounded-full bg-[#104D38] text-white text-sm font-semibold hover:bg-[#175840]"
            >
              Browse Shop
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <Link
              key={order.id}
              href={`/account/orders/${order.id}`}
              className="block bg-white rounded-3xl p-6 border border-black/5 shadow-sm hover:shadow-md transition-shadow"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[#242824]">
                      Order #{order.orderNumber}
                    </span>
                    <Badge tone="gray">{order.status}</Badge>
                    <Badge tone="sand">{order.paymentStatus}</Badge>
                  </div>
                  <p className="text-xs text-[#6A716B]">
                    Placed on {formatDate(order.createdAt)} · {order.itemCount}{" "}
                    item(s)
                  </p>
                </div>
                <Price paise={order.totalPaise} />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
