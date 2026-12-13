"use client";

/**
 * New support-request form with honest pending/error/success feedback
 * (server actions re-render the page, but a silent failure would be
 * invisible — this makes every outcome explicit).
 */
import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { submitSupportRequest } from "@/actions/customer";

export function NewRequestForm() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setDone(false);
    setPending(true);
    const formData = new FormData(e.currentTarget);
    try {
      const res = await submitSupportRequest(formData);
      if (res.success) {
        setDone(true);
        (e.target as HTMLFormElement).reset();
        router.refresh();
      } else {
        setError(res.error ?? "Could not submit your request.");
      }
    } catch {
      setError("Could not submit your request. Please try again.");
    } finally {
      setPending(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <input
        name="orderId"
        placeholder="Order number (optional)"
        maxLength={64}
        className="w-full rounded-2xl border border-black/10 px-4 py-3 text-sm bg-[#F8F9F6]"
      />
      <input
        name="subject"
        required
        maxLength={120}
        placeholder="Subject *"
        className="w-full rounded-2xl border border-black/10 px-4 py-3 text-sm bg-[#F8F9F6]"
      />
      <textarea
        name="message"
        required
        maxLength={2000}
        rows={4}
        placeholder="How can we help? *"
        className="w-full rounded-2xl border border-black/10 px-4 py-3 text-sm bg-[#F8F9F6]"
      />
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
      {done && (
        <p role="status" className="text-xs text-[#104D38] bg-[#E9F1E8] rounded-xl px-3 py-2">
          Your request has been submitted — it appears below.
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="px-6 py-3 rounded-full bg-[#104D38] text-white text-sm font-semibold hover:bg-[#175840] disabled:opacity-50"
      >
        {pending ? "Submitting…" : "Submit request"}
      </button>
    </form>
  );
}
