import React from "react";
import { Header } from "@/components/marketing/Header";
import { Footer } from "@/components/marketing/Footer";
import { Mail, Phone, Clock, ShieldCheck } from "lucide-react";
import { getSiteSettings, getNavigation } from "@/lib/data";
import { ContactForm } from "./ContactForm";

// ISR: the shell reads CMS settings/navigation, so it is cached like the
// other marketing pages and purged by src/lib/revalidate.ts on every save.
export const revalidate = 300;

export default async function ContactPage() {
  const [settings, headerNav, footerNav] = await Promise.all([
    getSiteSettings(),
    getNavigation("HEADER"),
    getNavigation("FOOTER"),
  ]);

  const contactEmail = settings.contact_email || "care@suzzmed.local";
  const contactPhone = settings.contact_phone || "+1 (800) 492-SUZZ";
  // Stored as one pipe-separated string; rendered as the two-line block the
  // design uses (fallback keeps the copy the page shipped with).
  const hours =
    (settings.contact_hours || "Mon - Fri: 8am - 8pm EST | Sat: 9am - 5pm EST")
      .split("|")
      .map((line) => line.trim())
      .filter(Boolean);

  return (
    <main className="min-h-screen bg-[#F8F9F6] text-[#242824] flex flex-col font-sans">
      <Header
        navItems={headerNav.map((n) => ({ label: n.label, href: n.href }))}
        siteName={settings.site_name || "Suzzmed"}
        ctaLabel={settings.header_cta_label || "Get Started"}
        ctaHref={settings.header_cta_link || "/assessment"}
        transparentOnHero={false}
      />

      <div className="bg-[#104D38] text-white py-16 sm:py-24 text-center">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <span className="text-xs font-bold tracking-widest uppercase text-[#A7D9AE] block mb-3">
            GET IN TOUCH
          </span>
          <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight mb-4">
            Connect With Our Care Team
          </h1>
          <p className="text-base sm:text-lg text-white/80 max-w-2xl mx-auto leading-relaxed">
            Have questions about our programs, clinical intake, or partnership opportunities? Reach
            out below.
          </p>
        </div>
      </div>

      <div className="max-w-medvi mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-24 flex-1">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16">
          {/* Left Column: Contact info */}
          <div className="lg:col-span-5 space-y-8">
            <div>
              <span className="text-xs font-bold tracking-widest uppercase text-[#5C775F] block mb-2">
                COORDINATION CHANNELS
              </span>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#242824] mb-4">
                We are here to assist your care journey.
              </h2>
              <p className="text-base text-[#6A716B] leading-relaxed">
                Our care concierges and patient coordination specialists respond to all non-emergency
                inquiries within 24 business hours.
              </p>
            </div>

            <div className="space-y-6">
              <div className="flex items-start gap-4 p-5 rounded-2xl bg-white border border-black/5 shadow-sm">
                <div className="w-12 h-12 rounded-xl bg-[#E9F1E8] text-[#104D38] flex items-center justify-center shrink-0">
                  <Mail className="w-5 h-5 text-[#104D38]" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#242824]">Email Us</h3>
                  <a
                    href={`mailto:${contactEmail}`}
                    className="text-sm text-[#104D38] hover:underline font-medium"
                  >
                    {contactEmail}
                  </a>
                  <p className="text-xs text-[#6A716B] mt-0.5">
                    Average reply time: under 4 hours
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-4 p-5 rounded-2xl bg-white border border-black/5 shadow-sm">
                <div className="w-12 h-12 rounded-xl bg-[#E9F1E8] text-[#104D38] flex items-center justify-center shrink-0">
                  <Phone className="w-5 h-5 text-[#104D38]" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#242824]">Call Our Care Team</h3>
                  <p className="text-sm text-[#242824] font-medium">{contactPhone}</p>
                  <p className="text-xs text-[#6A716B] mt-0.5">Toll-free nationwide</p>
                </div>
              </div>

              <div className="flex items-start gap-4 p-5 rounded-2xl bg-white border border-black/5 shadow-sm">
                <div className="w-12 h-12 rounded-xl bg-[#E9F1E8] text-[#104D38] flex items-center justify-center shrink-0">
                  <Clock className="w-5 h-5 text-[#104D38]" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#242824]">Support Hours</h3>
                  {hours.map((line) => (
                    <p key={line} className="text-sm text-[#242824]">
                      {line}
                    </p>
                  ))}
                </div>
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-[#E9F1E8] text-xs text-[#104D38] flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-[#104D38] shrink-0 mt-0.5" />
              <p>
                <strong>Clinical Privacy Notice:</strong> Do not submit sensitive medical records,
                laboratory photos, or emergency clinical data through this general inquiry form. For
                emergencies, please call 911.
              </p>
            </div>
          </div>

          {/* Right Column: Contact form */}
          <div className="lg:col-span-7">
            <ContactForm />
          </div>
        </div>
      </div>

      <Footer
        settings={settings}
        footerNav={footerNav.map((n) => ({ label: n.label, href: n.href }))}
      />
    </main>
  );
}
