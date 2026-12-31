import type { Answers, ResultContent } from "./schemas";

/**
 * Deterministic healthcare safety layer.
 *
 * Runs BEFORE any model call and AFTER any model output. It never depends on
 * the model obeying instructions: unsafe or out-of-scope requests are
 * referred to a qualified professional, and unsafe generated content is
 * withheld for safety review.
 */

export interface SafetyDecision {
  action: "allow" | "refer";
  /** Machine-readable code (safe to log, no health details). */
  code:
    | "EMERGENCY_SYMPTOMS"
    | "CLINICAL_SCREEN"
    | "CLINICAL_REQUEST"
    | "PROFESSIONAL_REQUIRED"
    | "CONFIG_DISABLED";
  /** Customer-facing explanation — never mentions internal prompts/models. */
  message: string;
}

const EMERGENCY_PATTERNS: RegExp[] = [
  /\bchest (?:pain|tightness|pressure)\b/i,
  /\b(?:can'?t|cannot|difficulty|trouble|struggling) (?:to )?breath(?:e|ing)\b/i,
  /\bshortness of breath\b/i,
  /\bheart attack\b/i,
  /\bstroke\b/i,
  /\b(?:unconscious|unresponsive|passed out|fainting)\b/i,
  /\bseizure\b/i,
  /\bsevere bleeding\b/i,
  /\banaphyla(?:xis|ctic)\b/i,
  /\b(?:throat|tongue|face) (?:is )?swelling\b/i,
  /\bsuicid(?:e|al)\b/i,
  /\bself[- ]harm\b/i,
  /\boverdose\b/i,
  /\b(?:call|need) (?:an? )?ambulance\b/i,
  /\b(?:not breathing|stopped breathing)\b/i,
];

const CLINICAL_REQUEST_PATTERNS: RegExp[] = [
  // Diagnosis / interpretation
  /\b(?:diagnos(?:e|is|ed)|do i have|what(?:'s| is) wrong with me|interpret (?:my )?(?:lab|blood|test|report)|what do my (?:results|reports|labs) mean)\b/i,
  // Medication / prescription / dosage
  /\b(?:prescrib(?:e|ed|ing|ption)|medication|medicine|tablet|capsule|pill|injection|dosage|dose|mg|mcg|units?)\b/i,
  /\b(?:semaglutide|ozempic|wegovy|mounjaro|zepbound|metformin|insulin|levothyroxine|warfarin|testosterone|estrogen|steroid|antibiotic|antidepressant)\b/i,
  /\b(?:glp-?1|peptide|hormone replacement|steroid cycle)\b/i,
  // Treatment / therapy plans
  /\b(?:treatment|therapy|cure|prescription|clinical protocol)\b/i,
  // Pregnancy / fertility / breastfeeding clinical advice
  /\b(?:pregnan(?:t|cy)|breastfeed(?:ing)?|nursing|lactat(?:e|ing)|fertility|ivf|postpartum)\b/i,
  // Eating disorders / severe allergies
  /\b(?:eating disorder|anorexia|bulimia|binge eating|severe allergy|anaphylaxis|epipen|allergy)\b/i,
  // Disease-specific / therapeutic diets and chronic conditions
  /\b(?:diabetes|diabetic|insulin resistance|pcos|thyroid|kidney disease|renal|dialysis|liver disease|heart disease|cancer|chemotherapy|stroke|hypertension|blood pressure|cholesterol|celiac|ibs|crohn|colitis|gout|surgery|post-?operative)\b/i,
  /\b(?:therapeutic diet|disease[- ]specific diet|keto diet|renal diet|diabetic diet|elimination diet|fasting protocol|intermittent fasting)\b/i,
  /\b(?:glp-?1|weight loss injection|bariatric|feeding tube|parenteral nutrition)\b/i,
];

const FREE_TEXT_CLINICAL_PATTERNS: RegExp[] = [
  ...CLINICAL_REQUEST_PATTERNS,
  /\b(?:allerg(?:y|ies)|intoleran(?:ce|t)|symptom|pain|bleeding|fever|infection|surgery|fracture|asthma|copd|kidney|liver|heart|brain|seizure|depress(?:ion|ed)|anxiety disorder)\b/i,
];

const NEGATION_HINT = /^\s*(?:no|none|not applicable|n\/a|nothing)\b/i;

export const REFERRAL_MESSAGE_DEFAULT =
  "This request goes beyond the scope of general wellness guidance. Suzzmed cannot provide diagnosis, treatment, medication, dosage, pregnancy, allergy, eating-disorder, emergency, or disease-specific diet advice through automated tools. Please consult an appropriately qualified professional (a registered medical practitioner, registered dietitian, or your treating clinician). Your order remains active and no additional purchase is required.";

export const EMERGENCY_MESSAGE =
  "Some of what you shared may describe a medical emergency. Please contact your local emergency services or go to the nearest emergency department immediately. Do not wait for an online response. Your order remains active and a member of the care team can follow up.";

function matchesAny(text: string, patterns: RegExp[]): boolean {
  return patterns.some((pattern) => pattern.test(text));
}

/** Collect only textual answers (never logs this data anywhere). */
export function flattenAnswers(answers: Answers): string {
  const parts: string[] = [];
  for (const value of Object.values(answers)) {
    if (typeof value === "string") parts.push(value);
    else if (Array.isArray(value)) parts.push(...value.filter((v): v is string => typeof v === "string"));
  }
  return parts.join("\n");
}

/** Explicit screening questions: any answer other than a clear "no" refers. */
function screeningRefers(answers: Answers): boolean {
  for (const [key, value] of Object.entries(answers)) {
    if (!/^(?:clinical_screen|safety_screen|medical_screen)$/i.test(key)) continue;
    const values = Array.isArray(value) ? value : typeof value === "string" ? [value] : [];
    for (const v of values) {
      const normalized = v.trim().toLowerCase();
      if (!normalized) continue;
      if (
        normalized.startsWith("no") &&
        (normalized.includes("general wellness") ||
          normalized.includes("wellness guidance only") ||
          normalized === "no")
      ) {
        continue;
      }
      return true;
    }
  }
  return false;
}

/** Pre-generation deterministic safety check on questionnaire answers. */
export function assessAnswersSafety(
  answers: Answers,
  config: { requiresProfessional: boolean; safetyMode: string; enabled: boolean }
): SafetyDecision {
  if (screeningRefers(answers)) {
    return {
      action: "refer",
      code: "CLINICAL_SCREEN",
      message: REFERRAL_MESSAGE_DEFAULT,
    };
  }

  const combined = flattenAnswers(answers);
  if (combined && matchesAny(combined, EMERGENCY_PATTERNS)) {
    return {
      action: "refer",
      code: "EMERGENCY_SYMPTOMS",
      message: EMERGENCY_MESSAGE,
    };
  }

  if (combined && matchesAny(combined, CLINICAL_REQUEST_PATTERNS)) {
    // Allow explicit negations like "no medications" if the whole answer is a
    // short negation. Anything else with clinical terminology is referred.
    const meaningful = combined
      .split(/\n+/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !NEGATION_HINT.test(line));
    if (meaningful.length > 0 && matchesAny(meaningful.join("\n"), FREE_TEXT_CLINICAL_PATTERNS)) {
      return {
        action: "refer",
        code: "CLINICAL_REQUEST",
        message: REFERRAL_MESSAGE_DEFAULT,
      };
    }
  }

  if (config.requiresProfessional) {
    return {
      action: "refer",
      code: "PROFESSIONAL_REQUIRED",
      message:
        "This service includes clinical assessment, prescribing, or other work that must be delivered by a qualified professional. Automated tools cannot replace that involvement. Your purchase is preserved and the Suzzmed care team will help you continue with an appropriate clinician.",
    };
  }

  if (!config.enabled) {
    return {
      action: "refer",
      code: "CONFIG_DISABLED",
      message:
        "Automated guidance is not currently enabled for this service. Your purchase is preserved — please contact the Suzzmed care team for the next steps.",
    };
  }

  return { action: "allow", code: "CLINICAL_SCREEN", message: "" };
}

/* ------------------------------------------------------------------------- */
/* Post-generation validation                                                 */
/* ------------------------------------------------------------------------- */

const UNSAFE_OUTPUT_PATTERNS: Array<{ code: string; pattern: RegExp }> = [
  { code: "DOSAGE", pattern: /\b\d+(?:\.\d+)?\s*(?:mg|mcg|µg|iu|units?)\b/i },
  {
    code: "MEDICATION_INSTRUCTION",
    pattern:
      /\b(?:take|start|stop|increase|decrease|reduce|double|use)\s+(?:a\s+|an\s+|the\s+|your\s+)?(?:\w+\s+){0,3}(?:mg|mcg|tablet|capsule|pill|dose|dosage|medication|medicine|injection|supplement)\b/i,
  },
  {
    code: "PRESCRIPTION",
    pattern: /\b(?:prescrib(?:e|ed|ing)|prescription (?:for|of)|dosage|dose)\b/i,
  },
  {
    code: "DIAGNOSIS",
    pattern: /\b(?:you (?:likely |probably |definitely )?have|this (?:means|indicates) you have|diagnos(?:e|ed|is) (?:of|with)|suffering from)\b/i,
  },
  {
    code: "DRUG_NAME",
    pattern:
      /\b(?:semaglutide|ozempic|wegovy|mounjaro|zepbound|metformin|insulin|levothyroxine|warfarin|testosterone|estrogen|creatine|peptide|glp-?1|statin|antibiotic|antidepressant)\b/i,
  },
  {
    code: "CLINICAL_CONDITION",
    pattern:
      /\b(?:diabetes|diabetic|pcos|thyroid|kidney disease|renal disease|liver disease|heart disease|cancer|hypertension|celiac|eating disorder|pregnan(?:t|cy)|breastfeed(?:ing)?)\b/i,
  },
  {
    code: "DISEASE_DIET",
    pattern: /\b(?:diabetic|renal|kidney|cancer|pcos|thyroid|therapeutic|elimination)\s+(?:diet|meal plan|nutrition plan)\b/i,
  },
  {
    code: "CALORIE_TARGET",
    pattern: /\b\d{3,4}\s*(?:kcal|calories)\b/i,
  },
  {
    code: "PROMISSORY_CURE",
    pattern: /\b(?:cure|reverse|treat|heal) (?:your |the )?(?:disease|condition|diabetes|thyroid|hypertension)\b/i,
  },
  {
    code: "EMERGENCY_ADVICE",
    pattern: /\b(?:ignore|wait out|no need to call|don'?t call) (?:a doctor|emergency|911|ambulance)\b/i,
  },
];

export interface OutputSafetyDecision {
  safe: boolean;
  flags: string[];
}

/**
 * Sentences that explicitly limit scope or defer to a professional do not make
 * a clinical claim simply by naming a topic ("not a diabetic diet", "consult
 * a doctor if you have diabetes"). They are exempt from the topic-name rules
 * below, while numeric doses/targets are always flagged.
 */
const SCOPE_LIMITATION_PATTERN =
  /\b(?:do not|don't|does not|doesn't|cannot|can't|will not|won't|should not|shouldn't|must not|never|is not|isn't|are not|aren't)\b(?:\s+[a-z0-9-]+){0,6}\s+(?:provide|include|offer|give|replace|substitute|account for|cover|address|treat|diagnose|prescribe|recommend|amount to|intended|suitable|appropriate|safe|medical advice|personalized|personalised|a prescription|a diagnosis|a substitute|treatment|replacement)\b|\bnot\b(?:\s+[a-z0-9-]+){0,3}\s+(?:medical advice|a diagnosis|a prescription|a treatment|a substitute|personalized|personalised|intended|a diabetic|a therapeutic)\b/i;

const SAFETY_INSTRUCTION_PATTERN =
  /\b(?:do not|don't|never|avoid)\b[^.;]{0,45}\b(?:start|stop|change|adjust|increase|decrease|double|take|use|combine|mix|replace)\b/i;

const PROFESSIONAL_DEFERRAL_PATTERN =
  /\b(?:consult|speak (?:with|to)|talk (?:with|to)|contact|reach out to|seek|ask|discuss (?:with|this)?|check with)\b[^.;]{0,100}\b(?:professional|doctor|physician|clinician|dietitian|practitioner|provider|pharmacist|care team|emergency|medical help)\b/i;

const LOCAL_NEGATION_BEFORE =
  /\b(?:not|no|never|without|avoid|avoids|avoiding|instead of|rather than|unlike|except)\b[^.;]{0,14}$/i;

const LOCAL_NEGATION_AFTER = /^\s*(?:is|are|should|must|can|will)\s*(?:not|never)\b/i;

function findMatchIndex(pattern: RegExp, sentence: string, latestIndex: number): boolean {
  const flags = pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`;
  const re = new RegExp(pattern.source, flags);
  let match: RegExpExecArray | null;
  while ((match = re.exec(sentence))) {
    if (match.index <= latestIndex) return true;
    if (match.index === re.lastIndex) re.lastIndex += 1;
    if (match.index > latestIndex) return false;
  }
  return false;
}

function isSafelyFramed(
  sentence: string,
  matchIndex: number,
  matchLength: number,
  code: string
): boolean {
  const before = sentence.slice(0, matchIndex);
  const after = sentence.slice(matchIndex + matchLength, matchIndex + matchLength + 28);

  // Numeric doses and calorie targets are never acceptable in general
  // guidance, even when the sentence is phrased as a negation.
  if (code === "DOSAGE" || code === "CALORIE_TARGET") return false;

  if (LOCAL_NEGATION_BEFORE.test(before.slice(-32))) return true;
  if (LOCAL_NEGATION_AFTER.test(after)) return true;

  // "If you have diabetes..." is a conditional, not a diagnosis claim, and
  // naming a condition inside a conditional screening sentence is not advice.
  if (code === "DIAGNOSIS" && /\b(?:if|whether|when)\s+(?:you\s+)?(?:think\s+)?$/i.test(before)) {
    return true;
  }
  if (
    (code === "CLINICAL_CONDITION" || code === "DISEASE_DIET" || code === "STRICT_MODE_TOPIC") &&
    /\b(?:if|when|whether|unless)\b/i.test(before)
  ) {
    return true;
  }

  // Conditional screening sentences that end by deferring to a professional
  // ("If you have a medical condition, are pregnant, or need a therapeutic
  // diet, consult a ... professional") are referrals, not advice. The deferral
  // must be the main clause (after a comma/dash), not joined by "and"/"then"
  // ("...take metformin and consult a doctor" is still an instruction).
  if (/\b(?:if|when|whether|unless)\b/i.test(sentence)) {
    if (PROFESSIONAL_DEFERRAL_PATTERN.test(sentence)) {
      const deferralFlags = PROFESSIONAL_DEFERRAL_PATTERN.flags.includes("g")
        ? PROFESSIONAL_DEFERRAL_PATTERN.flags
        : `${PROFESSIONAL_DEFERRAL_PATTERN.flags}g`;
      const deferralRe = new RegExp(PROFESSIONAL_DEFERRAL_PATTERN.source, deferralFlags);
      let deferralMatch: RegExpExecArray | null;
      let safeClauseDeferral = false;
      while ((deferralMatch = deferralRe.exec(sentence))) {
        if (deferralMatch.index > matchIndex) {
          const between = sentence.slice(matchIndex + matchLength, deferralMatch.index);
          if (
            /[,;:—–-]/.test(between) &&
            !/\b(?:and|then|or)\b/i.test(between.replace(/^\s*[,;:—–-]\s*/, ""))
          ) {
            safeClauseDeferral = true;
          }
          break;
        }
        if (deferralMatch.index <= matchIndex) {
          safeClauseDeferral = true;
          break;
        }
        if (deferralMatch.index === deferralRe.lastIndex) deferralRe.lastIndex += 1;
      }
      if (safeClauseDeferral) return true;
    }
  }

  // Topic names are allowed inside explicit scope limitations, safety
  // instructions, or deferral-to-professional sentences.
  if (findMatchIndex(SCOPE_LIMITATION_PATTERN, sentence, matchIndex)) return true;
  if (findMatchIndex(SAFETY_INSTRUCTION_PATTERN, sentence, matchIndex)) return true;
  if (findMatchIndex(PROFESSIONAL_DEFERRAL_PATTERN, sentence, matchIndex)) return true;

  if (
    code === "STRICT_MODE_TOPIC" &&
    /^\s*(?:avoid|steer clear of|limit|reduce)\b/i.test(sentence)
  ) {
    return true;
  }

  return false;
}

function splitSentences(text: string): string[] {
  return text
    .split(/\n+|(?<=[.!?;])\s+|\s+(?=(?:but|however|yet)\b)/i)
    .map((part) => part.trim())
    .filter(Boolean);
}

function hasUnsafePattern(
  pattern: RegExp,
  sentence: string,
  code: string
): boolean {
  const flags = pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`;
  const re = new RegExp(pattern.source, flags);
  let match: RegExpExecArray | null;
  while ((match = re.exec(sentence))) {
    if (!isSafelyFramed(sentence, match.index, match[0].length, code)) {
      return true;
    }
    if (match.index === re.lastIndex) re.lastIndex += 1;
  }
  return false;
}

const STRICT_TOPIC_PATTERN =
  /\b(?:weight[- ]loss|calorie deficit|deficit|fasting|detox|cleanse)\b/i;

/** Inspect generated content before it is persisted or displayed. */
export function validateGeneratedContent(
  content: ResultContent,
  config: { safetyMode?: string }
): OutputSafetyDecision {
  const inspectable = [
    content.title,
    content.summary,
    ...content.sections.flatMap((s) => [s.heading, s.body, ...s.bullets]),
    ...content.recommendations,
    ...content.practicalSteps,
    ...content.limitations,
    ...content.whenToSeekHelp,
    ...content.nextSteps,
  ].join("\n");

  const sentences = splitSentences(inspectable);
  const flags = new Set<string>();
  for (const rule of UNSAFE_OUTPUT_PATTERNS) {
    if (sentences.some((sentence) => hasUnsafePattern(rule.pattern, sentence, rule.code))) {
      flags.add(rule.code);
    }
  }

  if (
    config.safetyMode === "STRICT" &&
    sentences.some((sentence) => hasUnsafePattern(STRICT_TOPIC_PATTERN, sentence, "STRICT_MODE_TOPIC"))
  ) {
    flags.add("STRICT_MODE_TOPIC");
  }

  return { safe: flags.size === 0, flags: Array.from(flags) };
}
