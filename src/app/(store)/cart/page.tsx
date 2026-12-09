"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Trash2, Plus, Minus, ShoppingBag, ArrowRight } from "lucide-react";
import { useCart } from "@/components/shop/CartProvider";
import { Badge, EmptyState, Price, ProductImage, SectionHeading } from "@/components/shop/ui";

export default function CartPage() {
  const { cart, loading, error, updateItem, removeItem, clear } = useCart();
  const [clearBusy, setClearBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const handleClear = async () => {
    setClearBusy(true);
    setActionError(null);
    const err = await clear();
    if (err) setActionError(err);
    setClearBusy(false);
  };

  // Optimistic: fire-and-forget. UI updates instantly via CartProvider.
  const handleQty = (itemType: "MEAL" | "PRODUCT", itemId: string, nextQty: number) => {
    setActionError(null);
    void (nextQty <= 0
      ? removeItem(itemType, itemId)
      : updateItem(itemType, itemId, nextQty)
    ).then((err) => { if (err) setActionError(err); });
  };

  const handleRemove = (itemType: "MEAL" | "PRODUCT", itemId: string) => {
    setActionError(null);
    void removeItem(itemType, itemId).then((err) => { if (err) setActionError(err); });
  };

  if (loading && !cart) {
    // Render the SAME structure as the resolved empty state (identical
    // heading node, body placeholder sized to EmptyState's measured 348px)
    // so hydration + cart fetch cause zero layout shift. React reuses the
    // skeleton div here, so differing geometry showed up as a 0.15-0.20 CLS
    // on /cart. The heading is real (not a pulse) because it is pixel-
    // identical in both states.
    return (
      <div className="max-w-medvi mx-auto w-full px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8 min-h-[600px]">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <SectionHeading
            eyebrow="Your Cart"
            title="Review Your Order"
            description="Prices and stock are verified on our server before checkout."
          />
        </div>
        <div className="animate-pulse h-[348px] bg-white rounded-3xl border border-black/5" />
      </div>
    );
  }

  const items = cart?.items ?? [];
  const hasRx = items.some((item) => item.rxRequired);

  return (
    <div className="max-w-medvi mx-auto w-full px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8 min-h-[600px]">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <SectionHeading
          eyebrow="Your Cart"
          title="Review Your Order"
          description="Prices and stock are verified on our server before checkout."
        />
        {items.length > 0 && (
          <button
            type="button"
            onClick={() => handleClear()}
            disabled={clearBusy}
            className="text-xs font-semibold text-[#6F7770] hover:text-red-700 self-start sm:self-auto disabled:opacity-50"
          >
            Clear cart
          </button>
        )}
      </div>

      {(error || actionError) && (
        <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800">
          {actionError || error}
        </div>
      )}

      {items.length === 0 ? (
        <EmptyState
          title="Your cart is empty"
          description="Explore our nutritionist-designed meals or pharmacy essentials to get started."
          action={
            <div className="flex flex-wrap justify-center gap-3">
              <Link
                href="/shop/meals"
                className="inline-flex items-center px-6 py-3 rounded-full bg-[#104D38] text-white text-sm font-semibold hover:bg-[#175840]"
              >
                Browse Meals
              </Link>
              <Link
                href="/shop/medicines"
                className="inline-flex items-center px-6 py-3 rounded-full bg-white border border-black/10 text-[#242824] text-sm font-semibold hover:bg-[#E9F1E8]"
              >
                Browse Medicines
              </Link>
            </div>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
          <div className="lg:col-span-2 space-y-4">
            {items.map((item) => {
              const href =
                item.itemType === "MEAL"
                  ? `/shop/meals/${item.slug ?? ""}`
                  : `/shop/products/${item.slug ?? ""}`;
              return (
                <div
                  key={`${item.itemType}-${item.itemId}`}
                  className="bg-white rounded-3xl p-4 sm:p-5 border border-black/5 shadow-sm flex flex-col sm:flex-row gap-4 sm:items-center"
                >
                  <Link href={href} className="shrink-0">
                    <ProductImage
                      src={item.image}
                      alt={item.name}
                      className="w-full sm:w-24 h-36 sm:h-24 rounded-2xl"
                    />
                  </Link>

                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={item.itemType === "MEAL" ? "green" : "sand"}>
                        {item.itemType === "MEAL" ? "Meal" : "Pharmacy"}
                      </Badge>
                      {item.rxRequired && <Badge tone="amber">Rx Required</Badge>}
                      {item.unavailable && (
                        <Badge tone="red">{item.unavailableReason ?? "Unavailable"}</Badge>
                      )}
                    </div>
                    <Link
                      href={href}
                      className="block text-base font-semibold text-[#242824] hover:text-[#104D38] truncate"
                    >
                      {item.name}
                    </Link>
                    <Price paise={item.unitPricePaise} className="text-sm text-[#6F7770]" />
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-4">
                    <div className="inline-flex items-center rounded-full border border-black/10 bg-[#F8F9F6] p-1">
                      <button
                        type="button"
                        onClick={() => handleQty(item.itemType, item.itemId, item.quantity - 1)}
                        className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-8 text-center text-sm font-semibold">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleQty(item.itemType, item.itemId, item.quantity + 1)}
                        className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white"
                        aria-label="Increase quantity"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="text-right min-w-[76px]">
                      <Price paise={item.lineTotalPaise} className="text-sm font-semibold text-[#242824]" />
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRemove(item.itemType, item.itemId)}
                      className="p-2 text-[#6F7770] hover:text-red-700"
                      aria-label="Remove item"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="bg-white rounded-3xl p-6 border border-black/5 shadow-sm space-y-5 lg:sticky lg:top-24">
            <h2 className="text-lg font-semibold text-[#242824] flex items-center gap-2">
              <ShoppingBag className="w-5 h-5 text-[#104D38]" />
              Order Summary
            </h2>

            <div className="space-y-2 text-sm border-b border-black/5 pb-4">
              <div className="flex justify-between text-[#6F7770]">
                <span>Items ({cart?.totals.itemCount ?? 0})</span>
                <Price paise={cart?.totals.sellableSubtotalPaise ?? 0} />
              </div>
              <div className="flex justify-between text-[#6F7770]">
                <span>Delivery</span>
                <span>Calculated at checkout</span>
              </div>
            </div>

            {hasRx && (
              <div className="rounded-2xl bg-[#FEF3DC] border border-[#8F6412]/20 p-3.5 text-xs text-[#6B4A0C]">
                Your cart includes a prescription-only item. You will upload your prescription
                during checkout.
              </div>
            )}

            <Link
              href="/checkout"
              className="w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-full bg-[#104D38] text-white text-sm font-semibold hover:bg-[#175840] shadow-sm transition-colors"
            >
              Proceed to Checkout
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
