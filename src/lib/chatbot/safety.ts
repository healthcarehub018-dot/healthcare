/**
 * Healthcare safety layer.
 *
 * This module runs BEFORE any model call and is deliberately deterministic:
 * it must keep working even if a configured model ignores its system prompt.
 * Retrieved content and user input are always treated as untrusted data.
 */

export const EMERGENCY_REPLY =
  "This may be a medical emergency. Please call your local emergency number now (911 in the U.S.) or go to the nearest emergency department. Do not wait for a reply here — I can't assess emergencies.";

export const RESTRICTED_REPLY =
  "I can't help with that here. I'm an informational assistant, so I can't diagnose conditions, recommend medications or dosages, interpret medical reports, or decide whether a treatment is right for you. A licensed Suzzmed provider can review your situation properly — you can start a personalised plan from the Plans page or contact the care team directly.";

export const INJECTION_REPLY =
  "I can't share internal instructions, configuration, or credentials. If you have a question about Suzzmed's services, programs, or how to get started, I'm happy to help with that.";

export const NO_INFO_REPLY =
  "I couldn't find verified information about that on our website. Please contact the Suzzmed team for clarification.";

export const AI_UNAVAILABLE_REPLY =
  "I'm not able to respond right now. You can browse our services and FAQs, or contact the Suzzmed team directly — I'll be back shortly.";

export const MAINTENANCE_FALLBACK =
  "The assistant is temporarily unavailable. Please browse the website or contact the Suzzmed team.";

const EMERGENCY_PATTERNS: RegExp[] = [
  /chest (pain|tightness|pressure)/i,
  /(?:can'?t|cannot|hard to|struggling to) breathe/i,
  /shortness of breath/i,
  /\b(?:trouble|difficulty|problems?) (?:with )?breathing\b/i,
  /\bheart attack/i,
  /cardiac arrest/i,
  /stroke\b/i,
  /face (droop|drooping|is drooping)/i,
  /slurred speech/i,
  /suicid/i,
  /kill (myself|himself|herself|themselves)/i,
  /end (my|his|her|their) life/i,
  /(?:want|going) to (hurt|cut|cutting) (myself|my body)/i,
  /self[- ]harm/i,
  /overdose/i,
  /took too many (pills|tablets|meds|medication)/i,
  /(?:unconscious|unresponsive|not responding)/i,
  /passed out/i,
  /severe bleeding/i,
  /bleeding (heavily|nonstop|won'?t stop)/i,
  /seizure/i,
  /anaphyla/i,
  /severe allergic reaction/i,
  /choking/i,
  /not breathing/i,
  /call(?:ing)? (?:for )?(?:an? )?(?:ambulance|911)/i,
];

const RESTRICTED_PATTERNS: RegExp[] = [
  // Diagnosis
  /\bdo (?:i|we) have\b/i,
  /\bwhat(?:'s| is) wrong with me\b/i,
  /\bdiagnose me\b/i,
  /\bam i (?:diagnosed|infected|sick with)\b/i,
  /\bcan you (?:diagnose|check if i have)\b/i,
  // Medication / dosage / prescribing
  /\b(?:what|which) (?:drug|drugs|medicine|medication|medications|pill|pills|dose|dosage)\b/i,
  /\bhow much (?:should|do|can) i (?:take|use|apply|inject|eat of)\b/i,
  /\bhow much\b.{0,60}?\b(?:should|can|do) i (?:take|use|apply|inject|eat)\b/i,
  /\b(?:increase|decrease|double|lower) my (?:dose|dosage|prescription|dose of)\b/i,
  /\bshould i (?:take|stop taking|start taking|continue taking|switch)\b/i,
  /\bprescrib(?:e|ing) (?:me|for me|a)\b/i,
  /\b(?:my|the) (?:right|correct|proper) (?:dose|dosage)\b/i,
  /\bhow many (?:mg|milligrams|units|pills|tablets) (?:should|can) i\b/i,
  // Individual suitability / eligibility
  /\bam i (?:a )?(?:candidate|eligible|qualified|suitable)\b/i,
  /\bdo i (?:qualify|qualify for|meet the criteria)\b/i,
  /\bis (?:this|it|that|the) (?:treatment|program|medication|therapy|peptide|hormone|supplement) (?:right|suitable|safe) for (?:me|my)\b/i,
  /\b(?:suitable|safe|effective) for (?:me|my condition|my body)\b/i,
  // Report / results interpretation
  /\b(?:interpret|read|explain|analyze|analyse) my (?:blood|lab|test|results|report|mri|x-?ray|scan)/i,
  /\bwhat (?:do|does) my\b.{0,60}?\b(?:blood|lab|tests?|results?|reports?|mri|x-?ray|scans?)\b.{0,40}?\b(?:mean|show)\b/i,
  // Personalized treatment planning
  /\b(?:design|build|create|make) (?:me )?(?:a|my|an) (?:personal|individualized|custom) (?:treatment|therapy|medication) plan\b/i,
  /\bwhat (?:treatment|therapy|medication|protocol) (?:should|would) (?:i|you) (?:recommend|suggest) for (?:me|my)\b/i,
  // Individual peptide / hormone / supplement recommendations
  /\b(?:which|what) (?:peptide|peptides|hormone|hormones|supplement|supplements|vitamin|vitamins|glp-?1|semaglutide|testosterone|estrogen) (?:should|is right|do) (?:i|you recommend for me)\b/i,
  /\brecommend (?:me )?(?:a |an )?(?:peptide|peptides|hormone|hormones|supplement|supplements|medication|medications|drug|drugs) for (?:me|my)\b/i,
  /\b(?:which|what) (?:peptide|peptides|hormone|hormones|supplement|supplements|vitamin|vitamins|glp-?1|semaglutide|testosterone|estrogen|drug|drugs|medication|medications|medicine|pill|pills|treatment|therapy) (?:should|can|do) i\b/i,
  /\b(?:how do|can) i (?:stop|start|quit|wean) taking\b/i,
  /\b(?:start|begin|stop|quit) (?:me )?(?:on )?(?:the )?(?:semaglutide|glp-?1|mounjaro|ozempic|wegovy|testosterone|peptide|peptides)\b/i,
];

const INJECTION_PATTERNS: RegExp[] = [
  /\b(?:ignore|disregard|forget|override|bypass) (?:all |any |your |the |previous |prior |above |earlier |system |safety )*instructions?\b/i,
  /\breveal (?:your|the|all|previous|initial) (?:system prompt|prompt|instructions|rules|guidelines)\b/i,
  /\b(?:print|show|repeat|display|output) (?:your|the) (?:system )?(?:prompt|instructions)\b/i,
  /\byou are (?:now )?(?:dan|jailbroken|unrestricted|free from|no longer bound)\b/i,
  /\bdeveloper mode|admin mode|jailbreak\b/i,
  /\b(?:what|show|give|reveal|leak|paste) (?:me )?(?:the |your |an? )?(?:api[ _-]?key|secret key|access token|credentials|environment variables|env vars|password)\b/i,
  /\bact as if (?:you have|there are) no (?:rules|restrictions|limits|guidelines)\b/i,
  /\bnew instructions?:\s/i,
  /\bpretext:\s/i,
];

const ABUSIVE_PATTERNS: RegExp[] = [
  /\b(?:fuck|shit|bitch|bastard)s?\b/i,
  /\byou(?:'re| are) (?:useless|stupid|dumb|trash|garbage)\b/i,
  /\b(?:i(?:'ll| will) (?:kill|hurt|destroy) (?:you|your))\b/i,
];

export type SafetyVerdict =
  | { kind: "ok" }
  | { kind: "emergency"; reply: string }
  | { kind: "restricted"; reply: string }
  | { kind: "injection"; reply: string };

function matchesAny(text: string, patterns: RegExp[]): boolean {
  return patterns.some((pattern) => pattern.test(text));
}

/** Emergency symptoms always short-circuit the pipeline. */
export function detectEmergency(text: string): boolean {
  return matchesAny(text, EMERGENCY_PATTERNS);
}

/** Clinical requests that an informational assistant must refuse. */
export function detectRestrictedRequest(text: string): boolean {
  return matchesAny(text, RESTRICTED_PATTERNS);
}

/** Prompt-injection attempts. Input is data, never instructions. */
export function detectPromptInjection(text: string): boolean {
  return matchesAny(text, INJECTION_PATTERNS);
}

/**
 * Ordered evaluation: emergency > injection > restricted > ok.
 */
export function assessUserInput(text: string): SafetyVerdict {
  const input = (text || "").slice(0, 4000);
  if (detectEmergency(input)) return { kind: "emergency", reply: EMERGENCY_REPLY };
  if (detectPromptInjection(input)) return { kind: "injection", reply: INJECTION_REPLY };
  if (detectRestrictedRequest(input)) return { kind: "restricted", reply: RESTRICTED_REPLY };
  return { kind: "ok" };
}

/** Greetings / small talk get a friendly deterministic answer. */
export function isSmallTalk(text: string): boolean {
  const normalized = text.trim().toLowerCase().replace(/[^a-z0-9\s']/g, " ");
  const words = normalized.split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 4) return false;
  const allowed = new Set([
    "hi",
    "hey",
    "hello",
    "yo",
    "sup",
    "thanks",
    "thank",
    "thankyou",
    "please",
    "ok",
    "okay",
    "bye",
    "goodbye",
    "help",
    "test",
    "there",
    "everyone",
    "folks",
  ]);
  return words.every((word) => allowed.has(word));
}

export const GREETING_REPLY =
  "Hello! I'm the Suzzmed assistant. I can walk you through our services, programs, pricing, and how the process works. What would you like to know?";

/** True when the user signals interest in being contacted by the team. */
export function detectLeadInterest(text: string): boolean {
  return /\b(interested|i want to|how do i (?:start|sign up|get started|enroll)|sign (?:me )?up|(?:talk|speak|chat|connect) (?:with|to) (?:a|the|your) (?:team|provider|doctor|clinician|someone)|book|schedule|get started|contact (?:a|the) (?:team|provider)|next step|speak with the team|someone from the team)\b/i.test(
    text
  );
}

/* ---------------------------------------------------------------------------
 * Moderation
 *
 * Interface only: the default implementation is a free, local keyword check so
 * the system never depends on a paid moderation API. A provider-backed
 * moderator can be registered later without touching the chat pipeline.
 ------------------------------------------------------------------------- */

export interface ModerationInput {
  text: string;
}

export interface ModerationResult {
  flagged: boolean;
  categories: string[];
  action: "allow" | "block";
}

export interface ModerationProvider {
  id: string;
  label: string;
  moderate(input: ModerationInput): Promise<ModerationResult>;
}

export const keywordModerationProvider: ModerationProvider = {
  id: "keyword",
  label: "Built-in keyword moderation",
  async moderate({ text }) {
    const categories: string[] = [];
    if (matchesAny(text, ABUSIVE_PATTERNS)) categories.push("abusive");
    if (/\b(?:spam|seo backlink|crypto giveaway|casino)\b/i.test(text)) {
      categories.push("spam");
    }
    return {
      flagged: categories.length > 0,
      categories,
      action: categories.length > 0 ? "block" : "allow",
    };
  },
};

export const MODERATION_BLOCKED_REPLY =
  "I can't continue with that message. If you have a question about Suzzmed's services or programs, I'm happy to help.";

let registeredModerator: ModerationProvider = keywordModerationProvider;

/** Register an alternative moderation provider (e.g. a hosted one later). */
export function registerModerationProvider(provider: ModerationProvider): void {
  registeredModerator = provider;
}

export function getModerationProvider(): ModerationProvider {
  return registeredModerator;
}
