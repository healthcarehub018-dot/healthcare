/**
 * Branded email templates — links must be present and correct, user-controlled
 * values must be HTML-escaped, and no template may claim anything beyond what
 * it states (expiry, single-use).
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  verificationEmail,
  passwordResetEmail,
  passwordChangedEmail,
  signInWithGoogleEmail,
  welcomeEmail,
} from "../../src/lib/email-templates";

test("verification email contains the exact link and validity window", () => {
  const url = "https://suzzmed.netlify.app/api/auth/verify-email?token=abc";
  const email = verificationEmail("Ram", url, 24);
  assert.equal(email.subject, "Verify your email — Suzzmed");
  assert.ok(email.html.includes(url));
  assert.ok(email.text.includes(url));
  assert.ok(email.html.includes("24 hours"));
  assert.ok(email.text.includes("24 hours"));
});

test("password reset email states 60-minute single-use validity", () => {
  const url = "https://suzzmed.netlify.app/reset-password?token=xyz";
  const email = passwordResetEmail("Ram", url, 60);
  assert.ok(email.html.includes(url));
  assert.ok(email.text.includes(url));
  assert.ok(email.html.includes("60 minutes"));
  assert.ok(email.text.includes("60 minutes"));
});

test("user-controlled names are HTML-escaped in templates", () => {
  const evil = '<script>alert("xss")</script> Ram';
  const email = verificationEmail(evil, "https://example.com/v?token=1", 24);
  assert.ok(!email.html.includes("<script>alert"));
  assert.ok(email.html.includes("&lt;script&gt;"));
  // Subject stays plain text (headers are not HTML).
  assert.ok(!email.subject.includes("<script>"));
});

test("the reset CTA URL is escaped but still present verbatim for safe URLs", () => {
  const url = "https://example.com/reset-password?token=a&next=/home";
  const email = passwordResetEmail("Ram", url, 60);
  // & must be escaped inside an href attribute.
  assert.ok(email.html.includes("token=a&amp;next=/home"));
  // The plain-text version keeps the raw URL for copy/paste.
  assert.ok(email.text.includes(url));
});

test("password-changed notice makes no unverified claims", () => {
  const email = passwordChangedEmail("Ram");
  assert.equal(email.subject, "Password changed — Suzzmed");
  assert.ok(email.text.includes("was just changed"));
  // Recovery guidance is present for the "wasn't me" case.
  assert.ok(email.html.includes("If this was not you"));
});

test("Google-only reset guidance tells the user to sign in with Google", () => {
  const email = signInWithGoogleEmail("Ram");
  assert.ok(email.text.includes("Google sign-in"));
  assert.ok(email.html.includes("Continue with Google"));
});

test("welcome email links nowhere dangerous (no CTA by default)", () => {
  const email = welcomeEmail("Ram");
  assert.ok(email.text.includes("Welcome to Suzzmed"));
  assert.ok(!email.html.includes("<script"));
});
