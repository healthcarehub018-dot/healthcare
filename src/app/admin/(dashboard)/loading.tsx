import React from "react";

/** Admin dashboard navigation fallback — table/list skeleton. */
export default function AdminLoading() {
  return (
    <div
      role="status"
      aria-label="Loading admin page"
      className="space-y-6 animate-pulse"
    >
      <div className="space-y-2">
        <div className="h-3 w-28 rounded bg-black/5" />
        <div className="h-7 w-64 rounded-lg bg-black/5" />
      </div>
      <div className="rounded-2xl border border-black/5 bg-white p-6 space-y-3">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="h-10 rounded-lg bg-black/[0.04]" />
        ))}
      </div>
      <span className="sr-only">Loading…</span>
    </div>
  );
}
