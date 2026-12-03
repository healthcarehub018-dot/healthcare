"use client";

/**
 * Account link for the shop header (desktop + mobile drawer).
 * Points to the customer account area; no state needed.
 */
import React from "react";
import Link from "next/link";
import { User } from "lucide-react";

export function AccountLink({ className }: { className?: string }) {
  return (
    <Link
      href="/account"
      aria-label="Your account"
      className={
        className ??
        "inline-flex items-center justify-center w-10 h-10 rounded-full hover:bg-[#E9F1E8] transition-colors text-[#242824]"
      }
    >
      <User className="w-5 h-5" />
    </Link>
  );
}
