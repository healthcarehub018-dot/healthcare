"use client";

/**
 * Route-level error boundary. Shows a friendly, branded recovery screen and
 * never leaks the raw error, stack trace or digest to the visitor; the
 * technical detail stays in the browser console for debugging.
 */
import React, { useEffect } from "react";
import Link from "next/link";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Page error:", error);
  }, [error]);

  return (
    <div className="min-h-[60vh] bg-[#F8F9F6] text-[#242824] flex items-center justify-center px-4 py-16 font-sans">
      <div className="max-w-md w-full text-center space-y-6">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#B45309]">
          Something went wrong
        </p>
        <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight">
          We hit a temporary problem
        </h1>
        <p className="text-sm sm:text-base text-[#6F7770] leading-relaxed">
          Please try again — this is usually temporary. If it keeps happening, our team is
          happy to help.
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex items-center px-6 py-3 rounded-full bg-[#104D38] text-white text-sm font-semibold hover:bg-[#175840] transition-colors"
          >
            Try again
          </button>
          <Link
            href="/"
            className="inline-flex items-center px-6 py-3 rounded-full bg-white border border-black/10 text-sm font-semibold hover:bg-[#E9F1E8] transition-colors"
          >
            Back to homepage
          </Link>
        </div>
        <Link href="/contact" className="inline-block text-xs text-[#104D38] hover:underline">
          Contact support
        </Link>
      </div>
    </div>
  );
}
