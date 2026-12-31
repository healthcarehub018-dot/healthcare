import React from "react";
import { Header } from "@/components/marketing/Header";
import { Footer } from "@/components/marketing/Footer";
import { FinalCTA } from "@/components/marketing/FinalCTA";
import { ClipboardCheck, Stethoscope, MessageSquare, Package } from "lucide-react";
import { getSiteSettings, getNavigation } from "@/lib/data";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "How It Works",
  description:
    "See how the Suzzmed plan journey works — choose a goal, answer a few questions, preview your plan, pay and unlock it instantly.",
  path: "/how-it-works",
});

export const revalidate = 300; // ISR — purged on CMS save via src/lib/revalidate.ts

export default async function HowItWorksPage() {
  const [settings, headerNav, footerNav] = await Promise.all([
    getSiteSettings(),
    getNavigation("HEADER"),
    getNavigation("FOOTER"),
  ]);

  const steps = [
    {
      num: "01",
      icon: ClipboardCheck,
      title: "Choose Your Goal",
      desc: "Browse the goal catalogue and pick what you want — weight management, nutrition, wellness and more. Each goal shows its questions, deliverable and price upfront.",
    },
    {
      num: "02",
      icon: Stethoscope,
      title: "Answer a Few Tailored Questions",
      desc: "A short, goal-specific questionnaire takes 2 to 3 minutes. Your answers are saved as you go, so you can pause and resume without losing progress.",
    },
    {
      num: "03",
      icon: Package,
      title: "Preview, Pay & Unlock",
      desc: "Your personalised plan is generated automatically and shown as a locked preview first — title, sections and scope. Pay only if you like it, and verified payment unlocks the full plan immediately.",
    },
    {
      num: "04",
      icon: MessageSquare,
      title: "Revisit Anytime",
      desc: "Unlocked plans stay in My Plans on your account for later. Cases that need professional judgement are clearly flagged and referred to a qualified professional instead of a plan.",
    },
  ];

  return (
    <main className="min-h-screen bg-[#F8F9F6] text-[#242824] flex flex-col font-sans">
      <Header
        navItems={headerNav.map((n) => ({ label: n.label, href: n.href }))}
        siteName={settings.site_name}
        ctaLabel={settings.header_cta_label || "Get Started"}
        ctaHref={settings.header_cta_link || "/plans"}
        transparentOnHero={false}
      />

      <div className="bg-[#104D38] text-white py-20 sm:py-28 text-center">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <span className="text-xs font-bold tracking-widest uppercase text-[#A7D9AE] block mb-3">
            THE CARE PATHWAY
          </span>
          <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight mb-6">
            Simple, transparent healthcare.
          </h1>
          <p className="text-lg sm:text-xl text-white/80 max-w-2xl mx-auto leading-relaxed">
            Discover how easy it is to connect with dedicated medical professionals, receive personalized care, and maintain continuous accountability.
          </p>
        </div>
      </div>

      <section className="py-20 sm:py-28">
        <div className="max-w-medvi mx-auto px-4 sm:px-6 lg:px-8">
          <div className="space-y-16">
            {steps.map((s, idx) => {
              const Icon = s.icon;
              const isEven = idx % 2 === 1;
              return (
                <div
                  key={s.num}
                  className={`grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-16 items-center ${
                    isEven ? "lg:flex-row-reverse" : ""
                  }`}
                >
                  <div className={`lg:col-span-4 ${isEven ? "lg:order-2" : "lg:order-1"}`}>
                    <div className="w-20 h-20 rounded-3xl bg-[#E9F1E8] text-[#104D38] flex items-center justify-center font-extrabold text-3xl mb-6 shadow-sm">
                      {s.num}
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-bold text-[#242824] mb-3">
                      {s.title}
                    </h2>
                    <p className="text-base text-[#6A716B] leading-relaxed">
                      {s.desc}
                    </p>
                  </div>

                  <div className={`lg:col-span-8 ${isEven ? "lg:order-1" : "lg:order-2"}`}>
                    <div className="p-8 sm:p-12 rounded-3xl bg-white border border-black/5 shadow-sm">
                      <div className="flex items-center gap-4 mb-4">
                        <div className="w-10 h-10 rounded-2xl bg-[#104D38] text-white flex items-center justify-center">
                          <Icon className="w-5 h-5" />
                        </div>
                        <span className="text-xs uppercase font-bold tracking-wider text-[#5C775F]">
                          Standard Quality Check
                        </span>
                      </div>
                      <p className="text-sm text-[#242824] font-medium leading-relaxed">
                        Plans are generated from your own answers with general wellness guidance only — never diagnosis or treatment. Payment is verified server-side before anything unlocks, and clinical red flags are referred to a qualified professional.
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <FinalCTA />
      <Footer settings={settings} footerNav={footerNav.map((n) => ({ label: n.label, href: n.href }))} />
    </main>
  );
}
