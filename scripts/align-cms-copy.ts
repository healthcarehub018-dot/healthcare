/**
 * One-time, non-destructive CMS alignment.
 *
 * The public pages used to render hand-written copy while the CMS rows held
 * older seeded copy. Now that the pages READ from the CMS, the rows are
 * updated to the exact copy that is live today, so the site looks identical
 * after the wiring and the editors show what visitors see.
 *
 * Only the fields the live pages render are touched; bodies/items that are
 * already live (read from the CMS before) are left alone.
 * Run: npx tsx scripts/align-cms-copy.ts
 */
import { prisma } from "../src/lib/db";

type SectionUpdate = {
  pageKey: string;
  sectionKey: string;
  data: Record<string, unknown>;
};

const SECTION_UPDATES: SectionUpdate[] = [
  // ---- Homepage (rendered by src/app/page.tsx) ----
  {
    pageKey: "home",
    sectionKey: "hero_dark",
    data: {
      eyebrow: "Join **thousands of** Suzzmed patients",
      title: "Healthcare, reimagined for real life.",
      body: "We connect you with licensed providers online—simple, direct, and built for real life. No waiting rooms. No unnecessary steps. Just care that works.",
    },
  },
  {
    pageKey: "home",
    sectionKey: "weight_feature",
    data: {
      eyebrow: "DOCTOR-GUIDED WEIGHT CARE",
      title: "Weight loss made easier with personalized care",
      ctaLabel: "Get Started",
    },
  },
  {
    pageKey: "home",
    sectionKey: "womens_wellness",
    data: {
      eyebrow: "CARE DESIGNED FOR WOMEN'S HEALTH",
      title: "Whole-body care for her balance, vitality, and confidence",
    },
  },
  {
    pageKey: "home",
    sectionKey: "nutrition_feature",
    data: {
      eyebrow: "METABOLIC NUTRITION",
      title: "Fuel your transformation, protect your progress",
    },
  },
  {
    pageKey: "home",
    sectionKey: "mens_wellness",
    data: {
      eyebrow: "CARE FOR ENERGY, HORMONES, AND PERFORMANCE",
      title: "Men's healthcare, built for men who expect more",
    },
  },
  {
    pageKey: "home",
    sectionKey: "peptides_longevity",
    data: {
      eyebrow: "ADVANCED PEPTIDE SUPPORT",
      title: "Targeted support for recovery, performance, and longevity",
    },
  },
  // ---- /weight-loss hero (rendered by src/app/weight-loss/page.tsx) ----
  // `visible` was false (the old page ignored it) and the eyebrow had a
  // typing artefact; the live page shows the hero, so the row matches it.
  {
    pageKey: "weight-loss",
    sectionKey: "hero",
    data: {
      eyebrow: "Evidence-Informed Metabolic Care",
      title: "A more personal approach to weight management.",
      body: "Explore guided weight-management options, licensed clinical consultations, and transparent ongoing support designed for your actual lifestyle.",
      ctaLabel: "Check Your Options",
      ctaHref: "/assessment?interest=weight-management",
      visible: true,
    },
  },
];

/** Settings the /weight-loss promo banner now renders from the CMS. */
const SETTING_UPDATES: Record<string, string> = {
  promo_banner_active: "true",
  promo_banner_text: "✨ Telehealth Intake Consultations Included in Initial Membership Plans",
  promo_banner_link: "/assessment?interest=weight-management",
};

async function main() {
  for (const { pageKey, sectionKey, data } of SECTION_UPDATES) {
    const existing = await prisma.contentSection.findUnique({
      where: { pageKey_sectionKey: { pageKey, sectionKey } },
    });
    if (!existing) {
      console.warn(`SKIP  ${pageKey}/${sectionKey} — row does not exist`);
      continue;
    }
    await prisma.contentSection.update({
      where: { pageKey_sectionKey: { pageKey, sectionKey } },
      data,
    });
    console.log(`OK    ${pageKey}/${sectionKey} — ${Object.keys(data).join(", ")}`);
  }

  for (const [key, value] of Object.entries(SETTING_UPDATES)) {
    await prisma.siteSetting.upsert({
      where: { key },
      update: { value },
      create: { key, value },
    });
    console.log(`OK    setting:${key}`);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
