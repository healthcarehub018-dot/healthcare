import React from "react";
import { prisma } from "@/lib/db";
import { updateContentSection } from "@/actions/cms";
import { CmsForm, SaveButton } from "@/components/admin/CmsForm";
import { Save, Eye } from "lucide-react";

export const revalidate = 0;

/**
 * Fallbacks only apply when the section row does not exist yet — the form is
 * prefilled from the database, so a save can never overwrite live copy with
 * stale defaults (the bug this editor used to have).
 */
const DEFAULTS = {
  eyebrow: "Evidence-Informed Metabolic Care",
  title: "A more personal approach to weight management.",
  body: "Explore guided weight-management options, licensed clinical consultations, and transparent ongoing support designed for your actual lifestyle.",
  ctaLabel: "Check Your Options",
  ctaHref: "/assessment?interest=weight-management",
};

export default async function AdminLandingPageEditor() {
  const hero = await prisma.contentSection.findUnique({
    where: { pageKey_sectionKey: { pageKey: "weight-loss", sectionKey: "hero" } },
  });

  const field = (value: string | null | undefined, fallback: string) =>
    value === null || value === undefined || value === "" ? fallback : value;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-black/5">
        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-[#5C775F] block">
            CONVERSION CMS
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#242824] tracking-tight">
            Weight Loss Landing Page Editor
          </h1>
          <p className="text-xs sm:text-sm text-[#6A716B] mt-0.5">
            Manage headlines, trust badges, and conversion copy on the /weight-loss route.
          </p>
        </div>

        <a
          href="/weight-loss"
          target="_blank"
          className="px-4 py-2 rounded-xl bg-white border border-black/10 text-xs font-semibold text-[#242824] hover:bg-gray-50 transition-colors shadow-sm inline-flex items-center gap-1.5"
        >
          <Eye className="w-3.5 h-3.5 text-[#104D38]" />
          <span>View Live Landing Page</span>
        </a>
      </div>

      <div className="bg-white rounded-2xl p-6 sm:p-8 border border-black/5 shadow-sm space-y-6">
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-black/5">
          <div>
            <h3 className="text-lg font-bold text-[#242824]">Hero & Value Proposition</h3>
            <p className="text-xs text-[#6A716B]">
              The high-converting light-background hero section tailored to metabolic care.
            </p>
          </div>
          {!hero && (
            <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-amber-100 text-amber-800">
              Not saved yet
            </span>
          )}
        </div>

        <CmsForm
          action={updateContentSection}
          className="space-y-5"
          successMessage="Landing page hero saved"
        >
          <input type="hidden" name="pageKey" value="weight-loss" />
          <input type="hidden" name="sectionKey" value="hero" />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#242824] mb-1.5">
                Eyebrow Badge
              </label>
              <input
                type="text"
                name="eyebrow"
                defaultValue={field(hero?.eyebrow, DEFAULTS.eyebrow)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#104D38]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#242824] mb-1.5">
                Headline
              </label>
              <input
                type="text"
                name="title"
                defaultValue={field(hero?.title, DEFAULTS.title)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#104D38]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#242824] mb-1.5">
              Supporting Description
            </label>
            <textarea
              name="body"
              rows={3}
              defaultValue={field(hero?.body, DEFAULTS.body)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#104D38]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#242824] mb-1.5">
                Primary CTA Button
              </label>
              <input
                type="text"
                name="ctaLabel"
                defaultValue={field(hero?.ctaLabel, DEFAULTS.ctaLabel)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#104D38]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#242824] mb-1.5">
                CTA Destination
              </label>
              <input
                type="text"
                name="ctaHref"
                defaultValue={field(hero?.ctaHref, DEFAULTS.ctaHref)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#104D38]"
              />
            </div>
          </div>

          <div className="pt-2 flex items-center justify-between gap-4">
            <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-[#242824]">
              <input
                type="checkbox"
                name="visible"
                value="true"
                defaultChecked={hero ? hero.visible : true}
                className="h-4 w-4 rounded border-gray-300 text-[#104D38] focus:ring-[#104D38]"
              />
              <span>Hero is visible on the public landing page</span>
            </label>

            <SaveButton
              className="px-6 py-2.5 rounded-xl bg-[#104D38] hover:bg-[#175840] text-white text-xs font-bold transition-all shadow-sm"
              icon={<Save className="w-3.5 h-3.5" />}
            >
              Update Landing Page Hero
            </SaveButton>
          </div>
        </CmsForm>
      </div>
    </div>
  );
}
