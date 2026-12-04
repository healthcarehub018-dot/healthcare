import React from "react";
import { pageMetadata } from "@/lib/seo";

/**
 * Customer account area — private records, never indexed. robots.txt also
 * disallows /account; this metadata is the belt-and-braces signal.
 */
export const metadata = pageMetadata({
  title: "My Account",
  description: "Manage your Suzzmed orders, addresses and prescriptions.",
  path: "/account",
  noindex: true,
});

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
