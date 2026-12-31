/**
 * Shared constants and types for the Suzzmed AI care-delivery engine.
 * Server-only module (never import into client components).
 */

export const AI_LABELS = {
  // Exact wording required by the brief: customers must be able to tell a
  // real provider generation from the deterministic fallback at a glance.
  AI_GENERATED: "AI-Generated Plan",
  GENERAL_GUIDANCE: "General Guidance Plan",
  SAFETY_REFERRAL: "Professional Referral",
} as const;

export type AIResultKind = keyof typeof AI_LABELS;

export const AI_GENERATION_STATUSES = [
  "NOT_STARTED",
  "READY",
  "GENERATING",
  "COMPLETED",
  "FAILED",
  "RETRYABLE",
  "SAFETY_REVIEW_REQUIRED",
  "REFERRED",
] as const;

export type AIGenerationStatus = (typeof AI_GENERATION_STATUSES)[number];

export const AI_STATUS_LABELS: Record<string, string> = {
  NOT_STARTED: "Not started",
  READY: "Ready for questionnaire",
  GENERATING: "Generating",
  COMPLETED: "Completed",
  FAILED: "Generation failed",
  RETRYABLE: "Temporary issue — retry available",
  SAFETY_REVIEW_REQUIRED: "Under safety review",
  REFERRED: "Referred to a qualified professional",
};

export const CANONICAL_DISCLAIMER =
  "This content is general wellness information for educational purposes only. It is not medical advice, diagnosis, treatment, or a personalized diet prescription, and it does not replace evaluation by a registered medical practitioner, registered dietitian, or other qualified professional. Always consult a qualified professional before changing your diet, exercise, supplements, or medication.";

/** Statuses from which a customer/admin retry is permitted. */
export function isRetryableStatus(status: string): boolean {
  return status === "RETRYABLE" || status === "FAILED";
}

export interface AIConfigInput {
  id: string;
  scopeKey: string;
  serviceId: string | null;
  programId: string | null;
  deliverable: string;
  enabled: boolean;
  requiresProfessional: boolean;
  safetyMode: string;
  safetyRestrictions: string;
  systemInstructions: string;
  promptVersion: string;
  generalTemplateJson: string;
  maxGenerationsPerDay: number;
  autoGrantItemTypes: string;
}

export interface AIQuestionnaireInput {
  id: string;
  configId: string;
  title: string;
  description: string;
  questionsJson: string;
  consentText: string;
  version: number;
  active: boolean;
}
