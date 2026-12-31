import type { ResultContent } from "./schemas";
import type { AIResultKind } from "./types";

/**
 * Locked-preview projection.
 *
 * The full plan must never reach the browser before payment, so this module
 * is the ONLY thing that turns a stored result into pre-payment output. It is
 * deliberately allow-list based: fields are added here on purpose, never
 * inherited from the full content object.
 *
 * Allowed  : title, short summary, section headings, block counts, version.
 * Withheld : section bodies, bullets, recommendations, practical steps,
 *            limitations, when-to-seek-help, next steps, disclaimer.
 */

export interface PlanPreview {
  title: string;
  summary: string;
  kind: AIResultKind;
  label: string;
  /** Headings only — no section body text. */
  sectionHeadings: string[];
  /** One line describing each block the customer unlocks. */
  included: Array<{ label: string; count: number }>;
  version: number;
  createdAt: string;
}

export interface PreviewInput {
  kind: string;
  label: string;
  version: number;
  createdAt: Date | string;
  content: ResultContent;
}

const MAX_HEADINGS = 8;

export function buildPlanPreview(input: PreviewInput): PlanPreview {
  const c = input.content;
  const createdAt =
    typeof input.createdAt === "string" ? input.createdAt : input.createdAt.toISOString();

  const included: Array<{ label: string; count: number }> = [];
  const push = (label: string, count: number) => {
    if (count > 0) included.push({ label, count });
  };
  push("Detailed sections", c.sections.length);
  push("Recommendations", c.recommendations.length);
  push("Practical steps", c.practicalSteps.length);
  push("Important limitations", c.limitations.length);
  push("When to seek professional help", c.whenToSeekHelp.length);
  push("Next steps", c.nextSteps.length);

  return {
    title: c.title,
    summary: c.summary,
    kind: input.kind as AIResultKind,
    label: input.label,
    sectionHeadings: c.sections.slice(0, MAX_HEADINGS).map((s) => s.heading),
    included,
    version: input.version,
    createdAt,
  };
}
