"use client";

/**
 * Add-to-cart control with quantity support.
 *
 * Instant feedback: the button flips to "Added" the moment it is clicked and
 * the cart badge bumps optimistically. The request still runs in the
 * background; if the server rejects it the button reverts and the error is
 * shown, so the server stays authoritative for the actual cart.
 */
import React, { useState } from "react";
import { Check, Plus, ShoppingCart } from "lucide-react";
import { useCart } from "./CartProvider";
import { ShopButton } from "./ui";
import type { LineItemType } from "@/lib/shop/types";

export function AddToCartButton({
  itemType,
  itemId,
  name,
  image,
  pricePaise,
  slug,
  quantity = 1,
  disabled,
  disabledReason,
  size = "md",
  className,
  compact = false,
}: {
  itemType: LineItemType;
  itemId: string;
  name: string;
  /** Display metadata for the optimistic cart line (before server responds). */
  image?: string | null;
  pricePaise?: number;
  slug?: string | null;
  quantity?: number;
  disabled?: boolean;
  disabledReason?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
  compact?: boolean;
}) {
  const { addItem } = useCart();
  const [state, setState] = useState<"idle" | "adding" | "added">("idle");
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    if (state !== "idle" || disabled) return;
    // Instant acknowledgement — no spinner, no waiting for the round trip.
    setState("added");
    setError(null);
    const failure = await addItem(itemType, itemId, quantity, {
      name,
      image: image ?? null,
      slug: slug ?? null,
      // Fallback keeps the pseudo line's price sane if a caller omits it;
      // the server response replaces it immediately anyway.
      unitPricePaise: pricePaise ?? 0,
    });
    if (failure) {
      // Server rejected it: roll the button back and surface the reason.
      setError(failure);
      setState("idle");
      return;
    }
    window.setTimeout(() => setState("idle"), 1600);
  }

  if (disabled) {
    return (
      <div className={className}>
        <ShopButton
          size={size}
          variant="outline"
          disabled
          title={disabledReason}
          className="w-full opacity-60 cursor-not-allowed"
        >
          {disabledReason ?? "Unavailable"}
        </ShopButton>
      </div>
    );
  }

  return (
    <div className={className}>
      <ShopButton
        size={size}
        onClick={handleClick}
        disabled={state !== "idle"}
        className="w-full"
        aria-live="polite"
      >
        {state === "added" ? (
          <>
            <Check className="w-4 h-4" /> Added
          </>
        ) : compact ? (
          <>
            <Plus className="w-4 h-4" /> Add
          </>
        ) : (
          <>
            <ShoppingCart className="w-4 h-4" /> Add to cart
          </>
        )}
      </ShopButton>
      {error && (
        <p className="text-xs text-red-600 mt-2 text-center" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
