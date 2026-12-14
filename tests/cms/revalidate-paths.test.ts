/**
 * Revalidation plan tests — the purge list in `src/lib/revalidate.ts` is
 * what makes an admin save visible on the public site immediately, so every
 * CMS-rendered route must be covered and nothing private may be listed.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { PUBLIC_PATHS, revalidatePublicContent } from "../../src/lib/revalidate";

test("every public ISR route the CMS renders is purged", () => {
  const paths = PUBLIC_PATHS.map((entry) => entry.path);

  // Pages that read CMS content/settings/navigation directly.
  for (const path of [
    "/",
    "/weight-loss",
    "/contact",
    "/programs",
    "/faq",
    "/reviews",
    "/about",
    "/how-it-works",
    "/privacy",
    "/terms",
    "/medical-disclaimer",
    "/shop",
  ]) {
    assert.ok(paths.includes(path), `${path} must be in the revalidation plan`);
  }

  // Dynamic routes are purged by pattern, not per-slug.
  const services = PUBLIC_PATHS.find((entry) => entry.path === "/services/[slug]");
  assert.ok(services, "service pages must be purged by pattern");
  assert.equal(services.type, "page");
});

test("the plan never lists private routes", () => {
  for (const { path } of PUBLIC_PATHS) {
    assert.ok(path.startsWith("/"), `paths are route-shaped: ${path}`);
    assert.ok(!path.startsWith("/admin"), `admin must not be in the public plan: ${path}`);
    assert.ok(!path.startsWith("/doctor"), `doctor panel must not be listed: ${path}`);
    assert.ok(!path.startsWith("/account"), `account pages must not be listed: ${path}`);
  }
});

test("a purge sweep never throws (a cache failure must not fail a save)", () => {
  assert.doesNotThrow(() => revalidatePublicContent());
});
