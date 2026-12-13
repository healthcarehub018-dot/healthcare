"use client";

/**
 * Explicit claim button for an ambiguous historical order. The server
 * re-validates (guest order + same email) before linking — see
 * src/lib/shop/orders.ts claimSpecificOrders.
 */
import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { claimOrderAction } from "@/actions/account";
import { Link2 } from "lucide-react";

export function ClaimOrderButton({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const claim = async () => {
    setPending(true);
    setError(null);
    try {
      const res = await claimOrderAction(orderId);
      if (res.success) router.refresh();
      else setError(res.error ?? "Could not claim that order.");
    } catch {
      setError("Could not claim that order.");
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="space-y-1">
      <button
        type="button"
        onClick={() => void claim()}
        disabled={pending}
        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#104D38] text-white text-xs font-semibold hover:bg-[#175840] disabled:opacity-50"
      >
        <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
        {pending ? "Adding…" : "Add to my account"}
      </button>
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
