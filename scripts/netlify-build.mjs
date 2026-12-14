#!/usr/bin/env node
/**
 * Netlify build wrapper — keeps `.env` out of the function bundle.
 *
 * The Netlify Next runtime unconditionally copies `.env`, `.env.production`,
 * `.env.local` and `.env.production.local` from the project root into the
 * server-handler directory, and the function zip includes everything there.
 * A CLI deploy from a developer machine would therefore ship local secrets
 * (database URL, session secret, OAuth keys) into the production function and
 * inject local-only values (e.g. an SMTP host pointing at 127.0.0.1) at
 * runtime.
 *
 * Strategy:
 *   1. Recover `.env` if a previous run crashed before restoring it.
 *   2. Parse `.env` (dotenv-compatible: KEY=VALUE, quotes, comments) and
 *      export the values into the build process — `next build` needs them for
 *      prerendered pages.
 *   3. Rename `.env` to `.env.deploy-hide` BEFORE the framework plugin's
 *      onBuild glob runs, so nothing is copied into the function.
 *   4. On success the file stays hidden; `netlify/plugins/restore-env`
 *      restores it in onPostBuild (and onError if the build fails).
 */
import { existsSync, readFileSync, renameSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const root = process.cwd();
const envPath = join(root, ".env");
const hiddenPath = join(root, ".env.deploy-hide");

// 1. Crash recovery: restore a leftover hidden env file.
if (existsSync(hiddenPath) && !existsSync(envPath)) {
  renameSync(hiddenPath, envPath);
}

/** Minimal dotenv-compatible parser (no variable expansion, like dotenv). */
function parseEnvFile(text) {
  const out = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const withoutExport = line.startsWith("export ")
      ? line.slice(7).trim()
      : line;
    const eq = withoutExport.indexOf("=");
    if (eq <= 0) continue;
    const key = withoutExport.slice(0, eq).trim();
    let value = withoutExport.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

const fileEnv = existsSync(envPath) ? parseEnvFile(readFileSync(envPath, "utf8")) : {};

// 2 + 3. Hide the file, pass its values via the process environment.
if (existsSync(envPath)) renameSync(envPath, hiddenPath);

const result = spawnSync("npm", ["run", "build"], {
  stdio: "inherit",
  env: { ...fileEnv, ...process.env }, // real env wins (dotenv parity)
  shell: process.platform === "win32",
});

if (result.status !== 0) {
  // Build failed before the framework plugin could copy anything — safe to
  // restore immediately (onError in the restore plugin is a second net).
  if (existsSync(hiddenPath) && !existsSync(envPath)) {
    renameSync(hiddenPath, envPath);
  }
  process.exit(result.status ?? 1);
}

// Success: leave `.env` hidden; the restore-env plugin puts it back in
// onPostBuild, after the framework plugin has finished copying files.
console.log("[netlify-build] .env hidden during build; restore-env plugin will restore it.");
