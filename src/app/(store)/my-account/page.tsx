import React from "react";
import Link from "next/link";
import { getCurrentCustomer } from "@/lib/shop/customers";
import { listCustomerOrders, findPossibleGuestOrders } from "@/lib/shop/orders";
import { prisma } from "@/lib/db";
import { Badge, EmptyState, Price, SectionHeading } from "@/components/shop/ui";
import { ClaimOrderButton } from "@/components/shop/ClaimOrderButton";
import {
  Package,
  CalendarDays,
  FileText,
  Settings2,
  CheckCircle2,
  AlertTriangle,
  Link2,
  Sparkles,
} from "lucide-react";

export const dynamic = "force-dynamic";

function Banner({
  tone,
  children,
}: {
  tone: "good" | "bad";
  children: React.ReactNode;
}) {
  const good = tone === "good";
  return (
    <p
      role="status"
      className={`flex items-start gap-3 text-sm rounded-2xl px-4 py-3 border ${
        good
          ? "bg-[#E9F1E8] text-[#104D38] border-[#104D38]/10"
          : "bg-[#FDECEC] text-[#8A2B2B] border-[#8A2B2B]/10"
      }`}
    >
      {good ? (
        <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
      ) : (
        <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
      )}
      <span>{children}</span>
    </p>
  );
}

const QUICK_LINKS = [
  {
    href: "/my-account/orders",
    label: "Orders",
    icon: Package,
    hint: "Track, pay and review",
  },
  {
    href: "/my-account/guidance",
    label: "My Plans",
    icon: Sparkles,
    hint: "Preview, pay and unlock",
  },
  {
    href: "/my-account/appointments",
    label: "Appointments",
    icon: CalendarDays,
    hint: "Your booked consultations",
  },
  {
    href: "/my-account/prescriptions",
    label: "Prescriptions",
    icon: FileText,
    hint: "Uploads and review status",
  },
  {
    href: "/my-account/settings",
    label: "Settings",
    icon: Settings2,
    hint: "Password, email, devices",
  },
];

const ERROR_MESSAGES: Record<string, string> = {
  google_not_configured:
    "Google sign-in is not configured on this site yet. Sign in with your email and password instead.",
  google_email_mismatch:
    "You can only link a Google account that uses the same email address as your Suzzmed account.",
  google_already_linked:
    "That Google account is already linked to a different Suzzmed account.",
  link_failed: "Could not link the Google account. Please try again.",
  oauth_failed: "Google sign-in failed. Please try again.",
};

export default async function MyAccountOverviewPage({
  searchParams,
}: {
  searchParams: { verify?: string; reset?: string; linked?: string; error?: string };
}) {
  const customer = await getCurrentCustomer();
  if (!customer) return null; // layout already redirects

  const [orders, orderCount, possibleOrders] = await Promise.all([
    listCustomerOrders(customer.id),
    prisma.order.count({ where: { customerId: customer.id } }),
    customer.emailVerified ? findPossibleGuestOrders(customer.id) : [],
  ]);
  const recent = orders.slice(0, 3);

  return (
    <div className="space-y-8">
      {searchParams.verify === "success" && (
        <Banner tone="good">
          Your email address is verified — checkout is unlocked.
        </Banner>
      )}
      {searchParams.reset === "1" && (
        <Banner tone="good">
          Your password was reset. Every other device was signed out.
        </Banner>
      )}
      {searchParams.linked === "1" && (
        <Banner tone="good">Your Google account is now linked.</Banner>
      )}
      {searchParams.error && (
        <Banner tone="bad">
          {ERROR_MESSAGES[searchParams.error] ??
            "Something went wrong. Please try again."}
        </Banner>
      )}
      {!customer.emailVerified && (
        <Banner tone="bad">
          Your email address is not verified yet, so checkout is locked. Open
          the link we emailed you, or resend it from{" "}
          <Link href="/my-account/settings" className="font-semibold underline">
            Settings
          </Link>
          .
        </Banner>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {QUICK_LINKS.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="bg-white rounded-3xl p-5 border border-black/5 shadow-sm hover:shadow-md transition-shadow space-y-2"
          >
            <span className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#E9F1E8] text-[#104D38]">
              <item.icon className="w-4 h-4" aria-hidden="true" />
            </span>
            <p className="font-semibold text-sm text-[#242824]">{item.label}</p>
            <p className="text-xs text-[#6A716B]">{item.hint}</p>
          </Link>
        ))}
      </div>

      <div className="flex items-center justify-between gap-4">
        <SectionHeading
          eyebrow="Recent activity"
          title="Your latest orders"
          description={`${orderCount} order(s) on your account.`}
        />
        <Link
          href="/my-account/orders"
          className="text-sm font-semibold text-[#104D38] hover:underline"
        >
          View all →
        </Link>
      </div>

      {recent.length === 0 ? (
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
          {recent.map((order) => (
            <Link
              key={order.id}
              href={`/my-account/orders/${order.id}`}
              className="block bg-white rounded-3xl p-6 border border-black/5 shadow-sm hover:shadow-md transition-shadow"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-[#242824]">
                      Order #{order.orderNumber}
                    </span>
                    <Badge tone="gray">{order.status}</Badge>
                    <Badge tone="sand">{order.paymentStatus}</Badge>
                  </div>
                  <p className="text-xs text-[#6A716B]">
                    {new Date(order.createdAt).toLocaleDateString()} ·{" "}
                    {order.itemCount} item(s)
                  </p>
                </div>
                <Price paise={order.totalPaise} />
              </div>
            </Link>
          ))}
        </div>
      )}

      {possibleOrders.length > 0 && (
        <div className="bg-white rounded-3xl p-6 border border-black/5 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#FBF3DD] text-[#8A6D1A]">
              <Link2 className="w-4 h-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-semibold text-[#242824]">
                Possible past orders
              </h2>
              <p className="text-xs text-[#6A716B]">
                Placed as a guest with your email — the name or phone did not
                match, so we never add them automatically. Add one only if it
                is yours.
              </p>
            </div>
          </div>
          <div className="space-y-3">
            {possibleOrders.map((order) => (
              <div
                key={order.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-black/5 px-4 py-3"
              >
                <div>
                  <p className="text-sm font-semibold text-[#242824]">
                    #{order.orderNumber} · {order.contactName}
                  </p>
                  <p className="text-xs text-[#6A716B]">
                    {new Date(order.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex items-center gap-4">
                  <Price paise={order.totalPaise} />
                  <ClaimOrderButton orderId={order.id} />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
