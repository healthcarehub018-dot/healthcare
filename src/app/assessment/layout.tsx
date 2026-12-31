import React from "react";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Choose Your Plan",
  description:
    "Pick a goal, answer a few questions and preview your personalised Suzzmed plan before you pay.",
  path: "/assessment",
  noindex: true,
});

export default function AssessmentLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
