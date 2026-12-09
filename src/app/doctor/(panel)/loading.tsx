import React from "react";

/** Doctor Panel navigation fallback — appointment/patient list skeleton. */
export default function DoctorPanelLoading() {
  return (
    <div
      role="status"
      aria-label="Loading doctor page"
      className="space-y-6 animate-pulse"
    >
      <div className="space-y-2">
        <div className="h-3 w-24 rounded bg-black/5" />
        <div className="h-7 w-56 rounded-lg bg-black/5" />
      </div>
      <div className="rounded-2xl border border-black/5 bg-white p-6 space-y-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-12 rounded-lg bg-black/[0.04]" />
        ))}
      </div>
      <span className="sr-only">Loading…</span>
    </div>
  );
}
