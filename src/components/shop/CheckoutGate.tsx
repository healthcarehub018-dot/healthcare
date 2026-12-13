"use client";

/**
 * Server-enforced checkout gate, rendered by checkout/layout.tsx.
 *
 * Guest checkout is disabled: the wizard is only rendered when there is a
 * signed-in customer AND their email is verified. The API route
 * (/api/checkout) re-checks both conditions server-side — this gate is the
 * UX half, never the only line of defence.
 *
 *   * Not signed in → sign-in / create-account wall (CustomerAuthForm).
 *   * Signed in but unverified → verification wall with a resend button
 *     whose result honestly reflects whether the email actually sent.
 */
import React, { createContext, useContext, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CustomerAuthForm } from "./CustomerAuthForm";
import { resendVerificationAction } from "@/actions/auth-email";
import { logoutAction } from "@/actions/customer";
import { SectionHeading, ShopButton } from "./ui";
import { MailCheck, LogOut, ShieldCheck } from "lucide-react";

export interface CheckoutCustomer {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  provider: string;
}

const CheckoutCustomerContext = createContext<CheckoutCustomer | null>(null);

export function useCheckoutCustomer(): CheckoutCustomer | null {
  return useContext(CheckoutCustomerContext);
}

export function CheckoutGate({
  customer,
  googleAuthEnabled = true,
  children,
}: {
  customer: CheckoutCustomer | null;
  /** Server-passed flag so a broken Google button is never shown. */
  googleAuthEnabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <CheckoutCustomerContext.Provider value={customer}>
      {!customer ? (
        <SignInWall googleAuthEnabled={googleAuthEnabled} />
      ) : !customer.emailVerified ? (
        <VerifyWall customer={customer} />
      ) : (
        children
      )}
    </CheckoutCustomerContext.Provider>
  );
}

function SignInWall({ googleAuthEnabled }: { googleAuthEnabled: boolean }) {
  return (
    <div className="max-w-medvi mx-auto w-full px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div className="text-center max-w-md mx-auto space-y-3">
        <span className="inline-flex items-center gap-2 text-xs font-semibold tracking-[0.18em] uppercase text-[#104D38]">
          <ShieldCheck className="w-4 h-4" aria-hidden="true" />
          Secure checkout
        </span>
        <SectionHeading
          align="center"
          eyebrow="Sign in to check out"
          title="One quick step before checkout"
          description="Orders need an account so you can track delivery, payment verification and prescriptions in one place. You can keep browsing the shop without signing in."
        />
      </div>
      <div className="max-w-md mx-auto">
        <CustomerAuthForm googleAuthEnabled={googleAuthEnabled} />
      </div>
      <p className="text-center text-sm text-[#5C635C]">
        Prefer to look around first?{" "}
        <Link href="/shop" className="font-semibold text-[#104D38] hover:underline">
          Back to the shop
        </Link>
      </p>
    </div>
  );
}

function VerifyWall({ customer }: { customer: CheckoutCustomer }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(
    null
  );

  const resend = async () => {
    setPending(true);
    setMessage(null);
    try {
      const result = await resendVerificationAction();
      if (result.success) {
        setMessage({ ok: true, text: result.info ?? "Verification email sent." });
      } else {
        setMessage({ ok: false, text: result.error ?? "Could not send the email." });
      }
    } catch {
      setMessage({ ok: false, text: "Could not send the email. Please try again." });
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="max-w-medvi mx-auto w-full px-4 sm:px-6 lg:px-8 py-12">
      <div className="max-w-md mx-auto bg-white rounded-3xl p-8 border border-black/5 shadow-sm space-y-6 text-center">
        <span className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-[#E9F1E8] text-[#104D38] mx-auto">
          <MailCheck className="w-6 h-6" aria-hidden="true" />
        </span>
        <SectionHeading
          align="center"
          eyebrow="Verify your email"
          title="Confirm your address to continue"
          description={`We sent a verification link to ${customer.email}. Open it to unlock checkout — the link is valid for 24 hours.`}
        />
        {message && (
          <p
            role="status"
            className={`text-sm rounded-xl px-4 py-3 ${
              message.ok
                ? "bg-[#E9F1E8] text-[#104D38]"
                : "bg-[#FDECEC] text-[#8A2B2B]"
            }`}
          >
            {message.text}
          </p>
        )}
        <div className="space-y-3">
          <ShopButton
            onClick={() => void resend()}
            disabled={pending}
            className="w-full justify-center"
          >
            {pending ? "Sending…" : "Resend verification email"}
          </ShopButton>
          <button
            type="button"
            onClick={() => void logoutAction()}
            className="inline-flex items-center justify-center gap-2 w-full text-sm font-semibold text-[#5C635C] hover:text-[#242824] py-2"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            Sign out and use a different account
          </button>
        </div>
        <p className="text-xs text-[#5C635C]">
          Wrong address or no email arriving?{" "}
          <Link href="/contact" className="font-semibold text-[#104D38] hover:underline">
            Contact support
          </Link>{" "}
          and we will verify it for you.
        </p>
        <p className="text-xs text-[#5C635C]">
          <button
            type="button"
            onClick={() => router.refresh()}
            className="underline hover:text-[#242824]"
          >
            I have verified — refresh
          </button>
        </p>
      </div>
    </div>
  );
}
