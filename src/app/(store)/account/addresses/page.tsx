import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentCustomer } from "@/lib/shop/customers";
import { deleteAddressAction } from "@/actions/customer";
import { Badge, EmptyState, SectionHeading } from "@/components/shop/ui";

export const dynamic = "force-dynamic";

export default async function AccountAddressesPage() {
  const customer = await getCurrentCustomer();
  if (!customer) redirect("/account");

  const addresses = await prisma.deliveryAddress.findMany({
    where: { customerId: customer.id },
    orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
  });

  return (
    <div className="max-w-medvi mx-auto w-full px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8">
      <div className="flex items-center justify-between gap-4">
        <SectionHeading
          eyebrow="Delivery"
          title="Saved Addresses"
          description="Addresses saved from your orders appear here."
        />
        <Link
          href="/account"
          className="text-sm font-semibold text-[#104D38] hover:underline"
        >
          ← Back to Account
        </Link>
      </div>

      {addresses.length === 0 ? (
        <EmptyState
          title="No saved addresses"
          description="Your delivery addresses will be saved here when you place an order."
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          {addresses.map((addr) => (
            <div
              key={addr.id}
              className="bg-white rounded-3xl p-6 border border-black/5 shadow-sm space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#242824]">{addr.fullName}</span>
                {addr.isDefault && <Badge tone="gray">Default</Badge>}
              </div>
              <p className="text-sm text-[#6F7770]">
                {addr.line1}
                {addr.line2 ? `, ${addr.line2}` : ""}
              </p>
              <p className="text-sm text-[#6F7770]">
                {addr.city}, {addr.state} — {addr.pincode}
              </p>
              <p className="text-xs text-[#6F7770]">Phone: {addr.phone}</p>
              <form
                action={async () => {
                  "use server";
                  await deleteAddressAction(addr.id);
                }}
                className="pt-2"
              >
                <button
                  type="submit"
                  className="text-xs font-semibold text-red-700 hover:underline"
                >
                  Remove
                </button>
              </form>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
