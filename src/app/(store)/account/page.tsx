import React from "react";
import Link from "next/link";
import { getCurrentCustomer } from "@/lib/shop/customers";
import { logoutAction } from "@/actions/customer";
import { CustomerAuthForm } from "@/components/shop/CustomerAuthForm";
import { SectionHeading } from "@/components/shop/ui";
import { Package, MapPin, FileText, LogOut } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const customer = await getCurrentCustomer();

  if (!customer) {
    return (
      <div className="max-w-medvi mx-auto w-full px-4 sm:px-6 lg:px-8 py-12 space-y-8">
        <div className="text-center max-w-md mx-auto">
          <SectionHeading
            eyebrow="Customer Account"
            title="Sign in to Suzzmed"
            description="Track your orders, manage delivery addresses, and view your prescriptions."
          />
        </div>
        <CustomerAuthForm />
      </div>
    );
  }

  return (
    <div className="max-w-medvi mx-auto w-full px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <SectionHeading
          eyebrow="My Account"
          title={`Welcome, ${customer.name}`}
          description={customer.email}
        />
        <form action={logoutAction}>
          <button
            type="submit"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white border border-black/10 text-sm font-semibold text-[#242824] hover:bg-[#E9F1E8]"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </form>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
        <Link
          href="/account/orders"
          className="bg-white rounded-3xl p-6 border border-black/5 shadow-sm hover:shadow-md transition-shadow space-y-2"
        >
          <Package className="w-6 h-6 text-[#104D38]" />
          <h2 className="text-lg font-semibold text-[#242824]">Orders</h2>
          <p className="text-sm text-[#6F7770]">
            View order history, payment status, and delivery updates.
          </p>
        </Link>

        <Link
          href="/account/addresses"
          className="bg-white rounded-3xl p-6 border border-black/5 shadow-sm hover:shadow-md transition-shadow space-y-2"
        >
          <MapPin className="w-6 h-6 text-[#104D38]" />
          <h2 className="text-lg font-semibold text-[#242824]">Saved Addresses</h2>
          <p className="text-sm text-[#6F7770]">
            Manage your delivery locations and default PIN codes.
          </p>
        </Link>

        <Link
          href="/account/prescriptions"
          className="bg-white rounded-3xl p-6 border border-black/5 shadow-sm hover:shadow-md transition-shadow space-y-2"
        >
          <FileText className="w-6 h-6 text-[#104D38]" />
          <h2 className="text-lg font-semibold text-[#242824]">Prescriptions</h2>
          <p className="text-sm text-[#6F7770]">
            Check verification status of uploaded prescriptions.
          </p>
        </Link>
      </div>
    </div>
  );
}
