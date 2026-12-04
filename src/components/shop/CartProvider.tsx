"use client";

/**
 * Cart provider — single source of truth for cart state in the browser.
 *
 * The cart itself lives on the server (cookie + database). This context only
 * mirrors the server response so the header badge, add-to-cart buttons and
 * the cart page stay in sync. Money is never computed here: every figure
 * comes back from /api/cart already validated.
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

interface CartContextValue {
  cart: CartView | null;
  loading: boolean;
  error: string | null;
  count: number;
  refresh: () => Promise<void>;
  addItem: (itemType: LineItemType, itemId: string, quantity?: number) => Promise<string | null>;
  updateItem: (
    itemType: LineItemType,
    itemId: string,
    quantity: number
  ) => Promise<string | null>;
  removeItem: (itemType: LineItemType, itemId: string) => Promise<string | null>;
  clear: () => Promise<string | null>;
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
  /**
   * Optimistic quantity: bumped the instant an add request leaves the
   * browser so the badge reacts immediately, and released as soon as the
   * server response (success or failure) lands. Money is never optimistic —
   * only the item count.
   */
  const [pendingAdds, setPendingAdds] = useState(0);
  const mounted = useRef(true);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/cart", { cache: "no-store" });
      const data = await response.json();
      if (mounted.current && data.cart) {
        setCart(data.cart);
        setError(null);
      }
    } catch {
      if (mounted.current) setError("Could not load your cart.");
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    return () => {
      mounted.current = false;
    };
  }, [refresh]);

  const run = useCallback(
    async (payload: unknown, optimisticAdd = 0): Promise<string | null> => {
      if (optimisticAdd > 0) setPendingAdds((count) => count + optimisticAdd);
      try {
        const result = await postCart(payload);
        if (result.error) {
          setError(result.error);
          return result.error;
        }
        if (result.cart) {
          // Server cart is authoritative; it already includes this add, so
          // releasing the optimistic bump in the same tick keeps the badge
          // steady (React batches both updates).
          setCart(result.cart);
          setError(null);
        }
        return null;
      } catch {
        // Network failure — surface a friendly message instead of letting the
        // promise reject (callers would otherwise show "Added" for an add that
        // never reached the server, or leave buttons stuck in a busy state).
        const message = "Could not reach the server. Check your connection and try again.";
        if (mounted.current) setError(message);
        return message;
      } finally {
        if (optimisticAdd > 0) {
          setPendingAdds((count) => Math.max(0, count - optimisticAdd));
        }
      }
    },
    []
  );

  const value = useMemo<CartContextValue>(
    () => ({
      cart,
      loading,
      error,
      count: (cart?.totals.itemCount ?? 0) + pendingAdds,
      refresh,
      addItem: (itemType, itemId, quantity = 1) =>
        run({ action: "add", itemType, itemId, quantity }, quantity),
      updateItem: (itemType, itemId, quantity) =>
        run({ action: "update", itemType, itemId, quantity }),
      removeItem: (itemType, itemId) => run({ action: "remove", itemType, itemId }),
      clear: () => run({ action: "clear" }),
    }),
    [cart, loading, error, pendingAdds, refresh, run]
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
