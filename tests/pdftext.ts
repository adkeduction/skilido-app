// The words of a PDF made by HQ. The fonts are embedded, so what is in the file is glyph numbers; each font's own table turns them back into characters.
import { inflateSync } from "node:zlib";
/** Every run of text in the order it was drawn, one to a line. */
export function words(b: Buffer): string {
  const file = b.toString("latin1"), objects = new Map<string, { dict: string; data: string }>();
  for (const m of file.matchAll(/(?:^|\n)(\d+) 0 obj\n([\s\S]*?)\nendobj/g)) {
    const at = m[2].indexOf("\nstream\n"), dict = at < 0 ? m[2] : m[2].slice(0, at); let data = "";
    if (at >= 0) { const raw = Buffer.from(m[2].slice(at + 8, m[2].lastIndexOf("\nendstream")), "latin1"); try { data = (dict.includes("FlateDecode") ? inflateSync(raw) : raw).toString("latin1"); } catch {} }
    objects.set(m[1], { dict, data });
  }
  const text = (hex: string) => Buffer.from(hex, "hex").swap16().toString("utf16le"), tables = new Map<string, Map<number, string>>();
  for (const o of objects.values()) for (const [, name, ref] of o.dict.matchAll(/\/(F\d+) (\d+) 0 R/g)) {
    const to = objects.get(ref)?.dict.match(/\/ToUnicode (\d+) 0 R/)?.[1], cmap = to && objects.get(to)?.data; if (!cmap) continue; const t = new Map<number, string>();
    for (const [, from, , list] of cmap.matchAll(/<([0-9a-f]+)>\s*<([0-9a-f]+)>\s*\[([^\]]*)\]/gi)) [...list.matchAll(/<([0-9a-f ]*)>/gi)].forEach((u, i) => t.set(parseInt(from, 16) + i, text(u[1].replace(/ /g, ""))));
    tables.set(name, t);
  }
  let out = "";
  for (const o of objects.values()) {
    let font: Map<number, string> | undefined;
    for (const [, name, run] of o.data.matchAll(/\/(F\d+) [\d.]+ Tf|\[([^\]]*)\] TJ/g)) {
      if (name) { font = tables.get(name); continue; }
      for (const [, hex] of run.matchAll(/<([0-9a-f]+)>/gi)) for (let i = 0; i < hex.length; i += 4) out += font?.get(parseInt(hex.slice(i, i + 4), 16)) ?? "";
      out += "\n";
    }
  }
  return out;
}
