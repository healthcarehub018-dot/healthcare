"use client";

/**
 * Detail-page add-to-cart with quantity selection.
 *
 * A compact stepper (1..max) sits beside the existing Add button, which keeps
 * its instant "Added" acknowledgement. max respects remaining stock when the
 * product is stock-managed, otherwise the server's per-line cap (20).
 */
import React, { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { AddToCartButton } from "./AddToCartButton";
import type { LineItemType } from "@/lib/shop/types";

const MAX_LINE_QUANTITY = 20; // mirrors the server-side cart clamp

export function QuantityAddToCart({
  itemType,
  itemId,
  name,
  image,
  pricePaise,
  slug,
  stock,
  disabled,
  disabledReason,
}: {
  itemType: LineItemType;
  itemId: string;
  name: string;
  image?: string | null;
  pricePaise: number;
  slug?: string | null;
  /** Remaining stock for stock-managed products (null = unlimited). */
  stock?: number | null;
  disabled?: boolean;
  disabledReason?: string;
}) {
  const max =
    stock != null && stock > 0 ? Math.min(stock, MAX_LINE_QUANTITY) : MAX_LINE_QUANTITY;
  const [qty, setQty] = useState(1);
  const clamp = (value: number) => Math.min(Math.max(value, 1), max);

  return (
    <div className="flex items-stretch gap-3">
      <div
        className="inline-flex items-center rounded-full border border-black/10 bg-white h-11 px-1"
        role="group"
        aria-label="Quantity"
      >
        <button
          type="button"
          onClick={() => setQty((q) => clamp(q - 1))}
          disabled={disabled || qty <= 1}
          aria-label="Decrease quantity"
          className="w-9 h-9 rounded-full flex items-center justify-center text-[#242824] hover:bg-[#E9F1E8] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          <Minus className="w-4 h-4" />
        </button>
        <span
          className="w-8 text-center text-sm font-bold tabular-nums text-[#242824]"
          aria-live="polite"
        >
          {qty}
        </span>
        <button
          type="button"
          onClick={() => setQty((q) => clamp(q + 1))}
          disabled={disabled || qty >= max}
          aria-label="Increase quantity"
          className="w-9 h-9 rounded-full flex items-center justify-center text-[#242824] hover:bg-[#E9F1E8] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>
      <AddToCartButton
        itemType={itemType}
        itemId={itemId}
        name={name}
        image={image}
        pricePaise={pricePaise}
        slug={slug}
        quantity={qty}
        disabled={disabled}
        disabledReason={disabledReason}
        className="flex-1"
      />
    </div>
  );
}
