import React from "react";

/**
 * Storefront navigation fallback — shown while a dynamic store route
 * (shop lists, account, cart) renders. Keeps the page chrome stable so
 * navigation never looks frozen.
 */
export default function StoreLoading() {
  return (
    <div
      role="status"
      aria-label="Loading page"
      className="min-h-[60vh] bg-[#F8F9F6] px-4 py-12"
    >
      <div className="max-w-medvi mx-auto space-y-8 animate-pulse">
        <div className="h-8 w-56 rounded-lg bg-black/5" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-64 rounded-2xl border border-black/5 bg-white/70"
            />
          ))}
        </div>
        <span className="sr-only">Loading…</span>
      </div>
    </div>
  );
}
