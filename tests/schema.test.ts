import { test } from "node:test"; import assert from "node:assert/strict"; import { readFileSync } from "node:fs";
import { recordsSql } from "../server/schema.ts"; import { KINDS } from "../server/kinds.ts";
test("The record tables in db/002_records.sql match the declarations in kinds.ts", () => assert.equal(readFileSync(new URL("../db/002_records.sql", import.meta.url), "utf8"), recordsSql()));
test("Every kind lists only fields it has, and every link points at a real kind", () => {
  for (const k of Object.values(KINDS)) { for (const f of Object.values(k.f)) if (f.t === "ref") assert.ok(KINDS[f.ref!], `${k.id} links to ${f.ref}`); assert.ok(k.f[k.title], `${k.id} title`); if (k.due) assert.ok(k.f[k.due], `${k.id} due`); for (const s of k.stages) for (const n of s.needs || []) assert.ok(k.f[n], `${k.id}.${s.id} needs ${n}`); }
});
