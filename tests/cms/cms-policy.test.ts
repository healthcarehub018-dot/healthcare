/**
 * CMS policy + form-parsing tests.
 *
 * These cover the pure rules that guard content mutations in
 * `src/actions/cms.ts` (role policy, settings allowlist, form parsing) so a
 * regression fails here without needing a database or a Next.js runtime.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  ADMIN_ACCOUNT_ROLES,
  SETTINGS_KEY_ALLOWLIST,
  canManageAdminAccounts,
  canManageContent,
  filterSettingsKeys,
  isExternalHref,
  isSupportRole,
  normalizeAdminAccountRole,
  parseContentSectionForm,
  parseNavigationItemForm,
  parseOptionalInt,
  sectionVisible,
} from "../../src/lib/cms-policy";

// ---------------------------------------------------------------------------
// Role policy
// ---------------------------------------------------------------------------

test("role policy: SUPPORT and DOCTOR cannot manage content", () => {
  assert.equal(isSupportRole("SUPPORT"), true);
  assert.equal(isSupportRole("EDITOR"), false);
  assert.equal(canManageContent("SUPPORT"), false);
  assert.equal(canManageContent("DOCTOR"), false);
  assert.equal(canManageContent("EDITOR"), true);
  assert.equal(canManageContent("ADMIN"), true);
  assert.equal(canManageContent("SUPER_ADMIN"), true);
  // Legacy/unknown roles keep access so existing staff are never locked out.
  assert.equal(canManageContent("LEGACY"), true);
});

test("staff accounts: only SUPER_ADMIN may create them", () => {
  assert.equal(canManageAdminAccounts("SUPER_ADMIN"), true);
  assert.equal(canManageAdminAccounts("ADMIN"), false);
  assert.equal(canManageAdminAccounts("EDITOR"), false);
  assert.equal(canManageAdminAccounts("SUPPORT"), false);
});

test("requested staff roles are allowlisted, unknown falls back to EDITOR", () => {
  assert.equal(normalizeAdminAccountRole("SUPER_ADMIN"), "SUPER_ADMIN");
  assert.equal(normalizeAdminAccountRole("SUPPORT"), "SUPPORT");
  assert.equal(normalizeAdminAccountRole("DOCTOR"), "EDITOR");
  assert.equal(normalizeAdminAccountRole("root"), "EDITOR");
  assert.equal(normalizeAdminAccountRole(undefined), "EDITOR");
  // The allowlist itself never contains DOCTOR (created from Admin → Doctors).
  assert.equal((ADMIN_ACCOUNT_ROLES as readonly string[]).includes("DOCTOR"), false);
});

// ---------------------------------------------------------------------------
// Settings allowlist
// ---------------------------------------------------------------------------

test("settings allowlist drops reserved/foreign keys and de-duplicates", () => {
  const posted = [
    "site_name",
    "contact_email",
    "header_cta_label",
    "chatbot_welcome", // reserved namespace with its own action
    "rl_admin_login123", // rate-limit state, never a setting
    "site_name", // duplicate
    "store_enabled", // written by the store settings flow
    "", // empty key
  ];
  assert.deepEqual(filterSettingsKeys(posted), [
    "site_name",
    "contact_email",
    "header_cta_label",
  ]);
});

test("settings allowlist covers both admin screens", () => {
  for (const key of [
    "promo_banner_active",
    "promo_banner_text",
    "promo_banner_link",
    "header_cta_label",
    "header_cta_link",
    "seo_default_title",
    "seo_meta_desc",
  ]) {
    assert.equal(SETTINGS_KEY_ALLOWLIST.includes(key), true, `${key} must be writable`);
  }
});

// ---------------------------------------------------------------------------
// Content section forms
// ---------------------------------------------------------------------------

function form(data: Record<string, string | string[] | undefined>): FormData {
  const fd = new FormData();
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) value.forEach((v) => fd.append(key, v));
    else fd.append(key, value);
  }
  return fd;
}

test("content section form: no section identity means no write", () => {
  assert.equal(parseContentSectionForm(form({ title: "x" })), null);
  assert.equal(parseContentSectionForm(form({ pageKey: "home" })), null);
  assert.equal(parseContentSectionForm(form({ sectionKey: "hero" })), null);
});

test("content section form: only posted fields are written", () => {
  // The landing-page hero form has no backgroundVariant select — it must
  // not be treated as "clear this column".
  const parsed = parseContentSectionForm(
    form({
      pageKey: "weight-loss",
      sectionKey: "hero",
      title: "New headline",
      visible: "true",
    })
  );
  assert.ok(parsed);
  assert.equal(parsed.pageKey, "weight-loss");
  assert.equal(parsed.sectionKey, "hero");
  assert.deepEqual(parsed.data, { title: "New headline", visible: true });
});

test("content section form: an unchecked visible checkbox means hidden", () => {
  const parsed = parseContentSectionForm(
    form({ pageKey: "home", sectionKey: "hero_dark", title: "x" })
  );
  assert.ok(parsed);
  assert.equal(parsed.data.visible, false);

  const checked = parseContentSectionForm(
    form({ pageKey: "home", sectionKey: "hero_dark", visible: "true" })
  );
  assert.ok(checked);
  assert.equal(checked.data.visible, true);
});

// ---------------------------------------------------------------------------
// Numeric fields
// ---------------------------------------------------------------------------

test("optional int: empty means null, junk means null, values are clamped", () => {
  assert.equal(parseOptionalInt("", 100), null);
  assert.equal(parseOptionalInt("   ", 100), null);
  assert.equal(parseOptionalInt(null, 100), null);
  assert.equal(parseOptionalInt("abc", 100), null);
  assert.equal(parseOptionalInt("-5", 100), null);
  assert.equal(parseOptionalInt("Infinity", 100), null);
  assert.equal(parseOptionalInt("49.6", 100), 50);
  assert.equal(parseOptionalInt("1000", 100), 100); // clamped, never absurd
  assert.equal(parseOptionalInt("250", 100_000), 250);
});

// ---------------------------------------------------------------------------
// Navigation forms
// ---------------------------------------------------------------------------

test("navigation form: label and target are required", () => {
  assert.equal(parseNavigationItemForm(form({ href: "/about" })), null);
  assert.equal(parseNavigationItemForm(form({ label: "About" })), null);
  assert.equal(parseNavigationItemForm(form({})), null);
});

test("navigation form: parses location, order and visibility", () => {
  const parsed = parseNavigationItemForm(
    form({
      label: "  Contact  ",
      href: " /contact ",
      location: "FOOTER",
      sortOrder: "3.9",
    })
  );
  assert.ok(parsed);
  assert.equal(parsed.label, "Contact");
  assert.equal(parsed.href, "/contact");
  assert.equal(parsed.location, "FOOTER");
  assert.equal(parsed.sortOrder, 3);
  assert.equal(parsed.visible, false); // checkbox absent → hidden

  const header = parseNavigationItemForm(
    form({ label: "Home", href: "/", location: "HEADER", sortOrder: "x", visible: "true" })
  );
  assert.ok(header);
  assert.equal(header.location, "HEADER");
  assert.equal(header.sortOrder, 0);
  assert.equal(header.visible, true);
});

test("external href detection for the nav renderer", () => {
  assert.equal(isExternalHref("https://example.com"), true);
  assert.equal(isExternalHref("http://example.com"), true);
  assert.equal(isExternalHref("/contact"), false);
  assert.equal(isExternalHref("mailto:care@suzzmed.local"), false);
});

// ---------------------------------------------------------------------------
// Section visibility
// ---------------------------------------------------------------------------

test("section visibility: never-saved renders, saved honours the flag", () => {
  assert.equal(sectionVisible(undefined), true);
  assert.equal(sectionVisible(null), true);
  assert.equal(sectionVisible({ visible: true }), true);
  assert.equal(sectionVisible({ visible: false }), false);
});
