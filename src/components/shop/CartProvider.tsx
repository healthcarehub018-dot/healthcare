"use client";

/**
 * Cart provider — single source of truth for cart state in the browser.
 *
 * The cart itself lives on the server (cookie + database). This context
 * mirrors the server response so the header badge, add-to-cart buttons,
 * drawer and cart page stay in sync. Money shown here is display-only:
 * every checkout figure is recomputed server-side from the database.
 *
 * Optimistic adds: an add request registers a `PendingAdd` delta the instant
 * it is sent, so the badge/count/drawer update without waiting for the round
 * trip. Each request carries a monotonic sequence number:
 *   * success  -> the response cart is applied only if its sequence is not
 *                 stale (guards against out-of-order responses reverting a
 *                 newer state), and every delta with seq <= response seq is
 *                 dropped because that response already includes those adds;
 *   * failure  -> only that request's delta is dropped (rollback) and the
 *                 server error is surfaced — no false "Added".
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { CartView, LineItemType } from "@/lib/shop/types";
import {
  dropAdd,
  dropCoveredAdds,
  mergeCart,
  type PendingAdd,
} from "@/lib/shop/optimistic";

/** Click-time metadata used to render an optimistic line before the server responds. */
export interface AddMeta {
  name: string;
  slug?: string | null;
  image?: string | null;
  unitPricePaise: number;
}

/**
 * Optimistic quantity overrides: keyed by `${itemType}:${itemId}`.
 * null means "remove this item immediately from display".
 */
type OptimisticQty = Map<string, number | null>;

interface CartContextValue {
  /** Server cart merged with in-flight optimistic adds (display view). */
  cart: CartView | null;
  loading: boolean;
  error: string | null;
  count: number;
  refresh: () => Promise<void>;
  addItem: (
    itemType: LineItemType,
    itemId: string,
    quantity?: number,
    meta?: AddMeta
  ) => Promise<string | null>;
  updateItem: (
    itemType: LineItemType,
    itemId: string,
    quantity: number
  ) => Promise<string | null>;
  removeItem: (itemType: LineItemType, itemId: string) => Promise<string | null>;
  clear: () => Promise<string | null>;
  /** Cart drawer (the "cart experience") — open from any cart affordance. */
  isCartOpen: boolean;
  openCart: () => void;
  closeCart: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

async function postCart(payload: unknown): Promise<{ cart?: CartView; error?: string }> {
  const response = await fetch("/api/cart", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    return { error: data.error || "Could not update your cart." };
  }
  return { cart: data.cart };
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [cart, setCart] = useState<CartView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingAdds, setPendingAdds] = useState<PendingAdd[]>([]);
  const [optimisticQty, setOptimisticQty] = useState<OptimisticQty>(new Map());
  const [isCartOpen, setIsCartOpen] = useState(false);
  const mounted = useRef(true);
  /** Request sequence: incremented when a request is sent. */
  const seqRef = useRef(0);
  /** Highest response sequence whose cart snapshot has been applied. */
  const appliedSeqRef = useRef(0);

  /** Apply a server cart unless an older/newer response was already applied. */
  const applyServerCart = useCallback((next: CartView, seq: number) => {
    if (!mounted.current) return;
    if (seq <= appliedSeqRef.current) return; // stale response — keep newer state
    appliedSeqRef.current = seq;
    setCart(next);
    // This response already includes every add sent with a lower sequence.
    setPendingAdds((prev) => dropCoveredAdds(prev, seq));
    // Server state is authoritative — clear all optimistic qty overrides.
    setOptimisticQty(new Map());
  }, []);

  const refresh = useCallback(async () => {
    const seq = ++seqRef.current;
    try {
      const response = await fetch("/api/cart", { cache: "no-store" });
      const data = await response.json();
      if (mounted.current && data.cart) {
        applyServerCart(data.cart, seq);
        setError(null);
      }
    } catch {
      if (mounted.current) setError("Could not load your cart.");
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, [applyServerCart]);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    return () => {
      mounted.current = false;
    };
  }, [refresh]);

  const run = useCallback(
    async (payload: unknown, pending?: Omit<PendingAdd, "seq">): Promise<string | null> => {
      const seq = ++seqRef.current;
      if (pending) {
        setPendingAdds((prev) => [...prev, { ...pending, seq }]);
      }
      try {
        const result = await postCart(payload);
        if (result.error) {
          // Server rejected it: roll the optimistic delta back and surface
          // the reason so the button never keeps a false "Added".
          if (pending) setPendingAdds((prev) => dropAdd(prev, seq));
          setError(result.error);
          return result.error;
        }
        if (result.cart) {
          applyServerCart(result.cart, seq);
        } else if (pending) {
          // Success but no cart snapshot — keep display honest anyway.
          setPendingAdds((prev) => dropAdd(prev, seq));
        }
        setError(null);
        return null;
      } catch {
        // Network failure — surface a friendly message instead of letting the
        // promise reject (callers would otherwise show "Added" for an add that
        // never reached the server, or leave buttons stuck in a busy state).
        if (pending) setPendingAdds((prev) => dropAdd(prev, seq));
        const message = "Could not reach the server. Check your connection and try again.";
        if (mounted.current) setError(message);
        return message;
      }
    },
    [applyServerCart]
  );

  /**
   * Run an update/remove with instant optimistic UI:
   * - Immediately set the display quantity (null = removed).
   * - Fire the server request in the background.
   * - On failure: restore the previous quantity and surface the error.
   * - On success: server cart replaces optimistic state via applyServerCart.
   */
  const runQty = useCallback(
    async (
      itemType: LineItemType,
      itemId: string,
      optimisticNext: number | null, // null = remove
      payload: unknown
    ): Promise<string | null> => {
      const key = `${itemType}:${itemId}`;
      // Snapshot current display qty for rollback.
      const prevQty = cart?.items.find(
        (i) => i.itemType === itemType && i.itemId === itemId
      )?.quantity ?? null;

      // Apply optimistic change instantly.
      setOptimisticQty((prev) => {
        const next = new Map(prev);
        next.set(key, optimisticNext);
        return next;
      });

      const seq = ++seqRef.current;
      try {
        const result = await postCart(payload);
        if (result.error) {
          // Rollback: restore previous qty.
          setOptimisticQty((prev) => {
            const next = new Map(prev);
            if (prevQty === null) next.delete(key);
            else next.set(key, prevQty);
            return next;
          });
          if (mounted.current) setError(result.error);
          return result.error;
        }
        if (result.cart) applyServerCart(result.cart, seq);
        setError(null);
        return null;
      } catch {
        // Network failure — rollback.
        setOptimisticQty((prev) => {
          const next = new Map(prev);
          if (prevQty === null) next.delete(key);
          else next.set(key, prevQty);
          return next;
        });
        const message = "Could not reach the server. Check your connection and try again.";
        if (mounted.current) setError(message);
        return message;
      }
    },
    [cart, applyServerCart]
  );

  const openCart = useCallback(() => setIsCartOpen(true), []);
  const closeCart = useCallback(() => setIsCartOpen(false), []);

  const merged = useMemo(() => mergeCart(cart, pendingAdds), [cart, pendingAdds]);

  /**
   * Layer optimistic qty overrides on top of the merged cart.
   * null override = item removed from display immediately.
   */
  const display = useMemo<CartView | null>(() => {
    if (!merged) return merged;
    if (optimisticQty.size === 0) return merged;
    const filteredItems = merged.items
      .map((item) => {
        const key = `${item.itemType}:${item.itemId}`;
        if (!optimisticQty.has(key)) return item;
        const nextQty = optimisticQty.get(key)!;
        if (nextQty === null) return null; // remove
        return { ...item, quantity: nextQty, lineTotalPaise: item.unitPricePaise * nextQty };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
    const itemCount = filteredItems
      .filter((i) => !i.unavailable)
      .reduce((sum, i) => sum + i.quantity, 0);
    const sellableSubtotalPaise = filteredItems
      .filter((i) => !i.unavailable)
      .reduce((sum, i) => sum + i.lineTotalPaise, 0);
    return {
      ...merged,
      items: filteredItems,
      totals: { ...merged.totals, itemCount, sellableSubtotalPaise },
    };
  }, [merged, optimisticQty]);

  const value = useMemo<CartContextValue>(
    () => ({
      cart: display,
      loading,
      error,
      count: display?.totals.itemCount ?? 0,
      refresh,
      addItem: (itemType, itemId, quantity = 1, meta) =>
        run(
          { action: "add", itemType, itemId, quantity },
          meta
            ? {
                itemType,
                itemId,
                quantity,
                name: meta.name,
                slug: meta.slug ?? null,
                image: meta.image ?? null,
                unitPricePaise: meta.unitPricePaise,
              }
            : undefined
        ),
      updateItem: (itemType, itemId, quantity) =>
        runQty(itemType, itemId, quantity, { action: "update", itemType, itemId, quantity }),
      removeItem: (itemType, itemId) =>
        runQty(itemType, itemId, null, { action: "remove", itemType, itemId }),
      clear: () => run({ action: "clear" }),
      isCartOpen,
      openCart,
      closeCart,
    }),
    [display, loading, error, refresh, run, runQty, isCartOpen, openCart, closeCart]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error("useCart must be used inside <CartProvider>");
  }
  return context;
}
