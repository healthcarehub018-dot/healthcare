"use client";

/**
 * Forgot-password form. The server always answers with the same success
 * message whether or not the account exists (no enumeration) — this client
 * simply renders whatever the action returns.
 */
import React, { useState } from "react";
import Link from "next/link";
import { forgotPasswordAction } from "@/actions/auth-email";

export function ForgotPasswordForm() {
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setPending(true);
    const formData = new FormData(e.currentTarget);
    try {
      const res = await forgotPasswordAction(formData);
      if (res.success) setInfo(res.info ?? null);
      else setError(res.error ?? "Could not send the reset link.");
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="max-w-md mx-auto bg-white rounded-3xl p-8 border border-black/5 shadow-sm space-y-6">
      <form onSubmit={handleSubmit} className="space-y-4">
        <input
          name="email"
          type="email"
          required
          placeholder="Email Address *"
          className="w-full rounded-2xl border border-black/10 px-4 py-3 text-sm bg-[#F8F9F6]"
        />

        {error && (
          <p role="alert" className="text-xs text-red-700">
            {error}
          </p>
        )}
        {info && (
          <p
            role="status"
            className="text-xs text-[#104D38] bg-[#E9F1E8] rounded-xl px-3 py-2"
          >
            {info}
          </p>
        )}

        <button
          type="submit"
          disabled={pending}
          className="w-full py-3 rounded-full bg-[#104D38] text-white text-sm font-semibold hover:bg-[#175840] disabled:opacity-50"
        >
          {pending ? "Sending…" : "Send reset link"}
        </button>
      </form>

      <p className="text-center text-xs text-[#5C635C]">
        Remembered it?{" "}
        <Link href="/account" className="font-semibold text-[#104D38] hover:underline">
          Back to sign in
        </Link>
      </p>
    </div>
  );
}
