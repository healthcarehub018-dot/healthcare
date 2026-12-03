"use client";

/**
 * Add-to-cart control with quantity support.
 * Optimistic UI: local "Added" confirmation only after the server confirms
 * (the server response carries the authoritative cart).
 */
import React, { useState } from "react";
import { Check, Plus, ShoppingCart } from "lucide-react";
import { useCart } from "./CartProvider";
import { ShopButton, Spinner } from "./ui";
import type { LineItemType } from "@/lib/shop/types";

export function AddToCartButton({
  itemType,
  itemId,
  name,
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
    if (state === "adding" || disabled) return;
    setState("adding");
    setError(null);
    const failure = await addItem(itemType, itemId, quantity);
    if (failure) {
      setError(failure);
      setState("idle");
      return;
    }
    setState("added");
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
        disabled={state === "adding"}
        className="w-full"
        aria-live="polite"
      >
        {state === "adding" ? (
          <Spinner />
        ) : state === "added" ? (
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
