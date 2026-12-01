/* Copy the LATEST FLY and Icons Club from GitHub (origin/main) into Skilido One, then re-apply the small showcase wiring.
 *   node ecosystems/update.mjs           both      (then: node ecosystems/build.mjs)
 *   node ecosystems/update.mjs club      one
 * Only `git fetch` runs in the original clones; their working folders, branches and the GitHub repos are never changed.
 */
import { execSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, rmSync, readdirSync, renameSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
// local clones of the two GitHub repositories: FLY_REPO=/path/to/fly-vite CLUB_REPO=/path/to/icons-club-web node ecosystems/update.mjs
// (or put both in ecosystems/.repos.json as {"fly": "...", "club": "..."}; that file stays out of git)
const LOCAL = existsSync(path.join(HERE, ".repos.json")) ? JSON.parse(readFileSync(path.join(HERE, ".repos.json"), "utf8")) : {};
const SRC = { fly: process.env.FLY_REPO || LOCAL.fly, club: process.env.CLUB_REPO || LOCAL.club };
const sh = (cmd, cwd) => execSync(cmd, { cwd, stdio: ["ignore", "pipe", "inherit"], shell: "/bin/bash" }).toString().trim();
const edit = (file, pairs) => {
  let s = readFileSync(file, "utf8");
  for (const [a, b] of pairs) { if (!s.includes(a)) throw new Error(`${path.relative(HERE, file)}: expected text not found: ${a.slice(0, 70)}`); s = s.replace(a, b); }
  writeFileSync(file, s);
};

/* the showcase wiring, re-applied on top of every fresh copy */
const PATCH = {
  fly(dir) {
    const f = path.join(dir, "index.html");
    let s = readFileSync(f, "utf8").replace(/ *<link rel="(preconnect|dns-prefetch)" href="https:\/\/[a-z0-9]+\.supabase\.co"[^>]*\/>\n/g, "");
    s = s.replace("<title>FLY</title>\n", `<title>FLY</title>
    <script>
      /* Skilido One: the person signed in to Skilido One arrives as ?sk=<role>&skn=<name>, so FLY opens without a second login. */
      (function () { try { var q = new URLSearchParams(location.search), r = q.get("sk"); if (!r) return;
        var ok = { student: 1, guardian: 1, teacher: 1, coordinator: 1, mentor: 1, ops: 1 }; if (!ok[r]) return;
        document.cookie = "fly_demo_who=" + encodeURIComponent(JSON.stringify({ role: r, name: q.get("skn") || undefined })) + "; path=/; SameSite=Lax";
        q.delete("sk"); q.delete("skn"); history.replaceState(null, "", location.pathname + (q.toString() ? "?" + q : "") + location.hash);
      } catch (e) {} })();
    </script>
`);
    writeFileSync(f, s);
    const soft = (file, pairs) => { const p = path.join(dir, file); if (!existsSync(p)) return; let t = readFileSync(p, "utf8"); for (const [a, b] of pairs) t = t.replace(a, b); writeFileSync(p, t); };
    soft("components/fly/grown-up-login.tsx", [['"Any password works on the demo"', '"Any password works here"'], ["🧪 <b>Demo server.</b> Tap an email, type any password.", "<b>Quick sign-in.</b> Tap an email, type any password."]]);
    soft("components/fly/teacher-pin-login.tsx", [["🧪 <b>Demo.</b>", "<b>Tip.</b>"]]);
    edit(path.join(dir, "vite.config.ts"), [
      ['import tailwindcss from "@tailwindcss/vite";', 'import tailwindcss from "@tailwindcss/vite";\nimport subpath from "../subpath.mjs";   // Skilido One: runs from /eco/fly/'],
      ["plugins: [react(), tailwindcss(),", "plugins: [react(), tailwindcss(), subpath(r(\".\")),"],
    ]);
    // phones: the parent Bazaar banner's floating stickers sat on the title and category chips; keep one corner sticker, always behind the text
    soft("app/parent/bazaar/page.tsx", [['<span key={i} aria-hidden className="absolute animate-float text-4xl opacity-30 sm:text-5xl"', '<span key={i} aria-hidden className={`absolute -z-10 animate-float text-4xl opacity-30 sm:text-5xl ${i ? "hidden sm:block" : ""}`}']]);
    // phones: two product cards per row are narrow; let ADD drop under the price instead of squeezing the price into a column
    soft("components/bazaar/product-card.tsx", [["<div className=\"mt-auto flex items-center justify-between gap-2 pt-3\">", "<div className=\"mt-auto flex flex-wrap items-center justify-between gap-2 pt-3\">"], ["<span><span className=\"block font-display text-3xl leading-none text-store-deep\">", "<span className=\"shrink-0 whitespace-nowrap\"><span className=\"block font-display text-3xl leading-none text-store-deep\">"], ["<div className=\"flex flex-1 flex-col gap-1.5 p-4\">", "<div className=\"flex flex-1 flex-col gap-1.5 p-3 sm:p-4\">"]]);
    soft("app/(public)/login/actions.ts", [["That email is not one of the demo accounts. Use one from the list below.", "That email is not on the list. Use one from the list below."]]);
  },
  club(dir) {
    writeFileSync(path.join(dir, ".env.showcase"), "# Skilido One showcase build: no live backend. This placeholder never resolves; src/dev/mock.ts answers every call in the browser.\nVITE_SUPABASE_URL=https://skilidoshowcase0000000.supabase.co\nVITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_showcase\n");
    edit(path.join(dir, "vite.config.ts"), [
      ['import { fileURLToPath } from "node:url";', 'import { fileURLToPath } from "node:url";\nimport subpath from "../subpath.mjs";   // Skilido One: runs from /eco/club/'],
      ["export default defineConfig({", "export default defineConfig(({ mode }) => ({"],
      ["plugins: [react(), tailwindcss(), {", "plugins: [react(), tailwindcss(), subpath(fileURLToPath(new URL(\".\", import.meta.url))), {"],
      ["  }],\n  resolve:", `  }, {
    // Skilido One copy: the showcase build carries the same preview data, imported first so it is in place before the Supabase client starts
    name: "ic-showcase", apply: () => mode === "showcase",
    transform: (code, id) => (id.endsWith("/src/main.tsx") ? \`import "./dev/mock";\\n\${code}\` : null),
  }],
  resolve:`],
      ["  build: { sourcemap: false, chunkSizeWarningLimit: 900 },\n});", "  build: { sourcemap: false, chunkSizeWarningLimit: 900 },\n}));"],
    ]);
    edit(path.join(dir, "src/dev/mock.ts"), [['const role = sessionStorage.getItem("ic-mock");', 'const role = sessionStorage.getItem("ic-mock") ?? (import.meta.env.MODE === "showcase" ? "parent" : null); // Skilido One copy: a parent by default']]);
  },
};

/* Spotlight comes from a zip, so it is patched where it is: sub-folder base, and the form answers in the browser (no live submission) */
export function patchSpotlight(dir = path.join(HERE, "spotlight")) {
  const cfg = path.join(dir, "astro.config.mjs"); let c = readFileSync(cfg, "utf8");
  if (!c.includes("base: '/eco/spotlight'")) writeFileSync(cfg, c.replace("output: 'static',", "output: 'static',\n  base: '/eco/spotlight',   // Skilido One: runs from /eco/spotlight/"));
  const lt = path.join(dir, "src/scripts/leads.ts"); let l = readFileSync(lt, "utf8");
  const a = "const res = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(data) });";
  if (l.includes(a)) writeFileSync(lt, l.replace(a, "const res = new Response(JSON.stringify({ ok: true }), { status: 200 }); void ENDPOINT; void data;   // Skilido One showcase: no live submission"));
  for (const f of ["src/layouts/Base.astro"]) { const p = path.join(dir, f); writeFileSync(p, readFileSync(p, "utf8").replace(/(["'])\/(og\/|icon-512\.png|favicon|apple-touch-icon|site\.webmanifest)/g, "$1/eco/spotlight/$2")); }
}
if (process.argv.includes("spotlight")) { patchSpotlight(); console.log("✓ spotlight patched"); process.exit(0); }

const want = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SRC);
for (const k of want) {
  const repo = SRC[k], dest = path.join(HERE, k);
  if (!repo || !existsSync(path.join(repo, ".git"))) { console.error(`${k}: set ${k === "fly" ? "FLY_REPO" : "CLUB_REPO"} to your local clone (see the top of this file)`); process.exit(1); }
  sh("git fetch --quiet origin main", repo);
  const rev = sh("git log -1 --format='%h %cs %s' origin/main", repo);
  console.log(`▶ ${k}: GitHub main ${rev}`);
  const keep = path.join(HERE, `.${k}-node_modules`);
  if (existsSync(path.join(dest, "node_modules"))) renameSync(path.join(dest, "node_modules"), keep);
  rmSync(dest, { recursive: true, force: true }); mkdirSync(dest);
  sh(`git archive origin/main | tar -x -C "${dest}"`, repo);
  for (const junk of ["dist", ".env", ".env.local", ".env.production", "fly-hostinger-dist.zip", "icons-family-club-hostinger.zip"]) rmSync(path.join(dest, junk), { recursive: true, force: true });
  if (existsSync(keep)) renameSync(keep, path.join(dest, "node_modules"));
  PATCH[k](dest);
  console.log("  installing packages…"); sh("npm ci --no-audit --no-fund --ignore-scripts --loglevel=error", dest);
  writeFileSync(path.join(dest, ".skilido-source"), `${rev}\n`);
}
console.log("\n✓ copied. Now: node ecosystems/build.mjs " + want.join(" "));
