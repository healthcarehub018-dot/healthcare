"use client";

/**
 * Slide-over cart drawer — the "cart experience" opened from any cart
 * affordance (header icon, sticky bar). Shows image/name/qty/price/line
 * total with +/- and remove controls, the subtotal, and a prominent
 * checkout action. Empty state offers Continue Shopping.
 *
 * Accessibility: ESC closes, backdrop click closes, focus moves into the
 * panel on open and returns to the trigger on close, background scroll is
 * locked while open.
 */
import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Minus, Plus, ShoppingBag, Trash2, X } from "lucide-react";
import { useCart } from "./CartProvider";
import { Price, ProductImage } from "./ui";
import type { LineItemType } from "@/lib/shop/types";

export function CartDrawer() {
  const {
    cart,
    loading,
    error,
    isCartOpen,
    closeCart,
    updateItem,
    removeItem,
  } = useCart();
  const [visible, setVisible] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  // Slide-in: render first, then flip the transform on the next frame.
  // The cleanup restores scroll + focus even if the drawer unmounts on a
  // route change, so the page never gets stuck with body overflow hidden.
  useEffect(() => {
    if (!isCartOpen) return undefined;
    const trigger = document.activeElement as HTMLElement | null;
    const raf = requestAnimationFrame(() => setVisible(true));
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => {
      cancelAnimationFrame(raf);
      document.body.style.overflow = "unset";
      setVisible(false);
      trigger?.focus?.();
    };
  }, [isCartOpen]);

  // ESC closes.
  useEffect(() => {
    if (!isCartOpen) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeCart();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isCartOpen, closeCart]);

  if (!isCartOpen) return null;

  const items = cart?.items ?? [];
  const isEmpty = !loading && items.length === 0;

  const handleQty = async (itemType: LineItemType, itemId: string, nextQty: number) => {
    setBusyId(itemId);
    setActionError(null);
    const err =
      nextQty <= 0
        ? await removeItem(itemType, itemId)
        : await updateItem(itemType, itemId, nextQty);
    if (err) setActionError(err);
    setBusyId(null);
  };

  const handleRemove = async (itemType: LineItemType, itemId: string) => {
    setBusyId(itemId);
    setActionError(null);
    const err = await removeItem(itemType, itemId);
    if (err) setActionError(err);
    setBusyId(null);
  };

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label="Shopping cart">
      {/* Backdrop */}
      <div
        className={`absolute inset-0 bg-black/50 backdrop-blur-sm transition-opacity duration-300 ${
          visible ? "opacity-100" : "opacity-0"
        }`}
        onClick={closeCart}
        aria-hidden="true"
      />

      {/* Panel */}
      <div
        className={`absolute inset-y-0 right-0 w-full max-w-md bg-[#F8F9F6] shadow-2xl flex flex-col transition-transform duration-300 ease-out ${
          visible ? "translate-x-0" : "translate-x-full"
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 bg-white border-b border-black/5">
          <h2 className="text-base font-semibold text-[#242824] flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-[#104D38]" />
            Your Cart
            {cart && (
              <span className="text-xs font-bold text-[#6F7770] tabular-nums">
                ({cart.totals.itemCount} item{cart.totals.itemCount === 1 ? "" : "s"})
              </span>
            )}
          </h2>
          <button
            ref={closeRef}
            type="button"
            onClick={closeCart}
            aria-label="Close cart"
            className="w-10 h-10 rounded-full flex items-center justify-center text-[#242824] hover:bg-[#E9F1E8] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 space-y-3">
          {(error || actionError) && (
            <div
              className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800"
              role="alert"
            >
              {actionError || error}
            </div>
          )}

          {loading && !cart && (
            <div className="animate-pulse space-y-3">
              <div className="h-24 bg-white rounded-3xl border border-black/5" />
              <div className="h-24 bg-white rounded-3xl border border-black/5" />
            </div>
          )}

          {isEmpty && (
            <div className="text-center py-14 space-y-4">
              <div className="w-14 h-14 mx-auto rounded-full bg-[#E9F1E8] flex items-center justify-center">
                <ShoppingBag className="w-6 h-6 text-[#104D38]" />
              </div>
              <div>
                <p className="font-semibold text-[#242824]">Your cart is empty</p>
                <p className="text-sm text-[#6F7770] mt-1">
                  Add meals or pharmacy essentials to get started.
                </p>
              </div>
              <Link
                href="/shop"
                onClick={closeCart}
                className="inline-flex items-center px-6 py-3 rounded-full bg-[#104D38] text-white text-sm font-semibold hover:bg-[#175840] transition-colors"
              >
                Continue Shopping
              </Link>
            </div>
          )}

          {items.map((item) => {
            const isPendingLine = item.pending === true;
            const isBusy = busyId === item.itemId;
            const href =
              item.itemType === "MEAL"
                ? `/shop/meals/${item.slug ?? ""}`
                : `/shop/products/${item.slug ?? ""}`;
            return (
              <div
                key={`${item.itemType}-${item.itemId}`}
                className={`bg-white rounded-3xl p-3 border border-black/5 shadow-sm flex gap-3 ${
                  isPendingLine ? "opacity-80" : ""
                }`}
              >
                <Link href={href} onClick={closeCart} className="shrink-0">
                  <ProductImage
                    src={item.image}
                    alt={item.name}
                    className="w-20 h-20 rounded-2xl"
                  />
                </Link>

                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      href={href}
                      onClick={closeCart}
                      className="text-sm font-semibold text-[#242824] hover:text-[#104D38] truncate leading-snug"
                    >
                      {item.name}
                    </Link>
                    <button
                      type="button"
                      disabled={isPendingLine || isBusy}
                      onClick={() => handleRemove(item.itemType, item.itemId)}
                      className="p-1.5 -mt-1 -mr-1 text-[#6F7770] hover:text-red-700 disabled:opacity-40 shrink-0"
                      aria-label={`Remove ${item.name}`}
                      title={isPendingLine ? "Adding…" : "Remove item"}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between mt-2 gap-2">
                    <div className="inline-flex items-center rounded-full border border-black/10 bg-[#F8F9F6] p-0.5">
                      <button
                        type="button"
                        disabled={isPendingLine || isBusy || item.quantity <= 1}
                        onClick={() => handleQty(item.itemType, item.itemId, item.quantity - 1)}
                        className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white disabled:opacity-40"
                        aria-label={`Decrease quantity of ${item.name}`}
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-7 text-center text-sm font-semibold tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        disabled={isPendingLine || isBusy}
                        onClick={() => handleQty(item.itemType, item.itemId, item.quantity + 1)}
                        className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white disabled:opacity-40"
                        aria-label={`Increase quantity of ${item.name}`}
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="text-right">
                      {isPendingLine && (
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-[#104D38]">
                          Adding…
                        </span>
                      )}
                      <Price paise={item.lineTotalPaise} className="text-sm font-semibold" />
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="border-t border-black/5 bg-white px-5 py-4 space-y-3">
          <div className="flex items-center justify-between text-sm">
            <span className="text-[#6F7770]">
              Subtotal ({cart?.totals.itemCount ?? 0} item
              {(cart?.totals.itemCount ?? 0) === 1 ? "" : "s"})
            </span>
            <Price
              paise={cart?.totals.sellableSubtotalPaise ?? 0}
              className="font-semibold text-[#242824]"
            />
          </div>
          <p className="text-xs text-[#6F7770]">
            Delivery fee is calculated at checkout based on your PIN code.
          </p>

          {isEmpty ? (
            <div
              aria-disabled="true"
              className="w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-full bg-[#104D38] text-white text-sm font-semibold opacity-40 cursor-not-allowed"
            >
              Proceed to Checkout
              <ArrowRight className="w-4 h-4" />
            </div>
          ) : (
            <Link
              href="/checkout"
              onClick={closeCart}
              className="w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-full bg-[#104D38] text-white text-sm font-semibold hover:bg-[#175840] shadow-sm transition-colors"
            >
              Proceed to Checkout
              <ArrowRight className="w-4 h-4" />
            </Link>
          )}

          <Link
            href="/cart"
            onClick={closeCart}
            className="w-full block text-center text-xs font-semibold text-[#6F7770] hover:text-[#104D38] py-1"
          >
            View full cart
            <span className="sr-only"> (opens the cart page)</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
