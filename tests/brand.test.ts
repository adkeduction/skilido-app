// The brand files: the icons at their stated sizes, the official wordmark unstretched, and no logo typed out by hand.
import { test } from "node:test"; import assert from "node:assert/strict"; import { readFileSync } from "node:fs";
import { LOGO, WORDMARK } from "../server/logo.ts";

const read = (f: string) => readFileSync(new URL("../" + f, import.meta.url));
const pngSize = (b: Buffer) => { assert.equal(b.toString("latin1", 1, 4), "PNG"); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
const webpSize = (b: Buffer) => { assert.equal(b.toString("latin1", 12, 16), "VP8X", "the official logo is an extended WebP"); return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1]; };
const bytes = (dataUri: string) => Buffer.from(dataUri.replace("data:image/png;base64,", ""), "base64");

test("icon files exist at the stated sizes", () => {
  for (const [name, side] of [["mark", 128], ["favicon-32", 32], ["apple-touch-icon", 180], ["icon-192", 192], ["icon-512", 512], ["icon-maskable-512", 512]] as const) assert.deepEqual(pngSize(read(`web/public/${name}.png`)), [side, side], name);
  assert.deepEqual(pngSize(read("web/public/og-hiring.png")), [1200, 627]);
});

test("every icon the page and the manifest name is there", () => {
  const named = [...read("web/index.html").toString().matchAll(/href="\/([\w-]+\.png)/g), ...read("web/public/manifest.webmanifest").toString().matchAll(/"src": "\/([\w-]+\.png)/g)].map((m) => m[1]);
  assert.ok(named.length >= 5); for (const f of named) pngSize(read("web/public/" + f));
});

test("the server's logos are the official ones, in proportion", () => {
  assert.deepEqual(bytes(LOGO), read("web/public/mark.png"), "LOGO is mark.png");
  const [w, h] = pngSize(bytes(WORDMARK)), [sw, sh] = webpSize(read("web/public/skilido.webp"));
  assert.deepEqual([w, h], [900, 268]); assert.equal(w * sh, h * sw, "same width-to-height ratio as the source");
});

test("the application page and the letter preview show the logo, not a typed one", () => {
  for (const f of ["web/src/apply.tsx", "web/src/letters.tsx"]) {
    const src = read(f).toString();
    assert.ok(src.includes("/skilido-light.webp"), f + " shows the wordmark");
    assert.ok(!src.includes("/mark.png"), f + " does not use the icon beside a typed name");
    assert.ok(!/>\s*Skilido\s*</.test(src), f + " does not type the logo");
  }
});
