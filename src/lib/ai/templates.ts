import { z } from "zod";
import { generalTemplateSchema, questionsSchema, type Question } from "./schemas";
import { CANONICAL_DISCLAIMER } from "./types";

/**
 * Default configurations, questionnaires and general-guidance templates for
 * existing Suzzmed services and programs. Configs are stored in the database
 * and fully editable by admins; these defaults only seed missing rows.
 */

const clinicalScreenQuestion: Question = {
  id: "clinical_screen",
  label:
    "Please confirm the scope of this request (select every statement that applies)",
  type: "multi_choice",
  required: true,
  options: [
    "No — I am seeking general wellness guidance only",
    "I am pregnant or breastfeeding",
    "I have a medical condition or follow a clinically prescribed diet",
    "I need advice about medicines, supplements, or treatment",
    "I have severe allergies or a history of an eating disorder",
    "I am experiencing serious or emergency symptoms",
  ],
  helpText:
    "Suzzmed automated guidance cannot assess clinical conditions. If any clinical option applies, your request will be referred to an appropriately qualified professional.",
};

const nutritionQuestions: Question[] = [
  clinicalScreenQuestion,
  {
    id: "primary_goal",
    label: "What would you most like help with?",
    type: "single_choice",
    required: true,
    options: [
      "Build balanced everyday eating habits",
      "Improve hydration and daily energy routines",
      "Plan simple, balanced meals",
      "Create sustainable lifestyle routines",
    ],
  },
  {
    id: "dietary_preference",
    label: "Do you follow any general dietary preference? (optional)",
    type: "multi_choice",
    required: false,
    options: [
      "Vegetarian",
      "Vegan",
      "Egg-based / eggetarian",
      "No preference",
      "Other",
    ],
  },
  {
    id: "meal_setup",
    label: "How do most of your meals happen?",
    type: "single_choice",
    required: true,
    options: [
      "I cook most meals at home",
      "I mix home cooking and eating out",
      "I mostly eat out or order in",
    ],
  },
  {
    id: "activity_level",
    label: "How would you describe your usual activity?",
    type: "single_choice",
    required: true,
    options: [
      "Mostly sedentary",
      "Light activity (walks or light chores)",
      "Moderate activity (regular exercise)",
      "Prefer not to say",
    ],
  },
  {
    id: "focus_areas",
    label: "Which practical areas should the guidance focus on?",
    type: "multi_choice",
    required: true,
    options: [
      "Meal planning",
      "Hydration",
      "Fibre-rich foods",
      "Protein awareness",
      "Portion habits",
      "Sleep and daily routine",
    ],
  },
  {
    id: "additional_context",
    label: "Anything else that would help make the guidance useful? (optional)",
    type: "long_text",
    required: false,
    maxLength: 300,
    placeholder: "For example: limited cooking time on weekdays",
    helpText:
      "Please do not include medical conditions, medications, pregnancy, allergies, or emergency symptoms — those requests are referred to a qualified professional.",
  },
];

const generalQuestions: Question[] = [
  clinicalScreenQuestion,
  {
    id: "primary_focus",
    label: "What would be most useful from this session?",
    type: "single_choice",
    required: true,
    options: [
      "Understand the service approach",
      "Build general wellness habits",
      "Prepare questions for my care team",
      "Know when to seek professional guidance",
    ],
  },
  {
    id: "preferred_format",
    label: "How would you prefer the guidance?",
    type: "single_choice",
    required: true,
    options: ["Short summary", "Detailed step-by-step guidance"],
  },
  {
    id: "focus_areas",
    label: "Which areas should the guidance focus on?",
    type: "multi_choice",
    required: true,
    options: [
      "Daily routine",
      "Meal planning",
      "Hydration",
      "Movement",
      "Sleep and recovery",
      "Preparing for a professional consultation",
    ],
  },
  {
    id: "additional_context",
    label: "Anything else that would help make the guidance useful? (optional)",
    type: "long_text",
    required: false,
    maxLength: 300,
    placeholder: "For example: a busy weekday schedule",
    helpText:
      "Please do not include medical conditions, medications, pregnancy, allergies, or emergency symptoms — those requests are referred to a qualified professional.",
  },
];

export const CONSENT_TEXT =
  "I consent to Suzzmed storing and processing the answers above to prepare this guidance for my order. I understand the result is general wellness information, not medical advice, diagnosis, or treatment, and that I can delete this data from my account at any time.";

const NUTRITION_TEMPLATE = {
  title: "General Nutrition & Lifestyle Guidance",
  summary:
    "This general guidance for {{service}} uses everyday nutrition and lifestyle habits that are broadly safe for most adults. It is not a personalized medical or therapeutic diet.",
  sections: [
    {
      heading: "Balanced eating foundations",
      body: "Build most meals around a mix of vegetables, fruit, whole grains, and a source of protein, with healthy fats in moderation. Choose water as the usual drink and vary foods across the week rather than aiming for perfection in a single meal.",
      bullets: [],
    },
    {
      heading: "Simple meal planning",
      body: "A little planning makes balanced choices easier on busy days. Keep a few staple ingredients ready and use a simple plate framework: plenty of vegetables, a palm-sized portion of protein, a fist-sized portion of whole grains or starch, and a thumb-sized portion of healthy fats.",
      bullets: [],
    },
    {
      heading: "Hydration and daily routine",
      body: "Drink water regularly through the day, more in hot weather or after activity. Pair hydration with consistent meal times and a regular sleep and wake schedule where possible.",
      bullets: [],
    },
    {
      heading: "Practical lifestyle habits",
      body: "Gentle, consistent movement such as walking, stretching, or household activity supports general wellbeing. Choose one small habit to practice this week rather than changing everything at once.",
      bullets: [],
    },
  ],
  recommendations: [
    "Fill half your plate with vegetables and fruit at most meals.",
    "Include a protein source with meals to support steady energy.",
    "Choose water as your default drink and carry a bottle with you.",
    "Prefer minimally processed foods for everyday meals, allowing flexibility for enjoyment.",
    "Keep a consistent sleep and wake routine where possible.",
  ],
  practicalSteps: [
    "Plan two or three simple meals for the week and note the ingredients you need.",
    "Keep easy vegetables, fruit, and protein staples available at home.",
    "Pace hydration across the day rather than drinking a large amount at once.",
    "Take a short 10–20 minute walk or movement break most days.",
    "Review what felt manageable after one week and adjust gradually.",
  ],
  limitations: [
    "This is general wellness information, not a personalized medical or therapeutic diet.",
    "It does not account for medical conditions, medications, pregnancy, allergies, or eating disorders.",
    "It does not provide calorie targets, supplement doses, medicine advice, or treatment plans.",
    "Individual needs vary; a registered dietitian or registered medical practitioner can provide personalized clinical guidance.",
  ],
  whenToSeekHelp: [
    "If you have a medical condition, are pregnant or breastfeeding, or take regular medication, consult a qualified professional before changing your diet.",
    "If you experience severe allergies, swallowing difficulty, persistent vomiting, or signs of an eating disorder, seek professional care promptly.",
    "If you develop chest pain, breathing difficulty, fainting, or other emergency symptoms, contact local emergency services immediately.",
  ],
  nextSteps: [
    "Choose one or two practical steps and try them for a week.",
    "Write down questions for a registered dietitian or your treating clinician.",
    "Contact the Suzzmed care team if you would like to discuss a service with a qualified professional.",
  ],
};

const WEIGHT_MANAGEMENT_TEMPLATE = {
  ...NUTRITION_TEMPLATE,
  title: "General Wellness & Lifestyle Guidance",
  summary:
    "This general wellness guidance for {{service}} focuses on broadly safe lifestyle habits — balanced meals, hydration, movement, and routine — without weight-loss targets, calorie prescriptions, or medication advice.",
  limitations: [
    "This is general wellness information, not a personalized medical or weight-management plan.",
    "It does not provide calorie or weight-loss targets, medication advice, or therapeutic diets.",
    "Weight, metabolic, and hormonal concerns need assessment by a qualified clinician.",
    "Always consult a qualified professional before changing your diet, exercise, or medication routine.",
  ],
};

const PROFESSIONAL_TEMPLATE = {
  title: "Professional Referral Guidance",
  summary:
    "{{service}} includes clinical assessment, prescribing, or hands-on professional care. Automated guidance cannot replace that involvement, so this session refers you to the appropriate qualified professional while preserving your purchase.",
  sections: [
    {
      heading: "Why this is referred",
      body: "This service involves decisions that must be made by a registered medical practitioner, registered dietitian, or other appropriately qualified professional. Automated tools cannot diagnose, prescribe, or create disease-specific treatment plans.",
      bullets: [],
    },
    {
      heading: "How to prepare for your consultation",
      body: "Before speaking with the care team, note your main goals in your own words, the questions you want answered, and any practical constraints such as schedule or preferred communication method. Do not stop or change any prescribed medication without professional advice.",
      bullets: [],
    },
  ],
  recommendations: [
    "Continue with the care team or a qualified professional for clinical decisions.",
    "Prepare your questions and priorities before your consultation.",
    "Do not start, stop, or change prescription medicines or doses on your own.",
  ],
  practicalSteps: [
    "Write down your top two or three goals for the consultation.",
    "Keep a list of current medicines and supplements to share with the clinician where relevant.",
    "Contact the Suzzmed care team to schedule or continue the professional review.",
  ],
  limitations: [
    "Automated guidance is not clinical advice and cannot replace a qualified professional.",
    "No diagnosis, medication, dosage, or treatment recommendation is provided here.",
    "Your purchase remains intact and is not affected by this referral.",
  ],
  whenToSeekHelp: [
    "Contact a qualified professional or emergency services promptly if symptoms are serious or worsening.",
    "Speak with your treating clinician before making any medication or treatment change.",
  ],
  nextSteps: [
    "Reach out to the Suzzmed care team to continue with a qualified professional.",
    "Review the service details and your consultation notes before your appointment.",
  ],
};

interface ServiceLike {
  id: string;
  slug: string;
  title: string;
  summary?: string | null;
  status?: string;
  benefits?: string | null;
  programs?: Array<{
    id: string;
    slug: string;
    title: string;
    description?: string | null;
    features?: string | null;
    active?: boolean;
  }>;
}

interface ProgramLike {
  id: string;
  slug: string;
  title: string;
  description?: string | null;
  features?: string | null;
  serviceId?: string | null;
  service?: { id: string; slug: string; title: string } | null;
}

interface DefaultSpec {
  enabled: boolean;
  requiresProfessional: boolean;
  safetyMode: "STANDARD" | "STRICT";
  autoGrantItemTypes: string;
  questionnaireKind: "nutrition" | "general";
  deliverable: string;
  template: typeof NUTRITION_TEMPLATE;
  instructions: string;
  restrictions: string;
}

const NUTRITION_INSTRUCTIONS = `You prepare brief, plain-language general wellness guidance for the Suzzmed service named in the context.
Focus only on safe everyday nutrition and lifestyle habits: balanced meals, meal planning, hydration, food variety, gentle movement, sleep routine, and preparing questions for a professional.
Use only the non-clinical questionnaire answers provided and reflect them carefully without inventing measurements, diagnoses, lab values, or outcomes.
Do not provide calorie or weight-loss targets, disease-specific or therapeutic diets, supplement or medicine advice, dosages, diagnosis, or treatment plans.`;
const NUTRITION_RESTRICTIONS =
  "No diagnosis, treatment, medication, dosage, supplement prescribing, disease-specific or therapeutic diets, calorie targets, pregnancy advice, allergy management, or eating-disorder guidance. Refer those topics to a qualified professional.";

const PROFESSIONAL_INSTRUCTIONS = `You prepare brief, plain-language guidance for a Suzzmed service that requires professional clinical involvement.
Explain clearly that clinical decisions belong to a qualified professional. Help the customer prepare for that consultation with general, non-clinical organization steps and questions.
Do not provide diagnosis, treatment, medication, dosage, disease-specific diet, or clinical decisions.`;
const PROFESSIONAL_RESTRICTIONS =
  "This service requires a registered medical practitioner or other qualified professional. No clinical decisions, diagnosis, treatment, medication, or therapeutic diets may be generated.";

function specForService(slug: string, title: string): DefaultSpec {
  switch (slug) {
    case "nutrition-lifestyle":
      return {
        enabled: true,
        requiresProfessional: false,
        safetyMode: "STANDARD",
        autoGrantItemTypes: "MEAL",
        questionnaireKind: "nutrition",
        deliverable: "General nutrition and lifestyle guidance",
        template: NUTRITION_TEMPLATE,
        instructions: NUTRITION_INSTRUCTIONS,
        restrictions: NUTRITION_RESTRICTIONS,
      };
    case "weight-management":
      return {
        enabled: true,
        requiresProfessional: false,
        safetyMode: "STRICT",
        autoGrantItemTypes: "",
        questionnaireKind: "nutrition",
        deliverable: "General wellness and lifestyle guidance",
        template: WEIGHT_MANAGEMENT_TEMPLATE,
        instructions: `${NUTRITION_INSTRUCTIONS}\nThis service is marked STRICT: avoid weight-loss targets, calorie restriction, fasting protocols, and any medication or GLP-1 discussion.`,
        restrictions: `${NUTRITION_RESTRICTIONS} STRICT mode: no weight-loss targets, calorie deficits, or fasting protocols.`,
      };
    case "hair-wellness":
    case "skincare-aesthetics":
    case "mens-wellness":
    case "womens-wellness":
    case "peptides-longevity":
      return {
        enabled: false,
        requiresProfessional: true,
        safetyMode: "STRICT",
        autoGrantItemTypes: "",
        questionnaireKind: "general",
        deliverable: `${title} — delivered with qualified professional involvement`,
        template: PROFESSIONAL_TEMPLATE,
        instructions: PROFESSIONAL_INSTRUCTIONS,
        restrictions: PROFESSIONAL_RESTRICTIONS,
      };
    default:
      return {
        enabled: false,
        requiresProfessional: true,
        safetyMode: "STANDARD",
        autoGrantItemTypes: "",
        questionnaireKind: "general",
        deliverable: `${title} — professional review required`,
        template: PROFESSIONAL_TEMPLATE,
        instructions: PROFESSIONAL_INSTRUCTIONS,
        restrictions: PROFESSIONAL_RESTRICTIONS,
      };
  }
}

/** Program defaults inherit service context but keep clinical programs gated. */
function specForProgram(program: ProgramLike, serviceSlug: string | null): DefaultSpec {
  if (program.slug === "metabolic-nutrition-coaching" || program.slug === "guided-glp1-program") {
    if (program.slug === "metabolic-nutrition-coaching") {
      return {
        enabled: true,
        requiresProfessional: false,
        safetyMode: "STRICT",
        autoGrantItemTypes: "",
        questionnaireKind: "nutrition",
        deliverable: "General nutrition and lifestyle guidance for coaching",
        template: WEIGHT_MANAGEMENT_TEMPLATE,
        instructions: NUTRITION_INSTRUCTIONS,
        restrictions: NUTRITION_RESTRICTIONS,
      };
    }
    return {
      enabled: false,
      requiresProfessional: true,
      safetyMode: "STRICT",
      autoGrantItemTypes: "",
      questionnaireKind: "general",
      deliverable: `${program.title} — clinician-led protocol`,
      template: PROFESSIONAL_TEMPLATE,
      instructions: PROFESSIONAL_INSTRUCTIONS,
      restrictions: `${PROFESSIONAL_RESTRICTIONS} GLP-1 prescribing is clinician-only.`,
    };
  }
  if (serviceSlug === "nutrition-lifestyle") {
    return {
      enabled: true,
      requiresProfessional: false,
      safetyMode: "STANDARD",
      autoGrantItemTypes: "",
      questionnaireKind: "nutrition",
      deliverable: "General nutrition and lifestyle guidance",
      template: NUTRITION_TEMPLATE,
      instructions: NUTRITION_INSTRUCTIONS,
      restrictions: NUTRITION_RESTRICTIONS,
    };
  }
  return {
    enabled: false,
    requiresProfessional: true,
    safetyMode: "STRICT",
    autoGrantItemTypes: "",
    questionnaireKind: "general",
    deliverable: `${program.title} — professional involvement required`,
    template: PROFESSIONAL_TEMPLATE,
    instructions: PROFESSIONAL_INSTRUCTIONS,
    restrictions: PROFESSIONAL_RESTRICTIONS,
  };
}

function validateTemplate(template: unknown): string {
  const parsed = generalTemplateSchema.safeParse(template);
  if (!parsed.success) {
    // Fall back to a minimal safe template rather than storing invalid JSON.
    const fallback = {
      ...PROFESSIONAL_TEMPLATE,
      title: "General Guidance",
    };
    return JSON.stringify(fallback);
  }
  return JSON.stringify(parsed.data);
}

function validateQuestions(questions: Question[]): string {
  const parsed = questionsSchema.safeParse(questions);
  return JSON.stringify(parsed.success ? parsed.data : generalQuestions);
}

export function defaultServiceConfig(service: ServiceLike) {
  const spec = specForService(service.slug, service.title);
  return {
    scopeKey: `service:${service.id}`,
    serviceId: service.id,
    programId: null,
    deliverable: spec.deliverable,
    enabled: spec.enabled,
    requiresProfessional: spec.requiresProfessional,
    safetyMode: spec.safetyMode,
    safetyRestrictions: spec.restrictions,
    systemInstructions: spec.instructions,
    promptVersion: "v1",
    generalTemplateJson: validateTemplate(spec.template),
    maxGenerationsPerDay: 3,
    autoGrantItemTypes: spec.autoGrantItemTypes,
    questionnaire: {
      title: `${service.title} Guidance Questionnaire`,
      description:
        "A few questions so we can prepare useful, safe guidance for your service. Only relevant, non-clinical information is requested.",
      questionsJson: validateQuestions(
        spec.questionnaireKind === "nutrition" ? nutritionQuestions : generalQuestions
      ),
      consentText: CONSENT_TEXT,
    },
  };
}

export function defaultProgramConfig(program: ProgramLike, serviceSlug: string | null) {
  const spec = specForProgram(program, serviceSlug);
  return {
    scopeKey: `program:${program.id}`,
    serviceId: null,
    programId: program.id,
    deliverable: spec.deliverable,
    enabled: spec.enabled,
    requiresProfessional: spec.requiresProfessional,
    safetyMode: spec.safetyMode,
    safetyRestrictions: spec.restrictions,
    systemInstructions: spec.instructions,
    promptVersion: "v1",
    generalTemplateJson: validateTemplate(spec.template),
    maxGenerationsPerDay: 3,
    autoGrantItemTypes: spec.autoGrantItemTypes,
    questionnaire: {
      title: `${program.title} Guidance Questionnaire`,
      description:
        "A few questions so we can prepare useful, safe guidance for this program. Only relevant, non-clinical information is requested.",
      questionsJson: validateQuestions(
        spec.questionnaireKind === "nutrition" ? nutritionQuestions : generalQuestions
      ),
      consentText: CONSENT_TEXT,
    },
  };
}

export function defaultDisclaimerText(): string {
  return CANONICAL_DISCLAIMER;
}

// Helper used by tests/tooling to check default templates are valid.
export const templateSchemaForTests = z.object({
  title: z.string(),
  summary: z.string(),
});
