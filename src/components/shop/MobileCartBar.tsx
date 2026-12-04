"use client";

/**
 * Sticky mobile cart bar (lg and below): always-visible item count + live
 * subtotal with a "View cart" action that opens the drawer — one tap to the
 * cart, two to checkout. Hidden on /cart and /checkout so it never covers
 * those screens, and a spacer keeps the footer clear of it.
 */
import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShoppingBag } from "lucide-react";
import { useCart } from "./CartProvider";
import { formatINR } from "@/lib/shop/money";

export function MobileCartBar() {
  const pathname = usePathname();
  const { cart, count, loading, openCart } = useCart();

  const hidden =
    loading ||
    count === 0 ||
    pathname === "/cart" ||
    pathname.startsWith("/checkout");

  if (hidden) return null;

  return (
    <>
      {/* Spacer so the fixed bar never covers the footer's last content */}
      <div className="h-16 lg:hidden" aria-hidden="true" />
      <div className="fixed bottom-0 inset-x-0 z-30 lg:hidden px-3 pb-3 pointer-events-none">
        <div className="pointer-events-auto bg-[#104D38] text-white rounded-full shadow-lg shadow-black/15 flex items-center gap-3 pl-4 pr-2 py-2 border border-white/10">
          <button
            type="button"
            onClick={openCart}
            className="flex items-center gap-2.5 flex-1 min-w-0 text-left"
            aria-label={`Open cart, ${count} item${count === 1 ? "" : "s"}, total ${
              cart ? formatINR(cart.totals.sellableSubtotalPaise) : ""
            }`}
          >
            <span className="relative shrink-0">
              <ShoppingBag className="w-5 h-5" />
              <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-white text-[#104D38] text-[10px] font-bold flex items-center justify-center tabular-nums">
                {count > 99 ? "99+" : count}
              </span>
            </span>
            <span className="min-w-0">
              <span className="block text-[11px] text-white/70 leading-none">
                {count} item{count === 1 ? "" : "s"} · View cart
              </span>
              <span className="block text-sm font-bold leading-tight truncate">
                {cart ? formatINR(cart.totals.sellableSubtotalPaise) : ""}
              </span>
            </span>
          </button>
          <Link
            href="/checkout"
            className="shrink-0 bg-white text-[#104D38] text-xs font-bold px-4 py-2.5 rounded-full hover:bg-[#E9F1E8] transition-colors"
          >
            Checkout
          </Link>
        </div>
      </div>
    </>
  );
}
