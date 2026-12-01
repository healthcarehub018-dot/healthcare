import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ABSOLUTE_MAX_MESSAGE_LENGTH,
  leadSubmissionSchema,
  MAX_HISTORY_MESSAGES,
  validateChatRequest,
} from "../../src/lib/chatbot/schemas";

test("accepts a valid single-turn request", () => {
  const result = validateChatRequest(
    { messages: [{ role: "user", content: "What services do you offer?" }] },
    1000
  );
  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.messages.length, 1);
    assert.equal(result.data.stream, true);
  }
});

test("rejects an empty request", () => {
  assert.equal(validateChatRequest({}, 1000).success, false);
  assert.equal(validateChatRequest({ messages: [] }, 1000).success, false);
});

test("rejects when the last message is not from the user", () => {
  const result = validateChatRequest(
    {
      messages: [
        { role: "user", content: "hello" },
        { role: "assistant", content: "hi" },
      ],
    },
    1000
  );
  assert.equal(result.success, false);
  if (!result.success) assert.match(result.error, /last message/i);
});

test("enforces the configured message length", () => {
  const result = validateChatRequest(
    { messages: [{ role: "user", content: "x".repeat(501) }] },
    500
  );
  assert.equal(result.success, false);
  if (!result.success) assert.match(result.error, /500 characters/);
});

test("caps history length", () => {
  const messages = Array.from({ length: MAX_HISTORY_MESSAGES + 1 }, (_, index) => ({
    role: index % 2 === 0 ? ("user" as const) : ("assistant" as const),
    content: "hello",
  }));
  const result = validateChatRequest({ messages }, 1000);
  assert.equal(result.success, false);
});

test("rejects unknown roles and non-string content", () => {
  assert.equal(
    validateChatRequest({ messages: [{ role: "system", content: "hi" }] }, 1000).success,
    false
  );
  assert.equal(
    validateChatRequest({ messages: [{ role: "user", content: 42 }] }, 1000).success,
    false
  );
});

test("an absurd configured length still respects the absolute ceiling", () => {
  const result = validateChatRequest(
    { messages: [{ role: "user", content: "x".repeat(ABSOLUTE_MAX_MESSAGE_LENGTH + 1) }] },
    999999
  );
  assert.equal(result.success, false);
});

/* ---- lead submission ---------------------------------------------------- */

test("valid lead submission passes", () => {
  const parsed = leadSubmissionSchema.safeParse({
    firstName: "Ada",
    lastName: "Lovelace",
    email: "ada@example.com",
    phone: "+1 555 0100",
    message: "I'd like to learn more.",
    consent: true,
    confirmed: true,
  });
  assert.equal(parsed.success, true);
});

test("lead requires explicit consent AND confirmation", () => {
  const base = { firstName: "Ada", lastName: "Lovelace", email: "ada@example.com" };
  assert.equal(leadSubmissionSchema.safeParse({ ...base, consent: false, confirmed: true }).success, false);
  assert.equal(leadSubmissionSchema.safeParse({ ...base, consent: true, confirmed: false }).success, false);
  assert.equal(leadSubmissionSchema.safeParse({ ...base, consent: true, confirmed: true }).success, true);
});

test("lead rejects invalid emails and oversized fields", () => {
  const base = { consent: true, confirmed: true };
  assert.equal(
    leadSubmissionSchema.safeParse({ ...base, firstName: "A", lastName: "B", email: "nope" }).success,
    false
  );
  assert.equal(
    leadSubmissionSchema.safeParse({
      ...base,
      firstName: "x".repeat(61),
      lastName: "B",
      email: "a@b.co",
    }).success,
    false
  );
  assert.equal(
    leadSubmissionSchema.safeParse({
      ...base,
      firstName: "A",
      lastName: "B",
      email: "a@b.co",
      message: "y".repeat(601),
    }).success,
    false
  );
});

test("serviceSlug must be a safe slug", () => {
  const base = { firstName: "A", lastName: "B", email: "a@b.co", consent: true, confirmed: true };
  assert.equal(
    leadSubmissionSchema.safeParse({ ...base, serviceSlug: "weight-management" }).success,
    true
  );
  assert.equal(
    leadSubmissionSchema.safeParse({ ...base, serviceSlug: "../../admin" }).success,
    false
  );
});
