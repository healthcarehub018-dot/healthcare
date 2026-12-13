"use client";

/**
 * Interactive forms for My Suzzmed → Settings. Every action re-reads the
 * session server-side; these components only render the outcome honestly.
 */
import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { updateProfileAction, changePasswordAction, logoutEverywhereAction, revokeSessionAction } from "@/actions/account";
import { resendVerificationAction } from "@/actions/auth-email";

function useAction() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const run = async (action: () => Promise<{ success: boolean; error?: string; info?: string }>) => {
    setPending(true);
    setError(null);
    setInfo(null);
    try {
      const res = await action();
      if (res.success) {
        setInfo(res.info ?? "Saved.");
        router.refresh();
      } else {
        setError(res.error ?? "Something went wrong.");
      }
      return res.success;
    } catch {
      setError("Something went wrong. Please try again.");
      return false;
    } finally {
      setPending(false);
    }
  };

  return { pending, error, info, run, setError, clear: () => { setError(null); setInfo(null); } };
}

function Feedback({ error, info }: { error: string | null; info: string | null }) {
  if (error)
    return (
      <p role="alert" className="text-xs text-red-700">
        {error}
      </p>
    );
  if (info)
    return (
      <p role="status" className="text-xs text-[#104D38] bg-[#E9F1E8] rounded-xl px-3 py-2">
        {info}
      </p>
    );
  return null;
}

export function ProfileForm({ name, phone }: { name: string; phone: string }) {
  const { pending, error, info, run } = useAction();

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void run(() => updateProfileAction(new FormData(e.currentTarget)));
      }}
      className="space-y-4"
    >
      <input
        name="name"
        required
        defaultValue={name}
        maxLength={80}
        placeholder="Full name"
        className="w-full rounded-2xl border border-black/10 px-4 py-3 text-sm bg-[#F8F9F6]"
      />
      <input
        name="phone"
        defaultValue={phone ?? ""}
        maxLength={16}
        placeholder="Phone (10-digit mobile)"
        className="w-full rounded-2xl border border-black/10 px-4 py-3 text-sm bg-[#F8F9F6]"
      />
      <Feedback error={error} info={info} />
      <button
        type="submit"
        disabled={pending}
        className="px-6 py-3 rounded-full bg-[#104D38] text-white text-sm font-semibold hover:bg-[#175840] disabled:opacity-50"
      >
        {pending ? "Saving…" : "Save profile"}
      </button>
    </form>
  );
}

export function PasswordForm() {
  const { pending, error, info, run, setError } = useAction();

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const newPassword = (form.newPassword as HTMLInputElement).value;
        const confirm = (form.confirm as HTMLInputElement).value;
        if (newPassword !== confirm) {
          setError("The passwords do not match.");
          return;
        }
        void run(() => changePasswordAction(new FormData(form)));
      }}
      className="space-y-4"
    >
      <input
        name="currentPassword"
        type="password"
        required
        autoComplete="current-password"
        placeholder="Current password *"
        className="w-full rounded-2xl border border-black/10 px-4 py-3 text-sm bg-[#F8F9F6]"
      />
      <input
        name="newPassword"
        type="password"
        required
        minLength={8}
        autoComplete="new-password"
        placeholder="New password * (min 8 characters)"
        className="w-full rounded-2xl border border-black/10 px-4 py-3 text-sm bg-[#F8F9F6]"
      />
      <input
        name="confirm"
        type="password"
        required
        minLength={8}
        autoComplete="new-password"
        placeholder="Confirm new password *"
        className="w-full rounded-2xl border border-black/10 px-4 py-3 text-sm bg-[#F8F9F6]"
      />
      <Feedback error={error} info={info} />
      <button
        type="submit"
        disabled={pending}
        className="px-6 py-3 rounded-full bg-[#104D38] text-white text-sm font-semibold hover:bg-[#175840] disabled:opacity-50"
      >
        {pending ? "Updating…" : "Change password"}
      </button>
      <p className="text-xs text-[#6A716B]">
        Every other signed-in device is signed out after a password change.
      </p>
    </form>
  );
}

export function ResendVerifyButton({ email }: { email: string }) {
  const { pending, error, info, run } = useAction();

  return (
    <div className="space-y-3">
      <Feedback error={error} info={info} />
      <button
        type="button"
        onClick={() => void run(() => resendVerificationAction())}
        disabled={pending}
        className="px-6 py-3 rounded-full bg-[#104D38] text-white text-sm font-semibold hover:bg-[#175840] disabled:opacity-50"
      >
        {pending ? "Sending…" : `Send verification email to ${email}`}
      </button>
    </div>
  );
}

export function RevokeSessionButton({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const revoke = async () => {
    setPending(true);
    setError(null);
    try {
      const res = await revokeSessionAction(sessionId);
      if (res.success) router.refresh();
      else setError(res.error ?? "Could not sign that device out.");
    } catch {
      setError("Could not sign that device out.");
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="space-y-1 text-right">
      <button
        type="button"
        onClick={() => void revoke()}
        disabled={pending}
        className="text-xs font-semibold text-[#8A2B2B] hover:underline disabled:opacity-50"
      >
        {pending ? "Signing out…" : "Sign out"}
      </button>
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

export function SignOutEverywhereButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setPending(true);
    setError(null);
    try {
      const res = await logoutEverywhereAction();
      if (res.success) {
        router.push("/account");
        router.refresh();
      } else {
        setError(res.error ?? "Could not sign out.");
      }
    } catch {
      setError("Could not sign out.");
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => void run()}
        disabled={pending}
        className="px-6 py-3 rounded-full border border-[#8A2B2B]/30 text-[#8A2B2B] text-sm font-semibold hover:bg-[#FDECEC] disabled:opacity-50"
      >
        {pending ? "Signing out…" : "Sign out everywhere"}
      </button>
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
