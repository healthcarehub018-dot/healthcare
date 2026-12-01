import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createMemoryRateLimitStore,
  hashBucket,
} from "../../src/lib/chatbot/rateLimit";

test("memory store allows up to the limit then blocks", async () => {
  const store = createMemoryRateLimitStore();
  const now = Date.now();

  for (let index = 0; index < 5; index += 1) {
    const decision = await store.consume("bucket-a", 5, 60, now);
    assert.equal(decision.allowed, true, `request ${index + 1} should pass`);
    assert.equal(decision.remaining, 5 - (index + 1));
  }

  const blocked = await store.consume("bucket-a", 5, 60, now);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
  assert.ok(blocked.retryAfterSec >= 1);
  assert.ok(blocked.retryAfterSec <= 60);
});

test("buckets are independent", async () => {
  const store = createMemoryRateLimitStore();
  const now = Date.now();
  await store.consume("one", 1, 60, now);
  const second = await store.consume("two", 1, 60, now);
  assert.equal(second.allowed, true);
});

test("the window resets after expiry", async () => {
  const store = createMemoryRateLimitStore();
  const start = Date.now();
  await store.consume("bucket-b", 1, 60, start);
  const blocked = await store.consume("bucket-b", 1, 60, start + 1000);
  assert.equal(blocked.allowed, false);

  const afterWindow = await store.consume("bucket-b", 1, 60, start + 61_000);
  assert.equal(afterWindow.allowed, true);
});

test("hashBucket is deterministic, salted and non-reversible", () => {
  const first = hashBucket("203.0.113.7");
  const second = hashBucket("203.0.113.7");
  const other = hashBucket("198.51.100.9");

  assert.equal(first, second);
  assert.notEqual(first, other);
  assert.equal(first.length, 32);
  assert.ok(!first.includes("203.0.113.7"));
  assert.match(first, /^[a-f0-9]{32}$/);
});
