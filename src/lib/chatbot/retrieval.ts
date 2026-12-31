import { prisma } from "@/lib/db";
import type { ContentKind, RetrievedSource } from "./types";

/**
 * Keyword-based retrieval over already-published website content.
 *
 * Design notes:
 *  - Only published/active/approved rows are ever selected (SQL-level filters).
 *  - Private records (Leads, ContactMessages, appointments, admin data) are
 *    never queried here — the allow-list below is the entire surface.
 *  - Scoring is pure and unit-testable; swapping in pgvector/semantic search
 *    later only requires replacing `loadContentDocs` + `rankDocuments`.
 */

export interface ContentDoc {
  id: string;
  kind: ContentKind;
  title: string;
  body: string;
  /** Public website path. */
  url: string;
  /** Base relevance multiplier for this content type. */
  weight: number;
}

const KIND_WEIGHT: Record<ContentKind, number> = {
  faq: 1.15,
  service: 1.12,
  program: 1.08,
  section: 1.0,
  page: 1.0,
  metric: 0.9,
  contact: 0.9,
};

/** Site settings the chatbot is allowed to read. Nothing else. */
export const PUBLIC_SETTING_KEYS = [
  "site_name",
  "tagline",
  "contact_email",
  "contact_phone",
  "contact_address",
  "contact_hours",
] as const;

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "but", "by", "can", "do", "does",
  "for", "from", "get", "how", "i", "in", "is", "it", "me", "my", "of", "on",
  "or", "our", "so", "that", "the", "them", "there", "these", "they", "this",
  "to", "us", "was", "we", "what", "when", "where", "which", "who", "why",
  "will", "with", "you", "your", "about", "please", "tell", "have", "has",
  "had", "not", "no", "if", "am", "was", "were", "been", "be", "he", "she",
  "them", "than", "then", "too", "very", "just", "any", "all", "anyone",
]);

function collapse(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function normalizeQuery(text: string): string {
  return collapse(text.toLowerCase().replace(/[^a-z0-9\s']/g, " "));
}

export function tokenize(text: string): string[] {
  return normalizeQuery(text)
    .split(" ")
    .map((token) => token.replace(/^'+|'+$/g, ""))
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));
}

function parseJsonArray(value: string | null): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) {
      return parsed
        .map((item) => (typeof item === "string" ? item : (item?.title ?? item?.text ?? "")))
        .filter((item): item is string => typeof item === "string" && item.length > 0);
    }
    return [];
  } catch {
    return [];
  }
}

function truncate(value: string, max: number): string {
  const clean = collapse(value);
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trimEnd()}…`;
}

/* ---------------------------------------------------------------------------
 * Loading (published content only)
 ------------------------------------------------------------------------- */

export async function loadContentDocs(): Promise<ContentDoc[]> {
  const [faqs, services, programs, pages, sections, metrics, settings] =
    await Promise.all([
      prisma.fAQ.findMany({
        where: { published: true },
        select: { id: true, question: true, answer: true, category: true, pageKey: true },
        orderBy: { sortOrder: "asc" },
        take: 200,
      }),
      prisma.service.findMany({
        where: { status: "ACTIVE" },
        select: { id: true, slug: true, title: true, summary: true, description: true },
        orderBy: { sortOrder: "asc" },
        take: 60,
      }),
      prisma.program.findMany({
        where: { active: true },
        select: {
          id: true,
          slug: true,
          title: true,
          description: true,
          priceDisplay: true,
          features: true,
        },
        orderBy: { sortOrder: "asc" },
        take: 60,
      }),
      prisma.contentPage.findMany({
        where: { status: "PUBLISHED" },
        select: { id: true, pageKey: true, slug: true, title: true },
        take: 60,
      }),
      prisma.contentSection.findMany({
        where: { visible: true },
        select: {
          id: true,
          pageKey: true,
          sectionKey: true,
          title: true,
          body: true,
          items: true,
        },
        orderBy: { sortOrder: "asc" },
        take: 300,
      }),
      prisma.verifiedMetric.findMany({
        where: { approved: true, visible: true },
        select: { id: true, label: true, value: true, source: true },
        orderBy: { sortOrder: "asc" },
        take: 40,
      }),
      prisma.siteSetting.findMany({
        where: { key: { in: [...PUBLIC_SETTING_KEYS] } },
        select: { key: true, value: true },
      }),
    ]);

  const docs: ContentDoc[] = [];

  for (const faq of faqs) {
    docs.push({
      id: `faq:${faq.id}`,
      kind: "faq",
      title: faq.question,
      body: truncate(`${faq.answer}`, 700),
      url: "/faq",
      weight: KIND_WEIGHT.faq,
    });
  }

  for (const service of services) {
    const url =
      service.slug === "weight-management"
        ? "/weight-loss"
        : `/services/${service.slug}`;
    docs.push({
      id: `service:${service.id}`,
      kind: "service",
      title: service.title,
      body: truncate(`${service.summary}\n${service.description}`, 800),
      url,
      weight: KIND_WEIGHT.service,
    });
  }

  for (const program of programs) {
    const features = parseJsonArray(program.features).join(". ");
    docs.push({
      id: `program:${program.id}`,
      kind: "program",
      title: program.title,
      body: truncate(
        [program.description, program.priceDisplay ? `Pricing: ${program.priceDisplay}` : "", features]
          .filter(Boolean)
          .join("\n"),
        700
      ),
      url: "/programs",
      weight: KIND_WEIGHT.program,
    });
  }

  const pageUrlByKey = new Map<string, string>();
  for (const page of pages) {
    const url = page.slug.startsWith("/") ? page.slug : `/${page.slug}`;
    pageUrlByKey.set(page.pageKey, url);
    docs.push({
      id: `page:${page.id}`,
      kind: "page",
      title: page.title,
      body: "",
      url,
      weight: KIND_WEIGHT.page,
    });
  }

  for (const section of sections) {
    const url = pageUrlByKey.get(section.pageKey);
    if (!url) continue; // page not published -> its sections stay private
    const items = parseJsonArray(section.items).join(". ");
    const body = truncate([section.title, section.body, items].filter(Boolean).join("\n"), 700);
    if (!body) continue;
    docs.push({
      id: `section:${section.id}`,
      kind: "section",
      title: truncate(section.title || section.sectionKey.replace(/[_-]+/g, " "), 90),
      body,
      url,
      weight: KIND_WEIGHT.section,
    });
  }

  for (const metric of metrics) {
    docs.push({
      id: `metric:${metric.id}`,
      kind: "metric",
      title: `${metric.label}: ${metric.value}`,
      body: truncate(
        [metric.value, metric.source ? `Source: ${metric.source}` : ""].filter(Boolean).join(". "),
        300
      ),
      url: "/",
      weight: KIND_WEIGHT.metric,
    });
  }

  const settingMap: Record<string, string> = {};
  for (const row of settings) settingMap[row.key] = row.value;

  if (settingMap.contact_email || settingMap.contact_phone) {
    docs.push({
      id: "contact:public",
      kind: "contact",
      title: "Contact the Suzzmed team",
      body: truncate(
        [
          settingMap.contact_hours ? `Hours: ${settingMap.contact_hours}` : "",
          settingMap.contact_email ? `Email: ${settingMap.contact_email}` : "",
          settingMap.contact_phone ? `Phone: ${settingMap.contact_phone}` : "",
          settingMap.contact_address ? `Address: ${settingMap.contact_address}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
        400
      ),
      url: "/contact",
      weight: KIND_WEIGHT.contact,
    });
  }

  return docs;
}

/* ---------------------------------------------------------------------------
 * Caching
 ------------------------------------------------------------------------- */

const DOC_CACHE_TTL_MS = 60_000;
let docCache: { at: number; docs: ContentDoc[] } | null = null;

export async function getContentDocsCached(): Promise<ContentDoc[]> {
  const now = Date.now();
  if (docCache && now - docCache.at < DOC_CACHE_TTL_MS) {
    return docCache.docs;
  }
  try {
    const docs = await loadContentDocs();
    docCache = { at: now, docs };
    return docs;
  } catch (_error) {
    console.error("Content retrieval failed.");
    if (docCache) return docCache.docs;
    return [];
  }
}

export function clearContentCache(): void {
  docCache = null;
}

/* ---------------------------------------------------------------------------
 * Ranking (pure)
 ------------------------------------------------------------------------- */

export interface ScoredDoc extends ContentDoc {
  score: number;
}

export function scoreDoc(doc: ContentDoc, tokens: string[], phrase: string): number {
  if (tokens.length === 0) return 0;
  const title = doc.title.toLowerCase();
  const body = doc.body.toLowerCase();
  const haystack = `${title} ${body}`;

  let score = 0;
  if (phrase.length >= 5) {
    if (title.includes(phrase)) score += 45;
    else if (body.includes(phrase)) score += 14;
  }

  let matched = 0;
  for (const token of tokens) {
    if (title.includes(token)) {
      score += 9;
      matched += 1;
      continue;
    }
    if (body.includes(token)) {
      score += 3.5;
      matched += 1;
      continue;
    }
    // crude stemming: "programs" vs "program"
    const singular = token.endsWith("s") ? token.slice(0, -1) : null;
    if (singular && (title.includes(singular) || body.includes(singular))) {
      score += 3;
      matched += 0.8;
      continue;
    }
    // prefix match for longer words (e.g. "manage" ~ "management")
    if (token.length >= 6 && haystack.includes(token.slice(0, token.length - 2))) {
      score += 1.2;
      matched += 0.4;
    }
  }

  if (matched === 0) return 0;
  score += (matched / tokens.length) * 12;
  return Math.round(score * doc.weight * 10) / 10;
}

export function rankDocuments(
  docs: ContentDoc[],
  query: string,
  limit = 8,
  minScore = 8
): ScoredDoc[] {
  const tokens = tokenize(query);
  if (tokens.length === 0) return [];
  const phrase = normalizeQuery(query);

  return docs
    .map((doc) => ({ ...doc, score: scoreDoc(doc, tokens, phrase) }))
    .filter((doc) => doc.score >= minScore)
    .sort((a, b) => b.score - a.score || a.kind.localeCompare(b.kind))
    .slice(0, limit);
}

export function buildSnippet(doc: ContentDoc, tokens: string[], max = 240): string {
  const body = doc.body || doc.title;
  const lower = body.toLowerCase();
  let index = -1;
  for (const token of tokens) {
    const found = lower.indexOf(token);
    if (found !== -1 && (index === -1 || found < index)) index = found;
  }
  if (index <= 30) index = 0;
  else {
    const slice = body.slice(0, index);
    const lastSpace = slice.lastIndexOf(" ");
    index = lastSpace > 0 ? lastSpace + 1 : index;
  }
  const end = Math.min(body.length, index + max);
  const snippet = body.slice(index, end).trim();
  return `${index > 0 ? "…" : ""}${snippet}${end < body.length ? "…" : ""}`;
}

/* ---------------------------------------------------------------------------
 * Retrieval result
 ------------------------------------------------------------------------- */

export interface RetrievalResult {
  hasRelevant: boolean;
  sources: RetrievedSource[];
  /** Plain-text context handed to the provider (grounding material). */
  contextText: string;
  /** Suggested follow-up questions grounded in real content. */
  followUps: string[];
  /** True when a service/program exists (used for suggestion chips). */
  hasServices: boolean;
  hasPrograms: boolean;
}

const MAX_CONTEXT_CHARS = 4200;

export async function retrieveContext(
  query: string,
  options: { limit?: number } = {}
): Promise<RetrievalResult> {
  const limit = options.limit ?? 6;
  const docs = await getContentDocsCached();

  const hasServices = docs.some((doc) => doc.kind === "service");
  const hasPrograms = docs.some((doc) => doc.kind === "program");
  const hasHowItWorks = docs.some(
    (doc) => doc.url === "/how-it-works" || /how (it|the process) works/i.test(doc.title)
  );

  const tokens = tokenize(query);
  const ranked = rankDocuments(docs, query, limit + 4);

  if (ranked.length === 0) {
    return {
      hasRelevant: false,
      sources: [],
      contextText: "",
      followUps: buildFallbackSuggestions({ hasServices, hasPrograms, hasHowItWorks }),
      hasServices,
      hasPrograms,
    };
  }

  const sources: RetrievedSource[] = ranked.slice(0, limit).map((doc) => ({
    id: doc.id,
    kind: doc.kind,
    title: doc.title,
    url: doc.url,
    snippet: buildSnippet(doc, tokens),
    score: doc.score,
  }));

  let contextText = "";
  for (let index = 0; index < sources.length; index += 1) {
    const source = sources[index];
    const block = `[${index + 1}] (${source.kind.toUpperCase()}) ${source.title}\n${source.snippet}\nURL: ${source.url}`;
    if (contextText.length + block.length + 2 > MAX_CONTEXT_CHARS) break;
    contextText += `${contextText ? "\n\n" : ""}${block}`;
  }

  return {
    hasRelevant: true,
    sources: sources.slice(0, limit),
    contextText,
    followUps: buildFollowUps(sources, docs, { hasServices, hasPrograms, hasHowItWorks }),
    hasServices,
    hasPrograms,
  };
}

function buildFollowUps(
  sources: RetrievedSource[],
  docs: ContentDoc[],
  availability: { hasServices: boolean; hasPrograms: boolean; hasHowItWorks: boolean }
): string[] {
  const used = new Set(sources.map((source) => source.title.toLowerCase()));
  const followUps: string[] = [];

  for (const doc of docs) {
    if (followUps.length >= 3) break;
    if (doc.kind !== "faq") continue;
    if (used.has(doc.title.toLowerCase())) continue;
    followUps.push(doc.title);
    used.add(doc.title.toLowerCase());
  }

  for (const suggestion of buildFallbackSuggestions(availability)) {
    if (followUps.length >= 3) break;
    if (followUps.some((existing) => existing.toLowerCase() === suggestion.toLowerCase())) continue;
    followUps.push(suggestion);
  }

  return followUps.slice(0, 3);
}

/**
 * Welcome / follow-up chips that only appear when the matching content
 * actually exists on the website.
 */
export function buildFallbackSuggestions(availability: {
  hasServices: boolean;
  hasPrograms: boolean;
  hasHowItWorks: boolean;
}): string[] {
  const suggestions: string[] = [];
  if (availability.hasServices) suggestions.push("What services do you offer?");
  if (availability.hasPrograms) suggestions.push("How do programs and pricing work?");
  if (availability.hasHowItWorks) suggestions.push("How does the process work?");
  if (suggestions.length === 0) suggestions.push("How can I contact the team?");
  return suggestions.slice(0, 3);
}

export interface WelcomeSuggestions {
  label: string;
  prompt: string;
  action?: "lead";
}

/**
 * Welcome-screen chips derived from live site content. Chips for content that
 * does not exist are never returned.
 */
export function buildWelcomeSuggestions(
  docs: ContentDoc[],
  custom: string[] = []
): WelcomeSuggestions[] {
  const suggestions: WelcomeSuggestions[] = [];

  if (custom.length > 0) {
    return custom
      .slice(0, 6)
      .map((line) => ({ label: line, prompt: line }));
  }

  const has = (kind: ContentKind) => docs.some((doc) => doc.kind === kind);
  const hasWeight = docs.some(
    (doc) => doc.kind === "service" && /weight/i.test(`${doc.title} ${doc.url}`)
  );

  if (has("service")) suggestions.push({ label: "Explore our services", prompt: "What services does Suzzmed offer?" });
  if (has("program")) suggestions.push({ label: "Explore our programs", prompt: "How do your programs and pricing work?" });
  if (has("page") && docs.some((doc) => doc.url === "/how-it-works")) {
    suggestions.push({ label: "How does it work?", prompt: "How does the Suzzmed process work?" });
  }
  if (hasWeight)
    suggestions.push({
      label: "Weight management",
      prompt: "Tell me about your weight management program.",
    });

  suggestions.push({
    label: "Get my plan",
    prompt: "How do I get a personalised plan?",
  });
  suggestions.push({
    label: "Talk to the team",
    prompt: "I'd like to speak with the Suzzmed team.",
    action: "lead",
  });

  return suggestions.slice(0, 6);
}
