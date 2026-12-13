"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { loginAction, registerAction } from "@/actions/customer";

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15A11 11 0 0 0 2.18 7.06l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z"
      />
    </svg>
  );
}

export function CustomerAuthForm({
  googleAuthEnabled = true,
}: {
  /** Server-passed flag so a broken Google button is never shown. */
  googleAuthEnabled?: boolean;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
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
    if (res.info) setInfo(res.info);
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
            setInfo(null);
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
            setInfo(null);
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

        {mode === "login" && (
          <div className="text-right -mt-2">
            <Link
              href="/forgot-password"
              className="text-xs font-semibold text-[#104D38] hover:underline"
            >
              Forgot password?
            </Link>
          </div>
        )}

        {error && (
          <p role="alert" className="text-xs text-red-700">
            {error}
          </p>
        )}
        {info && (
          <p role="status" className="text-xs text-[#104D38] bg-[#E9F1E8] rounded-xl px-3 py-2">
            {info}
          </p>
        )}

        <button
          type="submit"
          disabled={pending}
          className="w-full py-3 rounded-full bg-[#104D38] text-white text-sm font-semibold hover:bg-[#175840] disabled:opacity-50"
        >
          {pending ? "Please wait..." : mode === "login" ? "Sign In" : "Create Account"}
        </button>
      </form>

      {googleAuthEnabled && (
        <div className="space-y-4">
          <div className="flex items-center gap-3 text-xs text-[#6A716B]">
            <span className="flex-1 h-px bg-black/10" aria-hidden="true" />
            <span>or</span>
            <span className="flex-1 h-px bg-black/10" aria-hidden="true" />
          </div>
          <a
            href="/api/auth/google"
            className="w-full flex items-center justify-center gap-2 py-3 rounded-full border border-black/10 text-sm font-semibold text-[#242824] hover:bg-[#F8F9F6] transition-colors"
          >
            <GoogleIcon />
            Continue with Google
          </a>
        </div>
      )}
    </div>
  );
}
