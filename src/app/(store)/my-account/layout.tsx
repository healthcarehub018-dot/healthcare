import React from "react";
import { redirect } from "next/navigation";
import { pageMetadata } from "@/lib/seo";
import { getCurrentCustomer } from "@/lib/shop/customers";
import { MyAccountNav } from "@/components/shop/MyAccountNav";

export const metadata = pageMetadata({
  title: "My Suzzmed",
  description: "Your Suzzmed orders, appointments, addresses and settings.",
  path: "/my-account",
  noindex: true,
});

export const dynamic = "force-dynamic";

/**
 * My Suzzmed customer dashboard. Private records — never indexed. The auth
 * gate is server-side: no session → the sign-in page.
 */
export default async function MyAccountLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const customer = await getCurrentCustomer();
  if (!customer) redirect("/account");

  return (
    <div className="max-w-medvi mx-auto w-full px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8">
      <MyAccountNav
        name={customer.name}
        email={customer.email}
        emailVerified={customer.emailVerified}
      />
      {children}
    </div>
  );
}
