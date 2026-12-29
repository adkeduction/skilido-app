// Branded documents and HR letters (docs/HR-FINANCE-OPS.md).
// Finance documents are printed from the record they belong to and open for whoever may open that record. HR letters are written from a template the CEO approved,
// approved by the CEO one by one, and frozen as a PDF when issued, so a later change to a template never alters a letter that has gone out. Nothing here approves, issues or emails by itself.
import { createHash } from "node:crypto";
import { isCeo, liveSignature, removeSignature, setSignature, signatureCard } from "./signature.ts";
import { act, audit, ceoId, headOf, nextKey, notify, setting, type Ctx, type Me } from "./ctx.ts"; import type { Db, Q, Row } from "./db.ts"; import type { Get, Post } from "./mod.ts";
import { addFile, fileReaders, openText, readFile } from "./files.ts"; import { seesHr, seesMoney } from "./scope.ts"; import { mailReady, sendMail } from "./mail.ts"; import type { Company } from "./finance.ts";
import { invoicePdf, words } from "./pdf.ts"; import { leaveLeft } from "./flow.ts"; import { INK, L, NAVY, SOFT, TINT, W, finish, money, page, pagesOf, sendPdf, unprintable, type Page } from "./brand.ts";
import { bad, denied, inr, isDate, isId, missing, monthName, monthStart, nice, span, today } from "./util.ts";

export const LETTERS: Record<string, string> = { offer: "Offer letter", revised_offer: "Revised offer letter", appointment: "Appointment letter", confirmation: "Confirmation letter", increment: "Increment letter", promotion: "Promotion letter", probation: "Probation completion letter", employment: "Employment certificate", relieving: "Relieving letter", experience: "Experience letter", relieving_experience: "Relieving and experience letter" };
const STATES: Record<string, string> = { draft: "Draft", review: "Waiting for approval", approved: "Approved, to issue", issued: "Issued", superseded: "Superseded", rejected: "Rejected", dropped: "Dropped" };
/** Filled in by HQ, never typed: the company, the signatory from Settings, and the date and reference given on issue. */
const AUTO = ["company_name", "signatory_name", "signatory_title", "date", "ref"];
const LABELS: Record<string, string> = { name: "Name", designation: "Designation", department: "Department", joining_date: "Joining date", salary_month: "Salary a month", effective_date: "Effective date", last_working_date: "Last working day", new_designation: "New designation", new_salary_month: "New salary a month", employee_code: "Employee code", company_name: "Company name", signatory_name: "Signatory's name", signatory_title: "Signatory's title", date: "Date of issue", ref: "Reference number" };
const label = (k: string) => LABELS[k] || (k[0].toUpperCase() + k.slice(1)).replace(/_/g, " "), RE = /\{\{\s*([a-z][a-z0-9_]*)\s*\}\}/g;
const holes = (body: string) => [...new Set([...String(body).matchAll(RE)].map((m) => m[1]))], show = (v: any) => (isDate(v) ? nice(v) : String(v ?? "").trim());
const fill = (body: string, vals: Row, gap: (k: string) => string) => String(body).replace(RE, (_, k) => show(vals[k]) || gap(k));
const company = async (q: Q) => ((await setting<Company>(q, "company")) || {}) as Company, signatory = async (q: Q) => { const s = await setting<Row>(q, "signatory"); return s && String(s.name || "").trim() && String(s.title || "").trim() ? { name: String(s.name).trim(), title: String(s.title).trim() } : null; };
/** The wording this letter is written from. Once the CEO has approved the letter it keeps the version they read, so a template changed later never changes it. */
const wording = async (q: Q, l: Row) => (l.template_id && ["approved", "issued", "superseded"].includes(l.state) ? q.one("select * from letter_template where id=$1", [l.template_id]) : tplOf(q, l.template_root));
export const rupees = (p: number) => `Rs. ${Math.round(p / 100).toLocaleString("en-IN")}`;
const href = (id: string) => `/w/HR/letters?l=${id}`, ist = (t: any) => new Date(new Date(t).getTime() + 330 * 60_000).toISOString().slice(0, 10);
const hrOk = (me: Me, l: Row) => seesHr(me) && (me.ceo || !l.person_id || l.person_id !== me.id);
/** HR and the CEO work on letters. A letter about the HR head is handled by the CEO. */
const hrFor = (c: Ctx, l: Row) => { if (c.sys) return; if (!seesHr(c.me)) throw denied("HR and the CEO look after letters."); if (!hrOk(c.me, l)) throw denied("A letter about you is handled by the CEO."); };
const row = async (q: Q, id: string, lock = false) => { const r = isId(id) && (await q.one(`select * from letter where id=$1${lock ? " for update" : ""}`, [id])); if (!r) throw missing("That letter doesn't exist."); return r; };
/** The wording a letter is written from: the approved version of its template, or the draft while none is approved yet. */
const tplOf = async (q: Q, root: string) => q.one("select * from letter_template where root_id=$1 and state in ('approved','draft') order by state='approved' desc, version desc limit 1", [root]);

/* ───────── what goes into a letter */
/** What HQ already knows about the person or candidate a letter is for. Pay is read only for someone who may see it. */
/** Letters about leaving go to the personal address, because the work one is closed when someone leaves. */
const LEAVING = ["relieving", "experience", "relieving_experience"];
async function known(q: Q, me: Me, o: { person_id?: string | null; candidate_id?: string | null; type?: string }, sys = false) {
  if (o.person_id) { const p = isId(o.person_id) && (await q.one("select p.id, p.name, p.title, p.email, p.joined_on, p.left_on, p.status, p.employee_code, (select personal_email from person_private where person_id=p.id) personal_email, (select string_agg(d.name, ', ' order by d.pos) from department d where d.code=any(p.depts) and d.code<>'LEAD') dept from person p where p.id=$1", [o.person_id])); if (!p) throw bad("Choose the person this letter is for.", "person_id");
    const pay = sys || seesHr(me) ? (await q.one("select salary_month from person_private where person_id=$1", [p.id]))?.salary_month : null;
    return { to_name: p.name as string, to_email: ((p.status !== "active" || LEAVING.includes(o.type || "") ? p.personal_email || p.email : p.email) || null) as string | null, fields: { name: p.name, designation: p.title || "", department: p.dept || "", joining_date: p.joined_on || "", last_working_date: p.left_on || "", employee_code: p.employee_code || "", salary_month: pay > 0 ? rupees(pay) : "" } as Row }; }
  const k = isId(o.candidate_id) && (await q.one("select k.id, k.name, k.role, k.email, k.start_on, (select name from department where code=k.for_dept) dept from candidate k where k.id=$1", [o.candidate_id])); if (!k) throw bad("Choose the person this letter is for.", "person_id");
  return { to_name: k.name as string, to_email: (k.email || null) as string | null, fields: { name: k.name, designation: k.role || "", department: k.dept || "", joining_date: k.start_on || "" } as Row };
}
const tidy = (f: any): Row => Object.fromEntries(Object.entries(f && typeof f === "object" && !Array.isArray(f) ? f : {}).filter(([k, v]) => /^[a-z][a-z0-9_]{0,40}$/.test(k) && !AUTO.includes(k) && ["string", "number"].includes(typeof v)).map(([k, v]) => [k, String(v).trim().slice(0, 500)]));
const autoOf = async (q: Q, l: Row) => { const co = await company(q), s = await signatory(q); return { company_name: co.name || "", signatory_name: s?.name || "", signatory_title: s?.title || "", date: (l.issued_on || today()) as string, ref: (l.ref || "") as string }; };
/** Everything that still stops this letter from being approved or issued, in words HR can act on. Empty when it is ready. */
async function blockers(q: Q, l: Row): Promise<string[]> {
  const t = await wording(q, l), out: string[] = [], a = await autoOf(q, l); if (!t) return ["Its template no longer exists. Choose another template."];
  if (t.state === "draft") out.push(`The template "${t.name}" is not approved yet. The CEO approves it under Templates.`);
  const empty = holes(t.body).filter((k) => !AUTO.includes(k) && !show((l.fields || {})[k])); if (empty.length) out.push(`Not filled in: ${empty.map(label).join(", ")}.`);
  const odd = [["The template's wording", t.body], ["The name", l.to_name], ...holes(t.body).map((k) => [label(k), (l.fields || {})[k] ?? (a as Row)[k]])].filter(([, v]) => unprintable(v)).map(([k]) => k);
  if (odd.length) out.push(`Written in a script the PDF can't print yet: ${[...new Set(odd)].join(", ")}. Type it in English letters.`);
  if (!a.company_name) out.push("The company name is not set in Settings."); if (!a.signatory_name) out.push("No signatory is set. The CEO sets the signatory's name and title under Templates.");
  return out;
}
/** These are written to the person, so they carry who it is and where they live. The others are certificates for whoever reads them. */
const ADDRESSED = ["offer", "revised_offer", "appointment", "confirmation", "increment", "promotion", "probation", "relieving"];
async function addressee(q: Q, l: Row, d: Page) {
  const p = l.person_id ? await q.one("select p.employee_code, x.address from person p left join person_private x on x.person_id=p.id where p.id=$1", [l.person_id]) : null;
  if (ADDRESSED.includes(l.type)) { if (l.to_name) d.cards([{ label: "To", name: l.to_name, lines: [p?.employee_code && `Employee ID ${p.employee_code}`, p?.address] }]); }
  else if (p?.employee_code) { d.kv([["Employee ID", p.employee_code]]); d.y += 6; }
}
/** A print of everything the CEO reads before approving. An approval that carries an older print is refused. The date is left out: it is given on issue. */
async function stampOf(q: Q, l: Row) {
  const t = await wording(q, l), a = await autoOf(q, l);
  return createHash("sha256").update(JSON.stringify([l.id, l.type, t?.id, t?.body, Object.entries(l.fields || {}).sort(([x], [y]) => (x < y ? -1 : 1)), l.to_name, a.company_name, a.signatory_name, a.signatory_title])).digest("hex").slice(0, 32);
}
/** A letter's wording and, under it, who signs. The last lines are carried over with the signature, so it is never on a page of its own. */
const write = (d: Page, body: string, who: Parameters<Page["sign"]>[0]) => { d.para(body, { s: 10.5, gap: 4, keep: d.signHeight(who) }); d.sign(who); };
/** The letter as a PDF. Until it is issued it carries a DRAFT mark, and anything not filled in is shown in square brackets. */
async function letterPdf(q: Q, l: Row, final = false, signed?: { image: Buffer; note: string }) {
  const t = await wording(q, l), a = await autoOf(q, l), d = page(await company(q), { title: LETTERS[l.type], ref: l.ref || "Given when issued", date: a.date, confidential: "Confidential. Meant only for the person named in this letter.", stamp: final ? undefined : "DRAFT" });
  await addressee(q, l, d); write(d, fill(t?.body || "", { ...l.fields, ...a }, (k) => `[${label(k)}]`), { name: a.signatory_name || "[Signatory not set]", title: a.signatory_title, ...signed }); return finish(d);
}

/* ───────── letters */
/** Starts a letter as a draft. Other modules call this (an offer from Hiring, an increment from Growth, exit letters); HR finishes it on the Letters page. */
export async function draftLetter(c: Ctx, o: { type: string; person_id?: string | null; candidate_id?: string | null; fields?: Row; template?: string; replaces_id?: string | null }): Promise<{ id: string }> {
  const who = { person_id: o.person_id || null, candidate_id: o.person_id ? null : o.candidate_id || null }; hrFor(c, who); if (!Object.hasOwn(LETTERS, o.type)) throw bad("Choose the kind of letter.", "type");
  const k = await known(c, c.me, { ...who, type: o.type }, c.sys), t = o.template ? isId(o.template) && (await tplOf(c, o.template)) : await c.one("select * from letter_template where type=$1 and state in ('approved','draft') order by state='approved' desc, created_at, version desc limit 1", [o.type]);
  if (!t || t.type !== o.type) throw bad(`There is no template for this kind of letter (${LETTERS[o.type].toLowerCase()}). Add one under Templates.`, "template");
  if (o.replaces_id) { const old = await row(c, o.replaces_id, true); if (old.state !== "issued" || old.person_id !== who.person_id || old.candidate_id !== who.candidate_id) throw bad("Only an issued letter to the same person can be replaced."); const going = await c.one("select key from letter where replaces_id=$1 and state in ('draft','review','approved')", [old.id]); if (going) throw bad(`${going.key} is already being written to replace this letter.`); }
  const r = (await c.one("insert into letter(key,type,person_id,candidate_id,to_name,to_email,template_root,fields,replaces_id,created_by,sample) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id, key", [await nextKey(c, "LT"), o.type, who.person_id, who.candidate_id, k.to_name, k.to_email, t.root_id, JSON.stringify({ ...k.fields, ...tidy(o.fields) }), o.replaces_id || null, c.me.id, c.sample]))!;
  await audit(c, o.replaces_id ? "started a replacement letter" : "drafted a letter", "letter", r.id, `${LETTERS[o.type]}: ${k.to_name}`, o.replaces_id ? { replaces: o.replaces_id } : null); c.touched.add("letter"); return { id: r.id };
}
/** A candidate who joined: their letters move to their employee record, and an issued offer letter is filed in their documents. The frozen PDFs themselves do not change. */
export async function adoptLetters(c: Ctx, candidate: string, person: string) {
  for (const l of await c.q("select * from letter where candidate_id=$1 and person_id is null order by created_at", [candidate])) { let paper: string | null = null;
    if (l.file_id && ["issued", "superseded"].includes(l.state)) { paper = (await c.one("insert into paper(key,stage,owner_id,created_by,sample,title,person_id,type,issued_on,checked_by,closed_at) values($1,'verified',$2,$3,$4,$5,$6,'Offer letter',$7,$8,hq_now()) returning id", [await nextKey(c, "DC"), await headOf(c, "HR"), c.me.id, c.sample, `${LETTERS[l.type]} ${l.ref}${l.state === "superseded" ? " (superseded)" : ""}`, person, l.issued_on, l.issued_by]))!.id; await c.q("update file set kind='paper', ref_id=$2 where id=$1", [l.file_id, paper]); c.touched.add("paper"); }
    await c.q("update letter set person_id=$2, candidate_id=null, paper_id=coalesce($3, paper_id) where id=$1", [l.id, person, paper]); }
  c.touched.add("letter");
}
async function editLetter(c: Ctx, id: string, b: Row) {
  const l = await row(c, id, true); hrFor(c, l); if (l.state !== "draft") throw bad("Only a draft can be changed. Take it back to draft first.");
  let root = l.template_root; if (b.template && b.template !== root) { const t = isId(b.template) && (await tplOf(c, b.template)); if (!t || t.type !== l.type) throw bad("Choose a template for this kind of letter.", "template"); root = t.root_id; }
  await c.q("update letter set fields=$2, template_root=$3, updated_at=hq_now() where id=$1", [id, JSON.stringify(b.fields === undefined ? l.fields : tidy(b.fields)), root]); await audit(c, "changed", "letter", id, `${LETTERS[l.type]}: ${l.to_name}`); c.touched.add("letter");
}
/** draft > review (HR sends) > approved (the CEO) > issued (HR). Sent back or taken back returns it to draft. */
async function step(c: Ctx, id: string, to: string, b: Row = {}) {
  const l = await row(c, id, true), name = `${LETTERS[l.type]}: ${l.to_name}`, stop = async () => { const no = await blockers(c, l); if (no.length) { const e: any = bad(no.join(" "), "missing"); e.more = { missing: no }; throw e; } };
  if (to === "send") { hrFor(c, l); if (l.state !== "draft") throw bad("This letter has already been sent for approval."); await c.q("update letter set state='review', sent_back=null, updated_at=hq_now() where id=$1", [id]); await notify(c, await ceoId(c), `Letter to approve: ${name}`, { href: href(id), level: "act" }); await audit(c, "sent for approval", "letter", id, name); }
  else if (to === "approve") {
    // The CEO themself, not a Super Admin standing in for them.
    if (!c.sys && !(await isCeo(c, c.me))) throw denied("Only the CEO approves letters.");
    if (l.state !== "review" && !(l.state === "draft" && (l.created_by === c.me.id || c.sys))) throw bad("This letter isn't waiting for approval."); await stop();
    const stamp = await stampOf(c, l); if (!c.sys && b.stamp !== stamp) throw bad("This letter changed since you opened it. Read it again, then approve.", "stamp");
    const hr = await headOf(c, "HR"), used = (await wording(c, l))!, signed = c.sys ? null : await liveSignature(c);
    await c.q("update letter set state='approved', template_id=$3, approved_by=$2, approved_at=hq_now(), approved_stamp=$4, sent_back=null, updated_at=hq_now() where id=$1", [id, c.me.id, used.id, stamp]);
    await audit(c, "approved", "letter", id, name, { template: used.id, version: used.version, stamp, signature: signed?.id ?? null });
    if (signed) await issue(c, { ...l, template_id: used.id, state: "approved" }, name, signed);
    await notify(c, l.person_id === hr ? null : hr, signed ? `Signed and issued: ${name}` : `Approved, ready to issue: ${name}`, { href: href(id) });
  }
  else if (to === "reject") {
    if (!(await isCeo(c, c.me))) throw denied("Only the CEO rejects letters."); if (l.state !== "review") throw bad("This letter isn't waiting for approval.");
    const why = String(b.why || "").trim().slice(0, 300); if (why.length < 3) throw bad("Say why it is rejected.", "why");
    await c.q("update letter set state='rejected', sent_back=$2, updated_at=hq_now() where id=$1", [id, why]);
    await notify(c, l.created_by, `Letter rejected: ${name}`, { detail: why, href: href(id) }); await audit(c, "rejected", "letter", id, name, { why });
  }
  else if (to === "back") { const why = String(b.why || "").trim().slice(0, 300), own = l.state === "review" && l.created_by === c.me.id; if (!["review", "approved"].includes(l.state)) throw bad("This letter is not waiting for anything."); const boss = await isCeo(c, c.me); if (!boss) { if (!own) throw denied("The CEO sends a letter back."); hrFor(c, l); } else if (!own && why.length < 3) throw bad("Say what should change.", "why");
    await c.q("update letter set state='draft', template_id=null, approved_by=null, approved_at=null, sent_back=$2, updated_at=hq_now() where id=$1", [id, why || null]); await notify(c, l.created_by, `Letter sent back: ${name}`, { detail: why, href: href(id), level: "act" }); await audit(c, why ? "sent back" : "took back", "letter", id, name, why ? { why } : null); }
  else if (to === "drop") { hrFor(c, l); if (!["draft", "review", "approved"].includes(l.state)) throw bad("An issued letter stays on record. Reissue it if it needs to change."); await c.q("update letter set state='dropped', updated_at=hq_now() where id=$1", [id]); await audit(c, "dropped", "letter", id, name); }
  else if (to === "issue") {
    hrFor(c, l); if (l.state !== "approved") throw bad(l.state === "issued" ? "This letter has already been issued." : "The CEO approves a letter before it is issued."); await stop(); if (l.approved_stamp && l.approved_stamp !== (await stampOf(c, l))) throw bad("The company name or signatory changed after the CEO approved this. Send it back and ask for approval again.");
    await issue(c, l, name);
  } else throw missing("That page doesn't exist."); c.touched.add("letter"); return { state: (await c.one("select state from letter where id=$1", [id]))!.state as string };
}
/** Gives the letter its reference and date and keeps the PDF as it is. `signed` is passed only by the CEO's own approval. */
async function issue(c: Ctx, l: Row, name: string, signed?: { id: string; image: Buffer } | null) {
  const id = l.id as string;
    const t = (await wording(c, l))!, ref = await nextKey(c, "LTR"), on = today(), pdf = await letterPdf(c, { ...l, ref, issued_on: on }, true, signed ? { image: signed.image, note: `Approved in Skilido HQ on ${nice(on)}` } : undefined), f = await addFile(c, `${LETTERS[l.type]} ${ref}.pdf`, pdf); let paper: string | null = null;
    // the same file is the person's copy: it sits in their document folder as a checked document, and is not stored twice
    if (l.person_id) { paper = (await c.one("insert into paper(key,stage,owner_id,created_by,sample,title,person_id,type,issued_on,checked_by,closed_at) values($1,'verified',$2,$3,$4,$5,$6,$7,$8,$3,hq_now()) returning id", [await nextKey(c, "DC"), await headOf(c, "HR"), c.me.id, c.sample, `${LETTERS[l.type]} ${ref}`, l.person_id, ["offer", "revised_offer"].includes(l.type) ? "Offer letter" : l.type === "appointment" ? "Appointment letter" : ["employment", "relieving", "experience", "relieving_experience"].includes(l.type) ? "Certificate" : "Other", on]))!.id; c.touched.add("paper"); }
    await c.q("update file set kind=$2, ref_id=$3 where id=$1", [f.id, paper ? "paper" : "letter", paper || id]); await c.q("update letter set state='issued', ref=$2, issued_on=$3, issued_by=$4, file_id=$5, paper_id=$6, template_id=$7, signature_id=$8, updated_at=hq_now() where id=$1", [id, ref, on, c.me.id, f.id, paper, t.id, signed?.id ?? null]);
    if (l.replaces_id) { const old = await c.one("update letter set state='superseded', updated_at=hq_now() where id=$1 and state='issued' returning id, ref, paper_id", [l.replaces_id]); if (old) { if (old.paper_id) await c.q("update paper set title=title||' (superseded)', updated_at=hq_now() where id=$1 and title not like '%(superseded)'", [old.paper_id]); await audit(c, "superseded", "letter", old.id, `${old.ref} replaced by ${ref}`, { by: id }); } }
    if (l.person_id) await notify(c, l.person_id, `${LETTERS[l.type]} issued to you`, { detail: `Reference ${ref}. It is in your documents.`, href: "/me/documents" }); await audit(c, "issued", "letter", id, `${name}, ${ref}`, { ref, template: t.id, version: t.version, signed: !!signed });
}
/** A changed or corrected letter is a new letter linked to the one it replaces. The old one stays, and is marked superseded when the new one is issued. */
async function reissue(c: Ctx, id: string, b: Row) { const l = await row(c, id, true); hrFor(c, l); if (l.state !== "issued") throw bad(l.state === "superseded" ? "This letter has already been replaced." : "Only an issued letter can be reissued."); const type = Object.hasOwn(LETTERS, b.type) ? b.type : l.type; return draftLetter(c, { type, person_id: l.person_id, candidate_id: l.candidate_id, fields: { ...l.fields, ...tidy(b.fields) }, template: type === l.type ? l.template_root : undefined, replaces_id: l.id }); }
const listSql = "select l.id, l.key, l.type, l.state, l.to_name, l.person_id, l.candidate_id, l.ref, l.issued_on, l.created_at, l.updated_at, l.replaces_id, l.emailed_at, l.sent_back, p.name by_name, o.ref replaces_ref, (select n.id from letter n where n.replaces_id=l.id and n.state not in ('dropped','rejected') order by n.created_at desc limit 1) replaced_by from letter l left join person p on p.id=l.created_by left join letter o on o.id=l.replaces_id";
const shape = (l: Row): Row => ({ ...l, label: LETTERS[l.type], status: STATES[l.state], src: `/api/letters/${l.id}/pdf` });
async function list(q: Q, me: Me) {
  if (!seesHr(me)) throw denied("HR and the CEO look after letters."); const rows = (await q.q(`${listSql} where l.state<>'dropped' order by array_position(array['review','approved','draft','issued','superseded','rejected'], l.state), l.updated_at desc limit 500`)).map(shape), m = monthStart();
  return { rows, sum: { drafts: rows.filter((r) => r.state === "draft").length, review: rows.filter((r) => r.state === "review").length, approved: rows.filter((r) => r.state === "approved").length, issued_month: rows.filter((r) => ["issued", "superseded"].includes(r.state) && r.issued_on >= m).length }, types: Object.entries(LETTERS), states: Object.entries(STATES).filter(([k]) => k !== "dropped"), templates: await templates(q, me, true), signatory: await signatory(q),
    people: await q.q("select id, name, title, status from person order by status, name"), candidates: await q.q("select id, name, role, stage from candidate where stage<>'not_selected' order by created_at desc limit 300"), can: { approve: me.ceo, mail: mailReady() } };
}
async function open(q: Q, me: Me, id: string) {
  if (!seesHr(me)) throw denied("HR and the CEO look after letters."); const l = (await q.one(`${listSql} where l.id=$1`, [isId(id) ? id : null])) as Row | undefined; if (!l) throw missing("That letter doesn't exist."); const full = await row(q, id); const t = await wording(q, full), ok = hrOk(me, full), live = !["issued", "superseded", "dropped"].includes(full.state), used = full.template_id ? await q.one("select id, name, version, state, body from letter_template where id=$1", [full.template_id]) : t;
  const now = full.person_id || full.candidate_id ? await known(q, me, full) : null, boss = await isCeo(q, me), signs = boss && !!(await q.one("select 1 from signature where removed_at is null"));
  return { ...shape(l), stamp: await stampOf(q, full), signs, fields: full.fields, mail_to: now?.to_email || full.to_email, body: used?.body || "", template: used ? { id: used.id, root: full.template_root, name: used.name, version: used.version, state: used.state } : null, holes: holes(used?.body || "").filter((k) => !AUTO.includes(k)), labels: LABELS, auto: await autoOf(q, full), missing: live ? await blockers(q, full) : [],
    history: await q.q("select a.at, a.action, a.detail, p.name who from audit a left join person p on p.id=a.actor_id where a.kind='letter' and a.record_id=$1 order by a.id", [id]),
    can: { edit: ok && full.state === "draft", send: ok && full.state === "draft", approve: boss && (full.state === "review" || (full.state === "draft" && full.created_by === me.id)), reject: boss && full.state === "review", back: (boss && ["review", "approved"].includes(full.state)) || (ok && full.state === "review" && full.created_by === me.id), issue: ok && full.state === "approved", reissue: ok && full.state === "issued" && !l.replaced_by, drop: ok && live, email: ok && full.state === "issued" && mailReady() && !full.sample } };
}
/** GET /letters/start: what a new letter would open with, before anything is saved. */
async function start(q: Q, me: Me, o: Row) { if (!seesHr(me)) throw denied("HR and the CEO look after letters."); const k = await known(q, me, { person_id: o.person, candidate_id: o.candidate }), t = isId(o.template) ? await tplOf(q, o.template) : null; return { ...k, body: t?.body || "", holes: holes(t?.body || "").filter((x) => !AUTO.includes(x)), labels: LABELS, auto: await autoOf(q, {}) }; }
/** The letters of one person, for their profile: the person sees what was issued to them; HR and the CEO see every letter and its state. */
export async function lettersForPerson(q: Q, me: Me, person: string): Promise<Row | null> {
  if (!isId(person) || (person !== me.id && !seesHr(me))) return null; const rows = await q.q("select id, key, type, state, ref, issued_on, created_at from letter where person_id=$1 and state=any($2::text[]) order by coalesce(issued_on, (created_at at time zone 'Asia/Kolkata')::date) desc, created_at desc", [person, seesHr(me) ? ["draft", "review", "approved", "issued", "superseded"] : ["issued", "superseded"]]);
  return rows.length ? { rows: rows.map((r) => ({ id: r.id, key: r.key, type: r.type, label: LETTERS[r.type], state: r.state, status: STATES[r.state], ref: r.ref, date: r.issued_on || ist(r.created_at), src: `/api/letters/${r.id}/pdf` })) } : null;
}
/** One person's payslips as documents for the preview, newest first: their own once each month is paid, and for HR and the CEO at any stage. */
export async function payslipsForPerson(q: Q, me: Me, person: string) {
  if (!isId(person) || (person !== me.id && !seesHr(me))) throw denied("Payslips open for the person they belong to, HR and the CEO.");
  const rows = await q.q("select s.person_id, s.net, p.name, r.id, r.month, r.stage, r.paid_on from payslip s join payroll r on r.id=s.payroll_id join person p on p.id=s.person_id where s.person_id=$1 and ($2 or r.stage='paid') order by r.month desc limit 60", [person, seesHr(me)]); return { docs: rows.map((r) => slipDoc(r, monthName(r.month))) };
}

/* ───────── templates */
async function templates(q: Q, me: Me, brief = false) { if (!seesHr(me)) throw denied("HR and the CEO look after letter templates."); const rows = await q.q("select t.id, t.root_id, t.version, t.type, t.name, t.state, t.note, t.updated_at, t.approved_at, a.name approved_by_name, c.name by_name" + (brief ? "" : ", t.body") + " from letter_template t left join person a on a.id=t.approved_by left join person c on c.id=t.created_by where t.state in ('approved','draft') order by array_position($1::text[], t.type), t.name, t.version", [Object.keys(LETTERS)]); return rows.map((t) => ({ ...t, label: LETTERS[t.type], ...(brief ? {} : { holes: holes(t.body) }) })); }
/** Adds a template, or changes one. Changing an approved template makes a new draft version; the approved one stays in use until the CEO approves the new one. */
async function saveTemplate(c: Ctx, b: Row, id?: string) {
  if (!seesHr(c.me)) throw denied("HR and the CEO look after letter templates."); const name = String(b.name || "").trim().slice(0, 120), body = String(b.body || "").replace(/\r\n/g, "\n").trim(); if (!name) throw bad("Give the template a name.", "name"); if (body.length < 20) throw bad("Write the letter's wording.", "body"); if (body.length > 12_000) throw bad("That is too long for one letter.", "body");
  if (!id) { if (!Object.hasOwn(LETTERS, b.type)) throw bad("Choose the kind of letter.", "type"); const r = (await c.one("insert into letter_template(id,root_id,type,name,body,created_by,sample) select g, g, $1, $2, $3, $4, $5 from (select gen_random_uuid() g) x returning id", [b.type, name, body, c.me.id, c.sample]))!; await audit(c, "added a template", "letter_template", r.id, name); c.touched.add("letter"); return { id: r.id as string, version: 1 }; }
  const t = isId(id) && (await c.one("select * from letter_template where id=$1 for update", [id])); if (!t) throw missing("That template doesn't exist."); if (t.state === "retired") throw bad("This version has been replaced. Change the current one.");
  const draft = t.state === "draft" ? t : await c.one("select * from letter_template where root_id=$1 and state='draft' for update", [t.root_id]);
  if (draft) { await c.q("update letter_template set name=$2, body=$3, updated_at=hq_now() where id=$1", [draft.id, name, body]); await audit(c, "changed a template", "letter_template", draft.id, name, { version: draft.version }); c.touched.add("letter"); return { id: draft.id as string, version: draft.version as number }; }
  const v = (await c.one("select max(version)+1 v from letter_template where root_id=$1", [t.root_id]))!.v, r = (await c.one("insert into letter_template(root_id,version,type,name,body,created_by,sample) values($1,$2,$3,$4,$5,$6,$7) returning id", [t.root_id, v, t.type, name, body, c.me.id, c.sample]))!; await notify(c, await ceoId(c), `Template changed, to approve: ${name}`, { href: "/w/HR/letters?v=templates", level: "act" }); await audit(c, "changed a template", "letter_template", r.id, name, { version: v, was: t.id }); c.touched.add("letter"); return { id: r.id as string, version: v as number };
}
async function approveTemplate(c: Ctx, id: string) { if (!c.me.ceo && !c.sys) throw denied("Only the CEO approves a template."); const t = isId(id) && (await c.one("select * from letter_template where id=$1 for update", [id])); if (!t) throw missing("That template doesn't exist."); if (t.state !== "draft") throw bad("This version is not waiting for approval."); await c.q("update letter_template set state='retired', updated_at=hq_now() where root_id=$1 and state='approved'", [t.root_id]); await c.q("update letter_template set state='approved', note='', approved_by=$2, approved_at=hq_now(), updated_at=hq_now() where id=$1", [id, c.me.id]); await audit(c, "approved a template", "letter_template", id, t.name, { version: t.version }); c.touched.add("letter"); }
/** A draft version nobody wants is removed. The approved version, and every issued letter, is untouched. */
async function dropTemplate(c: Ctx, id: string) { if (!seesHr(c.me)) throw denied("HR and the CEO look after letter templates."); const t = isId(id) && (await c.one("select * from letter_template where id=$1 for update", [id])); if (!t) throw missing("That template doesn't exist."); if (t.state !== "draft") throw bad("Only a draft version can be removed."); if (t.version === 1 && (await c.one("select 1 from letter where template_root=$1 and state in ('draft','review','approved') limit 1", [t.root_id]))) throw bad("Letters are being written from this template. Finish or drop them first."); await c.q("delete from letter_template where id=$1", [id]); await audit(c, "removed a draft template", "letter_template", id, t.name, { version: t.version }); c.touched.add("letter"); }
/** A template on the letterhead with its blanks showing, so its wording can be read as it will print. */
async function templatePdf(q: Q, id: string) { const t = isId(id) && (await q.one("select * from letter_template where id=$1", [id])); if (!t) throw missing("That template doesn't exist."); const a = await autoOf(q, {}), d = page(await company(q), { title: LETTERS[t.type], ref: "Given when issued", date: today(), stamp: t.state === "approved" ? undefined : "DRAFT" }); write(d, fill(t.body, { ...a, ref: "" }, (k) => `[${label(k)}]`), { name: a.signatory_name || "[Signatory not set]", title: a.signatory_title }); return finish(d); }

/* ───────── finance documents, each printed from its own record */
const amountCols = [{ h: "Particulars", w: 340 }, { h: "Amount (₹)", w: W - 340, a: "right" as const }];
const one = async (q: Q, sql: string, id: string) => { const r = isId(id) && (await q.one(sql, [id])); if (!r) throw missing(); return r; };
async function receiptPdf(q: Q, id: string) {
  const r = await one(q, "select x.*, i.number, i.bill_to, i.address, i.state, i.gstin, i.issued_on, i.total, i.paid, p.name by_name from receipt x join invoice i on i.id=x.invoice_id left join person p on p.id=x.by_id where x.id=$1", id), d = page(await company(q), { title: "Payment receipt", date: r.on_date });
  d.hero("Amount received", `₹ ${money(r.amount)}`, words(r.amount)); d.cards([{ label: "Received from", name: r.bill_to, lines: [r.address, r.state, r.gstin && `GSTIN ${r.gstin}`] }]); d.kv([["Against invoice", r.number], ["Invoice date", nice(r.issued_on)], ["Received on", nice(r.on_date)], ["How it was paid", r.mode], ["Payment reference", r.reference], ["Recorded by", r.by_name]]); d.y += 8;
  d.grid(amountCols, [[`Received by ${String(r.mode).toLowerCase()}`, money(r.amount)], ...(r.tds ? [["TDS kept back by the payer", money(r.tds)]] : [])], { foot: [[`Settled against ${r.number}`, money(r.amount + r.tds)]] }); d.y += 6; d.room(48); d.kv([["Invoice total", `₹ ${money(r.total)}`], [`Still to receive, as on ${nice(today())}`, `₹ ${money(r.total - r.paid)}`]]);
  return { file: await finish(d), name: `Receipt ${r.reference}.pdf` };
}
async function billPaymentPdf(q: Q, id: string) {
  const r = await one(q, "select x.*, b.key, b.title, b.vendor_ref, b.on_date bill_on, b.total, b.paid, v.name vendor, v.gstin, v.state, p.name by_name from bill_payment x join bill b on b.id=x.bill_id join vendor v on v.id=b.vendor_id left join person p on p.id=x.by_id where x.id=$1", id), d = page(await company(q), { title: "Payment acknowledgement", date: r.on_date });
  d.hero("Amount paid", `₹ ${money(r.amount)}`, words(r.amount)); d.cards([{ label: "Paid to", name: r.vendor, lines: [r.state, r.gstin && `GSTIN ${r.gstin}`] }]); d.kv([["For", r.title], ["Their bill number", r.vendor_ref], ["Our reference", r.key], ["Bill date", nice(r.bill_on)], ["Paid on", nice(r.on_date)], ["Payment reference", r.reference], ["Recorded by", r.by_name]]); d.y += 8;
  d.grid(amountCols, [["Paid from the bank", money(r.amount)], ...(r.tds ? [["TDS kept back", money(r.tds)]] : [])], { foot: [[`Settled against ${r.vendor_ref || r.key}`, money(r.amount + r.tds)]] }); d.y += 6; d.room(48); d.kv([["Bill total", `₹ ${money(r.total)}`], [`Still to pay, as on ${nice(today())}`, `₹ ${money(r.total - r.paid)}`]]);
  return { file: await finish(d), name: `Payment ${r.reference}.pdf` };
}
/** A claim opens for the person who asked, the people who approve it, Finance once it is approved, and the CEO: the same people as its side panel. */
async function claimRow(q: Q, me: Me, id: string) { const r = await one(q, "select r.*, p.name who, a.name account_name, b.name paid_by_name from request r join person p on p.id=r.requester_id left join account a on a.code=r.account left join person b on b.id=r.paid_by where r.id=$1 and r.type='expense'", id), steps = await q.q("select s.approver_id, s.decision, p.name from request_step s join person p on p.id=s.approver_id where s.request_id=$1 order by s.seq", [id]); if (!(me.ceo || r.requester_id === me.id || steps.some((s) => s.approver_id === me.id) || (seesMoney(me) && ["approved", "awaiting", "paid"].includes(r.stage)))) throw denied("This claim is for the person who asked, the people who approve it, and Finance."); return { r, steps }; }
async function claimPdf(q: Q, me: Me, id: string) {
  const { r, steps } = await claimRow(q, me, id); if (r.stage !== "paid") throw bad("This claim has not been paid yet, so there is no statement."); const d = page(await company(q), { title: "Reimbursement statement", ref: r.key, date: r.paid_on, confidential: true });
  d.hero("Amount paid back", `₹ ${money(r.amount)}`, words(r.amount)); d.cards([{ label: "Paid to", name: r.who }, { label: "Claim", name: r.key, lines: [r.account_name] }]); d.kv([["Claim", r.title], ["Details", r.detail], ["Cost head", r.account_name], ["Asked on", nice(ist(r.created_at))], ["Approved by", steps.filter((s) => s.decision === "approved").map((s) => s.name).join(", ")], ["Paid on", r.paid_on && nice(r.paid_on)], ["Payment reference", r.paid_ref], ["Paid by", r.paid_by_name], ["Receipt confirmed", r.received_at ? `Yes, on ${nice(ist(r.received_at))}` : ""]]); d.y += 8;
  d.grid(amountCols, [[r.title, money(r.amount)]], { foot: [["Paid back", money(r.amount)]] }); return { file: await finish(d), name: `Reimbursement ${r.key}.pdf` };
}
/** How a month's salary is shown as income, in parts per thousand. From the company's own salary slip; basic takes what rounding leaves. */
const SPLIT: [string, number][] = [["HRA", 75], ["Special allowance", 25], ["Conveyance", 25], ["Medical", 25]];
/** The body of the salary slip: who and which month, the days and leave behind it, then income beside deductions. */
async function paidInto(q: Q, person: string, on: string | null) {
  const at = "(coalesce(decided_at, sent_at) at time zone 'Asia/Kolkata')::date";
  // the account approved by the day it was paid; if the first one was added later, that first one
  const b = await q.one(`select sealed, bank_name, ifsc, account_last4, pan_last4 from pay_detail where person_id=$1 and state in ('current','replaced') order by ($2::date is null or ${at}<=$2::date) desc, case when $2::date is null or ${at}<=$2::date then coalesce(decided_at, sent_at) end desc nulls last, coalesce(decided_at, sent_at) limit 1`, [person, on]);
  return b ? { bank_name: b.bank_name, bank_last4: b.account_last4, pan_last4: b.pan_last4, ifsc: b.ifsc, uan: JSON.parse(openText(b.sealed)).uan as string } : null;
}
async function slipSheet(q: Q, d: Page, r: Row) {
  const x = (await q.one("select p.joined_on, x.pan_last4, x.bank_last4, x.bank_name from person p left join person_private x on x.person_id=p.id where p.id=$1", [r.person_id]))!;
  Object.assign(x, await paidInto(q, r.person_id, r.stage === "paid" ? r.paid_on : null));
  const from = r.month as string, to = new Date(Date.UTC(+from.slice(0, 4), +from.slice(5, 7), 0)).toISOString().slice(0, 10);
  const att = await q.q("select status from attendance where person_id=$1 and on_date between $2 and $3", [r.person_id, from, to]), attended = att.reduce((a, v) => a + (["present", "remote"].includes(v.status) ? 1 : v.status === "half" ? 0.5 : 0), 0);
  const taken = await q.q("select leave_type t, coalesce(sum(working_days(greatest(from_on,$2::date), least(to_on,$3::date))),0)::int n from request where requester_id=$1 and type='leave' and stage in ('approved','done') and from_on<=$3 and to_on>=$2 group by 1", [r.person_id, from, to]), used = (t: string) => Number(taken.find((v) => v.t === t)?.n || 0), left = await leaveLeft(q, r.person_id);
  let y = d.y; const W5 = [104, 146, 104, 73, 72], at = (i: number) => L + W5.slice(0, i).reduce((a, v) => a + v, 0), wide = (i: number, span: number) => W5.slice(i, i + span).reduce((a, n) => a + n, 0), said = (v: any) => (v === "" || v == null ? "-" : v);
  type Cell = { label?: boolean; c?: string; b?: boolean; a?: "left" | "right" | "center" };
  const cell = (i: number, span: number, h: number, v: any, o: Cell = {}) => { const w = wide(i, span), t = { s: 9, w: w - 16, b: o.b ?? o.label, c: o.c || (o.label ? NAVY : INK), a: o.a }; if (o.label) d.save().rect(at(i), y, w, h).fill(TINT).restore(); d.rect(at(i), y, w, h).lineWidth(0.6).strokeColor("#cfd6e6").stroke(); d.t(said(v), at(i) + 8, y + (h - d.tall(said(v), w - 16, t)) / 2 + 1, t); };
  const tall = (v: any, w: number, b = false) => d.tall(said(v), w - 16, { s: 9, b }) + 11;
  const mask = (v: any, n: string) => (v ? n + v : "");
  const facts: [string, any, string, any[]][] = [["Employee name", r.name, "Date of joining", [x.joined_on ? nice(x.joined_on) : ""]], ["Employee ID", r.employee_code, "Total working days", [Number(to.slice(8))]], ["Designation", r.title, "Days attended", [att.length ? attended : ""]], ["PAN", mask(x.pan_last4, "XXXXXX"), "Leaves", ["Casual", "Sick"]], ["Bank account no.", mask(x.bank_last4, "XXXX XXXX "), "Leaves taken", [used("Casual"), used("Sick")]], ["Bank name", x.bank_name, "Balance leaves", [left.Casual ?? "", left.Sick ?? ""]], ["IFSC", x.ifsc, "UAN", [x.uan || ""]]];
  for (const [a, av, b, bv] of facts) { const h = Math.max(24, tall(a, W5[0], true), tall(av, W5[1]), tall(b, W5[2], true), ...bv.map((v) => tall(v, bv.length === 1 ? wide(3, 2) : W5[3]))); d.y = y; y = d.room(h); cell(0, 1, h, a, { label: true }); cell(1, 1, h, av); cell(2, 1, h, b, { label: true }); if (bv.length === 1) cell(3, 2, h, bv[0], { a: "center" }); else bv.forEach((v, k) => cell(3 + k, 1, h, v, { a: "center", b: b === "Leaves" })); y += h; }
  d.y = y + 16; y = d.room(24 + 22 + 8 * 22 + 24);
  const half = W / 2, pair = (l: [string, any] | null, rr: [string, any] | null, o: { fill?: string; c?: string; b?: boolean } = {}) => { const t = { s: 9, b: o.b, c: o.c }, h = Math.max(22, ...[l, rr].map((v) => (v ? Math.max(d.tall(v[0], 148, t), d.tall(v[1], half - 174, t)) + 9 : 0))); [l, rr].forEach((v, k) => { const bx = L + k * half; if (o.fill) d.save().rect(bx, y, half, h).fill(o.fill).restore(); d.rect(bx, y, half, h).lineWidth(0.6).strokeColor("#cfd6e6").stroke(); d.moveTo(bx + 160, y).lineTo(bx + 160, y + h).stroke(); if (v) { const at = y + (h - d.tall(v[0], 148, t)) / 2 + 1; d.t(v[0], bx + 8, at, { ...t, w: 148 }); d.t(v[1], bx + 166, at, { ...t, w: half - 174, a: "right" }); } }); y += h; };
  ["Income", "Deductions"].forEach((h, k) => { d.save().rect(L + k * half, y, half, 24).fill(NAVY).restore(); d.t(h, L + k * half, y + 6, { b: 1, s: 10, c: "#ffffff", w: half, a: "center" }); }); y += 24;
  pair(["Particulars", "Amount (₹)"], ["Particulars", "Amount (₹)"], { fill: TINT, b: true, c: NAVY });
  const parts = SPLIT.map(([n, k]) => [n, Math.round((r.salary * k) / 1000)] as [string, number]), basic = r.salary - parts.reduce((a, v) => a + v[1], 0);
  const income: [string, string][] = [["Basic salary", basic] as [string, number], ...parts, ["PF (employer contribution)", 0] as [string, number], ["Attendance bonus", 0] as [string, number]].map(([n, v]) => [n, money(v)]);
  const why = [Number(r.unpaid_days) ? `${Number(r.unpaid_days)} unpaid` : "", r.late_cut ? `${r.late_marks} late` : ""].filter(Boolean).join(", ");
  const out: [string, string][] = [["PF (employee)", money(0)], ["PF (employer)", money(0)], ["Professional tax", money(0)], [why ? `Leave deduction (${why})` : "Leave deduction", money(r.cut)], ["Tax deducted", money(r.tax || 0)]];
  for (let i = 0; i < income.length; i++) pair(income[i], out[i] || null);
  pair(["Total", money(r.salary)], ["Total", money(r.cut + (r.tax || 0))], { fill: TINT, b: true });
  d.y = y + 16; d.x = L; d.hero("Net salary", `₹ ${money(r.net)}`, words(r.net));
}
/** A payslip opens for the person it belongs to once the salary is paid, and for HR and the CEO at any stage. */
async function payslipPdf(q: Q, me: Me, payroll: string, person: string) {
  if (!isId(payroll) || !isId(person)) throw missing(); if (person !== me.id && !seesHr(me)) throw denied("A payslip opens for the person it belongs to, HR and the CEO.");
  const r = await q.one("select s.*, r.month, r.stage, r.paid_on, p.name, p.title, p.employee_code, (select string_agg(d.name, ', ' order by d.pos) from department d where d.code=any(p.depts) and d.code<>'LEAD') dept from payslip s join payroll r on r.id=s.payroll_id join person p on p.id=s.person_id where s.payroll_id=$1 and s.person_id=$2", [payroll, person]); if (!r || (r.stage !== "paid" && !seesHr(me))) throw missing("That payslip doesn't exist yet.");
  const paid = r.stage === "paid", d = page(await company(q), { title: "Salary slip", date: paid ? r.paid_on : null, ref: monthName(r.month), confidential: "Confidential. Meant only for the employee named here.", stamp: paid ? undefined : r.stage === "approved" ? "NOT PAID" : "DRAFT" });
  await slipSheet(q, d, r);
  return { file: await finish(d), name: `Payslip ${monthName(r.month)} ${r.name}.pdf` };
}
async function proformaPdf(q: Q, id: string) { const r = await one(q, "select * from invoice where id=$1", id); if (r.stage !== "draft") throw bad("This invoice is approved. Open the tax invoice instead."); return { file: await invoicePdf(r, await q.q("select * from invoice_line where invoice_id=$1 order by pos", [id]), await company(q), { proforma: true }), name: `Proforma ${String(r.bill_to).slice(0, 40)}.pdf` }; }
const money1 = (me: Me) => { if (!seesMoney(me)) throw denied("This is for Finance and the CEO."); };
const doc = (name: string, src: string, sub: string, info: [string, any][], chip = name.replace(/\.pdf$/, "")) => ({ name, label: chip, src: `/api${src}`, save: `/api${src}?save=1`, sub, info: info.filter(([, v]) => v != null && v !== "").map(([k, value]) => ({ label: k, value: String(value) })) });
const slipDoc = (x: Row, chip = x.name) => ({ ...doc(`Payslip ${monthName(x.month)} ${x.name}.pdf`, `/doc/payslip/${x.id}/${x.person_id}/pdf`, `${x.name}, ${monthName(x.month)}`, [["For", x.name], ["Pay month", monthName(x.month)], ["Date", x.paid_on && nice(x.paid_on)], ["Net pay", inr(x.net)], ["State", x.stage === "paid" ? "Paid" : x.stage === "approved" ? "Approved, not yet paid" : "Draft"]], chip), net: x.net as number, month: x.month as string });
/** GET /doc/of/:kind/:id: the branded documents that exist for one record, for the buttons that open them. Each entry is a `Doc` for the preview. */
async function docsOf(q: Q, me: Me, kind: string, id: string) {
  if (!isId(id)) throw missing();
  if (kind === "invoice") { money1(me); const r = await one(q, "select * from invoice where id=$1", id), rec = await q.q("select * from receipt where invoice_id=$1 order by on_date, at", [id]); return { docs: [...(r.stage === "draft" ? [doc("Proforma invoice.pdf", `/doc/proforma/${id}/pdf`, `${r.bill_to}, ${inr(r.total)}`, [["For", r.bill_to], ["Amount", inr(r.total)], ["State", "Not approved. Not a tax invoice."]])] : []), ...rec.map((x) => doc(`Receipt ${x.reference}.pdf`, `/doc/receipt/${x.id}/pdf`, `${r.bill_to}, ${inr(x.amount)}`, [["Reference", x.reference], ["Date", nice(x.on_date)], ["Received from", r.bill_to], ["Invoice", r.number], ["Amount", inr(x.amount)], ["State", "Payment recorded"]]))] }; }
  if (kind === "bill") { money1(me); const r = await one(q, "select b.*, v.name vendor from bill b join vendor v on v.id=b.vendor_id where b.id=$1", id); return { docs: (await q.q("select * from bill_payment where bill_id=$1 order by on_date", [id])).map((x) => doc(`Payment ${x.reference}.pdf`, `/doc/bill-payment/${x.id}/pdf`, `${r.vendor}, ${inr(x.amount)}`, [["Reference", x.reference], ["Date", nice(x.on_date)], ["Paid to", r.vendor], ["Bill", r.vendor_ref || r.key], ["Amount", inr(x.amount)], ["State", "Payment recorded"]], `Acknowledgement ${x.reference}`)) }; }
  if (kind === "claim") { const { r } = await claimRow(q, me, id); return { docs: r.stage === "paid" ? [doc(`Reimbursement ${r.key}.pdf`, `/doc/claim/${id}/pdf`, `${r.who}, ${inr(r.amount)}`, [["Reference", r.key], ["Date", r.paid_on && nice(r.paid_on)], ["Paid to", r.who], ["Amount", inr(r.amount)], ["State", r.received_at ? "Paid and confirmed" : "Paid"]], "Reimbursement statement")] : [] }; }
  if (kind === "payroll") { const r = await one(q, "select * from payroll where id=$1", id), hr = seesHr(me), rows = hr || r.stage === "paid" ? await q.q("select s.person_id, s.net, p.name from payslip s join person p on p.id=s.person_id where s.payroll_id=$1 and ($2 or s.person_id=$3) order by p.name", [id, hr, me.id]) : []; return { docs: rows.map((x) => slipDoc({ ...x, id, month: r.month, stage: r.stage, paid_on: r.paid_on })) }; }
  if (kind === "entry") { money1(me); return { docs: [] }; } throw missing("That page doesn't exist.");
}

/* ───────── routes, follow-ups and sample records */
export function lettersRoutes(db: Db, get: Get, post: Post, app: any) {
  const id = (c: any, k = "id") => String(c.req.param(k) || "").toLowerCase(), pdf = (path: string, f: (me: Me, c: any) => Promise<{ file: Buffer; name: string }>) => app.get(path, async (c: any) => { const r = await f(c.get("me"), c); return sendPdf(c, r.file, r.name, !!c.req.query("save")); });
  // every PDF route says how many pages it has, including the ones other modules own
  app.use("*", async (c: any, next: () => Promise<void>) => { await next(); if (c.req.method === "GET" && c.req.path.endsWith("/pdf") && c.res?.status === 200 && String(c.res.headers.get("content-type")).startsWith("application/pdf") && !c.res.headers.get("x-pages")) { const n = pagesOf(Buffer.from(await c.res.clone().arrayBuffer())); if (n) c.res.headers.set("x-pages", String(n)); } });
  fileReaders.letter = async (_q, me) => seesHr(me);
  get("/doc/payslips/:person", (me, c) => payslipsForPerson(db, me, id(c, "person"))); get("/doc/of/:kind/:id", (me, c) => docsOf(db, me, id(c, "kind"), id(c)));
  pdf("/doc/receipt/:id/pdf", async (me, c) => { money1(me); return receiptPdf(db, id(c)); }); pdf("/doc/bill-payment/:id/pdf", async (me, c) => { money1(me); return billPaymentPdf(db, id(c)); }); pdf("/doc/proforma/:id/pdf", async (me, c) => { money1(me); return proformaPdf(db, id(c)); });
  pdf("/doc/claim/:id/pdf", (me, c) => claimPdf(db, me, id(c))); pdf("/doc/payslip/:payroll/:person/pdf", (me, c) => payslipPdf(db, me, id(c, "payroll"), id(c, "person")));
  get("/letters", (me) => list(db, me)); get("/letters/start", (me, c) => start(db, me, c.req.query())); get("/letters/templates", async (me) => ({ rows: await templates(db, me), types: Object.entries(LETTERS), labels: LABELS, auto: await autoOf(db, {}), signatory: await signatory(db), can: { approve: me.ceo, signatory: me.ceo } }));
  post("/letters/templates", (x, b) => saveTemplate(x, b)); post("/letters/templates/:id", (x, b, c) => saveTemplate(x, b, id(c)), "patch"); post("/letters/templates/:id/approve", (x, _, c) => approveTemplate(x, id(c))); post("/letters/templates/:id/drop", (x, _, c) => dropTemplate(x, id(c)));
  pdf("/letters/templates/:id/pdf", async (me, c) => { if (!seesHr(me)) throw denied("HR and the CEO look after letter templates."); return { file: await templatePdf(db, id(c)), name: "Template.pdf" }; });
  /** The signatory is a company detail: only the CEO sets who signs. Sending both empty clears it. */
  post("/letters/signatory", async (x, b) => { if (!x.me.ceo) throw denied("Only the CEO sets who signs letters."); const name = String(b.name || "").trim().slice(0, 120), title = String(b.title || "").trim().slice(0, 120); if (!name !== !title) throw bad("Give both the name and the title, or clear both.", name ? "title" : "name"); if (name) await x.q("insert into setting(key,value) values('signatory',$1) on conflict(key) do update set value=excluded.value", [JSON.stringify({ name, title })]); else await x.q("delete from setting where key='signatory'"); await audit(x, "changed setting", "setting", null, "signatory"); x.touched.add("setting"); x.touched.add("letter"); });
  get("/signature", async (me, c) => (c.get("real") ? { allowed: false } : signatureCard(db, me)));   // never while someone is looking through the CEO's screens
  post("/signature/remove", (x) => removeSignature(x));
  app.post("/signature", async (c: any) => { const b = Buffer.from(await c.req.arrayBuffer()); return c.json(await act(db, c.get("me") as Me, (x) => setSignature(x, b))); });
  post("/letters", (x, b) => draftLetter(x, { type: b.type, person_id: b.person_id, candidate_id: b.candidate_id, fields: b.fields, template: b.template })); get("/letters/:id", (me, c) => open(db, me, id(c))); post("/letters/:id", (x, b, c) => editLetter(x, id(c), b), "patch"); post("/letters/:id/reissue", (x, b, c) => reissue(x, id(c), b));
  /** Email goes out only on a click: this button, or the CEO ticking "also email it" while approving. Only an issued letter, and only when email is connected. */
  const email = async (me: Me, letter: string) => { const m = await act(db, me, async (x) => { const l = await row(x, letter, true); hrFor(x, l); if (l.state !== "issued") throw bad("Only an issued letter is emailed."); if (l.sample) throw bad("Sample workspace: nothing is sent."); if (!mailReady()) throw bad("Email isn't connected yet. Download the PDF and send it yourself."); const to = (l.person_id || l.candidate_id ? (await known(x, me, l)).to_email : null) || l.to_email; if (!to) throw bad(`There is no email address for ${l.to_name}. Add it to their record, or download the PDF and send it yourself.`); const co = await company(x), f = await readFile(x, l.file_id), mail = (await x.one("insert into mail(to_addr,subject,body,by_id,kind,letter_id,candidate_id,file_id,attachment_name) values($1,$2,$3,$4,'letter',$5,$6,$7,$8) returning *", [to, `${LETTERS[l.type]} ${l.ref}`, `Dear ${l.to_name},\n\nPlease find attached your ${LETTERS[l.type].toLowerCase()}, reference ${l.ref}.\n\n${co.name || ""}`.trim(), me.id, l.id, l.candidate_id || null, l.file_id, f.name]))!; await x.q("update letter set emailed_at=hq_now() where id=$1", [l.id]); await audit(x, "emailed", "letter", l.id, `${LETTERS[l.type]}: ${l.to_name}, ${l.ref}`, { to }); x.touched.add("letter"); return { mail, file: f.body, name: f.name }; }); return sendMail(db, m.mail, m.file, m.name); };
  app.post("/letters/:id/email", async (c: any) => c.json(await email(c.get("me") as Me, id(c))));
  /** Approval is its own change; a failed email never undoes it, and can be sent again from the letter. */
  app.post("/letters/:id/approve", async (c: any) => {
    const me = c.get("me") as Me, b = await c.req.json().catch(() => ({})), r = await act(db, me, (x) => step(x, id(c), "approve", b));
    if (!b.email || r.state !== "issued") return c.json(r);
    const mail: Row = await email(me, id(c)).catch((e: any) => ({ status: "failed", note: e.message })); return c.json({ ...r, mail: { status: mail.status, note: mail.note } });
  });
  post("/letters/:id/:to", (x, b, c) => step(x, id(c), id(c, "to"), b));
  /** An issued letter is the frozen file, for HR, the CEO and the person it was issued to. Before that it is drawn fresh, for HR and the CEO only. */
  pdf("/letters/:id/pdf", async (me, c) => { const l = await row(db, id(c)), done = ["issued", "superseded"].includes(l.state); if (!seesHr(me) && !(done && l.person_id === me.id)) throw missing("That letter doesn't exist."); if (done) { const f = await act(db, me, (x) => readFile(x, l.file_id)); return { file: f.body, name: f.name }; } if (l.state === "dropped") throw missing("That letter was dropped."); return { file: await letterPdf(db, l), name: `${LETTERS[l.type]} ${l.key} draft.pdf` }; });
}
/** Daily follow-ups, each told once a week: letters waiting for the CEO, and approved letters HR has not issued. Nothing is approved or issued here. */
export async function lettersJobs(c: Ctx) {
  const wk = span("week").key, ceo = await ceoId(c), hr = await headOf(c, "HR");
  for (const l of await c.q("select id, type, to_name from letter where state='review' and updated_at<hq_now()-interval '2 days'")) await notify(c, ceo, `Still waiting for your approval: ${LETTERS[l.type]}, ${l.to_name}`, { href: href(l.id), level: "act", key: `ltr:rev:${l.id}:${wk}` });
  for (const l of await c.q("select id, type, to_name, person_id from letter where state='approved' and updated_at<hq_now()-interval '2 days'")) await notify(c, l.person_id === hr ? ceo : hr, `Approved and not yet issued: ${LETTERS[l.type]}, ${l.to_name}`, { href: href(l.id), level: "act", key: `ltr:iss:${l.id}:${wk}` });
}
/** Sample workspace only: a few approved templates and letters at every stage, so the page has something to show. Real templates stay drafts until the CEO approves them. */
export async function lettersSample(c: Ctx) {
  if (!c.sample) return; const boss = (await c.one("select name, title from person where id=$1", [await ceoId(c)]))!; if (!(await signatory(c))) await c.q("insert into setting(key,value) values('signatory',$1) on conflict(key) do update set value=excluded.value", [JSON.stringify({ name: boss.name, title: boss.title || "Sample signatory" })]);
  for (const t of await c.q("select id from letter_template where state='draft' and type=any($1::text[])", [["offer", "appointment", "increment", "experience"]])) await approveTemplate(c, t.id);
  const ps = await c.q("select p.id, p.title, p.joined_on from person p where p.status='active' and not exists(select 1 from department d where d.head_id=p.id) order by p.name limit 5"), on = today(), more = (p: Row) => ({ designation: p.title || "Team member", joining_date: p.joined_on || on, salary_month: "Rs. 30,000" }), at = async (id: string, ...to: string[]) => { for (const t of to) await step(c, id, t); };
  if (ps[0]) await at((await draftLetter(c, { type: "appointment", person_id: ps[0].id, fields: more(ps[0]) })).id, "send", "approve", "issue");
  if (ps[1]) await at((await draftLetter(c, { type: "increment", person_id: ps[1].id, fields: { ...more(ps[1]), effective_date: on, new_salary_month: "Rs. 33,000" } })).id, "send", "approve");
  if (ps[2]) { const a = (await draftLetter(c, { type: "experience", person_id: ps[2].id, fields: { ...more(ps[2]), last_working_date: on } })).id; await at(a, "send", "approve", "issue"); await reissue(c, a, { fields: { designation: "Senior team member" } }); }
  if (ps[3]) await draftLetter(c, { type: "confirmation", person_id: ps[3].id, fields: more(ps[3]) });
  const k = await c.one("select id from candidate where stage in ('offer','interview') order by created_at desc limit 1"); if (k) await at((await draftLetter(c, { type: "offer", candidate_id: k.id, fields: { joining_date: on, salary_month: "Rs. 30,000" } })).id, "send");
}
