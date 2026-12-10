"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { loginAdmin } from "@/actions/auth";
import { AlertCircle, ArrowRight, Eye, EyeOff, Lock, Mail } from "lucide-react";

export function DoctorLoginForm({ nextPath }: { nextPath: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");

    const formData = new FormData();
    formData.append("email", email);
    formData.append("password", password);

    const result = await loginAdmin(formData);
    if (!result.success) {
      setLoading(false);
      setError(result.error || "Authentication failed.");
      return;
    }

    const target = nextPath.startsWith("/doctor") ? nextPath : "/doctor";
    router.push(target);
    router.refresh();
  }

  return (
    <main className="min-h-screen bg-[#104D38] flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-3xl p-8 sm:p-10 shadow-2xl border border-white/10">
        <div className="text-center mb-8">
          <div className="w-14 h-14 rounded-full bg-[#779B7C] text-white flex items-center justify-center font-bold text-2xl mx-auto mb-4 shadow-md">
            S
          </div>
          <h1 className="text-2xl font-bold text-[#242824] tracking-tight">
            Suzzmed Doctor Workspace
          </h1>
          <p className="text-xs text-[#6A716B] mt-1">
            Secure sign-in for doctors and super administrators
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-6 p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs sm:text-sm flex items-center gap-3"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label
              htmlFor="doctor-email"
              className="block text-xs font-bold uppercase tracking-wider text-[#242824] mb-1.5"
            >
              Email address
            </label>
            <div className="relative">
              <input
                id="doctor-email"
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="w-full pl-10 pr-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#104D38] text-sm"
                placeholder="doctor@suzzmed.local"
                autoComplete="email"
              />
              <Mail className="w-4 h-4 text-gray-400 absolute left-3.5 top-3.5" aria-hidden="true" />
            </div>
          </div>

          <div>
            <label
              htmlFor="doctor-password"
              className="block text-xs font-bold uppercase tracking-wider text-[#242824] mb-1.5"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="doctor-password"
                type={showPassword ? "text" : "password"}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="w-full pl-10 pr-10 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#104D38] text-sm"
                placeholder="Enter your password"
                autoComplete="current-password"
              />
              <Lock className="w-4 h-4 text-gray-400 absolute left-3.5 top-3.5" aria-hidden="true" />
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-1.5 top-1.5 p-2 text-gray-400 hover:text-gray-600"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 px-6 rounded-full bg-[#104D38] hover:bg-[#175840] disabled:bg-gray-400 text-white font-bold text-sm transition-all shadow-md hover:shadow-lg flex items-center justify-center gap-2 mt-2"
          >
            <span>{loading ? "Signing in..." : "Sign in to workspace"}</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </form>

        <p className="text-center text-[11px] text-[#6A716B] mt-6">
          Administrators use the{" "}
          <a href="/admin/login" className="font-bold text-[#104D38] hover:underline">
            admin console
          </a>
          . Doctors without access should contact their administrator.
        </p>
      </div>
    </main>
  );
}
