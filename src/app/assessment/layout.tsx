import React from "react";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Health Assessment",
  description:
    "Take a short assessment to receive a personalised recommendation from the Suzzmed clinical team.",
  path: "/assessment",
});

export default function AssessmentLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
