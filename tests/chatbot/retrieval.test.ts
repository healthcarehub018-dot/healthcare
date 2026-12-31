import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildFallbackSuggestions,
  buildSnippet,
  buildWelcomeSuggestions,
  normalizeQuery,
  PUBLIC_SETTING_KEYS,
  rankDocuments,
  scoreDoc,
  tokenize,
  type ContentDoc,
} from "../../src/lib/chatbot/retrieval";

const DOCS: ContentDoc[] = [
  {
    id: "faq:1",
    kind: "faq",
    title: "How much do the programs cost?",
    body: "Programs start from $129 to $199 per month depending on the level of support.",
    url: "/faq",
    weight: 1.15,
  },
  {
    id: "program:1",
    kind: "program",
    title: "Guided GLP-1 Program",
    body: "A guided program with clinical support. Pricing: From $199.",
    url: "/programs",
    weight: 1.08,
  },
  {
    id: "service:1",
    kind: "service",
    title: "Weight Management",
    body: "Clinician-guided weight management with personalized plans.",
    url: "/weight-loss",
    weight: 1.12,
  },
  {
    id: "page:1",
    kind: "page",
    title: "How It Works",
    body: "",
    url: "/how-it-works",
    weight: 1.0,
  },
];

test("tokenize strips stopwords, punctuation and short tokens", () => {
  const tokens = tokenize("What services do you offer for weight loss?");
  assert.ok(tokens.includes("services"));
  assert.ok(tokens.includes("weight"));
  assert.ok(!tokens.includes("what"));
  assert.ok(!tokens.includes("you"));
  assert.ok(!tokens.includes("for"));
  assert.deepEqual(tokenize("!!! ???"), []);
});

test("normalizeQuery lowercases and collapses whitespace", () => {
  assert.equal(normalizeQuery("  Program   COSTS  "), "program costs");
});

test("relevant documents outrank irrelevant ones", () => {
  const ranked = rankDocuments(DOCS, "How much do the programs cost?");
  assert.ok(ranked.length > 0);
  assert.equal(ranked[0].id, "faq:1");
  assert.ok(ranked[0].score >= ranked[ranked.length - 1].score);
});

test("irrelevant queries return no matches", () => {
  const ranked = rankDocuments(DOCS, "purple elephant spaceship engineering");
  assert.equal(ranked.length, 0);
});

test("scoreDoc rewards title matches over body matches", () => {
  const tokens = tokenize("weight management");
  const service = DOCS.find((doc) => doc.id === "service:1")!;
  const program = DOCS.find((doc) => doc.id === "program:1")!;
  assert.ok(scoreDoc(service, tokens, "weight management") > scoreDoc(program, tokens, "weight management"));
});

test("empty tokens always score zero", () => {
  assert.equal(scoreDoc(DOCS[0], [], "anything"), 0);
});

test("buildSnippet keeps the snippet bounded and marked when truncated", () => {
  const doc: ContentDoc = {
    id: "x",
    kind: "faq",
    title: "Long answer",
    body: "alpha ".repeat(200),
    url: "/faq",
    weight: 1,
  };
  const snippet = buildSnippet(doc, ["alpha"], 120);
  assert.ok(snippet.length <= 130);
  assert.ok(snippet.startsWith("alpha"));
  assert.ok(snippet.endsWith("…"));
});

test("buildSnippet starts at the first match when it appears late", () => {
  const doc: ContentDoc = {
    id: "x",
    kind: "faq",
    title: "T",
    body: `${"filler ".repeat(30)}needle in the haystack`,
    url: "/faq",
    weight: 1,
  };
  const snippet = buildSnippet(doc, ["needle"], 80);
  assert.ok(snippet.toLowerCase().includes("needle"));
});

test("fallback suggestions depend on available content", () => {
  assert.deepEqual(buildFallbackSuggestions({ hasServices: true, hasPrograms: true, hasHowItWorks: true }), [
    "What services do you offer?",
    "How do programs and pricing work?",
    "How does the process work?",
  ]);
  assert.deepEqual(buildFallbackSuggestions({ hasServices: false, hasPrograms: false, hasHowItWorks: false }), [
    "How can I contact the team?",
  ]);
  assert.ok(
    buildFallbackSuggestions({ hasServices: true, hasPrograms: false, hasHowItWorks: false }).length <= 3
  );
});

test("welcome chips only reference content that exists", () => {
  const noServices = buildWelcomeSuggestions([DOCS[3]]);
  assert.ok(!noServices.some((chip) => chip.label === "Explore our services"));

  const all = buildWelcomeSuggestions(DOCS);
  assert.ok(all.some((chip) => chip.label === "Explore our services"));
  assert.ok(all.some((chip) => chip.label === "Explore our programs"));
  // Self-service plan journey is always offered before the lead chip.
  const planIndex = all.findIndex((chip) => chip.label === "Get my plan");
  const leadIndex = all.findIndex((chip) => chip.action === "lead");
  assert.ok(planIndex >= 0);
  assert.ok(leadIndex > planIndex);
  assert.ok(all.length <= 6);
});

test("custom welcome suggestions replace generated ones", () => {
  const custom = buildWelcomeSuggestions(DOCS, ["Question one", "Question two"]);
  assert.equal(custom.length, 2);
  assert.equal(custom[0].prompt, "Question one");
});

test("empty doc list still offers the plan chip and a contact chip", () => {
  const chips = buildWelcomeSuggestions([]);
  assert.equal(chips.length, 2);
  assert.equal(chips[0].label, "Get my plan");
  assert.equal(chips[1].action, "lead");
});

test("the setting allow-list never exposes private keys", () => {
  const joined = PUBLIC_SETTING_KEYS.join(" ");
  assert.ok(!/password|secret|token|admin|lead|session/i.test(joined));
  assert.ok(joined.includes("contact_email"));
});
