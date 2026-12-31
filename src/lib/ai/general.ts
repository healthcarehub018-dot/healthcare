import {
  generalTemplateSchema,
  resultContentSchema,
  type Answers,
  type Question,
  type ResultContent,
} from "./schemas";
import { CANONICAL_DISCLAIMER } from "./types";

/**
 * Deterministic General Result Mode.
 *
 * Works with zero API keys. Uses only the stored service information, the
 * admin-approved general template and the customer's non-clinical selections.
 * It never invents measurements, diagnoses, medical facts or outcomes, and
 * never claims to be AI-generated.
 */

interface TemplateContext {
  serviceTitle: string;
  programTitle?: string | null;
  deliverable: string;
}

function fillPlaceholders(input: string, ctx: TemplateContext): string {
  return input
    .replace(/\{\{\s*service\s*\}\}/gi, ctx.serviceTitle)
    .replace(/\{\{\s*program\s*\}\}/gi, ctx.programTitle || ctx.serviceTitle)
    .replace(/\{\{\s*deliverable\s*\}\}/gi, ctx.deliverable);
}

function mapStrings<T>(value: T, ctx: TemplateContext): T {
  if (typeof value === "string") return fillPlaceholders(value, ctx) as T;
  if (Array.isArray(value)) return value.map((v) => mapStrings(v, ctx)) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = mapStrings(v, ctx);
    }
    return out as T;
  }
  return value;
}

const FALLBACK_TEMPLATE = {
  title: "General Guidance for {{service}}",
  summary:
    "This general guidance is based on the published information for {{service}} and the non-clinical preferences you selected. It is not personalized medical advice.",
  sections: [
    {
      heading: "About this service",
      body: "{{service}} provides {{deliverable}}. The information below offers broadly safe general wellness guidance only.",
      bullets: [],
    },
    {
      heading: "Practical considerations",
      body: "Focus on consistent everyday habits rather than extreme changes. Choose one small step at a time and seek qualified professional advice for any clinical question.",
      bullets: [],
    },
  ],
  recommendations: [
    "Choose one or two small, sustainable habits to focus on first.",
    "Keep balanced meals, regular hydration, and consistent sleep routines as foundations.",
    "Consult a qualified professional for any personal medical or dietary concern.",
  ],
  practicalSteps: [
    "Write down one realistic habit you can practice this week.",
    "Plan a simple routine that fits your daily schedule.",
    "Review how it felt after a week and adjust gradually.",
  ],
  limitations: [
    "This is general wellness information, not personalized medical advice.",
    "It does not cover diagnosis, treatment, medications, or therapeutic diets.",
  ],
  whenToSeekHelp: [
    "Consult a registered medical practitioner or registered dietitian for personal medical or diet advice.",
    "Seek emergency services immediately for serious symptoms.",
  ],
  nextSteps: [
    "Contact the Suzzmed care team if you would like professional guidance.",
  ],
};

const FOCUS_STEP_SUGGESTIONS: Record<string, string> = {
  "Meal planning": "Set aside 10 minutes to plan two or three simple meals for the coming week.",
  Hydration: "Keep a water bottle visible and drink a glass of water with each meal.",
  "Fibre-rich foods": "Add one fruit or vegetable to each main meal and choose whole grains where practical.",
  "Protein awareness": "Include a protein source such as dal, beans, tofu, eggs, fish, dairy, or lean meat with meals where suitable for you.",
  "Portion habits": "Use a consistent plate or bowl and serve portions once rather than refilling automatically.",
  "Sleep and daily routine": "Aim for a consistent sleep and wake time and wind down without screens for a short period before bed.",
  "Daily routine": "Anchor one healthy habit to an existing daily routine such as breakfast or an evening walk.",
  "Preparing for a professional consultation": "Write down your top questions and goals to discuss with a qualified professional.",
  Movement: "Add a gentle 10–20 minute walk or movement break on most days.",
};

function humanizeAnswer(value: unknown): string | null {
  if (typeof value === "string") return value.trim() || null;
  if (Array.isArray(value)) {
    const items = value.filter((v): v is string => typeof v === "string" && v.trim() !== "");
    return items.length ? items.join(", ") : null;
  }
  return null;
}

/** Safe, non-clinical personalization derived only from selected answers. */
function applySafePersonalization(
  content: ResultContent,
  questions: Question[],
  answers: Answers,
  ctx: TemplateContext
): ResultContent {
  const next: ResultContent = {
    ...content,
    sections: content.sections.map((s) => ({ ...s, bullets: [...s.bullets] })),
    recommendations: [...content.recommendations],
    practicalSteps: [...content.practicalSteps],
    limitations: [...content.limitations],
    whenToSeekHelp: [...content.whenToSeekHelp],
    nextSteps: [...content.nextSteps],
  };

  const labelById = new Map(questions.map((q) => [q.id, q.label]));
  const selectedFocus = Array.isArray(answers.focus_areas)
    ? answers.focus_areas.filter((v): v is string => typeof v === "string")
    : typeof answers.focus_areas === "string"
      ? [answers.focus_areas]
      : [];

  // Add deterministic, pre-written practical steps for selected focus areas.
  const addedSteps = new Set(next.practicalSteps);
  const focusSteps: string[] = [];
  for (const focus of selectedFocus) {
    const suggestion = FOCUS_STEP_SUGGESTIONS[focus];
    if (suggestion && !addedSteps.has(suggestion) && focusSteps.length < 4) {
      focusSteps.push(suggestion);
      addedSteps.add(suggestion);
    }
  }
  if (focusSteps.length > 0) {
    next.practicalSteps = [...next.practicalSteps, ...focusSteps].slice(0, 10);
  }

  // Dietary preference wording — general, non-clinical only.
  const prefs = Array.isArray(answers.dietary_preference)
    ? answers.dietary_preference.filter((v): v is string => typeof v === "string")
    : [];
  if (prefs.includes("Vegan")) {
    next.recommendations.push(
      "Include plant proteins such as lentils, beans, tofu, and chickpeas regularly, and consider professional advice on vitamin B12 and overall nutrient coverage."
    );
  } else if (prefs.includes("Vegetarian") || prefs.includes("Egg-based / eggetarian")) {
    next.recommendations.push(
      "Include protein-rich vegetarian options such as dal, beans, paneer, tofu, curd, or eggs where suitable for you."
    );
  }

  // Meal setup wording.
  if (answers.meal_setup === "I mostly eat out or order in") {
    next.recommendations.push(
      "When eating out, look for meals with vegetables, a protein source, and whole grains, and choose water as the usual drink."
    );
  } else if (answers.meal_setup === "I mix home cooking and eating out") {
    next.recommendations.push(
      "On days you eat out, balance the rest of the day with simple home-cooked meals rich in vegetables and protein."
    );
  }

  if (answers.activity_level === "Mostly sedentary") {
    next.practicalSteps.unshift(
      "Start with a short 10-minute walk after one meal and build up gradually."
    );
  } else if (answers.activity_level === "Light activity (walks or light chores)") {
    next.practicalSteps.unshift(
      "Keep your current movement routine and add one short walk or stretch break on most days."
    );
  }

  if (answers.preferred_format === "Short summary") {
    next.sections = next.sections.slice(0, 2);
  }

  // Record the customer's own non-clinical selections (never invented facts).
  const answerLines: string[] = [];
  for (const [id, value] of Object.entries(answers)) {
    if (id === "clinical_screen" || id === "safety_screen") continue;
    if (id === "additional_context") continue;
    const text = humanizeAnswer(value);
    if (!text) continue;
    const label = labelById.get(id) ?? id.replace(/_/g, " ");
    answerLines.push(`${label}: ${text}`);
  }
  const contextNote =
    typeof answers.additional_context === "string" ? answers.additional_context.trim() : "";
  if (contextNote) answerLines.push(`Additional context you shared: ${contextNote}`);

  if (answerLines.length > 0) {
    next.sections = [
      ...next.sections,
      {
        heading: "Based on your selected preferences",
        body: `You shared the following non-clinical preferences for ${ctx.serviceTitle}. Only these selections were used to shape the general suggestions below.`,
        bullets: answerLines.slice(0, 8),
      },
    ];
  }

  // Canonical safety limitations are always present and unbounded by templates.
  next.limitations = [
    "This is general wellness information based on the service description and your non-clinical selections — not personalized medical advice, diagnosis, or treatment.",
    ...next.limitations.filter((l) => !/general wellness information/i.test(l)),
  ].slice(0, 8);

  next.nextSteps = [
    ...next.nextSteps,
    "If you have a medical condition, are pregnant, or need a therapeutic diet, consult an appropriately qualified professional before making dietary changes.",
  ].slice(0, 8);

  next.disclaimer = CANONICAL_DISCLAIMER;

  const bounded = resultContentSchema.safeParse(next);
  if (bounded.success) return bounded.data;

  // Extremely defensive fallback if admin template + personalization exceeded bounds.
  const safe = resultContentSchema.safeParse({
    ...content,
    disclaimer: CANONICAL_DISCLAIMER,
  });
  if (safe.success) return safe.data;
  return resultContentSchema.parse({
    ...FALLBACK_TEMPLATE,
    title: fillPlaceholders(FALLBACK_TEMPLATE.title, ctx),
    summary: fillPlaceholders(FALLBACK_TEMPLATE.summary, ctx),
    sections: FALLBACK_TEMPLATE.sections.map((s) => ({
      ...s,
      heading: fillPlaceholders(s.heading, ctx),
      body: fillPlaceholders(s.body, ctx),
    })),
    disclaimer: CANONICAL_DISCLAIMER,
  });
}

export interface GeneralGuidanceInput {
  templateJson: string;
  serviceTitle: string;
  programTitle?: string | null;
  deliverable: string;
  questions: Question[];
  answers: Answers;
  /** Force the built-in professional referral template (disabled/clinical service). */
  professionalOnly?: boolean;
  referralMessage?: string;
}

/** Build deterministic General Guidance content (never labelled AI-Generated). */
export function buildGeneralGuidance(input: GeneralGuidanceInput): ResultContent {
  const ctx: TemplateContext = {
    serviceTitle: input.serviceTitle,
    programTitle: input.programTitle,
    deliverable: input.deliverable,
  };

  if (input.professionalOnly) {
    return buildReferralContent({
      serviceTitle: input.serviceTitle,
      programTitle: input.programTitle ?? null,
      message:
        input.referralMessage ||
        "This service requires involvement from a qualified professional. Automated guidance cannot replace clinical assessment or treatment decisions.",
      nextStepsNote:
        "Your purchase is preserved. Contact the Suzzmed care team to continue with the appropriate qualified professional.",
    });
  }

  let parsedTemplate: unknown = null;
  try {
    const raw = JSON.parse(input.templateJson || "{}");
    const candidate = generalTemplateSchema.safeParse(raw);
    if (candidate.success) parsedTemplate = candidate.data;
  } catch {
    parsedTemplate = null;
  }

  const baseRaw = parsedTemplate ?? FALLBACK_TEMPLATE;
  const filled = mapStrings(baseRaw, ctx);
  const withDisclaimer = {
    ...filled,
    disclaimer: CANONICAL_DISCLAIMER,
  };
  const parsed = resultContentSchema.safeParse(withDisclaimer);
  const base: ResultContent = parsed.success
    ? parsed.data
    : resultContentSchema.parse({
        ...FALLBACK_TEMPLATE,
        title: fillPlaceholders(FALLBACK_TEMPLATE.title, ctx),
        summary: fillPlaceholders(FALLBACK_TEMPLATE.summary, ctx),
        sections: FALLBACK_TEMPLATE.sections.map((s) => ({
          ...s,
          heading: fillPlaceholders(s.heading, ctx),
          body: fillPlaceholders(s.body, ctx),
        })),
        disclaimer: CANONICAL_DISCLAIMER,
      });

  return applySafePersonalization(base, input.questions, input.answers, ctx);
}

/** Deterministic referral result for unsafe/clinical/out-of-scope requests. */
export function buildReferralContent(input: {
  serviceTitle: string;
  programTitle?: string | null;
  message: string;
  nextStepsNote?: string;
}): ResultContent {
  const service = input.programTitle
    ? `${input.serviceTitle} (${input.programTitle})`
    : input.serviceTitle;
  return resultContentSchema.parse({
    title: "Professional Referral",
    summary: input.message,
    sections: [
      {
        heading: "Why automated guidance is not provided",
        body: `Your request relates to ${service}, where safe handling requires a qualified professional rather than automated guidance. Suzzmed does not provide automated guidance for diagnosis, treatment, medication, pregnancy, allergy, eating-disorder, disease-specific diet, or emergency advice.`,
        bullets: [],
      },
      {
        heading: "What you can do next",
        body:
          input.nextStepsNote ||
          "Your purchase remains active and no additional payment is needed. Please contact the Suzzmed care team or an appropriately qualified professional (registered medical practitioner, registered dietitian, or your treating clinician) for help with this request.",
        bullets: [],
      },
    ],
    recommendations: [
      "Consult a registered medical practitioner or registered dietitian for personal clinical guidance.",
      "Do not start, stop, or change any prescribed medicine or dose without professional advice.",
    ],
    practicalSteps: [
      "Note your main questions to discuss with the qualified professional.",
      "Contact the Suzzmed care team if you need help arranging the right consultation.",
    ],
    limitations: [
      "Automated tools are not able to provide diagnosis, treatment, prescription, medication or dosage advice, or design therapeutic diets.",
      "Your order and payment status are unaffected by this referral.",
    ],
    whenToSeekHelp: [
      "Contact local emergency services immediately if you have severe or emergency symptoms.",
      "Reach out to your treating clinician for any urgent medical concern.",
    ],
    nextSteps: [
      "Contact the Suzzmed care team to continue with an appropriately qualified professional.",
    ],
    disclaimer: CANONICAL_DISCLAIMER,
  });
}
