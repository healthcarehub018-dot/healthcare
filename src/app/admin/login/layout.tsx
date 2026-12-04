import React from "react";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Admin Sign In",
  description: "Suzzmed clinical administration sign in.",
  path: "/admin/login",
  noindex: true,
});

export default function AdminLoginLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
