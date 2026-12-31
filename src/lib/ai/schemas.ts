import { z } from "zod";

/**
 * Validation schemas for questionnaires, answers and structured outputs.
 * Every questionnaire response and every model response is validated here
 * before anything is persisted or shown to a customer.
 */

export const questionSchema = z.object({
  id: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_]{1,40}$/, "Question id must be lowercase snake_case."),
  label: z.string().trim().min(2).max(200),
  type: z.enum(["single_choice", "multi_choice", "short_text", "long_text", "boolean"]),
  required: z.boolean().default(false),
  options: z.array(z.string().trim().min(1).max(120)).max(12).optional(),
  placeholder: z.string().trim().max(160).optional(),
  helpText: z.string().trim().max(300).optional(),
  maxLength: z.number().int().min(10).max(1000).optional(),
});

export type Question = z.infer<typeof questionSchema>;

export const questionsSchema = z
  .array(questionSchema)
  .min(1)
  .max(15)
  .refine(
    (questions) => {
      const ids = questions.map((q) => q.id);
      return new Set(ids).size === ids.length;
    },
    { message: "Question ids must be unique." }
  )
  .superRefine((questions, ctx) => {
    questions.forEach((q, index) => {
      if ((q.type === "single_choice" || q.type === "multi_choice") && (!q.options || q.options.length < 2)) {
        ctx.addIssue({
          code: "custom",
          message: `Question "${q.id}" requires at least 2 options.`,
          path: [index, "options"],
        });
      }
    });
  });

/** Parse a stored questionnaire JSON string without throwing. */
export function parseQuestions(questionsJson: string): Question[] | null {
  try {
    const raw = JSON.parse(questionsJson);
    const parsed = questionsSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export const singleAnswerSchema = z.union([
  z.string().max(1000),
  z.boolean(),
  z.array(z.string().max(200)).max(12),
]);
export type AnswerValue = z.infer<typeof singleAnswerSchema>;

export const answersSchema = z.record(z.string(), singleAnswerSchema);
export type Answers = z.infer<typeof answersSchema>;

/** Validate submitted answers against a questionnaire definition. */
export function validateAnswers(
  questions: Question[],
  raw: unknown
):
  | { ok: true; answers: Answers }
  | { ok: false; errors: Record<string, string> } {
  const parsed = answersSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, errors: { _form: "Invalid answers format." } };
  }
  const input = parsed.data;
  const answers: Answers = {};
  const errors: Record<string, string> = {};

  // Drop unknown keys entirely — never persist unexpected fields.
  for (const q of questions) {
    const value = input[q.id];
    const required = q.required;
    const isEmpty =
      value === undefined ||
      value === null ||
      (typeof value === "string" && value.trim() === "") ||
      (Array.isArray(value) && value.length === 0);

    if (isEmpty) {
      if (required) errors[q.id] = `${q.label} is required.`;
      continue;
    }

    switch (q.type) {
      case "single_choice": {
        if (typeof value !== "string" || !q.options?.includes(value)) {
          errors[q.id] = "Please choose one of the available options.";
          break;
        }
        answers[q.id] = value;
        break;
      }
      case "multi_choice": {
        if (!Array.isArray(value)) {
          errors[q.id] = "Please choose from the available options.";
          break;
        }
        const allowed = new Set(q.options ?? []);
        const cleaned = Array.from(new Set(value.filter((v) => allowed.has(v))));
        if (cleaned.length !== value.length) {
          errors[q.id] = "One or more selected options are not valid.";
          break;
        }
        if (cleaned.length === 0 && required) {
          errors[q.id] = `${q.label} is required.`;
          break;
        }
        answers[q.id] = cleaned.slice(0, 12);
        break;
      }
      case "boolean": {
        if (typeof value !== "boolean") {
          errors[q.id] = "Please answer yes or no.";
          break;
        }
        answers[q.id] = value;
        break;
      }
      case "short_text":
      case "long_text": {
        if (typeof value !== "string") {
          errors[q.id] = "Please enter a text answer.";
          break;
        }
        const max = q.maxLength ?? (q.type === "short_text" ? 160 : 600);
        const trimmed = value.trim();
        if (trimmed.length > max) {
          errors[q.id] = `Please keep this answer under ${max} characters.`;
          break;
        }
        answers[q.id] = trimmed;
        break;
      }
    }
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, answers };
}

/**
 * Output shape for both AI-generated guidance and general guidance.
 * Kept deliberately general (no diagnosis/medication fields) and bounded.
 */
export const resultSectionSchema = z.object({
  heading: z.string().trim().min(2).max(120),
  body: z.string().trim().min(1).max(1500),
  bullets: z.array(z.string().trim().min(1).max(300)).max(8),
});

export const resultContentSchema = z.object({
  title: z.string().trim().min(2).max(160),
  summary: z.string().trim().min(5).max(800),
  sections: z.array(resultSectionSchema).min(1).max(8),
  recommendations: z.array(z.string().trim().min(1).max(320)).min(1).max(10),
  practicalSteps: z.array(z.string().trim().min(1).max(320)).min(1).max(10),
  limitations: z.array(z.string().trim().min(1).max(320)).min(1).max(8),
  whenToSeekHelp: z.array(z.string().trim().min(1).max(320)).min(1).max(8),
  nextSteps: z.array(z.string().trim().min(1).max(320)).min(1).max(8),
  disclaimer: z.string().trim().min(10).max(600),
});
export type ResultContent = z.infer<typeof resultContentSchema>;

/** General templates replace placeholders and do not require a disclaimer (added canonically). */
export const generalTemplateSchema = resultContentSchema.omit({ disclaimer: true });
export type GeneralTemplate = z.infer<typeof generalTemplateSchema>;

/** JSON schema object passed to OpenAI structured outputs. */
export const structuredOutputJsonSchema = z.toJSONSchema(resultContentSchema, {
  target: "draft-7",
  io: "input",
}) as Record<string, unknown>;

/** Strict providers require every property in `required`. */
export function makeAllPropertiesRequired(
  schema: Record<string, unknown>
): Record<string, unknown> {
  const clone = structuredClone(schema);
  const visit = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    const obj = node as Record<string, unknown>;
    if (obj.type === "object" && obj.properties && typeof obj.properties === "object") {
      obj.required = Object.keys(obj.properties as Record<string, unknown>);
      obj.additionalProperties = false;
      Object.values(obj.properties as Record<string, unknown>).forEach(visit);
    }
    if (obj.items) visit(obj.items);
    if (obj.definitions) visit(obj.definitions);
    if (obj.$defs) visit(obj.$defs);
  };
  visit(clone);
  return clone;
}

export const adminConfigFormSchema = z.object({
  enabled: z.boolean(),
  requiresProfessional: z.boolean(),
  safetyMode: z.enum(["STANDARD", "STRICT"]),
  deliverable: z.string().trim().min(3).max(200),
  systemInstructions: z.string().trim().min(10).max(6000),
  promptVersion: z.string().trim().min(1).max(20),
  safetyRestrictions: z.string().trim().max(2000),
  generalTemplateJson: z.string().max(20000),
  maxGenerationsPerDay: z.number().int().min(1).max(20),
  autoGrantItemTypes: z.string().trim().max(80),
  // Goal catalogue price in whole rupees. 0 = included, no separate payment.
  priceRs: z.number().min(0).max(1_000_000),
  priceNote: z.string().trim().max(200),
  questionnaireTitle: z.string().trim().min(2).max(160),
  questionnaireDescription: z.string().trim().max(400),
  questionnaireQuestionsJson: z.string().max(20000),
  consentText: z.string().trim().min(10).max(1000),
  bumpQuestionnaireVersion: z.boolean().optional(),
});
