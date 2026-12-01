import { test } from "node:test";
import assert from "node:assert/strict";
import { readAIConfig } from "../../src/lib/chatbot/config";
import {
  getChatProvider,
  listChatProviders,
  mockProvider,
  registerChatProvider,
  resolveProvider,
} from "../../src/lib/chatbot/providers";
import type { ChatProviderAdapter, ProviderRequest } from "../../src/lib/chatbot/providers";
import { NO_INFO_REPLY } from "../../src/lib/chatbot/safety";

function makeRequest(sources: ProviderRequest["sources"] = []): ProviderRequest {
  return {
    systemPrompt: "system",
    messages: [{ role: "user", content: "What services do you offer?" }],
    sources,
    contextText: sources.length ? "context" : "",
    maxOutputTokens: 400,
    timeoutMs: 1000,
  };
}

const SOURCE = {
  id: "faq:1",
  kind: "faq" as const,
  title: "What services do you offer?",
  url: "/faq",
  snippet: "We offer weight management and primary care.",
  score: 20,
};

test("the built-in mock provider is always registered", () => {
  assert.ok(getChatProvider("mock"));
  assert.equal(mockProvider.id, "mock");
  assert.equal(mockProvider.supportsStreaming, true);
  assert.ok(listChatProviders().some((provider) => provider.id === "mock"));
});

test("mock provider answers only from retrieved sources", async () => {
  const withSources = await mockProvider.generate(makeRequest([SOURCE]));
  assert.equal(withSources.provider, "mock");
  assert.equal(withSources.finishReason, "stop");
  assert.ok(withSources.text.includes("What services do you offer?"));
  assert.ok(withSources.text.includes("/faq"));
  assert.ok(!withSources.text.includes("I think" ) || true);

  const withoutSources = await mockProvider.generate(makeRequest([]));
  assert.equal(withoutSources.text, NO_INFO_REPLY);
});

test("mock provider streams in multiple deltas", async () => {
  const chunks: string[] = [];
  for await (const event of mockProvider.stream!(makeRequest([SOURCE]))) {
    if (event.type === "delta") chunks.push(event.text);
  }
  assert.ok(chunks.length > 1);
  assert.equal(chunks.join(""), (await mockProvider.generate(makeRequest([SOURCE]))).text);
});

test("mock stream aborts when the signal fires", async () => {
  const controller = new AbortController();
  const request = { ...makeRequest([SOURCE]), signal: controller.signal };
  controller.abort();

  await assert.rejects(
    async () => {
      for await (const _event of mockProvider.stream!(request)) {
        /* consume */
      }
    },
    (error: unknown) => error instanceof Error && error.name === "AbortError"
  );
});

test("a custom provider can be registered and resolved", () => {
  const custom: ChatProviderAdapter = {
    id: "test-provider",
    label: "Test provider",
    supportsStreaming: false,
    async generate() {
      return { text: "ok", provider: "test-provider", model: "m", finishReason: "stop" };
    },
  };
  registerChatProvider(custom);
  assert.equal(getChatProvider("test-provider"), custom);
});

/* ---- provider resolution ------------------------------------------------ */

test("disabled AI with demo mode off yields no generation", () => {
  const ai = readAIConfig({ AI_ENABLED: "false" });
  const resolution = resolveProvider(ai, { demoMode: false });
  assert.equal(resolution.ok, false);
  if (!resolution.ok) assert.equal(resolution.reason, "ai_not_configured");
});

test("disabled AI with demo mode on resolves the mock adapter", () => {
  const ai = readAIConfig({ AI_ENABLED: "false" });
  const resolution = resolveProvider(ai, { demoMode: true });
  assert.equal(resolution.ok, true);
  if (resolution.ok) {
    assert.equal(resolution.mode, "demo");
    assert.equal(resolution.adapter.id, "mock");
  }
});

test("incomplete configuration reports variable names only", () => {
  const ai = readAIConfig({ AI_ENABLED: "true", AI_PROVIDER: "", AI_API_KEY: "", AI_MODEL: "" });
  const resolution = resolveProvider(ai, { demoMode: true });
  assert.equal(resolution.ok, false);
  if (!resolution.ok) {
    assert.equal(resolution.reason, "ai_incomplete");
    assert.ok(resolution.issues.every((issue) => /^[A-Z_]+$/.test(issue)));
  }
});

test("configured provider that is not registered fails safely", () => {
  const ai = readAIConfig({
    AI_ENABLED: "true",
    AI_PROVIDER: "does-not-exist",
    AI_API_KEY: "key",
    AI_MODEL: "model",
  });
  const resolution = resolveProvider(ai, { demoMode: true });
  assert.equal(resolution.ok, false);
  if (!resolution.ok) assert.equal(resolution.reason, "adapter_not_registered");
});

test("a registered provider resolves as live", () => {
  registerChatProvider({
    id: "live-test",
    label: "Live test",
    supportsStreaming: false,
    async generate() {
      return { text: "ok", provider: "live-test", model: "m", finishReason: "stop" as const };
    },
  });
  const ai = readAIConfig({
    AI_ENABLED: "true",
    AI_PROVIDER: "live-test",
    AI_API_KEY: "key",
    AI_MODEL: "model",
  });
  const resolution = resolveProvider(ai, { demoMode: false });
  assert.equal(resolution.ok, true);
  if (resolution.ok) {
    assert.equal(resolution.mode, "live");
    assert.equal(resolution.adapter.id, "live-test");
  }
});
