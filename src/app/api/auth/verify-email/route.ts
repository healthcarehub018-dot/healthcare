/**
 * GET /api/auth/verify-email?token=… — consumes a single-use verification
 * token, marks the email verified, links clear historical guest orders
 * (audited — see src/lib/shop/orders.ts), then redirects with a status.
 *
 * The raw token exists only in the emailed link; the database stores its
 * SHA-256 hash. An invalid/expired/already-used token never errors — it
 * simply reports `invalid` (no information leak either way).
 */
import { NextRequest, NextResponse } from "next/server";
import { consumeAuthToken } from "@/lib/shop/auth-tokens";
import { prisma } from "@/lib/db";
import { claimGuestOrders } from "@/lib/shop/orders";
import { getCurrentCustomer } from "@/lib/shop/customers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const token = request.nextUrl.searchParams.get("token") ?? "";

  const customerId = await consumeAuthToken(token, "EMAIL_VERIFICATION");
  if (!customerId) {
    return NextResponse.redirect(
      new URL("/account?verify=invalid", origin),
      303
    );
  }

  try {
    const customer = await prisma.customer.findUnique({
      where: { id: customerId },
    });
    if (!customer || !customer.active) {
      return NextResponse.redirect(
        new URL("/account?verify=invalid", origin),
        303
      );
    }
    if (!customer.emailVerified) {
      await prisma.customer.update({
        where: { id: customer.id },
        data: { emailVerified: new Date() },
      });
      // First verification is the trust moment for historical data: link
      // clear guest orders now (ambiguous ones stay unlinked, flagged in the
      // dashboard for an explicit claim). Audited inside claimGuestOrders.
      await claimGuestOrders(customer.id, customer.email);
    }
  } catch (error) {
    console.error("verify email error:", error);
    return NextResponse.redirect(new URL("/account?verify=invalid", origin), 303);
  }

  // Send the user where they belong: straight to the dashboard when the
  // browser is already signed in, otherwise to the sign-in page.
  const session = await getCurrentCustomer();
  const target = session ? "/my-account?verify=success" : "/account?verify=success";
  return NextResponse.redirect(new URL(target, origin), 303);
}
