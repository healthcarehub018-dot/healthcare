import React from "react";
import { pageMetadata } from "@/lib/seo";
import { SectionHeading } from "@/components/shop/ui";
import { ForgotPasswordForm } from "@/components/shop/ForgotPasswordForm";

export const metadata = pageMetadata({
  title: "Forgot Password",
  description: "Reset the password for your Suzzmed customer account.",
  path: "/forgot-password",
  noindex: true,
});

export const dynamic = "force-dynamic";

export default function ForgotPasswordPage() {
  return (
    <div className="max-w-medvi mx-auto w-full px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div className="text-center max-w-md mx-auto">
        <SectionHeading
          align="center"
          eyebrow="Account Recovery"
          title="Forgot your password?"
          description="Enter your account email and we will send a reset link — valid for 1 hour, usable once."
        />
      </div>
      <div className="max-w-md mx-auto">
        <ForgotPasswordForm />
      </div>
    </div>
  );
}
