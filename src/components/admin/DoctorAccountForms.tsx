"use client";

import React, { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  createDoctorAction,
  updateDoctorAction,
  resetDoctorPasswordAction,
} from "@/actions/doctor-admin";
import { AlertCircle, CheckCircle2, Loader2, Save } from "lucide-react";

export interface DoctorFormValues {
  id?: string;
  name: string;
  email: string;
  phone: string;
  qualification: string;
  specialization: string;
  registrationNumber: string;
  yearsExperience: string;
  bio: string;
}

const inputClass =
  "w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#104D38]";
const labelClass =
  "block text-xs font-bold uppercase tracking-wider text-[#242824] mb-1.5";

function Field({
  label,
  name,
  defaultValue,
  type = "text",
  required,
  placeholder,
  autoComplete,
}: {
  label: string;
  name: string;
  defaultValue?: string;
  type?: string;
  required?: boolean;
  placeholder?: string;
  autoComplete?: string;
}) {
  return (
    <div>
      <label className={labelClass} htmlFor={name}>
        {label}
      </label>
      <input
        id={name}
        name={name}
        type={type}
        required={required}
        defaultValue={defaultValue}
        placeholder={placeholder}
        autoComplete={autoComplete}
        className={inputClass}
      />
    </div>
  );
}

function Message({ error, success }: { error?: string; success?: string }) {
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

export function DoctorCreateForm() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setError("");
    startTransition(async () => {
      const result = await createDoctorAction(formData);
      if (!result.success || !result.id) {
        setError(result.error || "Could not create the doctor account.");
        return;
      }
      router.push(`/admin/doctors/${result.id}`);
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <Message error={error} />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="Full name *" name="name" required placeholder="Dr. Asha Verma" />
        <Field
          label="Email address *"
          name="email"
          type="email"
          required
          placeholder="asha@suzzmed.local"
          autoComplete="email"
        />
        <Field
          label="Initial password *"
          name="password"
          type="password"
          required
          placeholder="Minimum 8 characters"
          autoComplete="new-password"
        />
        <Field label="Phone number" name="phone" type="tel" placeholder="+91 98765 43210" />
        <Field label="Medical qualification" name="qualification" placeholder="MBBS, MD" />
        <Field label="Specialization" name="specialization" placeholder="Internal Medicine" />
        <Field
          label="Registration / licence number"
          name="registrationNumber"
          placeholder="Only if verified"
        />
        <Field
          label="Years of experience"
          name="yearsExperience"
          type="number"
          placeholder="e.g. 8"
        />
      </div>

      <div>
        <label className={labelClass} htmlFor="bio">
          Professional description
        </label>
        <textarea
          id="bio"
          name="bio"
          rows={4}
          placeholder="Short professional summary shown in the Doctor Panel"
          className={inputClass}
        />
      </div>

      <div className="flex items-center justify-between gap-3 pt-2">
        <p className="text-[11px] text-[#6A716B]">
          The account is created with the DOCTOR role and Doctor Panel access enabled.
        </p>
        <button
          type="submit"
          disabled={pending}
          className="px-6 py-2.5 rounded-xl bg-[#104D38] hover:bg-[#175840] disabled:opacity-60 text-white text-xs font-bold flex items-center gap-2"
        >
          {pending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          Create doctor
        </button>
      </div>
    </form>
  );
}

export function DoctorEditForm({ doctor }: { doctor: DoctorFormValues }) {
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
      const result = await updateDoctorAction(formData);
      if (!result.success) {
        setError(result.error || "Could not update the doctor profile.");
        return;
      }
      setSuccess("Doctor profile updated.");
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <input type="hidden" name="userId" value={doctor.id} />
      <Message error={error} success={success} />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="Full name *" name="name" defaultValue={doctor.name} required />
        <div>
          <label className={labelClass} htmlFor="email-readonly">
            Email address
          </label>
          <input
            id="email-readonly"
            value={doctor.email}
            readOnly
            className={`${inputClass} bg-gray-50 text-[#6A716B]`}
          />
          <p className="text-[10px] text-[#6A716B] mt-1">
            Contact a SUPER_ADMIN to change the sign-in email.
          </p>
        </div>
        <Field label="Phone number" name="phone" type="tel" defaultValue={doctor.phone} />
        <Field
          label="Medical qualification"
          name="qualification"
          defaultValue={doctor.qualification}
        />
        <Field
          label="Specialization"
          name="specialization"
          defaultValue={doctor.specialization}
        />
        <Field
          label="Registration / licence number"
          name="registrationNumber"
          defaultValue={doctor.registrationNumber}
        />
        <Field
          label="Years of experience"
          name="yearsExperience"
          type="number"
          defaultValue={doctor.yearsExperience}
        />
      </div>

      <div>
        <label className={labelClass} htmlFor="bio">
          Professional description
        </label>
        <textarea
          id="bio"
          name="bio"
          rows={4}
          defaultValue={doctor.bio}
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

export function DoctorPasswordForm({ userId }: { userId: string }) {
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
      const result = await resetDoctorPasswordAction(formData);
      if (!result.success) {
        setError(result.error || "Could not reset the password.");
        return;
      }
      setSuccess("Password reset. Share the new password with the doctor securely.");
      form.reset();
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <input type="hidden" name="userId" value={userId} />
      <Message error={error} success={success} />
      <div>
        <label className={labelClass} htmlFor="new-password">
          New password
        </label>
        <input
          id="new-password"
          name="password"
          type="password"
          minLength={8}
          required
          autoComplete="new-password"
          placeholder="Minimum 8 characters"
          className={inputClass}
        />
      </div>
      <button
        type="submit"
        disabled={pending}
        className="px-4 py-2 rounded-xl bg-[#104D38] text-white text-xs font-bold hover:bg-[#175840] disabled:opacity-60"
      >
        {pending ? "Resetting..." : "Reset password"}
      </button>
    </form>
  );
}
