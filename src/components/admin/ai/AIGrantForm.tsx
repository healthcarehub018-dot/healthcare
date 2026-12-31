"use client";

import React, { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Gift, LoaderCircle } from "lucide-react";
import { grantAIEntitlementAction } from "@/actions/ai";

export function AIGrantForm({
  orders,
  configs,
}: {
  orders: Array<{ id: string; label: string; detail: string }>;
  configs: Array<{ id: string; label: string }>;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<{ kind: "success" | "error"; message: string } | null>(
    null
  );

  if (orders.length === 0) {
    return (
      <p className="text-sm text-[#6A716B]">
        No verified paid orders with a linked customer account yet. Entitlements can only be
        granted against an admin-verified payment.
      </p>
    );
  }

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setStatus(null);
    startTransition(async () => {
      const result = await grantAIEntitlementAction(formData);
      if (result.success) {
        setStatus({ kind: "success", message: result.message || "Access granted." });
        router.refresh();
      } else {
        setStatus({ kind: "error", message: result.error || "Could not grant access." });
      }
    });
  };

  const inputClass =
    "w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm text-[#242824] focus:outline-none focus:ring-2 focus:ring-[#104D38] bg-white";

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div>
          <label
            className="block text-xs font-bold uppercase tracking-wider text-[#242824] mb-1.5"
            htmlFor="ai-grant-order"
          >
            Verified paid order
          </label>
          <select id="ai-grant-order" name="orderId" required className={inputClass} defaultValue="">
            <option value="" disabled>
              Select a verified order…
            </option>
            {orders.map((order) => (
              <option key={order.id} value={order.id}>
                {order.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label
            className="block text-xs font-bold uppercase tracking-wider text-[#242824] mb-1.5"
            htmlFor="ai-grant-config"
          >
            Service / program config
          </label>
          <select id="ai-grant-config" name="configId" required className={inputClass} defaultValue="">
            <option value="" disabled>
              Select a service config…
            </option>
            {configs.map((config) => (
              <option key={config.id} value={config.id}>
                {config.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <p className="text-[11px] text-[#6A716B] leading-relaxed">
        Only orders whose payment is already verified appear here. Granting is idempotent — the
        same order and service never creates duplicate access, and purchase/payment records are
        never modified.
      </p>

      {status && (
        <p
          role={status.kind === "error" ? "alert" : "status"}
          className={`flex items-start gap-2 rounded-2xl px-4 py-3 text-sm border ${
            status.kind === "success"
              ? "bg-[#E9F1E8] text-[#104D38] border-[#104D38]/10"
              : "bg-[#FDECEC] text-[#8A2B2B] border-[#8A2B2B]/10"
          }`}
        >
          {status.kind === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          )}
          <span>{status.message}</span>
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="inline-flex items-center gap-2 rounded-full bg-[#104D38] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#175840] disabled:opacity-60"
      >
        {pending ? (
          <LoaderCircle className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <Gift className="w-3.5 h-3.5" aria-hidden="true" />
        )}
        {pending ? "Granting…" : "Grant guidance access"}
      </button>
    </form>
  );
}
