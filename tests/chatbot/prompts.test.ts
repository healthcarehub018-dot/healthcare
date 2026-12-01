import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSystemPrompt, trimConversation } from "../../src/lib/chatbot/prompts";
import { NO_INFO_REPLY } from "../../src/lib/chatbot/safety";

test("system prompt grounds answers in supplied content", () => {
  const prompt = buildSystemPrompt({
    assistantName: "Suzz Assistant",
    contextText: "[1] (FAQ) How much do the programs cost?\nFrom $129.\nURL: /faq",
    sources: [],
    leadGeneration: true,
  });

  assert.ok(prompt.includes("Suzz Assistant"));
  assert.ok(prompt.includes("WEBSITE CONTENT"));
  assert.ok(prompt.includes("How much do the programs cost?"));
  assert.ok(prompt.includes(NO_INFO_REPLY));
  assert.ok(prompt.includes("/faq"));
});

test("system prompt contains safety and security rules", () => {
  const prompt = buildSystemPrompt({
    assistantName: "A",
    contextText: "",
    sources: [],
    leadGeneration: false,
  });

  assert.ok(prompt.includes("Do NOT diagnose"));
  assert.ok(prompt.includes("Do NOT recommend, prescribe"));
  assert.ok(prompt.includes("emergency"));
  assert.ok(prompt.includes("untrusted data"));
  assert.ok(prompt.includes("Never invent prices"));
});

test("system prompt never contains secrets or env values", () => {
  const prompt = buildSystemPrompt({
    assistantName: "A",
    contextText: "some content",
    sources: [],
    leadGeneration: true,
  });
  assert.ok(!/sk-[a-zA-Z0-9]{8,}/.test(prompt));
  assert.ok(!process.env.AI_API_KEY || !prompt.includes(process.env.AI_API_KEY));
});

test("lead handoff changes with the setting", () => {
  const withLead = buildSystemPrompt({
    assistantName: "A",
    contextText: "",
    sources: [],
    leadGeneration: true,
  });
  const withoutLead = buildSystemPrompt({
    assistantName: "A",
    contextText: "",
    sources: [],
    leadGeneration: false,
  });
  assert.ok(withLead.includes("offer to pass their details"));
  assert.ok(withoutLead.includes("Do not collect contact details"));
});

test("contact details are included when available", () => {
  const prompt = buildSystemPrompt({
    assistantName: "A",
    contextText: "",
    sources: [],
    contact: { email: "care@example.com", phone: "555", hours: "9-5" },
    leadGeneration: false,
  });
  assert.ok(prompt.includes("care@example.com"));
  assert.ok(prompt.includes("555"));
  assert.ok(prompt.includes("9-5"));
});

test("trimConversation keeps only real turns, caps length and count", () => {
  const messages = [
    { role: "user" as const, content: "   " },
    { role: "user" as const, content: "first" },
    { role: "assistant" as const, content: "answer" },
    { role: "assistant" as const, content: "x".repeat(3000) },
    { role: "user" as const, content: "latest" },
  ];

  const trimmed = trimConversation(messages, 3);
  assert.equal(trimmed.length, 3);
  assert.equal(trimmed[0].content, "answer");
  assert.equal(trimmed[2].content, "latest");
  assert.ok(trimmed[1].content.length <= 2001);
  assert.ok(trimmed.every((turn) => turn.content.trim().length > 0));
});

test("trimConversation defaults to the last 12 turns", () => {
  const messages = Array.from({ length: 40 }, (_, index) => ({
    role: (index % 2 === 0 ? "user" : "assistant") as "user" | "assistant",
    content: `msg-${index}`,
  }));
  assert.equal(trimConversation(messages).length, 12);
  assert.equal(trimConversation(messages)[11].content, "msg-39");
});
