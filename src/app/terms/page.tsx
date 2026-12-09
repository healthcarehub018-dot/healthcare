import { LegalPageLayout } from "@/components/marketing/LegalPageLayout";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Terms of Service",
  description:
    "The terms and conditions that govern your use of Suzzmed Healthcare services.",
  path: "/terms",
});

export const revalidate = 300; // ISR — purged on CMS save via src/lib/revalidate.ts

export default function TermsPage() {
  return <LegalPageLayout slug="terms" />;
}
