import { LegalPageLayout } from "@/components/marketing/LegalPageLayout";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Terms of Service",
  description:
    "The terms and conditions that govern your use of Suzzmed Healthcare services.",
  path: "/terms",
});

export const revalidate = 0;

export default function TermsPage() {
  return <LegalPageLayout slug="terms" />;
}
