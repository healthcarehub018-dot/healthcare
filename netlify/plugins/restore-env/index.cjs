/**
 * Restores `.env` after the Netlify build.
 *
 * scripts/netlify-build.mjs renames `.env` to `.env.deploy-hide` before the
 * build so the Next runtime cannot copy it into the function bundle. The file
 * must stay hidden until every plugin's onBuild has run (that is when the
 * copy happens), so it is restored here — onPostBuild runs after onBuild, and
 * onError covers failed builds as a second net.
 */
const { existsSync, renameSync } = require("node:fs");
const { join } = require("node:path");

function restore() {
  const root = process.cwd();
  const hidden = join(root, ".env.deploy-hide");
  const target = join(root, ".env");
  if (existsSync(hidden) && !existsSync(target)) {
    renameSync(hidden, target);
    console.log("restore-env: .env restored after build");
  }
}

module.exports = {
  onPostBuild: restore,
  onError: restore,
};
