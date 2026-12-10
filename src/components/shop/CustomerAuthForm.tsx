"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { loginAction, registerAction } from "@/actions/customer";

export function CustomerAuthForm() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setPending(true);
    const formData = new FormData(e.currentTarget);
    const res =
      mode === "login"
        ? await loginAction(formData)
        : await registerAction(formData);
    setPending(false);
    if (!res.success) {
      setError(res.error || "Authentication failed.");
      return;
    }
    router.refresh();
  };

  return (
    <div className="max-w-md mx-auto bg-white rounded-3xl p-8 border border-black/5 shadow-sm space-y-6">
      <div className="flex rounded-full bg-[#F8F9F6] p-1 border border-black/5">
        <button
          type="button"
          onClick={() => {
            setMode("login");
            setError(null);
          }}
          className={`flex-1 py-2 rounded-full text-sm font-semibold transition-colors ${
            mode === "login" ? "bg-[#104D38] text-white" : "text-[#6A716B]"
          }`}
        >
          Sign In
        </button>
        <button
          type="button"
          onClick={() => {
            setMode("register");
            setError(null);
          }}
          className={`flex-1 py-2 rounded-full text-sm font-semibold transition-colors ${
            mode === "register" ? "bg-[#104D38] text-white" : "text-[#6A716B]"
          }`}
        >
          Create Account
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {mode === "register" && (
          <>
            <input
              name="name"
              required
              placeholder="Full Name *"
              className="w-full rounded-2xl border border-black/10 px-4 py-3 text-sm bg-[#F8F9F6]"
            />
            <input
              name="phone"
              placeholder="Phone Number"
              className="w-full rounded-2xl border border-black/10 px-4 py-3 text-sm bg-[#F8F9F6]"
            />
          </>
        )}
        <input
          name="email"
          type="email"
          required
          placeholder="Email Address *"
          className="w-full rounded-2xl border border-black/10 px-4 py-3 text-sm bg-[#F8F9F6]"
        />
        <input
          name="password"
          type="password"
          required
          minLength={8}
          placeholder="Password *"
          className="w-full rounded-2xl border border-black/10 px-4 py-3 text-sm bg-[#F8F9F6]"
        />

        {error && <p className="text-xs text-red-700">{error}</p>}

        <button
          type="submit"
          disabled={pending}
          className="w-full py-3 rounded-full bg-[#104D38] text-white text-sm font-semibold hover:bg-[#175840] disabled:opacity-50"
        >
          {pending ? "Please wait..." : mode === "login" ? "Sign In" : "Create Account"}
        </button>
      </form>
    </div>
  );
}
