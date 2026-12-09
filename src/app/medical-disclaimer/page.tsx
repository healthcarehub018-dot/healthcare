import { LegalPageLayout } from "@/components/marketing/LegalPageLayout";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Medical Disclaimer",
  description:
    "Important information about the limits of content published by Suzzmed Healthcare.",
  path: "/medical-disclaimer",
});

export const revalidate = 300; // ISR — purged on CMS save via src/lib/revalidate.ts

export default function MedicalDisclaimerPage() {
  return <LegalPageLayout slug="medical-disclaimer" />;
}
