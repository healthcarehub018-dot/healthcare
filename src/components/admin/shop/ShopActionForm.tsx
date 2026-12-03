"use client";

/**
 * Admin action form — wraps any server action that takes FormData and
 * returns { success, error }. Shows pending state and surfaces the error
 * inline instead of failing silently.
 */
import React, { useState, useTransition } from "react";
import type { ActionResult } from "@/actions/shop";

export function ShopActionForm({
  action,
  submitLabel,
  confirmMessage,
  variant = "primary",
  className,
  children,
  doneLabel,
}: {
  action: (formData: FormData) => Promise<ActionResult>;
  submitLabel: string;
  confirmMessage?: string;
  variant?: "primary" | "outline" | "danger" | "success";
  className?: string;
  children?: React.ReactNode;
  doneLabel?: string;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const styles = {
    primary:
      "bg-[#104D38] hover:bg-[#175840] text-white border border-[#104D38]",
    outline:
      "bg-white hover:bg-[#F8F9F6] text-[#242824] border border-black/10",
    danger:
      "bg-white hover:bg-red-50 text-red-700 border border-red-200",
    success:
      "bg-[#E9F1E8] hover:bg-[#D7E7D6] text-[#104D38] border border-[#D7E7D6]",
  }[variant];

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (confirmMessage && !window.confirm(confirmMessage)) return;
    const formData = new FormData(event.currentTarget);
    setError(null);
    startTransition(async () => {
      const result = await action(formData);
      if (result.success) {
        setDone(true);
      } else {
        setError(result.error ?? "Something went wrong.");
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className={className}>
      {children}
      <button
        type="submit"
        disabled={pending || (done && Boolean(doneLabel))}
        className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold transition-colors disabled:opacity-60 ${styles}`}
      >
        {pending ? "Working…" : done && doneLabel ? doneLabel : submitLabel}
      </button>
      {error && (
        <p className="mt-2 text-xs text-red-700" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
