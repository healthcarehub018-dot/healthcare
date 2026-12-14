/**
 * Pure CMS policy + form-parsing helpers.
 *
 * Deliberately free of `next/*`, Prisma and any I/O so the rules that guard
 * content mutations can be unit-tested with plain `tsx --test`
 * (see `tests/cms/*.test.ts`) without a database or a Next.js runtime.
 *
 * Everything here is a single source of truth: `src/lib/auth.ts` re-exports
 * the role policy and `src/actions/cms.ts` parses forms through these
 * helpers, so a test failure always points at real production behaviour.
 */

// ---------------------------------------------------------------------------
// Role policy (mirrors the roles documented on Admin → Users)
//   SUPER_ADMIN : everything, including the Doctor Panel
//   ADMIN       : admin panel only (no Doctor Panel)
//   EDITOR      : content, CMS and shop management
//   SUPPORT     : leads, appointments and contact messages only
//   DOCTOR      : Doctor Panel only; never the admin panel
//
// "SUPPORT" and "DOCTOR" are the restricted roles; any other/legacy role
// keeps full admin access so existing staff are never locked out.
// ---------------------------------------------------------------------------

export function isSupportRole(role: string): boolean {
  return role === "SUPPORT";
}

/** True when the role may perform content/shop/settings mutations. */
export function canManageContent(role: string): boolean {
  return !isSupportRole(role) && role !== "DOCTOR";
}

/** True when the role may create/manage administrative staff accounts. */
export function canManageAdminAccounts(role: string): boolean {
  return role === "SUPER_ADMIN";
}

/**
 * Roles an administrative staff account may be granted. Arbitrary values
 * from the browser are never trusted — anything unknown falls back to
 * EDITOR (least privilege) and DOCTOR is created from Admin → Doctors only.
 */
export const ADMIN_ACCOUNT_ROLES = ["SUPER_ADMIN", "ADMIN", "EDITOR", "SUPPORT"] as const;

export type AdminAccountRole = (typeof ADMIN_ACCOUNT_ROLES)[number];

export function normalizeAdminAccountRole(requested: unknown): AdminAccountRole {
  const value = String(requested ?? "");
  return (ADMIN_ACCOUNT_ROLES as readonly string[]).includes(value)
    ? (value as AdminAccountRole)
    : "EDITOR";
}

// ---------------------------------------------------------------------------
// Settings allowlist
//
// `saveSettings` used to upsert every key present in the posted FormData,
// which let a content-role admin (or a forged post) overwrite reserved
// namespaces that have their own validated actions (`chatbot_*`,
// `booking_*`, `store_*`, `rl_*` …). Only the keys the Settings and SEO
// screens actually edit are writable through it.
// ---------------------------------------------------------------------------

export const SETTINGS_KEY_ALLOWLIST: readonly string[] = [
  // Clinic & Platform Settings screen
  "site_name",
  "tagline",
  "contact_email",
  "contact_phone",
  "contact_address",
  "contact_hours",
  "promo_banner_active",
  "promo_banner_text",
  "promo_banner_link",
  "header_cta_label",
  "header_cta_link",
  // SEO screen
  "seo_default_title",
  "seo_meta_desc",
  "seo_canonical_url",
  "seo_og_image",
];

/** Keeps only settings keys that are on the allowlist, de-duplicated, order preserved. */
export function filterSettingsKeys(keys: Iterable<string>): string[] {
  const allowed = new Set(SETTINGS_KEY_ALLOWLIST);
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const key of Array.from(keys)) {
    if (allowed.has(key) && !seen.has(key)) {
      seen.add(key);
      kept.push(key);
    }
  }
  return kept;
}

// ---------------------------------------------------------------------------
// Content section form parsing
// ---------------------------------------------------------------------------

/**
 * Whether a CMS section should render on a public page.
 *
 * `getContentSections` returns hidden rows too, so a page can distinguish
 * "never saved" (render the built-in fallback copy) from "saved but
 * unpublished" (render nothing) — the distinction that makes the editor's
 * *Section is visible* toggle hide a section instead of resurrecting it.
 */
export function sectionVisible(
  section: { visible: boolean } | undefined | null
): boolean {
  return section ? section.visible : true;
}

/** Text fields a content-section form may carry. */
const CONTENT_SECTION_TEXT_FIELDS = [
  "eyebrow",
  "title",
  "body",
  "ctaLabel",
  "ctaHref",
  "backgroundVariant",
] as const;

export type ContentSectionTextField = (typeof CONTENT_SECTION_TEXT_FIELDS)[number];

export interface ContentSectionInput {
  pageKey: string;
  sectionKey: string;
  /**
   * Only the fields actually present in the posted form. Absent fields are
   * omitted on purpose so a partial editor (e.g. the landing-page hero form,
   * which has no background-variant select) can never wipe columns it does
   * not render.
   */
  data: Partial<Record<ContentSectionTextField, string>> & { visible?: boolean };
}

/**
 * Parses a `ContentSection` admin form.
 *
 * Returns `null` when the form does not identify a section, in which case
 * the caller must not write anything.
 *
 * NOTE: every content-section form MUST render the `visible` checkbox — an
 * absent checkbox means the section is hidden (unchecked checkboxes are not
 * posted by browsers).
 */
export function parseContentSectionForm(
  formData: Pick<FormData, "get" | "has">
): ContentSectionInput | null {
  const pageKey = String(formData.get("pageKey") ?? "").trim();
  const sectionKey = String(formData.get("sectionKey") ?? "").trim();
  if (!pageKey || !sectionKey) return null;

  const data: ContentSectionInput["data"] = {};
  for (const field of CONTENT_SECTION_TEXT_FIELDS) {
    if (formData.has(field)) {
      data[field] = String(formData.get(field) ?? "");
    }
  }
  data.visible = formData.get("visible") === "true";

  return { pageKey, sectionKey, data };
}

// ---------------------------------------------------------------------------
// Numeric form fields (fees, durations, ordering)
// ---------------------------------------------------------------------------

/**
 * Parses an optional non-negative integer from a form value.
 * Empty input means "not configured" → `null`; junk or negatives → `null`;
 * values above `max` are clamped so a crafted post cannot store absurd rows.
 */
export function parseOptionalInt(raw: unknown, max: number): number | null {
  const value = String(raw ?? "").trim();
  if (value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.min(max, Math.round(n));
}

// ---------------------------------------------------------------------------
// Navigation form parsing
// ---------------------------------------------------------------------------

export interface NavigationItemInput {
  label: string;
  href: string;
  location: "HEADER" | "FOOTER";
  sortOrder: number;
  visible: boolean;
}

/**
 * Parses the navigation create/edit form. Returns `null` when the required
 * fields are missing so the caller writes nothing instead of a broken row.
 */
export function parseNavigationItemForm(
  formData: Pick<FormData, "get">
): NavigationItemInput | null {
  const label = String(formData.get("label") ?? "").trim();
  const href = String(formData.get("href") ?? "").trim();
  if (!label || !href) return null;

  const location = String(formData.get("location") ?? "HEADER");
  const sortOrderRaw = Number(formData.get("sortOrder"));
  // Unchecked checkboxes are not posted, so absence means "hidden". Both the
  // create and the edit form therefore always render the `visible` checkbox.
  const visible = formData.get("visible") === "true";

  return {
    label,
    href,
    location: location === "FOOTER" ? "FOOTER" : "HEADER",
    sortOrder: Number.isFinite(sortOrderRaw) ? Math.trunc(sortOrderRaw) : 0,
    visible,
  };
}

/** External links are flagged so the renderer can add `target="_blank"`. */
export function isExternalHref(href: string): boolean {
  return /^https?:\/\//i.test(href);
}
