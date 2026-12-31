import React from "react";

export default function PlanStartLoading() {
  return (
    <div className="bg-[#F8F9F6] min-h-screen">
      <div className="mx-auto w-full max-w-3xl px-4 sm:px-6 py-14 space-y-4 text-center">
        <p className="text-sm font-semibold text-[#104D38]">Preparing your questions…</p>
        <p className="text-xs text-[#6A716B]">
          Nothing is charged until you choose to unlock your plan.
        </p>
      </div>
    </div>
  );
}
