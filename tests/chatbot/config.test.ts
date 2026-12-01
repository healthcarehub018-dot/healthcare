import { test } from "node:test";
import assert from "node:assert/strict";
import { readAIConfig } from "../../src/lib/chatbot/config";

test("AI_ENABLED=false safely disables real AI", () => {
  const result = readAIConfig({
    AI_ENABLED: "false",
    AI_PROVIDER: "some-provider",
    AI_API_KEY: "sk-super-secret",
    AI_MODEL: "model-x",
  });
  assert.equal(result.status, "disabled");
  assert.equal(result.config.enabled, false);
  assert.deepEqual(result.issues, []);
});

test("unset AI_ENABLED behaves like disabled", () => {
  assert.equal(readAIConfig({}).status, "disabled");
});

test("enabled with missing provider/key/model is reported as incomplete (names only)", () => {
  const result = readAIConfig({
    AI_ENABLED: "true",
    AI_PROVIDER: "",
    AI_API_KEY: "",
    AI_MODEL: "",
  });
  assert.equal(result.status, "incomplete");
  assert.ok(result.issues.includes("AI_PROVIDER"));
  assert.ok(result.issues.includes("AI_API_KEY"));
  assert.ok(result.issues.includes("AI_MODEL"));
});

test("issues never contain secret values", () => {
  const secret = "sk-abcdef123456-secret-value";
  const result = readAIConfig({
    AI_ENABLED: "true",
    AI_PROVIDER: "acme",
    AI_API_KEY: secret,
    AI_MODEL: "",
  });
  assert.equal(result.status, "incomplete");
  assert.ok(!result.issues.some((issue) => issue.includes(secret)));
  assert.ok(!result.issues.some((issue) => issue.includes("abcdef")));
});

test("fully configured environment is ok", () => {
  const result = readAIConfig({
    AI_ENABLED: "1",
    AI_PROVIDER: "acme",
    AI_API_KEY: "key",
    AI_MODEL: "model-1",
    AI_BASE_URL: "https://api.example.com/v1",
    AI_MAX_OUTPUT_TOKENS: "512",
    AI_REQUEST_TIMEOUT: "15000",
  });
  assert.equal(result.status, "ok");
  assert.deepEqual(result.issues, []);
  assert.equal(result.config.maxOutputTokens, 512);
  assert.equal(result.config.requestTimeoutMs, 15000);
  assert.equal(result.config.baseUrl, "https://api.example.com/v1");
});

test("invalid base URL and out-of-range numbers are flagged without breaking", () => {
  const result = readAIConfig({
    AI_ENABLED: "true",
    AI_PROVIDER: "acme",
    AI_API_KEY: "key",
    AI_MODEL: "model-1",
    AI_BASE_URL: "not-a-url",
    AI_MAX_OUTPUT_TOKENS: "999999",
    AI_REQUEST_TIMEOUT: "50",
  });
  assert.equal(result.status, "incomplete");
  assert.ok(result.issues.includes("AI_BASE_URL"));
  assert.ok(result.issues.includes("AI_MAX_OUTPUT_TOKENS"));
  assert.ok(result.issues.includes("AI_REQUEST_TIMEOUT"));
  // Fallback values remain valid so nothing crashes downstream.
  assert.equal(result.config.maxOutputTokens, 700);
  assert.equal(result.config.requestTimeoutMs, 20000);
});
