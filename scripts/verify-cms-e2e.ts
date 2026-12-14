/**
 * End-to-end verification of the CMS write path against a running build.
 *
 *   1. authenticated login issues a session
 *   2. unauthenticated save is rejected and changes nothing
 *   3. authenticated save (settings) lands in the database + audit log
 *   4. the ISR public page shows the new value immediately (revalidation)
 *   5. the original value is restored and propagates back
 *   6. publish/unpublish propagates to the public homepage
 *
 * Run against a local production server:
 *   ACTION_DEBUG=1 PORT=3111 npm run start   (in one shell)
 *   npx tsx scripts/verify-cms-e2e.ts        (in another)
 *
 * Or against a deployed build:
 *   E2E_BASE_URL=https://suzzmed.netlify.app npx tsx scripts/verify-cms-e2e.ts
 *
 * Reads admin credentials from .env (values are never printed).
 *
 * Server-action ids are hashed from build-time module identity, so a build
 * produced on another machine (the Netlify buildbot) carries DIFFERENT ids
 * than the local .next output. Ids are therefore always resolved from the
 * deployment under test: createServerReference ids live in the page's client
 * chunks, and actions passed to client components are serialized into the
 * page's RSC payload as {"id":"<40hex>","bound":null}.
 */
import { prisma } from "../src/lib/db";

const BASE = process.env.E2E_BASE_URL || "http://localhost:3111";
const SETTING_KEY = "promo_banner_text";
const MARKER = `E2E-PROPAGATION-${Date.now()}`;

async function fetchText(path: string, cookie?: string): Promise<string> {
  const headers: Record<string, string> = {};
  if (cookie) headers.Cookie = cookie;
  return (await fetch(`${BASE}${path}`, { headers })).text();
}

/** Ordered, de-duplicated 40-hex strings (server-action ids are sha1-shaped). */
function hexIds(src: string): string[] {
  return Array.from(new Set(src.match(/[0-9a-f]{40}/g) ?? []));
}

/**
 * Server references handed to client components, as serialized in a page's
 * RSC payload. Quotes are backslash-escaped inside the inline __next_f
 * script, so both escaped and bare forms are matched.
 */
function payloadRefIds(html: string): string[] {
  const re = /\\?"id\\?":\\?"([0-9a-f]{40})\\?"[^}]{0,40}\\?"bound\\?"/g;
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) if (!out.includes(m[1])) out.push(m[1]);
  return out;
}

/** Every action id a page can dispatch — the union over its client chunks. */
async function pageChunkActionIds(path: string): Promise<string[]> {
  const html = await fetchText(path);
  const srcs = Array.from(
    new Set(Array.from(html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+\.js)"/g), (m) => m[1]))
  );
  const ids: string[] = [];
  for (const src of srcs) {
    for (const id of hexIds(await fetchText(src))) if (!ids.includes(id)) ids.push(id);
  }
  if (!ids.length) throw new Error(`no server-action ids found in client chunks of ${path}`);
  return ids;
}

/** React's encodeReply wire format for a single FormData argument. */
function encodeForm(values: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) fd.set(`1_${k}`, v);
  fd.set("0", JSON.stringify(["$K1"]));
  return fd;
}

async function callAction(
  action: string,
  path: string,
  values: Record<string, string>,
  cookie?: string
): Promise<{ status: number; body: string; setCookie: string[] }> {
  const headers: Record<string, string> = {
    "Next-Action": action,
    Origin: BASE,
    Accept: "text/x-component",
  };
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers,
    body: encodeForm(values),
  });
  return {
    status: res.status,
    body: await res.text(),
    setCookie: res.headers.getSetCookie?.() ?? [],
  };
}

async function readSetting(): Promise<string | null> {
  const row = await prisma.siteSetting.findUnique({ where: { key: SETTING_KEY } });
  return row?.value ?? null;
}

async function auditCount(): Promise<number> {
  return prisma.auditLog.count();
}

async function publicShows(text: string, path = "/weight-loss"): Promise<boolean> {
  const html = await (await fetch(`${BASE}${path}`)).text();
  return html.includes(text);
}

const results: Array<[string, boolean, string]> = [];
function check(name: string, ok: boolean, detail = "") {
  results.push([name, ok, detail]);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

async function main() {
  const email = (process.env.ADMIN_EMAIL || "").replace(/^"|"$/g, "");
  const password = (process.env.ADMIN_PASSWORD || "").replace(/^"|"$/g, "");
  if (!email || !password) throw new Error("ADMIN_EMAIL / ADMIN_PASSWORD missing from .env");

  const original = await readSetting();
  if (original === null) throw new Error(`${SETTING_KEY} missing from settings`);
  console.log(`baseline: ${SETTING_KEY} = ${original.slice(0, 60)}…\n`);

  // ---- 1. login: resolve loginAdmin from the deployment under test --------
  // Candidates come from the login page's client chunks; only the real login
  // action issues a session for the admin credentials, so the probe doubles
  // as the login check.
  const candidates = await pageChunkActionIds("/admin/login");
  let loginId: string | null = null;
  let session = "";
  for (const id of candidates) {
    const res = await callAction(id, "/admin/login", { email, password });
    const sc = res.setCookie.find((c) => c.startsWith("suzzmed_admin_session="));
    const value = sc ? sc.split(";")[0].slice("suzzmed_admin_session=".length) : "";
    if (res.status === 200 && value) {
      loginId = id;
      session = value;
      break;
    }
  }
  check(
    "admin login issues a session",
    Boolean(loginId),
    loginId ? "" : `none of ${candidates.length} candidate ids issued a session`
  );
  if (!loginId || !session)
    throw new Error("login failed: no candidate action issued a session cookie");
  const cookie = `suzzmed_admin_session=${session}`;

  // ---- 2. resolve the remaining actions from the deployment ---------------
  const saveIds = payloadRefIds(await fetchText("/admin/settings", cookie));
  if (saveIds.length !== 1)
    throw new Error(
      `expected 1 server-action reference on /admin/settings, found ${saveIds.length}: ${saveIds.join(", ")}`
    );
  const settingsId = saveIds[0];

  const sectionIds = payloadRefIds(await fetchText("/admin/homepage", cookie));
  if (sectionIds.length !== 1)
    throw new Error(
      `expected 1 server-action reference on /admin/homepage, found ${sectionIds.length}: ${sectionIds.join(", ")}`
    );
  const sectionAction = sectionIds[0];

  // ---- 3. unauthenticated mutation must be rejected -----------------------
  // No cookie is attached, so this stays an anonymous request even though the
  // session above already exists.
  const auditBeforeAnon = await auditCount();
  const anon = await callAction(settingsId, "/admin/settings", {
    [SETTING_KEY]: MARKER,
  });
  const anonBody = anon.body.slice(0, 200);
  const anonRejected =
    anon.status !== 200 || anonBody.includes("E{") || /error|unauthori|not.*admin/i.test(anonBody);
  check("unauthenticated save is rejected", anonRejected, `http ${anon.status}`);
  check(
    "unauthenticated save writes nothing",
    (await readSetting()) === original && (await auditCount()) === auditBeforeAnon
  );

  // login itself writes audit rows, so the save's delta is measured from here
  const auditBeforeSave = await auditCount();

  // ---- 4. authenticated save --------------------------------------------
  const save = await callAction(
    settingsId,
    "/admin/settings",
    { [SETTING_KEY]: MARKER },
    cookie
  );
  const saveOk =
    save.status === 200 && !save.body.includes("E{") && !/digest/.test(save.body);
  check("authenticated save returns success", saveOk, `http ${save.status}`);
  check("save persisted to the database", (await readSetting()) === MARKER);
  check("save wrote an audit row", (await auditCount()) === auditBeforeSave + 1);
  check("public /weight-loss shows the new value", await publicShows(MARKER));

  // ---- 5. restore --------------------------------------------------------
  const restore = await callAction(
    settingsId,
    "/admin/settings",
    { [SETTING_KEY]: original },
    cookie
  );
  const restoreOk = restore.status === 200 && !restore.body.includes("E{");
  check("restore returns success", restoreOk, `http ${restore.status}`);
  check("original value restored in the database", (await readSetting()) === original);
  check("public page shows the original value again", await publicShows(original));
  check("public page no longer shows the marker", !(await publicShows(MARKER)));

  // ---- 6. publish / unpublish propagation -------------------------------
  const sectionKey = "weight_feature";
  const sectionEyebrow = "DOCTOR-GUIDED WEIGHT CARE";

  const hide = await callAction(
    sectionAction,
    "/admin/homepage",
    { pageKey: "home", sectionKey },
    cookie
  );
  check(
    "unpublish save returns success",
    hide.status === 200 && !hide.body.includes("E{"),
    `http ${hide.status}`
  );
  check(
    "unpublished section disappears from the public homepage",
    !(await publicShows(sectionEyebrow, "/"))
  );

  const show = await callAction(
    sectionAction,
    "/admin/homepage",
    { pageKey: "home", sectionKey, visible: "true" },
    cookie
  );
  check(
    "publish save returns success",
    show.status === 200 && !show.body.includes("E{"),
    `http ${show.status}`
  );
  check(
    "published section reappears on the public homepage",
    await publicShows(sectionEyebrow, "/")
  );

  const failed = results.filter(([, ok]) => !ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) process.exitCode = 1;
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
