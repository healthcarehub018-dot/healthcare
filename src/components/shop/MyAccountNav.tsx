"use client";

/**
 * Section navigation for the My Suzzmed dashboard. Client-side only so the
 * active pill follows the path; the auth gate lives in the server layout.
 */
import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CheckCircle2, AlertTriangle } from "lucide-react";

const NAV_ITEMS = [
  { label: "Overview", href: "/my-account" },
  { label: "Orders", href: "/my-account/orders" },
  { label: "My Plans", href: "/my-account/guidance" },
  { label: "Appointments", href: "/my-account/appointments" },
  { label: "Assessments", href: "/my-account/assessments" },
  { label: "Addresses", href: "/my-account/addresses" },
  { label: "Prescriptions", href: "/my-account/prescriptions" },
  { label: "Requests", href: "/my-account/requests" },
  { label: "Settings", href: "/my-account/settings" },
];

export function MyAccountNav({
  name,
  email,
  emailVerified,
}: {
  name: string;
  email: string;
  emailVerified: boolean;
}) {
  const pathname = usePathname();

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold tracking-[0.18em] uppercase text-[#104D38]">
            My Suzzmed
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#242824] mt-1">
            Hello, {name.split(" ")[0]}
          </h1>
          <p className="text-sm text-[#6A716B] mt-1 flex flex-wrap items-center gap-2">
            <span>{email}</span>
            {emailVerified ? (
              <span className="inline-flex items-center gap-1 text-[#104D38] bg-[#E9F1E8] rounded-full px-2 py-0.5 text-[11px] font-semibold">
                <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                Verified
              </span>
            ) : (
              <Link
                href="/my-account/settings"
                className="inline-flex items-center gap-1 text-[#8A6D1A] bg-[#FBF3DD] rounded-full px-2 py-0.5 text-[11px] font-semibold hover:underline"
              >
                <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                Email unverified — fix
              </Link>
            )}
          </p>
        </div>
        <Link
          href="/shop"
          className="text-sm font-semibold text-[#104D38] hover:underline self-start sm:self-auto"
        >
          ← Back to shop
        </Link>
      </div>

      <nav
        aria-label="Account sections"
        className="flex gap-2 overflow-x-auto pb-1 -mx-4 px-4 sm:mx-0 sm:px-0"
      >
        {NAV_ITEMS.map((item) => {
          const active =
            item.href === "/my-account"
              ? pathname === item.href
              : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`shrink-0 px-4 py-2 rounded-full text-sm font-semibold transition-colors ${
                active
                  ? "bg-[#104D38] text-white"
                  : "bg-white text-[#5C635C] border border-black/5 hover:text-[#242824]"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
