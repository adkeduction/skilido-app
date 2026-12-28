// School relationship management: what a sale must have before it moves on, proposals with approved discounts, and programme prices.
import type { Q, Row } from "./db.ts";
import { audit, ceoId, headOf, nextKey, notify, setting, type Ctx, type Me } from "./ctx.ts";
import { attach, filesOf, fileReaders } from "./files.ts";
import { read, move, onEdit } from "./records.ts";
import { KINDS } from "./kinds.ts";
import { canEdit, scopeSql } from "./scope.ts";
import { cutSchool, marketingOnly, noPrices } from "./schoolaccess.ts";
import { addDays, bad, denied, inr, isDate, isId, missing, today } from "./util.ts";

export const MAX_DISCOUNT = 30;
export type WonRules = { agreement: boolean; advance: boolean; spotlight: boolean; proposal: boolean };
export const wonRules = async (q: Q): Promise<WonRules> => ({ agreement: true, advance: true, spotlight: true, proposal: true, ...((await setting<Partial<WonRules> | undefined>(q, "won_rules")) || {}) });
/** The advance in the approved proposal, to the paisa; without one, the deal's percentage. */
export const advanceOf = async (q: Q, d: Row) => { const p = await q.one("select advance from proposal where deal_id=$1 and stage in ('approved','sent','accepted')", [d.id]); return p ? Number(p.advance) : Math.round((Number(d.value || 0) * Number(d.advance_pct ?? 40)) / 100); };
const liveProposal = (q: Q, deal: string) => q.one("select * from proposal where deal_id=$1 and stage<>'withdrawn'", [deal]);

/** A signed agreement carries the price, so it stays with those who see one. */
const reads = (me: Me) => !noPrices(me) && !marketingOnly(me);
fileReaders.agreement = async (q, me, f) => (reads(me) && !!(await q.one(`select 1 from deal r where r.id=$1 and ${scopeSql(me, KINDS.deal)}`, [f.ref_id]))) || me.heads.includes("FIN") || me.heads.includes("OPS");

export type Missing = "proposal" | "agreement" | "advance" | "spotlight";
/** What the closing rules still want before this deal is won. A win by hand and the start on payment both ask here. */
export async function missingToWin(q: Q, d: Row): Promise<Missing[]> {
  const rules = await wonRules(q), p = await liveProposal(q, d.id), out: Missing[] = [];
  if (p ? !["approved", "sent", "accepted"].includes(p.stage) : rules.proposal) out.push("proposal");
  if (rules.agreement && !(await q.one("select 1 from file where kind='agreement' and ref_id=$1", [d.id]))) out.push("agreement");
  if (rules.advance && (await advanceOf(q, d)) > 0 && !(await q.one("select 1 from invoice where deal_id=$1 and part='advance' and stage='paid'", [d.id]))) out.push("advance");
  if (rules.spotlight && d.spotlight !== "Registered") out.push("spotlight");
  return out;
}

/** Called by the deal's guard before any move: no proposal stage without approval, no signing without the paper, no win without the money. */
export async function stageGate(c: Ctx, r: Row) {
  if (c.sys || ["lead", "qualified", "demo_scheduled", "demo", "proposal_draft", "on_hold", "lost"].includes(r.stage)) return;
  const need = await missingToWin(c, r);
  if (need.includes("proposal")) throw bad((await liveProposal(c, r.id)) ? "The proposal isn't approved yet, so the school can't move to this stage." : "Make the proposal first. It needs approval before this step.");
  if (!["signed", "won"].includes(r.stage)) return;
  if (need.includes("agreement")) throw bad("Attach the signed agreement first.", "agreement");
  if (r.stage !== "won") return;
  if (need.includes("advance")) throw bad(`Finance hasn't recorded the advance of ${inr(await advanceOf(c, r))} yet.`);
  if (need.includes("spotlight")) throw bad("Register the school for Spotlight first, or ask management to change this rule.", "spotlight");
}

/* Once there is a proposal, the price comes from it. Nobody types over it. */
onEdit.deal = async (c, r, was) => {
  if (["value", "product_id", "students", "advance_pct"].some((f) => String(r[f] ?? "") !== String(was![f] ?? "")) && (await liveProposal(c, r.id))) throw bad("The price comes from the approved proposal. Change the proposal instead.");
};

export async function addAgreement(c: Ctx, id: string, b: Row) {
  const d = await read(c, c.me, "deal", id); if (!canEdit(c.me, KINDS.deal, d) && !c.me.heads.includes("OPS")) throw denied("The salesperson or Operations adds the agreement.");
  if (!Array.isArray(b.files) || !b.files.length) throw bad("Choose the signed agreement.", "files"); await attach(c, b.files, "agreement", d.id); await audit(c, "added the signed agreement", "deal", d.id, d.title); c.touched.add("deal"); return { ok: true };
}

/* ───────── programme prices, set by management */
const DEFAULT_PROGRAMMES = ["3L Dramatics", "LEAP", "Spotlight"];
const setsPrices = (me: Me) => me.ceo || me.heads.includes("OPS");
export const offered = async (q: Q) => (await setting<string[] | undefined>(q, "proposal_programmes")) || DEFAULT_PROGRAMMES;
export async function pricing(q: Q, me: Me) {
  const on = await offered(q), rows = await q.q("select id, name, type, price, gst_pct from product where stage='active' order by name");
  return { rows: rows.map((p) => ({ ...p, price: p.price == null ? null : Number(p.price), offered: on.includes(p.name) })), can: setsPrices(me), max: MAX_DISCOUNT, rules: await wonRules(q), schedule: (await setting<boolean>(q, "pay_schedule")) === true };
}
export async function savePricing(c: Ctx, b: Row) {
  if (!setsPrices(c.me)) throw denied("The CEO or the Head of Operations sets programme prices.");
  const rows = Array.isArray(b.rows) ? b.rows : [], names: string[] = [];
  for (const x of rows) {
    const p = isId(x?.id) && (await c.one("select * from product where id=$1", [x.id])); if (!p) throw missing("That programme doesn't exist.");
    const price = x.price == null || x.price === "" ? null : Number(x.price); if (price != null && (!Number.isSafeInteger(price) || price <= 0)) throw bad(`Enter the price per student for ${p.name}.`, "price");
    if (x.offered) names.push(p.name);
    if (String(price ?? "") !== String(p.price ?? "")) { await c.q("update product set price=$2, rev=rev+1, updated_at=hq_now() where id=$1", [p.id, price]); await audit(c, "changed programme price", "product", p.id, p.name, { from: p.price, to: price }); }
  }
  if (rows.length) await put(c, "proposal_programmes", names);
  if (b.rules) { const was = await wonRules(c), next = Object.fromEntries(Object.keys(was).map((k) => [k, b.rules[k] !== false])); await put(c, "won_rules", next); await audit(c, "changed closing rules", "setting", null, "won_rules", { from: was, to: next }); }
  if (b.schedule !== undefined && !!b.schedule !== ((await setting<boolean>(c, "pay_schedule")) === true)) { await put(c, "pay_schedule", !!b.schedule); await audit(c, "changed billing instalments", "setting", null, "pay_schedule", { on: !!b.schedule }); }
  c.touched.add("product"); c.touched.add("setting"); return pricing(c, c.me);
}
const put = (c: Ctx, key: string, v: unknown) => c.q("insert into setting(key,value) values($1,$2) on conflict(key) do update set value=excluded.value", [key, JSON.stringify(v)]);

/* ───────── proposals */
const approves = (me: Me) => me.ceo || me.heads.includes("OPS");
const seesAll = (me: Me) => me.ceo || me.heads.some((h) => ["OPS", "SALES", "FIN"].includes(h));
const sum = (a: Row[], f: string) => a.reduce((s, x) => s + Number(x[f] || 0), 0);
const priced = (l: Row, pct: number) => { const gross = Number(l.unit_price) * l.students, discount = Math.round((gross * pct) / 100); return { gross, discount, net: gross - discount }; };
const num = (r: Row): Row => ({ ...r, gross: Number(r.gross), discount: Number(r.discount), total: Number(r.total ?? r.net), ...(r.advance != null ? { advance: Number(r.advance) } : {}), ...(r.unit_price != null ? { unit_price: Number(r.unit_price), net: Number(r.net), asked_pct: Number(r.asked_pct), ok_pct: r.ok_pct == null ? null : Number(r.ok_pct) } : {}) });

async function full(q: Q, p: Row): Promise<Row> {
  const lines = await q.q("select l.*, x.name product from proposal_line l join product x on x.id=l.product_id where proposal_id=$1 order by pos", [p.id]);
  return { ...num(p), lines: lines.map(num) };
}
async function log(c: Ctx, id: string, action: string, note = "") {
  const p = await full(c, (await c.one("select * from proposal where id=$1", [id]))!);
  await c.q("insert into proposal_log(proposal_id,version,by_id,action,note,snapshot) values($1,$2,$3,$4,$5,$6)", [id, p.version, c.me.id, action, note, JSON.stringify({ total: p.total, discount: p.discount, advance: p.advance, lines: p.lines.map((l: Row) => ({ product: l.product, students: l.students, classes: [l.class_from, l.class_to], unit_price: l.unit_price, asked: l.asked_pct, approved: l.ok_pct, net: l.net })) })]);
  await audit(c, action, "deal", p.deal_id, `Proposal ${p.key}`, note ? { note } : null); c.touched.add("deal"); c.touched.add("proposal");
}
/** The proposal and who may act on it. Its school's salesperson, the heads who decide or bill, and nobody else. */
async function get(c: Q, me: Me, id: string, lock = false) {
  const p = isId(id) && (await c.one(`select * from proposal where id=$1${lock ? " for update" : ""}`, [id])); if (!p) throw missing();
  if (!seesAll(me) && p.owner_id !== me.id && !me.reports.includes(p.owner_id)) throw missing(); return p;
}
const mine = (me: Me, p: Row) => me.ceo || me.heads.includes("SALES") || p.owner_id === me.id;
const total = async (c: Ctx, id: string) => c.q("update proposal p set gross=x.g, discount=x.d, total=x.n, advance=least(p.advance, x.n), updated_at=hq_now(), rev=p.rev+1 from (select sum(gross) g, sum(discount) d, sum(net) n from proposal_line where proposal_id=$1) x where p.id=$1", [id]);
/** The deal carries the proposal's price, so pipeline, invoices and reports agree with what the school was offered. */
async function carry(c: Ctx, id: string) {
  const p = (await c.one("select * from proposal where id=$1", [id]))!, l = (await c.q("select product_id, students from proposal_line where proposal_id=$1 order by pos", [id]));
  await c.q("update deal set value=$2, product_id=$3, students=$4, advance_pct=$5, rev=rev+1, updated_at=hq_now() where id=$1", [p.deal_id, p.total, l[0].product_id, Math.max(...l.map((x) => x.students)), Number(p.total) ? Math.round((Number(p.advance) * 10000) / Number(p.total)) / 100 : 0]);
}

export async function saveProposal(c: Ctx, b: Row) {
  const d = await read(c, c.me, "deal", b.deal_id); if (!canEdit(c.me, KINDS.deal, d)) throw denied("The school's salesperson makes the proposal.");
  if (["won", "lost"].includes(d.stage)) throw bad("This sale is closed, so its proposal is locked.");
  const year = String(b.academic_year || ""); if (!/^20\d\d-\d\d$/.test(year) || +year.slice(5) !== (+year.slice(2, 4) + 1) % 100) throw bad("Choose the academic year.", "academic_year");
  const rows = Array.isArray(b.lines) ? b.lines : []; if (!rows.length || rows.length > 10) throw bad("Choose at least one programme.", "lines");
  const on = await offered(c), lines: Row[] = [], used = new Set<string>();
  for (const [i, x] of rows.entries()) {
    const p = isId(x?.product_id) && (await c.one("select * from product where id=$1 and stage='active'", [x.product_id])); if (!p || !on.includes(p.name)) throw bad("Choose a programme from the list.", "lines");
    if (used.has(p.id)) throw bad(`${p.name} is already in this proposal.`, "lines"); used.add(p.id);
    if (p.price == null) throw bad(`${p.name} has no price yet. Ask the CEO or Operations to set it.`, "lines");
    const from = Number(x.class_from), to = Number(x.class_to), students = Number(x.students), pct = x.asked_pct === "" || x.asked_pct == null ? NaN : Number(x.asked_pct), why = String(x.why || "").trim().slice(0, 500);
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to > 12 || to < from) throw bad(`Choose the classes for ${p.name}.`, "lines");
    if (!Number.isSafeInteger(students) || students <= 0 || students > 100000) throw bad(`Enter the number of students for ${p.name}.`, "lines");
    if (!(pct >= 0 && pct <= MAX_DISCOUNT)) throw bad(`Enter a discount from 0 to ${MAX_DISCOUNT}% for ${p.name}. Use 0 for none.`, "lines");
    if (pct > 0 && why.length < 5) throw bad(`Say why ${p.name} needs a discount.`, "lines");
    lines.push({ pos: i, product_id: p.id, class_from: from, class_to: to, students, unit_price: Number(p.price), asked_pct: pct, why, ...priced({ unit_price: p.price, students }, pct) });
  }
  const value = sum(lines, "net"), advance = Number(b.advance); if (!Number.isSafeInteger(advance) || advance < 0 || advance > value) throw bad("Enter the advance, up to the proposal total.", "advance");
  const terms = String(b.terms || "").trim().slice(0, 2000); if (!terms) throw bad("Write the payment terms.", "terms");
  const till = isDate(b.valid_till) && b.valid_till >= today() ? b.valid_till : addDays(today(), 30);
  let p = await liveProposal(c, d.id);
  if (!p) p = (await c.one("insert into proposal(key,deal_id,school_id,owner_id,academic_year,terms,valid_till,advance,sample) values($1,$2,$3,$4,$5,$6,$7,$8,$9) returning *", [await nextKey(c, "PR"), d.id, d.school_id, d.owner_id, year, terms, till, advance, c.sample]))!;
  else {
    const changed = p.stage !== "draft";   // anything already decided or shared becomes a new version and needs approval again
    await c.q("update proposal set stage='draft', version=version+$2, academic_year=$3, terms=$4, valid_till=$5, advance=$6, decided_by=null, decided_at=null, sent_at=null, decision_note='' where id=$1", [p.id, changed && p.stage !== "info" ? 1 : 0, year, terms, till, advance]);
    await c.q("delete from proposal_line where proposal_id=$1", [p.id]);
  }
  for (const l of lines) await c.q("insert into proposal_line(proposal_id,pos,product_id,class_from,class_to,students,unit_price,asked_pct,why,gross,discount,net) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)", [p.id, l.pos, l.product_id, l.class_from, l.class_to, l.students, l.unit_price, l.asked_pct, l.why, l.gross, l.discount, l.net]);
  await total(c, p.id); await c.q("update proposal set advance=$2 where id=$1", [p.id, advance]);
  if (["lead", "qualified", "demo_scheduled", "demo", "proposal", "negotiation", "signed", "on_hold"].includes(d.stage)) await c.q("update deal set stage='proposal_draft', rev=rev+1 where id=$1", [d.id]);
  await carry(c, p.id); await log(c, p.id, "saved the proposal");
  return full(c, (await c.one("select * from proposal where id=$1", [p.id]))!);
}

/** With no discount there is nothing to decide. Any discount waits for Operations. */
export async function submitProposal(c: Ctx, id: string) {
  const p = await get(c, c.me, id, true); if (!mine(c.me, p)) throw denied("The school's salesperson sends it for approval."); if (!["draft", "info"].includes(p.stage)) throw bad("This proposal has already been sent for approval.");
  const asks = await c.one("select max(asked_pct) m from proposal_line where proposal_id=$1", [id]), s = (await c.one("select name from school where id=$1", [p.school_id]))!;
  if (!Number(asks!.m)) { await c.q("update proposal_line set ok_pct=0 where proposal_id=$1", [id]); await c.q("update proposal set stage='approved', decided_at=hq_now(), rev=rev+1 where id=$1", [id]); await log(c, id, "approved: no discount asked"); return { stage: "approved" }; }
  await c.q("update proposal set stage='pending', rev=rev+1 where id=$1", [id]);
  for (const who of new Set([await headOf(c, "OPS"), await ceoId(c)])) await notify(c, who, `Discount to approve: ${s.name}`, { detail: `Up to ${Number(asks!.m)}% on ${inr(Number(p.gross))}, asked by ${c.me.name}`, href: "/proposals?p=" + id, level: "act" });
  await log(c, id, "sent for approval"); return { stage: "pending" };
}

export async function decideProposal(c: Ctx, id: string, b: Row) {
  if (!approves(c.me)) throw denied("The Head of Operations decides discounts."); const p = await get(c, c.me, id, true);
  if (p.stage !== "pending") throw bad("This proposal isn't waiting for a decision."); if (p.owner_id === c.me.id && !c.me.ceo) throw denied("Someone else has to approve your own proposal.");
  const note = String(b.note || "").trim().slice(0, 500), s = (await c.one("select name from school where id=$1", [p.school_id]))!;
  if (b.decision === "reject" || b.decision === "info") {
    if (note.length < 3) throw bad(b.decision === "reject" ? "Say why, so they know what to change." : "Write what you need to know.", "note");
    await c.q("update proposal set stage=$2, decided_by=$3, decided_at=hq_now(), decision_note=$4, rev=rev+1 where id=$1", [id, b.decision === "reject" ? "rejected" : "info", c.me.id, note]);
    await notify(c, p.owner_id, b.decision === "reject" ? `Discount not approved: ${s.name}` : `Operations asked about ${s.name}`, { detail: note, href: "/proposals?p=" + id, level: "act" });
    await log(c, id, b.decision === "reject" ? "rejected the discount" : "asked for more information", note); return { stage: b.decision === "reject" ? "rejected" : "info" };
  }
  if (b.decision !== "approve") throw bad("Choose approve, reject or ask.", "decision");
  let lower = false;
  for (const l of await c.q("select * from proposal_line where proposal_id=$1", [id])) {
    const asked = Number(l.asked_pct), ok = b.pct?.[l.id] == null || b.pct[l.id] === "" ? asked : Number(b.pct[l.id]);
    if (!(ok >= 0 && ok <= Math.min(asked, MAX_DISCOUNT))) throw bad(`Approve from 0 to ${asked}%.`, "pct");
    lower ||= ok < asked; const x = priced(l, ok); await c.q("update proposal_line set ok_pct=$2, discount=$3, net=$4 where id=$1", [l.id, ok, x.discount, x.net]);
  }
  await total(c, id); await c.q("update proposal set stage='approved', decided_by=$2, decided_at=hq_now(), decision_note=$3 where id=$1", [id, c.me.id, note]); await carry(c, id);
  const now = (await c.one("select total from proposal where id=$1", [id]))!;
  await notify(c, p.owner_id, `${lower ? "Approved at a lower discount" : "Discount approved"}: ${s.name}`, { detail: `${inr(Number(now.total))}. ${note}`.trim(), href: "/proposals?p=" + id, level: "act" });
  if (!c.me.ceo) await notify(c, await ceoId(c), `Discount approved for ${s.name}`, { detail: `${inr(Number(now.total))} by ${c.me.name}`, href: "/proposals?p=" + id });
  await log(c, id, lower ? "approved a lower discount" : "approved the discount", note); return { stage: "approved" };
}

export async function sendProposal(c: Ctx, id: string) {
  const p = await get(c, c.me, id, true); if (!mine(c.me, p)) throw denied("The school's salesperson shares it.");
  if (p.stage !== "approved") throw bad(p.stage === "sent" ? "This proposal is already marked as sent." : "Only an approved proposal can be sent.");
  await c.q("update proposal set stage='sent', sent_at=hq_now(), rev=rev+1 where id=$1", [id]); await log(c, id, "marked the proposal as sent");
  const d = (await c.one("select stage from deal where id=$1", [p.deal_id]))!; if (!["negotiation", "signed", "proposal"].includes(d.stage)) await move(c, "deal", p.deal_id, "proposal"); return { stage: "sent" };
}
export async function withdrawProposal(c: Ctx, id: string) {
  const p = await get(c, c.me, id, true); if (!mine(c.me, p)) throw denied(); if (p.stage === "accepted") throw bad("The school accepted this, so it stays on record.");
  await c.q("update proposal set stage='withdrawn', rev=rev+1 where id=$1", [id]); await log(c, id, "withdrew the proposal"); return { stage: "withdrawn" };
}

export async function proposals(q: Q, me: Me, o: Row = {}) {
  const p: any[] = [], w: string[] = [];
  if (!seesAll(me)) { p.push([me.id, ...me.reports]); w.push(`x.owner_id=any($${p.length}::uuid[])`); }
  for (const [k, col] of [["deal", "x.deal_id"], ["school", "x.school_id"], ["owner", "x.owner_id"]]) if (isId(o[k])) { p.push(o[k]); w.push(`${col}=$${p.length}`); }
  if (o.stage) { p.push(String(o.stage).split(",")); w.push(`x.stage=any($${p.length}::text[])`); }
  const rows = await q.q(`select x.*, s.name school, s.city, o.name owner, (select max(coalesce(l.ok_pct,l.asked_pct)) from proposal_line l where l.proposal_id=x.id) pct from proposal x join school s on s.id=x.school_id join person o on o.id=x.owner_id ${w.length ? "where " + w.join(" and ") : ""} order by array_position(array['pending','info','rejected','draft','approved','sent','accepted','withdrawn'],x.stage), x.updated_at desc limit 200`, p);
  return { rows: rows.map((r) => ({ ...num(r), pct: Number(r.pct || 0) })), can: { approve: approves(me) } };
}
export async function proposal(q: Q, me: Me, id: string) {
  const p = await get(q, me, id), out: Row = await full(q, p);
  const { owner_id, cs_id, created_by, stage, ...school } = cutSchool(me, (await q.one("select id, name, city, board, students, fee_range, contact_name, contact_role, phone, owner_id, cs_id, created_by, stage from school where id=$1", [p.school_id]))!);
  out.school = school;
  out.deal = await q.one("select id, title, stage, requirements from deal where id=$1", [p.deal_id]);
  out.owner = (await q.one("select name from person where id=$1", [p.owner_id]))!.name;
  out.history = await q.q("select l.id, l.at, l.version, l.action, l.note, l.snapshot, n.name by_name from proposal_log l left join person n on n.id=l.by_id where proposal_id=$1 order by l.id desc", [id]);
  out.can = { edit: mine(me, p) && !["accepted", "withdrawn"].includes(p.stage), submit: mine(me, p) && ["draft", "info"].includes(p.stage), decide: approves(me) && p.stage === "pending" && (me.ceo || p.owner_id !== me.id), send: mine(me, p) && p.stage === "approved", pdf: ["approved", "sent", "accepted"].includes(p.stage) };
  return out;
}
/** What the deal's panel shows about the sale: every stage it has been through, its proposal and the signed paper. */
export async function dealRecord(q: Q, me: Me, id: string) {
  const d = await read(q, me, "deal", id);
  const mkt = marketingOnly(me) && d.owner_id !== me.id, priced = !noPrices(me) || d.owner_id === me.id;
  return { history: await q.q("select l.id, l.at, l.from_stage, l.to_stage, case when $2 then '' else l.note end note, n.name by_name from deal_stage_log l left join person n on n.id=l.by_id where deal_id=$1 order by l.at desc, l.id desc", [d.id, mkt]),
    proposal: mkt ? null : await q.one("select id, key, stage, version, total from proposal where deal_id=$1 and stage<>'withdrawn'", [d.id]).then((p) => p && { ...p, total: priced ? Number(p.total) : null }),
    agreements: !mkt && priced ? await filesOf(q, "agreement", [d.id]) : {}, sees: { proposal: !mkt, agreement: !mkt && priced }, rules: await wonRules(q), can: { agreement: canEdit(me, KINDS.deal, d) || me.heads.includes("OPS"), propose: canEdit(me, KINDS.deal, d) && !["won", "lost"].includes(d.stage) } };
}
