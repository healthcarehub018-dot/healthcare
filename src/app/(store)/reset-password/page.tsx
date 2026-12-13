import React from "react";
import Link from "next/link";
import { pageMetadata } from "@/lib/seo";
import { SectionHeading } from "@/components/shop/ui";
import { ResetPasswordForm } from "@/components/shop/ResetPasswordForm";

export const metadata = pageMetadata({
  title: "Reset Password",
  description: "Choose a new password for your Suzzmed customer account.",
  path: "/reset-password",
  noindex: true,
});

export const dynamic = "force-dynamic";

export default function ResetPasswordPage({
  searchParams,
}: {
  searchParams: { token?: string };
}) {
  const token = searchParams.token ?? "";

  return (
    <div className="max-w-medvi mx-auto w-full px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div className="text-center max-w-md mx-auto">
        <SectionHeading
          align="center"
          eyebrow="Account Recovery"
          title="Choose a new password"
          description="This link can be used once. After saving, every signed-in device is signed out."
        />
      </div>
      {token ? (
        <div className="max-w-md mx-auto">
          <ResetPasswordForm token={token} />
        </div>
      ) : (
        <div className="max-w-md mx-auto bg-white rounded-3xl p-8 border border-black/5 shadow-sm text-center space-y-4">
          <p className="text-sm text-[#5C635C]">
            This reset link is missing or invalid. Request a new one.
          </p>
          <Link
            href="/forgot-password"
            className="inline-block w-full py-3 rounded-full bg-[#104D38] text-white text-sm font-semibold hover:bg-[#175840]"
          >
            Request a reset link
          </Link>
        </div>
      )}
    </div>
  );
}
