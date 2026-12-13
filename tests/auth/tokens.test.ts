/**
 * Auth-token unit tests — hashing and single-use/expiry decisions for the
 * email-verification and password-reset tokens.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  hashToken,
  generateRawToken,
  isTokenUsable,
} from "../../src/lib/shop/auth-tokens";

test("hashToken is deterministic SHA-256 hex", () => {
  const a = hashToken("some-raw-token");
  const b = hashToken("some-raw-token");
  assert.equal(a, b);
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.notEqual(a, hashToken("different-token"));
});

test("generateRawToken returns unique base64url values (32 bytes)", () => {
  const one = generateRawToken();
  const two = generateRawToken();
  assert.notEqual(one, two);
  assert.match(one, /^[A-Za-z0-9_-]{43}$/); // 32 bytes → 43 base64url chars
  assert.ok(!one.includes("+") && !one.includes("/") && !one.includes("="));
});

test("isTokenUsable: fresh token is usable", () => {
  const now = new Date("2026-12-13T10:00:00Z");
  assert.equal(
    isTokenUsable({ expiresAt: new Date("2026-12-13T11:00:00Z"), consumedAt: null }, now),
    true
  );
});

test("isTokenUsable: consumed token is never usable (single-use)", () => {
  const now = new Date("2026-12-13T10:00:00Z");
  assert.equal(
    isTokenUsable(
      { expiresAt: new Date("2026-12-13T11:00:00Z"), consumedAt: now },
      now
    ),
    false
  );
});

test("isTokenUsable: expired token is not usable", () => {
  const now = new Date("2026-12-13T10:00:00Z");
  assert.equal(
    isTokenUsable(
      { expiresAt: new Date("2026-12-13T09:59:59Z"), consumedAt: null },
      now
    ),
    false
  );
  // Exactly at expiry → not usable (strictly-greater check).
  assert.equal(
    isTokenUsable({ expiresAt: now, consumedAt: null }, now),
    false
  );
});
