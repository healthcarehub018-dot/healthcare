import React from "react";
import { pageMetadata } from "@/lib/seo";
import { getCurrentCustomer } from "@/lib/shop/customers";
import { CheckoutGate } from "@/components/shop/CheckoutGate";

export const metadata = pageMetadata({
  title: "Checkout",
  description: "Complete your Suzzmed order — delivery, prescription and payment.",
  path: "/checkout",
  noindex: true,
});

export const dynamic = "force-dynamic";

/**
 * Checkout requires a signed-in customer with a verified email (guest
 * checkout is disabled). The gate below renders the sign-in / verification
 * walls; /api/checkout independently enforces both conditions server-side.
 */
export default async function CheckoutLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const customer = await getCurrentCustomer();

  return (
    <CheckoutGate
      googleAuthEnabled={Boolean(process.env.GOOGLE_CLIENT_ID)}
      customer={
        customer
          ? {
              id: customer.id,
              name: customer.name,
              email: customer.email,
              emailVerified: customer.emailVerified,
              provider: customer.provider,
            }
          : null
      }
    >
      {children}
    </CheckoutGate>
  );
}
