import React from "react";
import { formatDateTime } from "@/lib/format";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentCustomer } from "@/lib/shop/customers";
import { getCustomerOrder } from "@/lib/shop/orders";
import { Badge, Price, SectionHeading } from "@/components/shop/ui";

export const dynamic = "force-dynamic";

export default async function AccountOrderDetailPage({
  params,
}: {
  params: { id: string };
}) {
  const customer = await getCurrentCustomer();
  if (!customer) redirect("/account");

  const order = await getCustomerOrder(params.id, customer.id);
  if (!order) notFound();

  return (
    <div className="max-w-4xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8">
      <div className="flex items-center justify-between gap-4">
        <SectionHeading
          eyebrow="Order Details"
          title={`Order #${order.orderNumber}`}
          description={`Placed on ${formatDateTime(order.createdAt)}`}
        />
        <Link
          href="/account/orders"
          className="text-sm font-semibold text-[#104D38] hover:underline"
        >
          ← All Orders
        </Link>
      </div>

      <div className="flex flex-wrap gap-2">
        <Badge tone="gray">Order: {order.status}</Badge>
        <Badge tone="sand">Payment: {order.paymentStatus}</Badge>
      </div>

      <div className="bg-white rounded-3xl p-6 border border-black/5 shadow-sm space-y-4">
        <h2 className="text-lg font-semibold text-[#242824]">Items</h2>
        <div className="divide-y divide-black/5">
          {order.items.map((item) => (
            <div key={item.id} className="py-3 flex items-center justify-between gap-4">
              <div>
                <p className="font-medium text-[#242824]">{item.name}</p>
                <p className="text-xs text-[#6A716B]">
                  Qty: {item.quantity} × <Price paise={item.unitPricePaise} className="text-sm" />
                </p>
              </div>
              <Price paise={item.lineTotalPaise} className="text-sm" />
            </div>
          ))}
        </div>

        <div className="pt-4 border-t border-black/5 space-y-1.5 text-sm">
          <div className="flex justify-between text-[#6A716B]">
            <span>Subtotal</span>
            <Price paise={order.subtotalPaise} className="text-sm" />
          </div>
          {order.discountPaise > 0 && (
            <div className="flex justify-between text-[#104D38]">
              <span>Discount</span>
              <span>-<Price paise={order.discountPaise} className="text-sm" /></span>
            </div>
          )}
          <div className="flex justify-between text-[#6A716B]">
            <span>Delivery</span>
            <Price paise={order.deliveryFeePaise} className="text-sm" />
          </div>
          <div className="flex justify-between font-semibold text-[#242824] pt-2 border-t border-black/5">
            <span>Total</span>
            <Price paise={order.totalPaise} />
          </div>
        </div>
      </div>
    </div>
  );
}
