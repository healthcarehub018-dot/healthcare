import { LegalPageLayout } from "@/components/marketing/LegalPageLayout";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Privacy Policy",
  description:
    "How Suzzmed Healthcare collects, uses and protects your personal and health information.",
  path: "/privacy",
});

export const revalidate = 0;

export default function PrivacyPage() {
  return <LegalPageLayout slug="privacy" />;
}
