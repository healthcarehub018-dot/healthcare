"use client";

import React, { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  changeDoctorPasswordAction,
  updateDoctorProfileAction,
} from "@/actions/doctor";
import { AlertCircle, CheckCircle2, Loader2, Save } from "lucide-react";

const inputClass =
  "w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#104D38]";
const labelClass =
  "block text-xs font-bold uppercase tracking-wider text-[#242824] mb-1.5";

function ResultMessage({ error, success }: { error?: string; success?: string }) {
  if (!error && !success) return null;
  return (
    <div
      role="status"
      className={`p-3.5 rounded-xl text-xs flex items-start gap-2 ${
        error
          ? "bg-red-50 border border-red-200 text-red-700"
          : "bg-emerald-50 border border-emerald-200 text-emerald-800"
      }`}
    >
      {error ? (
        <AlertCircle className="w-4 h-4 shrink-0" />
      ) : (
        <CheckCircle2 className="w-4 h-4 shrink-0" />
      )}
      <span>{error || success}</span>
    </div>
  );
}

export function DoctorProfileForm({
  phone,
  photoUrl,
  bio,
}: {
  phone: string;
  photoUrl: string;
  bio: string;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setError("");
    setSuccess("");
    startTransition(async () => {
      const result = await updateDoctorProfileAction(formData);
      if (!result.success) {
        setError(result.error || "Could not update your profile.");
        return;
      }
      setSuccess("Profile updated.");
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <ResultMessage error={error} success={success} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className={labelClass} htmlFor="profile-phone">
            Phone number
          </label>
          <input
            id="profile-phone"
            name="phone"
            type="tel"
            defaultValue={phone}
            autoComplete="tel"
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="profile-photo">
            Profile photo URL
          </label>
          <input
            id="profile-photo"
            name="photoUrl"
            type="url"
            defaultValue={photoUrl}
            placeholder="https://..."
            className={inputClass}
          />
        </div>
      </div>
      <div>
        <label className={labelClass} htmlFor="profile-bio">
          Professional description
        </label>
        <textarea
          id="profile-bio"
          name="bio"
          rows={5}
          maxLength={2000}
          defaultValue={bio}
          placeholder="A short description of your practice and approach."
          className={inputClass}
        />
      </div>
      <div className="flex justify-end">
        <button
          type="submit"
          disabled={pending}
          className="px-6 py-2.5 rounded-xl bg-[#104D38] hover:bg-[#175840] disabled:opacity-60 text-white text-xs font-bold flex items-center gap-2"
        >
          {pending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          Save profile
        </button>
      </div>
    </form>
  );
}

export function DoctorPasswordChangeForm() {
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    setError("");
    setSuccess("");
    startTransition(async () => {
      const result = await changeDoctorPasswordAction(formData);
      if (!result.success) {
        setError(result.error || "Could not change your password.");
        return;
      }
      setSuccess("Password changed. Use the new password next time you sign in.");
      form.reset();
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <ResultMessage error={error} success={success} />
      <div>
        <label className={labelClass} htmlFor="current-password">
          Current password
        </label>
        <input
          id="current-password"
          name="currentPassword"
          type="password"
          required
          autoComplete="current-password"
          className={inputClass}
        />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className={labelClass} htmlFor="new-password">
            New password
          </label>
          <input
            id="new-password"
            name="newPassword"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="confirm-password">
            Confirm new password
          </label>
          <input
            id="confirm-password"
            name="confirmPassword"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            className={inputClass}
          />
        </div>
      </div>
      <div className="flex justify-end">
        <button
          type="submit"
          disabled={pending}
          className="px-6 py-2.5 rounded-xl bg-[#104D38] hover:bg-[#175840] disabled:opacity-60 text-white text-xs font-bold"
        >
          {pending ? "Changing..." : "Change password"}
        </button>
      </div>
    </form>
  );
}
