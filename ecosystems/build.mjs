/* Build the three ecosystem copies for Skilido One (showcase builds: no live backend).
 *   node ecosystems/build.mjs            all three
 *   node ecosystems/build.mjs fly club   only those
 * First time: run `npm ci` inside ecosystems/fly, ecosystems/club and ecosystems/spotlight.
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const JOBS = {
  fly: ["npx", ["vite", "build", "--mode", "demo", "--outDir", "dist-showcase"]],        // FLY's own no-Supabase mode (.env.demo)
  club: ["npx", ["vite", "build", "--mode", "showcase", "--outDir", "dist-showcase"]],   // .env.showcase + the Club's preview data (src/dev/mock.ts)
  spotlight: ["npx", ["astro", "build"]],
};
const want = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(JOBS);
for (const k of want) {
  if (!JOBS[k]) { console.error(`unknown: ${k}`); process.exit(1); }
  console.log(`\n▶ ${k}`);
  const r = spawnSync(JOBS[k][0], JOBS[k][1], { cwd: path.join(HERE, k), stdio: "inherit" });
  if (r.status !== 0) { console.error(`✗ ${k} failed`); process.exit(r.status || 1); }
}
console.log("\n✓ built. Start everything with: node ecosystems/serve.mjs");
