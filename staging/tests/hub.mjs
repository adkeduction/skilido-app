/* Phone hub (FLY, Bazaar, Club) against a fresh in-process staging server. Synthetic people; the learn-token
 * lookup is replaced by a stand-in so the tests don't depend on the deployed service.
 *   node staging/tests/hub.mjs   -> PASS/FAIL per check, writes staging/tests/results-hub.json */
import { createApp } from "../server.mjs";
import { writeFile } from "node:fs/promises";

const PEOPLE = {
  "tok-student": { id: "kid-1", role: "student", name: "Aarav Sharma", first: "Aarav", family: "kid-1", parentName: "Neha Sharma" },
  "tok-parent": { id: "par-1", role: "parent", name: "Neha Sharma", first: "Neha", family: "kid-1", child: { id: "kid-1", first: "Aarav", name: "Aarav Sharma" } },
  "tok-other-parent": { id: "par-2", role: "parent", name: "Ravi Kumar", first: "Ravi", family: "kid-9", child: { id: "kid-9", first: "Kabir", name: "Kabir Kumar" } },
  "tok-teacher": { id: "t-1", role: "teacher", name: "Ms. Priya" },
};
const { server } = await createApp({ hub: { persist: false, resolve: async (t) => PEOPLE[t] || null } });
await new Promise((r) => server.listen(0, r));
const BASE = `http://127.0.0.1:${server.address().port}`;
const results = []; const check = (name, ok, got) => { results.push({ name, pass: !!ok, got: ok ? undefined : got }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  -> " + JSON.stringify(got)}`); };
const call = async (tok, method, p, body) => { const r = await fetch(BASE + p, { method, headers: { ...(tok ? { "x-sk-learn": tok } : {}), ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => null) }; };
const get = (tok) => call(tok, "GET", "/api/hub"), act = (tok, b) => call(tok, "POST", "/api/hub/act", b);

check("no token -> 401", (await get(null)).status === 401);
check("teacher -> 403 (families only)", (await get("tok-teacher")).status === 403);
const S = (await get("tok-student")).body, Pa = (await get("tok-parent")).body;
check("student view: FLY + Bazaar, no Club", S.role === "student" && S.fly && !S.fly.readonly && S.bazaar.products.length > 0 && S.club === null, S && S.club);
check("parent view: Bazaar + Club, FLY read-only", Pa.role === "parent" && Pa.fly.readonly === true && Pa.club && Pa.club.experiences.length === 4, Pa && Pa.fly && Pa.fly.readonly);
check("contract version and stand-in source are stated", S.contract === "skilido-hub-2026-12" && S.source.fly === "stand-in");

// parents never write FLY
for (const t of ["fly.task.toggle", "fly.poll.vote", "fly.chat.send", "fly.product.add", "fly.order.done", "fly.canvas.fill", "bazaar.ask"]) {
  const r = await act("tok-parent", { type: t, id: "tt-1", option: "Yes", text: "hi", name: "Thing", items: { stamps: 1 } });
  check(`parent cannot ${t}`, r.status === 403 && r.body.error === "students_only", r);
}
// students never approve, pay or use the Club
for (const t of ["listing.decide", "bazaar.order.place", "club.book", "club.daily", "club.chat.send", "club.cheer", "club.ptm", "settings.set"]) {
  const r = await act("tok-student", { type: t, id: "marks", approve: true, items: { stamps: 1 }, pay: "upi", tickets: 2, i: 0, text: "hi", slot: "4:00 PM", key: "limit", value: 90 });
  check(`student cannot ${t}`, r.status === 403 && r.body.error === "parents_only", r);
}
check("unknown action refused", (await act("tok-student", { type: "drop.tables" })).status === 400);

// FLY task tick persists and pays stars
{ const before = S.fly.stars, r = await act("tok-student", { type: "fly.task.toggle", id: "tt-2" }), v = (await get("tok-student")).body;
  check("student ticks a team task; it persists with +20 stars", r.status === 200 && v.fly.tasks.find((x) => x.id === "tt-2").done && v.fly.stars === before + 20, v.fly.tasks); }
{ await act("tok-student", { type: "fly.poll.vote", option: "Not yet" }); await act("tok-student", { type: "fly.poll.vote", option: "Yes" }); const v = (await get("tok-student")).body;
  check("one vote per member (changing vote moves it)", v.fly.poll.mine === "Yes" && v.fly.poll.options[0].votes === 4 && v.fly.poll.options[1].votes === 1, v.fly.poll); }
{ await act("tok-student", { type: "fly.chat.send", text: "Price is <b>₹12</b>" }); const v = (await get("tok-student")).body, m = v.fly.chat[v.fly.chat.length - 1];
  check("team chat saved, markup stripped", m[0] === "me" && !m[1].includes("<"), m); }

// approval flow: pending listing -> parent approves -> live on the Bazaar for everyone in the family
check("child's listing starts waiting for a parent and is not on sale", Pa.approvals[0].status === "pending_guardian" && Pa.bazaar.products.find((p) => p.id === "marks").status === "pending_guardian", Pa.approvals);
{ const r = await act("tok-parent", { type: "listing.decide", id: "marks", approve: true }), v = (await get("tok-parent")).body, s2 = (await get("tok-student")).body;
  check("parent approves; listing goes live and the student sees it", r.status === 200 && v.approvals[0].status === "live" && v.bazaar.products.some((p) => p.id === "marks") && s2.approvals[0].status === "live", r); }
check("a decided listing can't be decided again", (await act("tok-parent", { type: "listing.decide", id: "marks", approve: false })).status === 409);
{ const other = (await get("tok-other-parent")).body; check("families are separate (other parent's child listing is their own)", other.approvals[0].child === "Kabir" && other.approvals[0].status === "pending_guardian", other.approvals); }

// checkout totals are computed on the server
{ const r = await act("tok-parent", { type: "bazaar.order.place", items: { stamps: 1, clips: 1 }, pay: "upi" });
  check("checkout under ₹300 adds ₹30 school delivery (90+60+30=180)", r.status === 200 && r.body.order.total === 180, r.body); }
{ const r = await act("tok-parent", { type: "bazaar.order.place", items: { stationery: 1, blocks: 1 }, pay: "school" });
  check("checkout over ₹300 has free delivery (240+240=480)", r.status === 200 && r.body.order.total === 480 && r.body.order.status === "placed", r.body); }
check("unknown or non-live products don't count", (await act("tok-parent", { type: "bazaar.order.place", items: { nope: 3 }, pay: "upi" })).status === 400);
check("a payment method is required", (await act("tok-parent", { type: "bazaar.order.place", items: { stamps: 1 }, pay: "bitcoin" })).status === 400);
{ const v = (await get("tok-parent")).body; check("orders are listed newest first with server totals", v.bazaar.orders[0].total === 480 && v.bazaar.orders.length === 3 && v.bazaar.open === 2, v.bazaar.orders.map((o) => o.total)); }
{ const r = await act("tok-student", { type: "bazaar.ask", items: { pot: 2 } }), v = (await get("tok-parent")).body;
  check("student asks a parent to pay; the request reaches the parent", r.status === 200 && v.bazaar.requests.length === 1 && v.bazaar.requests[0].items[0].qty === 2, v.bazaar.requests); }

// booking seats
{ const r = await act("tok-parent", { type: "club.book", id: "walk", tickets: 3 }); check("can't book more tickets than seats left (2 left)", r.status === 409 && r.body.error === "full", r.body); }
{ const r = await act("tok-parent", { type: "club.book", id: "walk", tickets: 2 }), v = (await get("tok-parent")).body, e = v.club.experiences.find((x) => x.id === "walk");
  check("booking 2 takes the last 2 seats and returns a QR ticket", r.status === 200 && /^ICF-B-\d{4}$/.test(r.body.booking.code) && e.seats === 0 && e.booked && e.booked.tickets === 2, r.body); }
check("no double booking", (await act("tok-parent", { type: "club.book", id: "walk", tickets: 1 })).status === 409);
{ const k = (await get("tok-parent")).body.club.bookings[0]; await act("tok-parent", { type: "club.cancel", id: k.id }); const e = (await get("tok-parent")).body.club.experiences.find((x) => x.id === "walk");
  check("cancelling gives the seats back", e.seats === 2 && !e.booked, e); }

// family missions, circles, PTM
{ await act("tok-parent", { type: "club.family", i: 0 }); const v = (await get("tok-parent")).body; check("finishing a family mission adds 10 points", v.club.family[0].stage === 2 && v.club.points === 140, v.club.points); }
check("can't post in a circle you haven't joined", (await act("tok-parent", { type: "club.chat.send", circle: "circ-theatre", text: "Hello" })).status === 403);
{ await act("tok-parent", { type: "club.circle.join", circle: "circ-theatre" }); const r = await act("tok-parent", { type: "club.chat.send", circle: "circ-theatre", text: "Hello" }); check("join, then post", r.status === 200); }
check("PTM slot must be one offered", (await act("tok-parent", { type: "club.ptm", slot: "11:00 PM" })).status === 400);
{ await act("tok-parent", { type: "club.ptm", slot: "4:15 PM" }); check("PTM slot saved", (await get("tok-parent")).body.club.school.ptm.booked === "4:15 PM"); }

const pass = results.filter((r) => r.pass).length;
console.log(`\n${pass}/${results.length} checks passed`);
await writeFile(new URL("./results-hub.json", import.meta.url), JSON.stringify(results, null, 1));
server.close(); process.exit(pass === results.length ? 0 : 1);
