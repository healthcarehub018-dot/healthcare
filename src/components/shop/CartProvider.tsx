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
    async (payload: unknown): Promise<string | null> => {
      const result = await postCart(payload);
      if (result.error) {
        setError(result.error);
        return result.error;
      }
      if (result.cart) {
        setCart(result.cart);
        setError(null);
      }
      return null;
    },
    []
  );

  const value = useMemo<CartContextValue>(
    () => ({
      cart,
      loading,
      error,
      count: cart?.totals.itemCount ?? 0,
      refresh,
      addItem: (itemType, itemId, quantity = 1) =>
        run({ action: "add", itemType, itemId, quantity }),
      updateItem: (itemType, itemId, quantity) =>
        run({ action: "update", itemType, itemId, quantity }),
      removeItem: (itemType, itemId) => run({ action: "remove", itemType, itemId }),
      clear: () => run({ action: "clear" }),
    }),
    [cart, loading, error, refresh, run]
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
