/* Build the FLY, Icons Club and Spotlight copies and put them into the Skilido One site at /eco/fly, /eco/club and /eco/spotlight.
 *   node ecosystems/build.mjs            all three
 *   node ecosystems/build.mjs fly club   only those
 * Showcase builds: each app runs on its own sample data in the browser; nothing reaches a live backend.
 * First time: node ecosystems/update.mjs (FLY + Club from GitHub) and node ecosystems/update.mjs spotlight.
 */
import { spawnSync } from "node:child_process";
import { cpSync, rmSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url)), SITE = path.join(HERE, "..", "eco");
const JOBS = {
  fly: { cmd: ["npx", ["vite", "build", "--mode", "demo", "--base", "/eco/fly/", "--outDir", "dist-showcase", "--emptyOutDir"]], out: "dist-showcase", spa: true },        // FLY's own no-Supabase mode (.env.demo)
  club: { cmd: ["npx", ["vite", "build", "--mode", "showcase", "--base", "/eco/club/", "--outDir", "dist-showcase", "--emptyOutDir"]], out: "dist-showcase", spa: true }, // .env.showcase + the Club's preview data
  spotlight: { cmd: ["npx", ["astro", "build"]], out: "dist", spa: false },
};
// Hostinger (LiteSpeed/Apache): any page path inside the app opens the app's index.html; real files are served as they are
const htaccess = (k) => `# Skilido One: ${k} runs from /eco/${k}/ (built by ecosystems/build.mjs)
Options -Indexes
RewriteEngine On
RewriteBase /eco/${k}/
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{REQUEST_FILENAME} !-d
RewriteRule . /eco/${k}/index.html [L]
<FilesMatch "\\.html$">
  Header set Cache-Control "no-cache"
</FilesMatch>
`;
const want = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(JOBS);
for (const k of want) {
  const j = JOBS[k]; if (!j) { console.error(`unknown: ${k}`); process.exit(1); }
  console.log(`\n▶ ${k}`);
  const r = spawnSync(j.cmd[0], j.cmd[1], { cwd: path.join(HERE, k), stdio: "inherit" });
  if (r.status !== 0) { console.error(`✗ ${k} failed`); process.exit(r.status || 1); }
  const dest = path.join(SITE, k);
  rmSync(dest, { recursive: true, force: true });
  cpSync(path.join(HERE, k, j.out), dest, { recursive: true, filter: (s) => !/(^|[\\/])(sw\.js|_headers|\.htaccess|sitemap[^\\/]*\.xml|robots\.txt)$/.test(s) });
  if (j.spa) writeFileSync(path.join(dest, ".htaccess"), htaccess(k));
  console.log(`✓ ${k} → eco/${k}`);
}
if (!existsSync(path.join(SITE, "README.md"))) writeFileSync(path.join(SITE, "README.md"), "Built copies of FLY, Icons Club and Spotlight for Skilido One (showcase builds, sample data only). Made by `node ecosystems/build.mjs`; do not edit by hand.\n");
console.log("\n✓ built into eco/. Preview locally with: node staging/server.mjs");
