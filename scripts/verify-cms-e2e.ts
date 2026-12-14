/**
 * End-to-end verification of the CMS write path against a running build.
 *
 *   1. unauthenticated save is rejected and changes nothing
 *   2. authenticated save (settings) lands in the database + audit log
 *   3. the ISR public page shows the new value immediately (revalidation)
 *   4. the original value is restored and propagates back
 *
 * Run against a local production server:
 *   ACTION_DEBUG=1 PORT=3111 npm run start   (in one shell)
 *   npx tsx scripts/verify-cms-e2e.ts        (in another)
 *
 * Reads admin credentials from .env (values are never printed).
 */
import { prisma } from "../src/lib/db";

const BASE = process.env.E2E_BASE_URL || "http://localhost:3111";
const SETTING_KEY = "promo_banner_text";
const MARKER = `E2E-PROPAGATION-${Date.now()}`;

// Server-action ids are build artefacts; resolved from the build output so
// this script keeps working when the actions are re-compiled. The id -> fn
// map lives in shared chunks, so the whole server bundle is scanned once.
let serverBundleIndex: Map<string, string> | null = null;
async function actionId(_pageFile: string, fnName: string): Promise<string> {
  if (!serverBundleIndex) {
    const { readFileSync, readdirSync } = await import("node:fs");
    const { join } = await import("node:path");
    const index = new Map<string, string>();
    const root = ".next/server";
    for (const file of readdirSync(root, { recursive: true }) as string[]) {
      if (!file.endsWith(".js")) continue;
      const src = readFileSync(join(root, file), "utf8");
      const re = /"?([0-9a-f]{40})"?:\(\)=>[\s\S]{0,160}?=>\w\.(\w+)/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(src))) if (!index.has(m[2])) index.set(m[2], m[1]);
    }
    serverBundleIndex = index;
  }
  const id = serverBundleIndex.get(fnName);
  if (!id) throw new Error(`action ${fnName} not found in .next/server`);
  return id;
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
  const loginId = await actionId(".next/server/app/admin/login/page.js", "loginAdmin");
  const settingsId = await actionId(
    ".next/server/app/admin/(dashboard)/settings/page.js",
    "saveSettings"
  );

  const original = await readSetting();
  const auditBefore = await auditCount();
  if (original === null) throw new Error(`${SETTING_KEY} missing from settings`);
  console.log(`baseline: ${SETTING_KEY} = ${original.slice(0, 60)}…, audit rows = ${auditBefore}\n`);

  // ---- 1. unauthenticated mutation must be rejected -----------------------
  const anon = await callAction(settingsId, "/admin/settings", {
    [SETTING_KEY]: MARKER,
  });
  const anonBody = anon.body.slice(0, 200);
  const anonRejected =
    anon.status !== 200 || anonBody.includes("E{") || /error|unauthori|not.*admin/i.test(anonBody);
  check("unauthenticated save is rejected", anonRejected, `http ${anon.status}`);
  check(
    "unauthenticated save writes nothing",
    (await readSetting()) === original && (await auditCount()) === auditBefore
  );

  // ---- 2. authenticated login -------------------------------------------
  const email = (process.env.ADMIN_EMAIL || "").replace(/^"|"$/g, "");
  const password = (process.env.ADMIN_PASSWORD || "").replace(/^"|"$/g, "");
  if (!email || !password) throw new Error("ADMIN_EMAIL / ADMIN_PASSWORD missing from .env");
  const login = await callAction(loginId, "/admin/login", { email, password });
  const cookieHeader = login.setCookie.find((c) => c.startsWith("suzzmed_admin_session="));
  check("admin login issues a session", login.status === 200 && Boolean(cookieHeader));
  if (!cookieHeader) throw new Error(`login failed: ${login.body.slice(0, 200)}`);
  const cookie = cookieHeader.split(";")[0];
  // login itself writes audit rows, so the save's delta is measured from here
  const auditBeforeSave = await auditCount();

  // ---- 3. authenticated save --------------------------------------------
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

  // ---- 4. restore --------------------------------------------------------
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

  // ---- 5. publish / unpublish propagation -------------------------------
  const sectionAction = await actionId("", "updateContentSection");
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
