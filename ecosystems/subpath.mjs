/* Vite plugin for the Skilido One copies: run an app from a sub-folder of the Skilido One site (e.g. /eco/club/) unchanged.
 * - files from the app's public/ folder ("/schools/…", "/assets/…") are fetched from the sub-folder;
 * - on start the page trims the sub-folder off its own address, so the app's router and its own checks
 *   (location.pathname.startsWith("/app") …) see exactly the paths they see on the app's real site;
 * - no service worker: inside Skilido One it would cache old builds and could take over Skilido's own pages.
 * Used by `vite build --base /eco/<name>/` in ecosystems/fly and ecosystems/club (see ecosystems/build.mjs).
 */
import { readdirSync } from "node:fs";
import path from "node:path";

export default function subpath(root) {
  let base = "/";
  const pub = readdirSync(path.join(root, "public")).filter((n) => !n.startsWith(".") && !n.startsWith("_"));
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(["'\`(=\\s])/(${pub.map(esc).join("|")})(?=[/"'\`?#)\\s>]|$)`, "g");
  const fix = (code) => code.replace(re, (_m, q, p) => `${q}${base}${p}`);
  return {
    name: "skilido-subpath",
    configResolved(c) { base = c.base; },
    transform(code, id) {
      if (base === "/" || id.includes("node_modules") || !/\.(tsx?|jsx?|css)(\?|$)/.test(id)) return null;
      const out = fix(code).replace(/navigator\.serviceWorker\.register\(([^)]*)\)/g, "Promise.reject(new Error('no service worker inside Skilido One'))");
      return out === code ? null : { code: out, map: null };
    },
    transformIndexHtml: {
      order: "post",
      handler(html) {
        if (base === "/") return html;
        const strip = `<script>/* Skilido One: the app lives in ${base}; trim it off the address so the app sees its usual paths */(function(){var b=${JSON.stringify(base.replace(/\/$/, ""))},p=location.pathname;if(p===b||p.indexOf(b+"/")===0)history.replaceState(history.state,"",(p.slice(b.length)||"/")+location.search+location.hash)})();</script>`;
        return fix(html).replace(/<head>/, `<head>\n    ${strip}`);
      },
    },
  };
}
