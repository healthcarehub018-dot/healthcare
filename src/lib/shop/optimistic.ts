/**
 * Optimistic cart merging (pure).
 *
 * The server cart stays authoritative; this module only layers *in-flight*
 * add requests on top so the header badge, sticky bar, drawer and cart page
 * reflect an item the instant the customer taps "Add" — before the round
 * trip completes.
 *
 * Invariants:
 *   * Money shown optimistically is display-only; every checkout figure is
 *     recomputed server-side from the database.
 *   * A delta is dropped as soon as a server response with a sequence number
 *     >= its own lands (that response already includes the add), or when its
 *     own request fails (rollback).
 *   * Never invents catalogue data: pseudo lines are clearly marked
 *     `pending: true` and are replaced by the real server line on response.
 */
import type { CartItemView, CartTotals, CartView, LineItemType } from "./types";

/** One in-flight add request. */
export interface PendingAdd {
  /** Monotonic request sequence (assigned when the request is sent). */
  seq: number;
  itemType: LineItemType;
  itemId: string;
  quantity: number;
  /** Display metadata captured at click time (server response replaces it). */
  name: string;
  slug?: string | null;
  image?: string | null;
  unitPricePaise: number;
}

function lineKey(itemType: LineItemType, itemId: string): string {
  return `${itemType}:${itemId}`;
}

function computeTotals(items: CartItemView[]): CartTotals {
  let subtotalPaise = 0;
  let sellableSubtotalPaise = 0;
  let itemCount = 0;
  for (const item of items) {
    subtotalPaise += item.lineTotalPaise;
    if (!item.unavailable) {
      sellableSubtotalPaise += item.lineTotalPaise;
      itemCount += item.quantity;
    }
  }
  return { subtotalPaise, sellableSubtotalPaise, itemCount };
}

/**
 * Merge the authoritative server cart with in-flight optimistic adds.
 * Returns null only when there is no server cart and nothing pending
 * (callers keep their loading state in that case).
 */
export function mergeCart(
  server: CartView | null,
  pending: PendingAdd[]
): CartView | null {
  if (!server && pending.length === 0) return null;

  // Group in-flight adds by line key (two clicks on the same item fold
  // together instead of creating duplicate lines).
  const pendingByKey = new Map<string, PendingAdd[]>();
  for (const p of pending) {
    const key = lineKey(p.itemType, p.itemId);
    const list = pendingByKey.get(key);
    if (list) list.push(p);
    else pendingByKey.set(key, [p]);
  }
  const deltaQty = (list: PendingAdd[]) =>
    list.reduce((sum, p) => sum + p.quantity, 0);

  const items: CartItemView[] = [];
  const covered = new Set<string>();

  for (const item of server?.items ?? []) {
    const key = lineKey(item.itemType, item.itemId);
    const extra = pendingByKey.get(key);
    if (extra && !item.unavailable) {
      const quantity = item.quantity + deltaQty(extra);
      items.push({
        ...item,
        quantity,
        lineTotalPaise: item.unitPricePaise * quantity,
      });
    } else {
      items.push(item);
    }
    covered.add(key);
    pendingByKey.delete(key);
  }

  // Keys with no server line yet: the add is still in flight (or the server
  // has not seen it). Show a clearly-marked pseudo line from click-time meta.
  pendingByKey.forEach((list, key) => {
    if (covered.has(key)) return;
    const first = list[0];
    const quantity = deltaQty(list);
    items.push({
      id: `optimistic:${key}`,
      itemType: first.itemType,
      itemId: first.itemId,
      name: first.name,
      slug: first.slug ?? null,
      image: first.image ?? null,
      unitPricePaise: first.unitPricePaise,
      quantity,
      lineTotalPaise: first.unitPricePaise * quantity,
      unavailable: false,
      stock: null,
      stockLimited: false,
      rxRequired: false,
      restricted: false,
      pending: true,
    });
  });

  return {
    id: server?.id ?? "optimistic",
    items,
    totals: computeTotals(items),
  };
}

/** Drop deltas that a server response with this sequence number covers. */
export function dropCoveredAdds(
  pending: PendingAdd[],
  responseSeq: number
): PendingAdd[] {
  return pending.filter((p) => p.seq > responseSeq);
}

/** Drop a single failed request's delta (rollback). */
export function dropAdd(pending: PendingAdd[], seq: number): PendingAdd[] {
  return pending.filter((p) => p.seq !== seq);
}
