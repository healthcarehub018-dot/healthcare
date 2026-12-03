"use client";

/**
 * Header cart link with a live item count badge.
 * Renders inside the existing marketing Header via its additive `trailing`
 * prop, so no existing page output changes.
 */
import React from "react";
import Link from "next/link";
import { ShoppingCart } from "lucide-react";
import { useCart } from "./CartProvider";

export function CartLink({ className }: { className?: string }) {
  const { count, loading } = useCart();
  return (
    <Link
      href="/cart"
      aria-label={`Cart, ${count} item${count === 1 ? "" : "s"}`}
      className={
        className ??
        "relative inline-flex items-center justify-center w-10 h-10 rounded-full hover:bg-[#E9F1E8] transition-colors text-[#242824]"
      }
    >
      <ShoppingCart className="w-5 h-5" />
      {!loading && count > 0 && (
        <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#104D38] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}
