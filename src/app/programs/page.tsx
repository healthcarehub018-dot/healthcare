import React from "react";
import { Header } from "@/components/marketing/Header";
import { Footer } from "@/components/marketing/Footer";
import { ProgramCatalog } from "@/components/marketing/ProgramCatalog";
import { FinalCTA } from "@/components/marketing/FinalCTA";
import { getSiteSettings, getPrograms, getServices, getNavigation } from "@/lib/data";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Programs & Pricing",
  description:
    "Explore Suzzmed healthcare programs for weight management, vitality, hormonal balance and longevity with transparent pricing.",
  path: "/programs",
});

export const revalidate = 300; // ISR — purged on CMS save via src/lib/revalidate.ts

export default async function ProgramsPage() {
  const [settings, programs, services, headerNav, footerNav] = await Promise.all([
    getSiteSettings(),
    getPrograms(),
    getServices(true),
    getNavigation("HEADER"),
    getNavigation("FOOTER"),
  ]);

  // `?category=` is read client-side (useSearchParams) so this page can be
  // statically rendered; see src/components/marketing/ProgramCatalog.tsx.
  const catalogItems = programs.map((p) => ({
    program: p,
    serviceSlug: p.service?.slug ?? null,
  }));
  const serviceOptions = services.map((s) => ({ slug: s.slug, title: s.title }));

  return (
    <main className="min-h-screen bg-[#F8F9F6] text-[#242824] flex flex-col font-sans">
      <Header
        navItems={headerNav.map((n) => ({ label: n.label, href: n.href }))}
        siteName={settings.site_name}
        ctaLabel={settings.header_cta_label || "Get Started"}
        ctaHref={settings.header_cta_link || "/assessment"}
        transparentOnHero={false}
      />

      <div className="bg-[#104D38] text-white py-16 sm:py-20">
        <div className="max-w-medvi mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <span className="text-xs font-bold tracking-widest uppercase text-[#A7D9AE] block mb-3">
            CLINICAL EXCELLENCE
          </span>
          <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight mb-4">
            Our Care Programs
          </h1>
          <p className="text-base sm:text-lg text-white/80 max-w-2xl mx-auto">
            Evidence-informed telehealth programs tailored to metabolic health, vitality, longevity, and whole-life balance.
          </p>
        </div>
      </div>

      <div className="max-w-medvi mx-auto px-4 sm:px-6 lg:px-8 py-12 flex-1">
        <ProgramCatalog items={catalogItems} services={serviceOptions} />
      </div>

      <FinalCTA />
      <Footer settings={settings} footerNav={footerNav.map((n) => ({ label: n.label, href: n.href }))} />
    </main>
  );
}
