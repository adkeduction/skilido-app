// The onboarding steps: one list, copied by a school when it is won, so a change never touches a school already onboarding.
// Stored as the `launch_steps` setting, where `after` holds positions. On screen each step has an id, so waits-for follows a step when it moves.
import { createHash } from "node:crypto";
import { audit, setting, type Ctx, type Me } from "./ctx.ts";
import { DEPT_CODES, boss, keep } from "./delivery.ts";
import { LAUNCH_STEPS } from "./flow.ts";
import type { Q, Row } from "./db.ts";
import { Fail, bad, denied } from "./util.ts";

const PRIORITY = ["Normal", "High", "Urgent"];
const stored = async (q: Q): Promise<Row[]> => (await setting<Row[]>(q, "launch_steps")) || LAUNCH_STEPS;
const revOf = (list: Row[]) => createHash("sha256").update(JSON.stringify(list)).digest("hex").slice(0, 12);

export async function readSteps(q: Q, me: Me) {
  if (!boss(me) && !me.depts.includes("OPS") && !me.heads.length) throw denied();
  const list = await stored(q);
  return { rev: revOf(list), steps: list.map((s, i) => ({ id: `s${i}`, title: s.title, dept: s.dept, day: s.day, priority: s.priority || "Normal", proof: !!s.proof, after: (s.after || []).map((n: number) => `s${n}`), auto: s.auto || null, last: i === list.length - 1 })),
    depts: await q.q("select code, name from department where code=any($1::text[]) order by pos", [DEPT_CODES]), can: { manage: boss(me) } };
}

export async function saveSteps(c: Ctx, b: Row) {
  if (!boss(c.me)) throw denied("Only the CEO or the Head of Operations changes the onboarding steps.");
  await c.q("select 1 from setting where key='launch_steps' for update");
  const was = await stored(c);
  if (b.rev !== revOf(was)) throw new Fail(409, "Someone else changed the steps. Look at them again, then make your change.");
  const v: Row[] = b.steps;
  if (!Array.isArray(v) || !v.length || v.length > 30) throw bad("Keep between 1 and 30 steps.");
  const at = new Map<string, number>(), title = (s: Row) => String(s?.title || "").trim().slice(0, 120);
  for (const [i, s] of v.entries()) {
    const day = s?.day === "" || s?.day == null ? NaN : Number(s.day);
    if (!title(s) || !DEPT_CODES.includes(s.dept) || !Number.isInteger(day) || day < 0 || day > 365) throw bad("Every step needs a name, a department and a day.", `steps.${i}`);
    const id = String(s.id || ""); if (!id || at.has(id)) throw bad("Two steps got mixed up. Look at them again, then make your change."); at.set(id, i);
  }
  if (v.at(-1)!.id !== `s${was.length - 1}`) throw bad("The final step always stays last.");
  const before = new Map(was.map((s, i) => [`s${i}`, s]));
  const next = v.map((s, i) => {
    const last = i === v.length - 1;
    // the last step waits for everything already, and a removed step is nothing to wait for
    const after = last ? [] : [...new Set((Array.isArray(s.after) ? s.after : []).map(String))].filter((id) => at.has(id as string)).map((id) => {
      const n = at.get(id as string)!; if (n >= i) throw bad(`“${title(s)}” waits for “${title(v[n])}”, so it has to come after it.`, `steps.${i}`); return n;
    }).sort((x, y) => x - y);
    const auto = before.get(s.id)?.auto;   // what HQ ticks by itself comes from the stored step, never from the request
    return { dept: s.dept, title: title(s), day: Number(s.day), priority: PRIORITY.includes(s.priority) ? s.priority : "Normal", proof: !!s.proof, after, ...(last ? { last: true } : auto ? { auto } : {}) };
  });
  await keep(c, "launch_steps", next);
  await audit(c, "changed", null, null, "Onboarding steps", { steps: next.length }); c.touched.add("setting");
  return { rev: revOf(await stored(c)) };
}
