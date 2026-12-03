"use client";

/**
 * Shop sub-navigation — a slim secondary bar below the main header, shown
 * only on storefront catalogue pages. Carries the Meals / Medicines /
 * Wellness links and a compact search box, so the global header stays
 * exactly as it is.
 */
import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SearchBar } from "./SearchBar";

const SUBNAV_LINKS = [
  { label: "Shop Home", href: "/shop" },
  { label: "Meals", href: "/shop/meals" },
  { label: "Medicines", href: "/shop/medicines" },
  { label: "Wellness", href: "/shop/medicines?category=wellness" },
];

const SHOW_ON = ["/shop", "/cart", "/checkout", "/account"];

export function ShopSubnav() {
  const pathname = usePathname();
  const visible = SHOW_ON.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
  if (!visible) return null;

  return (
    <div className="bg-white border-b border-black/5">
      <div className="max-w-medvi mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-col sm:flex-row sm:items-center gap-3">
        <nav
          aria-label="Shop categories"
          className="flex items-center gap-1 overflow-x-auto no-scrollbar -mx-1"
        >
          {SUBNAV_LINKS.map((link) => {
            const active =
              link.href === "/shop"
                ? pathname === "/shop"
                : pathname === link.href || pathname.startsWith(`${link.href.split("?")[0]}/`);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`px-3.5 py-1.5 rounded-full text-sm font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? "bg-[#104D38] text-white"
                    : "text-[#242824] hover:bg-[#E9F1E8] hover:text-[#104D38]"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
        <div className="sm:ml-auto sm:w-72 lg:w-80">
          <SearchBar />
        </div>
      </div>
    </div>
  );
}
