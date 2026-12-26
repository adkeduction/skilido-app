// Reads a CSV or Excel (.xlsx) file into rows of text. Only the first sheet, and only what is needed, so no extra library.
import { inflateRawSync } from "node:zlib"; import { bad } from "./util.ts";
const OPEN = "HQ couldn't read that file. Save it again as Excel (.xlsx) or CSV and try once more.";
export function csv(t: string): string[][] { const out: string[][] = [[]]; let cell = "", q = false; const end = () => { out.at(-1)!.push(cell.trim()); cell = ""; }; t = t.replace(/^﻿/, ""); for (let i = 0; i < t.length; i++) { const x = t[i]; if (q) { if (x === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += x; } else if (x === '"') q = true; else if (x === ",") end(); else if (x === "\n") { end(); out.push([]); } else if (x !== "\r") cell += x; } end(); return out.filter((r) => r.some(Boolean)); }
function unzip(b: Buffer): Map<string, () => string> {
  let e = b.length - 22; while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--; if (e < 0) throw bad(OPEN); const out = new Map<string, () => string>(); let at = b.readUInt32LE(e + 16);
  for (let i = b.readUInt16LE(e + 10); i > 0; i--) { if (b.readUInt32LE(at) !== 0x02014b50) throw bad(OPEN); const how = b.readUInt16LE(at + 10), size = b.readUInt32LE(at + 20), n = b.readUInt16LE(at + 28), x = b.readUInt16LE(at + 30), k = b.readUInt16LE(at + 32), loc = b.readUInt32LE(at + 42), name = b.toString("utf8", at + 46, at + 46 + n), from = loc + 30 + b.readUInt16LE(loc + 26) + b.readUInt16LE(loc + 28), raw = b.subarray(from, from + size); out.set(name, () => (how ? inflateRawSync(raw, { maxOutputLength: 40_000_000 }) : raw).toString("utf8")); at += 46 + n + x + k; }
  return out;
}
const plain = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, "&");
/** A Word document: each table row is a row, and each line outside a table is a single cell. */
function word(xml: string): string[][] {
  const text = (s: string) => plain([...s.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)].map((t) => t[1]).join("")).trim();
  return [...xml.matchAll(/<w:tr[\s>][\s\S]*?<\/w:tr>|<w:p[\s>][\s\S]*?<\/w:p>/g)].slice(0, 5000).map((m) => (m[0].startsWith("<w:tr") ? [...m[0].matchAll(/<w:tc>([\s\S]*?)<\/w:tc>/g)].map((c) => text(c[1])) : [text(m[0])])).filter((r) => r.some(Boolean));
}
export function sheet(b: Buffer): string[][] {
  if (b.subarray(0, 4).toString("hex") !== "504b0304") { if (b.subarray(0, 4).toString("hex") === "d0cf11e0") throw bad("This is an older Excel file (.xls). Open it and save it as .xlsx or CSV."); if (b.subarray(0, 4000).includes(0)) throw bad(OPEN); return csv(b.toString("utf8")); }
  try { const z = unzip(b); if (z.has("word/document.xml")) return word(z.get("word/document.xml")!()); const shared = z.has("xl/sharedStrings.xml") ? [...z.get("xl/sharedStrings.xml")!().matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>|<si\s*\/>/g)].map((m) => [...(m[1] || "").matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((t) => plain(t[1])).join("")) : [], first = [...z.keys()].filter((k) => /^xl\/worksheets\/[^/]+\.xml$/.test(k)).sort((a, b) => a.length - b.length || a.localeCompare(b))[0], xml = z.get(first)!();
    return [...xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)].slice(0, 60_000).map((r) => { const row: string[] = []; for (const c of r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) { const ref = /r="([A-Z]+)/.exec(c[1])?.[1], i = ref ? [...ref].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0) - 1 : row.length, t = /t="(\w+)"/.exec(c[1])?.[1], v = /<v>([\s\S]*?)<\/v>/.exec(c[2] || "")?.[1]; if (i > 500) continue; while (row.length < i) row.push(""); row[i] = (t === "s" ? shared[+v!] ?? "" : t === "inlineStr" ? plain(c[2] || "") : plain(v || "")).trim(); } return row; }).filter((r) => r.some(Boolean));
  } catch (e) { if ((e as any).status) throw e; throw bad(OPEN); }
}
