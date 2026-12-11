import { Header } from "@/components/marketing/Header";
import { Footer } from "@/components/marketing/Footer";
import { Suspense } from "react";
import { AssessmentWizard } from "./AssessmentWizard";

/**
 * /assessment — server component (P3-4).
 *
 * Only the wizard itself is interactive; it needs useSearchParams, so it is
 * wrapped in Suspense here (required by Next for boundary-safe rendering).
 * Everything around it — header, footer, loading fallback — is static and
 * rendered on the server.
 */
export default function AssessmentPage() {
  return (
    <main className="min-h-screen bg-[#F8F9F6] text-[#242824] flex flex-col font-sans">
      <Header transparentOnHero={false} />
      <Suspense fallback={<div className="p-12 text-center text-[#6A716B]">Loading assessment...</div>}>
        <AssessmentWizard />
      </Suspense>
      <Footer />
    </main>
  );
}
