import { revalidatePath } from "next/cache";

/**
 * On-demand revalidation for every publicly cached (ISR) page.
 *
 * The marketing pages render with `revalidate = 300` and the storefront
 * catalog pages with `revalidate = 60` (see their page modules). Those
 * pages read CMS/catalog tables directly, so any mutation that changes
 * what they show MUST call this helper immediately afterwards — otherwise
 * visitors keep seeing stale content until the TTL expires.
 *
 * Dynamic pages (admin, doctor, account, cart, checkout, search-filtered
 * lists) are rendered per request and are unaffected.
 *
 * Usage (server actions and route handlers only):
 *   revalidatePublicContent();
 */
/** Exported for `tests/cms/revalidate-paths.test.ts`. */
export const PUBLIC_PATHS: Array<{ path: string; type?: "page" | "layout" }> = [
  { path: "/" },
  { path: "/programs" },
  { path: "/faq" },
  { path: "/reviews" },
  { path: "/about" },
  { path: "/how-it-works" },
  { path: "/weight-loss" },
  { path: "/contact" },
  { path: "/privacy" },
  { path: "/terms" },
  { path: "/medical-disclaimer" },
  // Dynamic segments: one call revalidates every page under the pattern.
  { path: "/services/[slug]", type: "page" },
  { path: "/shop" },
  { path: "/shop/meals" },
  { path: "/shop/meals/[slug]", type: "page" },
  { path: "/shop/medicines" },
  { path: "/shop/products/[slug]", type: "page" },
];

/**
 * Purges the ISR cache for all public pages. Call after any CMS, catalog,
 * navigation, testimonial, legal, settings or stock mutation.
 *
 * Never call this from a loop-per-item (one call is enough — it already
 * covers every public path), and never inside a transaction that might
 * roll back: call it after the commit succeeds.
 */
export function revalidatePublicContent(): void {
  for (const { path, type } of PUBLIC_PATHS) {
    try {
      type ? revalidatePath(path, type) : revalidatePath(path);
    } catch (error) {
      // A cache purge failure must never fail the admin's save — the TTL
      // still bounds staleness (5 min / 60 s).
      console.error(`revalidatePath(${path}) failed:`, error);
    }
  }
}
