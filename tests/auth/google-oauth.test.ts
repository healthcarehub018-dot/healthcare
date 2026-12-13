/**
 * Google OAuth unit tests — the full ID-token verification matrix runs
 * against a locally generated RSA key injected as JWKS (no network).
 *
 * Covers: valid token, tampered signature, wrong audience, wrong issuer,
 * expiry, nonce mismatch, unverified email, and non-RS256 algorithms.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign as cryptoSign } from "node:crypto";
import {
  verifyGoogleIdToken,
  buildGoogleAuthUrl,
  safeEqual,
  isValidRedirectTarget,
  GOOGLE_ISSUER,
} from "../../src/lib/shop/google-auth";

const { publicKey, privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const publicJwk = publicKey.export({ format: "jwk" }) as Record<string, string>;
const JWKS = {
  keys: [{ ...publicJwk, kid: "test-key", alg: "RS256", use: "sig" }],
};

const CLIENT_ID = "client-abc123.apps.googleusercontent.com";
const NONCE = "nonce-value-123";

function b64url(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

interface PayloadOverrides {
  iss?: string;
  aud?: string | string[];
  exp?: number;
  nonce?: string;
  email?: string;
  email_verified?: boolean;
  sub?: string;
}

function makeToken(
  overrides: PayloadOverrides = {},
  headerOverride: Record<string, unknown> = {}
): string {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "RS256", typ: "JWT", kid: "test-key", ...headerOverride };
  const payload = {
    iss: GOOGLE_ISSUER,
    aud: CLIENT_ID,
    exp: now + 3600,
    iat: now,
    nonce: NONCE,
    sub: "google-sub-1",
    email: "person@gmail.com",
    email_verified: true,
    name: "Test Person",
    ...overrides,
  };
  const signingInput = `${b64url(header)}.${b64url(payload)}`;
  const signature = cryptoSign(
    "RSA-SHA256",
    Buffer.from(signingInput),
    privateKey
  ).toString("base64url");
  return `${signingInput}.${signature}`;
}

test("valid Google ID token verifies and returns the profile", async () => {
  const profile = await verifyGoogleIdToken(makeToken(), {
    clientId: CLIENT_ID,
    nonce: NONCE,
    jwks: JWKS,
  });
  assert.equal(profile.sub, "google-sub-1");
  assert.equal(profile.email, "person@gmail.com");
  assert.equal(profile.name, "Test Person");
});

test("tampered payload (signature mismatch) is rejected", async () => {
  const token = makeToken();
  const [header, , signature] = token.split(".");
  const forged = `${header}.${b64url({
    iss: GOOGLE_ISSUER,
    aud: CLIENT_ID,
    exp: Math.floor(Date.now() / 1000) + 3600,
    nonce: NONCE,
    sub: "attacker",
    email: "attacker@gmail.com",
    email_verified: true,
  })}.${signature}`;
  await assert.rejects(
    verifyGoogleIdToken(forged, { clientId: CLIENT_ID, nonce: NONCE, jwks: JWKS }),
    (error: { code?: string }) => error.code === "bad_signature"
  );
});

test("wrong audience is rejected", async () => {
  await assert.rejects(
    verifyGoogleIdToken(makeToken({ aud: "someone-else" }), {
      clientId: CLIENT_ID,
      nonce: NONCE,
      jwks: JWKS,
    }),
    (error: { code?: string }) => error.code === "bad_audience"
  );
});

test("wrong issuer is rejected", async () => {
  await assert.rejects(
    verifyGoogleIdToken(makeToken({ iss: "https://evil.example.com" }), {
      clientId: CLIENT_ID,
      nonce: NONCE,
      jwks: JWKS,
    }),
    (error: { code?: string }) => error.code === "bad_issuer"
  );
});

test("expired token is rejected", async () => {
  const now = Math.floor(Date.now() / 1000);
  await assert.rejects(
    verifyGoogleIdToken(makeToken({ exp: now - 3600 }), {
      clientId: CLIENT_ID,
      nonce: NONCE,
      jwks: JWKS,
    }),
    (error: { code?: string }) => error.code === "expired_token"
  );
});

test("nonce mismatch (replay) is rejected", async () => {
  await assert.rejects(
    verifyGoogleIdToken(makeToken({ nonce: "some-other-nonce" }), {
      clientId: CLIENT_ID,
      nonce: NONCE,
      jwks: JWKS,
    }),
    (error: { code?: string }) => error.code === "bad_nonce"
  );
});

test("unverified email is rejected — never used for sign-in/linking", async () => {
  await assert.rejects(
    verifyGoogleIdToken(makeToken({ email_verified: false }), {
      clientId: CLIENT_ID,
      nonce: NONCE,
      jwks: JWKS,
    }),
    (error: { code?: string }) => error.code === "unverified_email"
  );
  await assert.rejects(
    verifyGoogleIdToken(makeToken({ email_verified: undefined }), {
      clientId: CLIENT_ID,
      nonce: NONCE,
      jwks: JWKS,
    }),
    (error: { code?: string }) => error.code === "unverified_email"
  );
});

test("non-RS256 algorithms are rejected", async () => {
  await assert.rejects(
    verifyGoogleIdToken(makeToken({}, { alg: "HS256" }), {
      clientId: CLIENT_ID,
      nonce: NONCE,
      jwks: JWKS,
    }),
    (error: { code?: string }) => error.code === "bad_algorithm"
  );
});

test("buildGoogleAuthUrl carries state, nonce, openid scope and redirect", () => {
  const url = buildGoogleAuthUrl({
    clientId: CLIENT_ID,
    redirectUri: "https://suzzmed.netlify.app/api/auth/google/callback",
    state: "state-1",
    nonce: "nonce-1",
  });
  const parsed = new URL(url);
  assert.equal(parsed.origin, "https://accounts.google.com");
  assert.equal(parsed.searchParams.get("client_id"), CLIENT_ID);
  assert.equal(parsed.searchParams.get("state"), "state-1");
  assert.equal(parsed.searchParams.get("nonce"), "nonce-1");
  assert.equal(parsed.searchParams.get("response_type"), "code");
  assert.match(parsed.searchParams.get("scope") ?? "", /openid/);
  assert.equal(
    parsed.searchParams.get("redirect_uri"),
    "https://suzzmed.netlify.app/api/auth/google/callback"
  );
});

test("safeEqual compares timing-safe and rejects different lengths", () => {
  assert.equal(safeEqual("abc123", "abc123"), true);
  assert.equal(safeEqual("abc123", "abc124"), false);
  assert.equal(safeEqual("abc123", "abc1234"), false);
  assert.equal(safeEqual("", ""), true);
});

test("isValidRedirectTarget allows only same-site absolute paths", () => {
  assert.equal(isValidRedirectTarget("/my-account"), true);
  assert.equal(isValidRedirectTarget("/checkout?next=1"), true);
  assert.equal(isValidRedirectTarget("//evil.com"), false);
  assert.equal(isValidRedirectTarget("/\\evil.com"), false);
  assert.equal(isValidRedirectTarget("https://evil.com"), false);
  assert.equal(isValidRedirectTarget(null), false);
  assert.equal(isValidRedirectTarget(undefined), false);
  assert.equal(isValidRedirectTarget(""), false);
});
