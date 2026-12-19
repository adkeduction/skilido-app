// Writes db/002_records.sql from kinds.ts. Run `npm run schema` after changing a kind; a test fails if you forget.
import { writeFileSync } from "node:fs";
import { KINDS, type Field } from "./kinds.ts";
const sqlType = (f: Field) => ({ text: "text", long: "text", url: "text", select: "text", month: "text", date: "date", int: "integer", money: "bigint", num: "numeric", pct: "numeric", person: "uuid", ref: "uuid", bool: "boolean" })[f.t];
const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;
export function recordsSql() {
  let out = "-- Generated from server/kinds.ts by `npm run schema`. Do not edit by hand.\n", fk = "";
  for (const k of Object.values(KINDS)) {
    const cols = Object.entries(k.f).map(([c, f]) => `  ${c} ${sqlType(f)}${f.req ? " not null" : ""}${f.o ? ` check (${c} in (${f.o.map(lit).join(", ")}))` : f.min != null || f.max != null ? ` check (${[f.min != null && `${c} >= ${f.min}`, f.max != null && `${c} <= ${f.max}`].filter(Boolean).join(" and ")})` : ""}`);
    out += `\ncreate table ${k.table} (\n  id uuid primary key default gen_random_uuid(),\n  key text not null unique,\n  stage text not null default ${lit(k.stages[0].id)} check (stage in (${k.stages.map((s) => lit(s.id)).join(", ")})),\n  owner_id uuid references person(id),\n  created_by uuid references person(id),\n  created_at timestamptz not null default hq_now(),\n  updated_at timestamptz not null default hq_now(),\n  closed_at timestamptz,\n  rev integer not null default 1,\n  sample boolean not null default false,\n${cols.join(",\n")}\n);\n`;
    out += `create index on ${k.table}(owner_id);\ncreate index on ${k.table}(stage${k.due ? `, ${k.due}` : ""});\ncreate index on ${k.table}(created_at desc);\n`;
    for (const [c, f] of Object.entries(k.f)) if (f.t === "ref" || f.t === "person") fk += `alter table ${k.table} add foreign key (${c}) references ${f.t === "person" ? "person" : KINDS[f.ref!].table}(id);\n${f.ref && f.ref !== "vertical" ? `create index on ${k.table}(${c});\n` : ""}`;
  }
  return out + "\n" + fk;
}
if (process.argv[1] === import.meta.filename) { writeFileSync(new URL("../db/002_records.sql", import.meta.url), recordsSql()); console.log(`Wrote ${Object.keys(KINDS).length} tables.`); }
