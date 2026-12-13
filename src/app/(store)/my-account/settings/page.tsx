import React from "react";
import Link from "next/link";
import { getCurrentCustomer, listActiveCustomerSessions } from "@/lib/shop/customers";
import { logoutFormAction } from "@/actions/account";
import { SectionHeading, Badge } from "@/components/shop/ui";
import {
  ProfileForm,
  PasswordForm,
  ResendVerifyButton,
  SignOutEverywhereButton,
  RevokeSessionButton,
} from "@/components/shop/AccountSettingsForms";
import {
  User,
  MailCheck,
  KeyRound,
  Link2,
  MonitorSmartphone,
  LogOut,
  AlertTriangle,
  CheckCircle2,
} from "lucide-react";

export const dynamic = "force-dynamic";

const ERROR_MESSAGES: Record<string, string> = {
  google_email_mismatch:
    "You can only link a Google account that uses the same email address as your Suzzmed account.",
  google_already_linked:
    "That Google account is already linked to a different Suzzmed account.",
  link_failed: "Could not link the Google account. Please try again.",
};

function shortUserAgent(ua: string | null): string {
  if (!ua) return "Unknown device";
  return ua.length > 72 ? `${ua.slice(0, 72)}…` : ua;
}

function Card({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-3xl p-6 border border-black/5 shadow-sm space-y-4">
      <div className="flex items-start gap-3">
        <span className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#E9F1E8] text-[#104D38] shrink-0">
          <Icon className="w-4 h-4" aria-hidden="true" />
        </span>
        <div>
          <h2 className="font-semibold text-[#242824]">{title}</h2>
          <p className="text-xs text-[#6A716B]">{description}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: { error?: string; linked?: string };
}) {
  const customer = await getCurrentCustomer();
  if (!customer) return null; // layout gates

  const sessions = await listActiveCustomerSessions(customer.id);
  const googleAuthEnabled = Boolean(process.env.GOOGLE_CLIENT_ID);
  const errorMessage = searchParams.error
    ? ERROR_MESSAGES[searchParams.error] ?? "Something went wrong. Please try again."
    : null;

  return (
    <div className="space-y-8">
      <SectionHeading
        eyebrow="Account"
        title="Settings"
        description="Profile, sign-in methods and the devices signed in to your account."
      />

      {searchParams.linked === "1" && (
        <p
          role="status"
          className="flex items-start gap-3 text-sm rounded-2xl px-4 py-3 border bg-[#E9F1E8] text-[#104D38] border-[#104D38]/10"
        >
          <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>Your Google account is now linked — you can sign in with it.</span>
        </p>
      )}
      {errorMessage && (
        <p
          role="alert"
          className="flex items-start gap-3 text-sm rounded-2xl px-4 py-3 border bg-[#FDECEC] text-[#8A2B2B] border-[#8A2B2B]/10"
        >
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{errorMessage}</span>
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <Card
          icon={User}
          title="Profile"
          description="Name and phone used across your account."
        >
          <ProfileForm name={customer.name} phone={customer.phone ?? ""} />
        </Card>

        <Card
          icon={MailCheck}
          title="Email verification"
          description={
            customer.emailVerified
              ? "Your email address is verified — checkout is unlocked."
              : "Verify your email to unlock checkout."
          }
        >
          <div className="flex items-center gap-2">
            <span className="text-sm text-[#242824]">{customer.email}</span>
            {customer.emailVerified ? (
              <Badge tone="green">Verified</Badge>
            ) : (
              <Badge tone="amber">Unverified</Badge>
            )}
          </div>
          {!customer.emailVerified && <ResendVerifyButton email={customer.email} />}
        </Card>

        <Card
          icon={KeyRound}
          title="Password"
          description={
            customer.hasPassword
              ? "Changing your password signs out every other device."
              : "This account uses Google sign-in."
          }
        >
          {customer.hasPassword ? (
            <PasswordForm />
          ) : (
            <p className="text-sm text-[#5C635C]">
              Your account was created with Google, so it has no password.
              {customer.googleLinked
                ? ""
                : " You can still set one later by linking Google first — or contact support."}
            </p>
          )}
        </Card>

        <Card
          icon={Link2}
          title="Sign-in methods"
          description="How you can sign in to this account."
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-2xl border border-black/5 px-4 py-3">
              <span className="text-sm font-semibold text-[#242824]">
                Email & password
              </span>
              <Badge tone={customer.hasPassword ? "green" : "gray"}>
                {customer.hasPassword ? "Enabled" : "Not set"}
              </Badge>
            </div>
            <div className="flex items-center justify-between rounded-2xl border border-black/5 px-4 py-3">
              <span className="text-sm font-semibold text-[#242824]">
                Google
              </span>
              {customer.googleLinked ? (
                <Badge tone="green">Linked</Badge>
              ) : googleAuthEnabled ? (
                <a
                  href="/api/auth/google?next=/my-account/settings"
                  className="text-xs font-semibold text-[#104D38] hover:underline"
                >
                  Link Google account →
                </a>
              ) : (
                <Badge tone="gray">Not configured</Badge>
              )}
            </div>
          </div>
        </Card>
      </div>

      <Card
        icon={MonitorSmartphone}
        title="Signed-in devices"
        description="Sessions active on your account. Revoke anything you do not recognise."
      >
        <div className="space-y-3">
          {sessions.map((session) => (
            <div
              key={session.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-black/5 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="text-sm text-[#242824] truncate">
                  {shortUserAgent(session.userAgent)}
                </p>
                <p className="text-xs text-[#6A716B]">
                  Signed in {new Date(session.createdAt).toLocaleString()}
                  {session.current ? " · this device" : ""}
                </p>
              </div>
              {session.current ? (
                <Badge tone="green">This device</Badge>
              ) : (
                <RevokeSessionButton sessionId={session.id} />
              )}
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-4 pt-2">
          <SignOutEverywhereButton />
          <form action={logoutFormAction}>
            <button
              type="submit"
              className="inline-flex items-center gap-2 text-sm font-semibold text-[#5C635C] hover:text-[#242824]"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              Sign out of this device
            </button>
          </form>
        </div>
      </Card>

      <p className="text-xs text-[#6A716B]">
        Need help with anything here?{" "}
        <Link href="/contact" className="font-semibold text-[#104D38] hover:underline">
          Contact support
        </Link>
        .
      </p>
    </div>
  );
}
