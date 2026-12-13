import React from "react";
import { redirect } from "next/navigation";
import { getCurrentCustomer } from "@/lib/shop/customers";
import { CustomerAuthForm } from "@/components/shop/CustomerAuthForm";
import { SectionHeading } from "@/components/shop/ui";
import { CheckCircle2, AlertTriangle, Info } from "lucide-react";

export const dynamic = "force-dynamic";

/** Stable error codes from the OAuth callback and rate limiters. */
const ERROR_MESSAGES: Record<string, string> = {
  google_not_configured:
    "Google sign-in is not configured on this site yet. You can sign in with your email and password instead.",
  oauth_state:
    "That sign-in attempt expired or was interrupted. Please try again.",
  oauth_cancelled: "Google sign-in was cancelled.",
  oauth_failed:
    "Google sign-in could not be completed. Please try again, or sign in with your password.",
  verify_first:
    "We found an account with this email whose address is not verified yet. Sign in with your password first, verify your email, then link Google from Settings.",
  account_inactive:
    "This account has been deactivated. Please contact support for help.",
  too_many_attempts:
    "Too many attempts. Please wait a few minutes and try again.",
  google_email_mismatch:
    "You can only link a Google account that uses the same email address.",
  google_already_linked:
    "That Google account is already linked to a different Suzzmed account.",
  link_failed: "Could not link the Google account. Please try again.",
};

function validNext(value: string | undefined): string | null {
  if (!value) return null;
  return value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\")
    ? value
    : null;
}

export default async function AccountPage({
  searchParams,
}: {
  searchParams: { verify?: string; reset?: string; error?: string; next?: string };
}) {
  const customer = await getCurrentCustomer();

  // Already signed in → the dashboard (carrying any status banners over).
  if (customer) {
    const params = new URLSearchParams();
    if (searchParams.verify) params.set("verify", searchParams.verify);
    if (searchParams.reset) params.set("reset", searchParams.reset);
    if (searchParams.error) params.set("error", searchParams.error);
    const carried = params.toString();
    const next = validNext(searchParams.next);
    if (next) redirect(`${next}${carried ? `?${carried}` : ""}`);
    redirect(`/my-account${carried ? `?${carried}` : ""}`);
  }

  const errorMessage = searchParams.error
    ? ERROR_MESSAGES[searchParams.error] ?? "Something went wrong. Please try again."
    : null;

  return (
    <div className="max-w-medvi mx-auto w-full px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div className="text-center max-w-md mx-auto">
        <SectionHeading
          align="center"
          eyebrow="Customer Account"
          title="Sign in to Suzzmed"
          description="Track your orders, manage delivery addresses, and view your prescriptions."
        />
      </div>

      {searchParams.verify === "success" && (
        <p
          role="status"
          className="max-w-md mx-auto flex items-start gap-3 text-sm rounded-2xl px-4 py-3 bg-[#E9F1E8] text-[#104D38] border border-[#104D38]/10"
        >
          <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Your email address is verified — you can now sign in and check out.
          </span>
        </p>
      )}
      {searchParams.verify === "invalid" && (
        <p
          role="alert"
          className="max-w-md mx-auto flex items-start gap-3 text-sm rounded-2xl px-4 py-3 bg-[#FDECEC] text-[#8A2B2B] border border-[#8A2B2B]/10"
        >
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            That verification link is invalid, expired, or was already used.
            Sign in and request a new one.
          </span>
        </p>
      )}
      {searchParams.reset === "1" && (
        <p
          role="status"
          className="max-w-md mx-auto flex items-start gap-3 text-sm rounded-2xl px-4 py-3 bg-[#E9F1E8] text-[#104D38] border border-[#104D38]/10"
        >
          <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Your password has been reset. Sign in with your new password.
          </span>
        </p>
      )}
      {errorMessage && (
        <p
          role="alert"
          className="max-w-md mx-auto flex items-start gap-3 text-sm rounded-2xl px-4 py-3 bg-[#FDECEC] text-[#8A2B2B] border border-[#8A2B2B]/10"
        >
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{errorMessage}</span>
        </p>
      )}
      {!errorMessage && (
        <p className="max-w-md mx-auto flex items-start gap-3 text-xs rounded-2xl px-4 py-3 bg-white border border-black/5 text-[#5C635C]">
          <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Orders need an account and a verified email — guest checkout is not
            available. Browsing the shop stays open to everyone.
          </span>
        </p>
      )}

      <div className="max-w-md mx-auto">
        <CustomerAuthForm googleAuthEnabled={Boolean(process.env.GOOGLE_CLIENT_ID)} />
      </div>
    </div>
  );
}
