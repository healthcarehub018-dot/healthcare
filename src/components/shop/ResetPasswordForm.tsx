"use client";

/**
 * Reset-password form (reached from the emailed link).
 * On success the client navigates to /account?reset=1 — the server action
 * deliberately does not redirect (see auth-email.ts) so the awaited call
 * always resolves normally.
 */
import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { resetPasswordAction } from "@/actions/auth-email";

export function ResetPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    const password = (e.currentTarget.password as HTMLInputElement).value;
    const confirm = (e.currentTarget.confirm as HTMLInputElement).value;
    if (password !== confirm) {
      setError("The passwords do not match.");
      return;
    }
    setPending(true);
    const formData = new FormData(e.currentTarget);
    try {
      const res = await resetPasswordAction(formData);
      if (!res.success) {
        setError(res.error ?? "Could not reset the password.");
        setPending(false);
        return;
      }
      router.push("/account?reset=1");
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
      setPending(false);
    }
  };

  return (
    <div className="max-w-md mx-auto bg-white rounded-3xl p-8 border border-black/5 shadow-sm space-y-6">
      <form onSubmit={handleSubmit} className="space-y-4">
        <input type="hidden" name="token" value={token} />
        <input
          name="password"
          type="password"
          required
          minLength={8}
          placeholder="New password *"
          className="w-full rounded-2xl border border-black/10 px-4 py-3 text-sm bg-[#F8F9F6]"
        />
        <input
          name="confirm"
          type="password"
          required
          minLength={8}
          placeholder="Confirm new password *"
          className="w-full rounded-2xl border border-black/10 px-4 py-3 text-sm bg-[#F8F9F6]"
        />

        {error && (
          <p role="alert" className="text-xs text-red-700">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={pending}
          className="w-full py-3 rounded-full bg-[#104D38] text-white text-sm font-semibold hover:bg-[#175840] disabled:opacity-50"
        >
          {pending ? "Saving…" : "Set new password"}
        </button>
      </form>

      <p className="text-xs text-[#5C635C]">
        For your security, signing out everywhere happens automatically after a
        password reset.
      </p>
    </div>
  );
}
