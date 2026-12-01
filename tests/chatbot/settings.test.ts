import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_CHATBOT_SETTINGS,
  parseChatbotSettings,
} from "../../src/lib/chatbot/settings";

test("returns defaults when no chatbot settings exist", () => {
  const settings = parseChatbotSettings({});
  assert.equal(settings.enabled, DEFAULT_CHATBOT_SETTINGS.enabled);
  assert.equal(settings.demoMode, DEFAULT_CHATBOT_SETTINGS.demoMode);
  assert.equal(settings.assistantName, DEFAULT_CHATBOT_SETTINGS.assistantName);
  assert.equal(settings.maintenanceMessage, null);
  assert.deepEqual(settings.suggestions, []);
});

test("parses stored values", () => {
  const settings = parseChatbotSettings({
    chatbot_enabled: "false",
    chatbot_demo_mode: "false",
    chatbot_lead_generation: "true",
    chatbot_assistant_name: "Suzz Care Guide",
    chatbot_greeting: "Welcome to Suzzmed.",
    chatbot_welcome_message: "What can I help with?",
    chatbot_disclaimer: "AI-generated information. Not medical advice.",
    chatbot_privacy_notice: "Chats stay in your browser.",
    chatbot_suggestions: "What services do you offer?\nHow much is it?;How do I start?",
    chatbot_rate_limit_per_minute: "12",
    chatbot_lead_rate_limit_per_hour: "3",
    chatbot_max_message_length: "750",
    chatbot_maintenance_message: "Back soon.",
  });

  assert.equal(settings.enabled, false);
  assert.equal(settings.demoMode, false);
  assert.equal(settings.leadGeneration, true);
  assert.equal(settings.assistantName, "Suzz Care Guide");
  assert.equal(settings.rateLimitPerMinute, 12);
  assert.equal(settings.leadRateLimitPerHour, 3);
  assert.equal(settings.maxMessageLength, 750);
  assert.equal(settings.maintenanceMessage, "Back soon.");
  assert.deepEqual(settings.suggestions, [
    "What services do you offer?",
    "How much is it?",
    "How do I start?",
  ]);
});

test("clamps unsafe values instead of accepting them", () => {
  const settings = parseChatbotSettings({
    chatbot_rate_limit_per_minute: "100000",
    chatbot_max_message_length: "-50",
    chatbot_assistant_name: "x".repeat(500),
    chatbot_maintenance_message: "   ",
  });

  assert.equal(settings.rateLimitPerMinute, 120);
  assert.equal(settings.maxMessageLength, 100);
  assert.equal(settings.assistantName.length, 40);
  assert.equal(settings.maintenanceMessage, null);
});

test("suggestions are capped in count and length", () => {
  const settings = parseChatbotSettings({
    chatbot_suggestions: Array.from({ length: 20 }, (_, index) => `Question ${index} ${"x".repeat(200)}`).join("\n"),
  });
  assert.equal(settings.suggestions.length, 8);
  assert.ok(settings.suggestions.every((line) => line.length <= 80));
});
