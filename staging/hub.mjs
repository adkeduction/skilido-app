/* Skilido One · STAGING hub for the phone app's FLY, FLY Bazaar and Icons Family Club worlds.
 *   GET  /api/hub[?child=<index>]   -> the phone's view for the signed-in person (contract: HUB_CONTRACT below)
 *   POST /api/hub/act {type, ...}   -> one action; the server checks the role before touching anything
 * Who is asking comes from the Skilido One learn token (x-sk-learn), resolved by the deployed learn service.
 * State is a stand-in for the real FLY and Club tables (same names and shapes, see supabase/platform-adapters/),
 * seeded per family from the design artifact's sample content and saved to staging/data/hub-state.json.
 * Production version (not deployed): supabase/functions/hub + supabase/platform-adapters/{fly,club}. */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { randomUUID, randomInt } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const LEARN = "https://qpcdaelthbydyldpetrx.supabase.co/functions/v1/learn";
const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), "data", "hub-state.json");
export const HUB_CONTRACT = "skilido-hub-2026-12";

/* ---------- who is asking: the learn token decides, never the browser ---------- */
async function learnResolve(token, childIx) {
  const get = async (p) => { const r = await fetch(LEARN + p, { headers: { "x-sk-learn": token } }); return r.ok ? r.json() : null; };
  const st = await get("/state"); if (!st) return null;
  const me = st.me;
  if (me.role === "student") return { id: me.id, role: "student", name: me.name, first: me.name.split(" ")[0], family: me.id, parentName: me.guardianName || "", school: me.school || "", cls: me.grade != null ? `Grade ${me.grade}` : "" };
  if (me.role === "parent") {
    const f = await get("/family"), kids = (f && f.children) || [], k = kids[Math.max(0, Math.min(kids.length - 1, +childIx || 0))];
    return { id: me.id, role: "parent", name: me.name, first: me.name.split(" ")[0], family: k ? k.id : `p:${me.id}`, child: k ? { id: k.id, first: k.first, name: k.name } : null, school: k ? k.school : "", cls: k ? k.gradeName : "" };
  }
  return { id: me.id, role: me.role, name: me.name };
}

/* ---------- seed: the artifact's sample, stored the way FLY and the Club store it ---------- */
const P = (n) => n * 100;   // rupees -> paise (FLY keeps money in paise)
function seed(who) {
  const kid = who.child ? who.child.first : who.first, parent = who.role === "parent" ? who.name : who.parentName || "Your parent";
  const company = { id: "co-rr", name: "Rocket Rangers", class_label: "Class 5A", tagline: "Making story bookmarks for the Winter Bazaar", stage: "build", journey_stage: 2, storefront: "listed" };
  const members = [["leader", kid, "f1", "Team leader", true], ["maker", "Meera", "f2", "Product"], ["seller", "Kabir", "f3", "Marketing"], ["money", "Sara", "f4", "Money"], ["thinker", "Dev", "f5", "Learning"]]
    .map(([role, name, art, job, me]) => ({ role, name, art, job, me: !!me }));
  const team = (id, name) => ({ id, name });
  const teams = [team("co-rr", "Rocket Rangers"), team("co-bloom", "Team Bloom"), team("co-glow", "Team Glow"), team("co-spark", "Team Spark"), team("co-orbit", "Team Orbit"), team("co-nova", "Team Nova")];
  const products = [
    ["bracelet", "co-bloom", "Bead bracelet charms", 120, "p1", "Craft", "Hand-strung bead bracelets with a charm. Pick a colour at school.", "live"],
    ["marks", "co-rr", "Story bookmarks ×5", 60, "sbook", "Books", "Five bookmarks with characters from 3L stories. Designed by " + kid + "'s team.", "pending_guardian"],
    ["candles", "co-glow", "Daisy candles", 180, "p3", "Craft", "Small daisy-shaped candles, poured and packed by Grade 7.", "live"],
    ["stamps", "co-spark", "Emoji stamps", 90, "p4", "Games", "A set of emoji stamps for notebooks and reward charts.", "live"],
    ["stationery", "co-orbit", "Fancy stationery kit", 240, "p5", "Books", "Pens, notes and stickers in one kit, put together by Team Orbit.", "live"],
    ["clips", "co-nova", "Bunny hair clips", 60, "p2", "Craft", "Cartoon clips and bands. A best-seller at the last Bazaar.", "live"],
    ["pot", "co-bloom", "Seed starter pot", 90, "v4", "Plants", "A coir pot with soil and tulsi seeds. Water it and watch it grow.", "live"],
    ["blocks", "co-orbit", "Colour blocks set", 240, "blocks", "Games", "12 hand-painted wooden blocks made in the FLY maker lab.", "live"],
  ].map(([id, company_id, name, rs, art, category, description, status]) => ({ id, company_id, name, price_paise: P(rs), art, category, description, status, stock: 40, rating: 4.8, buyers: 9 }));
  return {
    created: new Date().toISOString(),
    fly: {
      company, members, teams, products,
      team_tasks: [["Finish pitch deck slide 3", "Friday", kid, "done"], ["Test bookmarks with 5 classmates", "Thursday", "Dev", "todo"], ["Set the price", "Thursday", "Sara", "todo"]]
        .map(([title, due, who2, status], i) => ({ id: "tt-" + (i + 1), title, due_label: due, assignee_name: who2, status })),
      leap_units: [["4.1 · Maker Lab", 5, "Complete", "shield"], ["4.2 · Picking the best problem", 3, "Practice", "rocket"], ["4.3 · Price it right", 0, "Not started", "qchart"]].map(([title, steps, label, art]) => ({ title, steps, label, art })),
      handins: [{ title: "Photo of your prototype", sub: "Unit 4.1 · due Friday", status: "todo" }],
      studio: { Ideas: ["12 ideas saved", "Top voted: story bookmarks (4 votes), seed pots (3), puzzle cards (2)."], Draw: ["3 designs", "Latest: crow bookmark, front and back, by Meera."], "Pitch deck": ["Slide 3 of 8", "Problem ✓ · Who it's for ✓ · Our product (in progress)."], Survey: ["18 answers", "15 of 18 classmates would buy. Most would pay ₹10–15."], Ledger: ["₹840 in · ₹310 out", "Paper ₹180, lamination ₹90, ribbon ₹40. Profit so far ₹530."] },
      canvas: { boxes: ["Problem", "Customer", "Product", "Price", "Cost", "Team", "Promise", "Channel", "Proof"], done: 5, entries: [] },
      pricing: { cost: 8, price: 12 },
      mentor: { name: "Mr. Rahul", full: "Rahul Verma", role: "FLY mentor · founder, 6 teams", when: "Today · 5:30 PM", note: "20 minutes · he'll look at your price and slide 3.", remind: false },
      experts: [["Rahul Verma", "Founder, snack start-up", "expert"], ["Priya Nair", "Runs a craft studio", "teacher"]],
      answers: [["How to find your first 10 customers", "Start with people who already have the problem. Ask five classmates, two teachers and three parents. Show the bookmark, tell them the price, and write down what each one says."]],
      team_messages: [["Meera", "Crow bookmark design is uploaded. Have a look!"], ["Mr. Rahul (mentor)", "Nice. Test the price with five classmates before Friday."]],
      squad_poll: { id: "poll-1", question: "Is our first slide clear?", options: ["Yes", "Not yet"], votes: [3, 1], mine: null },
      grant: { round: "Round 1", closes_days: 6, amount_paise: P(2000) },
      stars: 120, badges: [["Storyteller", "tspeak", 1], ["Team player", "tppl", 1], ["Problem spotter", "shield", 1], ["Explorer", "trophy", 0], ["Maker", "rocket", 0], ["Kind heart", "theart", 0]],
      sold: 14, earned_paise: P(840), weekly: [[2, "W1"], [3, "W2"], [2, "W3"], [5, "W4"], [2, "Now"]],
      team_orders: [["Order #FB-1039 · 2 packs", "For Kabir's mum · school pick-up", 1], ["Order #FB-1041 · 1 pack", "For Ms. Priya · school pick-up", 0]].map(([title, sub, done], i) => ({ id: "to-" + i, title, sub, done })),
      events: [{ title: "Team pitch day", when: "Fri 28 Nov", d: "28", m: "Nov", sub: "Friday · 10:30 AM · Hall B" }],
      leaderboard: [["Team Bloom", 720, "f2"], ["Rocket Rangers", 680, "f1"], ["Team Nova", 610, "f4"], ["Team Orbit", 560], ["Team Spark", 540], ["Team Rang", 495]],
      added_products: [],
    },
    bazaar: { orders: [{ id: "ord-1039", order_no: 1039, items: [{ product_id: "blocks", qty: 1 }], amount_paise: P(240), delivery_paise: 0, status: "delivered", placed_at: "2026-11-18", buyer: parent }], cart_requests: [], fair: { title: "Winter Bazaar", when: "6 Dec", d: "06", m: "Dec" }, free_over_paise: P(300), delivery_fee_paise: P(30) },
    club: {
      membership: { card_code: "gold", card_name: "Icons Family Club · Gold", member_no: "ICF-0418", since: "2026", valid_to: "Nov 2027", receipt: "ICF/2026/000418" },
      experiences: [
        ["walk", "Saturday Science Walk", "Sat 30 Nov · 10:00 AM", "Regional Science Centre, Tirupati", "c1", 2, "A guided walk for families: simple machines, a star dome and a build-your-own periscope table.", "#E9A400"],
        ["pottery", "Pottery morning", "Sun 1 Dec · 9:00 AM", "Accord School art room", "c3", 8, "Make a diya and a small bowl together. Clay and aprons provided.", "#F26B1D"],
        ["theatre", "Family theatre circle", "Sat 7 Dec · 5:00 PM", "Icons Club hall", "c4", 12, "Parents and children act out a 3L story in small groups.", "#7C4DEB"],
        ["stars", "Stargazing night", "Fri 13 Dec · 7:00 PM", "School terrace", "scal", 20, "Telescopes, a sky map and hot chocolate.", "#2F7BF0"],
      ].map(([id, title, when, venue, art, seats_left, description, colour]) => ({ id, title, when, venue, art, seats_left, description, colour })),
      bookings: [],
      daily: [["Read together for 10 minutes", 1], ["Ask: what made you proud today?", 1], ["Cook one thing together", 0], ["A screen-free walk", 0], ["Thank someone at school", 0]].map(([title, done]) => ({ title, done })),
      family_missions: [["Leaf rubbing", "Make something", "c1", 1], ["Thank-you note", "Family time", "c2", 0]].map(([title, kind, art, stage]) => ({ title, kind, art, stage })),
      points: 130, badges: 4,
      circles: [{ id: "circ-class", name: "Grade 5 parents · Accord", members: 38, where: "Accord", joined: true, messages: [["Ms. Priya", "Reminder: Story 6 rehearsal at home tonight. Ten minutes is enough."], ["Ravi (Kabir's dad)", "Is anyone carpooling to the Science Walk on Saturday?"]] },
        { id: "circ-theatre", name: "Theatre families", members: 42, where: "Tirupati", joined: false, messages: [] }],
      businesses: [["Little Readers bookshop", "15% off children's books", 4.8, "books"], ["Clay Corner studio", "One free trial class", 4.6, "house"], ["Splash Swim Academy", "10% off term fees", 4.7, "lifelab"], ["Green Bowl café", "Kids eat free on Saturdays", 4.5, "heart"]],
      visited: 2, places: 8,
      spotlight_posts: [["sp-1", "School story", "Accord School wins the district science fair", "c4", 24], ["sp-2", "Talent", "A first time on stage", "c3", 12]].map(([id, kind, title, art, cheers]) => ({ id, kind, title, art, cheers, cheered: false })),
      competition: { name: "Spotlight 2027", closes: "15 Dec", registered: false },
      videos: [["Raising confident speakers", "8 min video", "v3", 1], ["Screen time that helps", "6 min video", "teacher", 0], ["Pocket money and first sales", "5 min video", "expert", 0]].map(([title, len, art, watched]) => ({ title, len, art, watched: !!watched })),
      guides: [["Helping with Story 6 at home", "Ten minutes is enough. Ask your child to tell the story, then ask what the crow felt. Praise the telling, not the memory."], ["Your child's first venture", "Let them set the price. Ask how they worked it out. Buy one, and ask for a receipt."]],
      school: { ptm: { teacher: "Ms. Priya", d: "29", m: "Nov", day: "Friday", slots: ["4:00 PM", "4:15 PM", "4:45 PM"], booked: null }, notices: [["Winter Bazaar on 6 December", "FLY teams sell in the main hall, 10 AM to 1 PM."], ["Term 2 report cards", "Shared at the PTM on 29 November."]], requests: [] },
    },
    settings: { approve: true, chat: true, limit: 60, notif: [1, 1, 0] },
    forms: [],
  };
}

/* ---------- the phone's view (the hub contract) ---------- */
const rs = (paise) => Math.round(paise / 100);
function view(st, who) {
  const f = st.fly, b = st.bazaar, c = st.club, parent = who.role === "parent", teamName = (id) => (f.teams.find((t) => t.id === id) || {}).name || "A FLY team";
  const live = f.products.filter((p) => p.status === "live");
  const mine = f.products.filter((p) => p.company_id === f.company.id);
  const openOrders = b.orders.filter((o) => !["delivered", "cancelled"].includes(o.status));
  const nextExp = c.experiences.find((e) => c.bookings.some((k) => k.experience_id === e.id && k.status === "confirmed")) || c.experiences[0];
  const week = [["Pitch day", "Fri 28", "rocket", "vert", "fly"], ...(parent ? [[nextExp.title.replace("Saturday ", "").replace("Family t", "T"), nextExp.when.split(" · ")[0], nextExp.art, "push", "exp", nextExp.id]] : []), [b.fair.title, b.fair.when, "bazaar", "vert", "bazaar"]];
  const out = {
    contract: HUB_CONTRACT, role: who.role, source: { fly: "stand-in", club: "stand-in" },
    child: parent ? who.child : { id: who.id, first: who.first },
    names: { team: f.company.name, cls: f.company.class_label, mentor: f.mentor.name, mentorFull: f.mentor.full, memberNo: c.membership.member_no },
    week,
    upcoming: [{ c: "#F26B1D", d: f.events[0].d, m: f.events[0].m, t: f.events[0].title, s: f.events[0].sub, a: "vert", v: "fly" },
      ...(parent ? c.bookings.filter((k) => k.status === "confirmed").map((k) => { const e = c.experiences.find((x) => x.id === k.experience_id); return { c: "#5B5BF0", d: e.when.split(" ")[1], m: e.when.split(" ")[2], t: e.title, s: `Booked · ${k.tickets} tickets`, a: "push", v: "exp", id: e.id }; }) : [])],
    fly: {
      readonly: parent,
      team: { name: f.company.name, cls: f.company.class_label, size: f.members.length, pitch: f.company.tagline, stage: ["discover", "plan", "build", "launch", "grow"].indexOf(f.company.stage), journey: f.company.journey_stage, members: f.members },
      tasks: f.team_tasks.map((t) => ({ id: t.id, title: t.title, sub: `Due ${t.due_label} · ${t.assignee_name}`, done: t.status === "done" })),
      units: f.leap_units, handins: f.handins, studio: f.studio, canvas: { boxes: f.canvas.boxes, done: f.canvas.done }, pricing: f.pricing,
      mentor: { name: f.mentor.name, full: f.mentor.full, role: f.mentor.role, when: f.mentor.when, note: f.mentor.note, remind: f.mentor.remind },
      experts: f.experts, answers: f.answers, chat: f.team_messages, poll: { question: f.squad_poll.question, options: f.squad_poll.options.map((o, i) => ({ label: o, votes: f.squad_poll.votes[i] })), mine: f.squad_poll.mine },
      boost: { round: f.grant.round, closes: f.grant.closes_days, amount: rs(f.grant.amount_paise), checklist: [["Fill your canvas", `${f.canvas.done} of ${f.canvas.boxes.length} boxes`, f.canvas.done >= f.canvas.boxes.length], ["Set your price", "Price Maker", f.team_tasks[2] && f.team_tasks[2].status === "done"], ["Finish your pitch deck", "Slide 3 of 8", f.team_tasks[0] && f.team_tasks[0].status === "done"]] },
      stars: f.stars, badges: f.badges, badgeCount: f.badges.filter((x) => x[2]).length, sold: f.sold, earned: rs(f.earned_paise),
      shop: { products: mine.map((p) => ({ id: p.id, name: p.name, price: rs(p.price_paise), art: p.art, status: p.status })), orders: f.team_orders, weekly: f.weekly },
      leaderboard: f.leaderboard, events: f.events,
    },
    bazaar: {
      products: live.concat(mine.filter((p) => p.status !== "live"))   // the family's own team listings in every state (the phone only sells live ones)
        .map((p) => ({ id: p.id, n: p.name, team: teamName(p.company_id), price: rs(p.price_paise), art: p.art, cat: p.category, d: p.description, rating: p.rating, buyers: p.buyers, status: p.status })),
      teams: [["co-bloom", "Bracelets and seed pots", "f2", "Craft"], ["co-orbit", "Stationery and blocks", "f3", "Books"], ["co-spark", "Emoji stamps", "f5", "Games"]].map(([id, sub, art, cat]) => ({ name: teamName(id), sub, art, cat })),
      myTeam: { name: f.company.name, sold: f.sold, earned: rs(f.earned_paise), rating: 4.8, buyers: 9, product: (mine[0] || {}).id },
      orders: b.orders.slice().reverse().map((o) => ({ id: o.id, no: o.order_no, status: o.status, total: rs(o.amount_paise + o.delivery_paise), items: o.items.map((x) => ({ ...x, name: (f.products.find((p) => p.id === x.product_id) || {}).name || "Item" })), placed: o.placed_at })),
      open: openOrders.length, fair: b.fair, freeOver: rs(b.free_over_paise), fee: rs(b.delivery_fee_paise), requests: b.cart_requests,
    },
    approvals: mine.filter((p) => ["pending_guardian", "live", "rejected"].includes(p.status)).map((p) => ({ id: p.id, product: p.name, price: rs(p.price_paise), team: f.company.name, status: p.status, child: who.child ? who.child.first : who.first })),
    settings: st.settings,
    club: null,
  };
  if (parent) out.club = {
    member: { card: c.membership.card_name, name: who.name, no: c.membership.member_no, since: c.membership.since, validTo: c.membership.valid_to, receipt: c.membership.receipt },
    experiences: c.experiences.map((e) => { const bk = c.bookings.find((k) => k.experience_id === e.id && k.status === "confirmed"); return { id: e.id, n: e.title, when: e.when, where: e.venue, art: e.art, left: bk ? "Booked" : e.seats_left ? `${e.seats_left} seat${e.seats_left === 1 ? "" : "s"}${e.seats_left <= 3 ? " left" : ""}` : "Full", seats: e.seats_left, d: e.description, c: e.colour, booked: bk ? { id: bk.id, code: bk.code, tickets: bk.tickets, qr: bk.qr_seed } : null }; }),
    bookings: c.bookings.filter((k) => k.status === "confirmed").map((k) => ({ id: k.id, exp: k.experience_id, tickets: k.tickets, code: k.code, qr: k.qr_seed })),
    daily: c.daily, family: c.family_missions, points: c.points, badges: c.badges,
    circles: c.circles.map((x) => ({ id: x.id, name: x.name, members: x.members, where: x.where, joined: x.joined, messages: x.messages })),
    city: c.businesses.map(([name, offer, rating, art]) => ({ name, offer, rating, art })), visited: c.visited, places: c.places,
    spotlight: c.spotlight_posts, competition: c.competition, videos: c.videos, guides: c.guides, school: c.school,
  };
  return out;
}

/* ---------- actions: role first, then the change ---------- */
const FLY_WRITE = new Set(["fly.task.toggle", "fly.poll.vote", "fly.chat.send", "fly.product.add", "fly.order.done", "fly.mentor.remind", "fly.canvas.fill", "fly.handin", "bazaar.ask"]);
const PARENT_ONLY = new Set(["bazaar.order.place", "listing.decide", "club.book", "club.cancel", "club.daily", "club.family", "club.chat.send", "club.circle.join", "club.cheer", "club.ptm", "club.watch", "club.spotlight", "settings.set"]);
const clean = (t, n = 300) => String(t || "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, n);

function act(st, who, b) {
  const type = String(b.type || ""), f = st.fly, z = st.bazaar, c = st.club;
  if (!FLY_WRITE.has(type) && !PARENT_ONLY.has(type) && type !== "form.send") return [400, { error: "unknown_action", message: "That action isn't available." }];
  if (who.role === "parent" && FLY_WRITE.has(type)) return [403, { error: "students_only", message: "FLY is your child's workspace. You can follow it here, but only the team can change it." }];
  if (who.role === "student" && PARENT_ONLY.has(type)) return [403, { error: "parents_only", message: type.startsWith("club") ? "Icons Family Club is on your parent's profile." : "A parent does this from their own profile." }];
  switch (type) {
    case "fly.task.toggle": { const t = f.team_tasks.find((x) => x.id === b.id); if (!t) return [404, { error: "not_found" }]; t.status = t.status === "done" ? "todo" : "done"; if (t.status === "done") f.stars += 20; return [200, { ok: true, done: t.status === "done", stars: f.stars }]; }
    case "fly.poll.vote": { const i = f.squad_poll.options.indexOf(b.option); if (i < 0) return [400, { error: "bad_option" }]; if (f.squad_poll.mine != null) f.squad_poll.votes[f.squad_poll.options.indexOf(f.squad_poll.mine)]--; f.squad_poll.votes[i]++; f.squad_poll.mine = b.option; return [200, { ok: true }]; }
    case "fly.chat.send": { const t = clean(b.text); if (!t) return [400, { error: "empty", message: "Write a message first." }]; f.team_messages.push(["me", t]); return [200, { ok: true }]; }
    case "fly.product.add": { const n = clean(b.name, 60); if (n.length < 2) return [400, { error: "empty", message: "Give the product a name." }]; const p = { id: "np-" + randomUUID().slice(0, 6), company_id: f.company.id, name: n, price_paise: P(Math.max(5, +b.price || 60)), art: "sbook", category: "Books", description: "New product from " + f.company.name + ".", status: "pending_teacher", stock: 0, rating: 0, buyers: 0 }; f.products.push(p); return [200, { ok: true, id: p.id, status: p.status }]; }
    case "fly.order.done": { const o = f.team_orders.find((x) => x.id === b.id); if (!o) return [404, { error: "not_found" }]; o.done = o.done ? 0 : 1; return [200, { ok: true }]; }
    case "fly.mentor.remind": f.mentor.remind = !f.mentor.remind; return [200, { ok: true, remind: f.mentor.remind }];
    case "fly.canvas.fill": { const t = clean(b.text); if (!t) return [400, { error: "empty", message: "Write one sentence first." }]; f.canvas.entries.push(t); f.canvas.done = Math.min(f.canvas.boxes.length, f.canvas.done + 1); return [200, { ok: true, done: f.canvas.done }]; }
    case "fly.handin": { const h = f.handins[0]; if (h) h.status = "submitted"; st.forms.push({ kind: "handin", text: clean(b.text), at: Date.now() }); return [200, { ok: true }]; }
    case "bazaar.ask": { const items = cartItems(f, b.items); if (!items.length) return [400, { error: "empty", message: "The cart is empty." }]; z.cart_requests.push({ id: "rq-" + randomUUID().slice(0, 6), items, at: new Date().toISOString() }); return [200, { ok: true }]; }
    case "bazaar.order.place": {
      const items = cartItems(f, b.items); if (!items.length) return [400, { error: "empty", message: "The cart is empty." }];
      const amount = items.reduce((a, x) => a + x.price_paise * x.qty, 0), fee = amount >= z.free_over_paise ? 0 : z.delivery_fee_paise;
      if (!["upi", "card", "school"].includes(b.pay)) return [400, { error: "bad_payment", message: "Pick a way to pay." }];
      const no = Math.max(1041, ...z.orders.map((o) => o.order_no)) + 1;
      const o = { id: "ord-" + no, order_no: no, items: items.map((x) => ({ product_id: x.product_id, qty: x.qty })), amount_paise: amount, delivery_paise: fee, status: b.pay === "school" ? "placed" : "payment_submitted", pay: b.pay, placed_at: new Date().toISOString().slice(0, 10), buyer: who.name };
      z.orders.push(o); z.cart_requests = []; return [200, { ok: true, order: { no, total: rs(amount + fee), status: o.status } }];
    }
    case "listing.decide": { const p = f.products.find((x) => x.id === b.id && x.company_id === f.company.id); if (!p) return [404, { error: "not_found" }]; if (p.status !== "pending_guardian") return [409, { error: "not_waiting", message: "This listing isn't waiting for you." }]; if (!st.settings.approve && b.approve) { /* approvals are on by default; turning them off doesn't skip a pending check */ } p.status = b.approve ? "live" : "rejected"; return [200, { ok: true, status: p.status }]; }
    case "club.book": {
      const e = c.experiences.find((x) => x.id === b.id); if (!e) return [404, { error: "not_found" }];
      if (c.bookings.some((k) => k.experience_id === e.id && k.status === "confirmed")) return [409, { error: "already_booked", message: "You've already booked this." }];
      const n = Math.max(1, Math.min(4, +b.tickets || 1)); if (e.seats_left < n) return [409, { error: "full", message: e.seats_left ? `Only ${e.seats_left} seat${e.seats_left === 1 ? "" : "s"} left.` : "This experience is full." }];
      e.seats_left -= n; const k = { id: "bk-" + randomUUID().slice(0, 6), experience_id: e.id, tickets: n, code: "ICF-B-" + randomInt(1000, 9999), qr_seed: randomInt(10, 999), status: "confirmed" }; c.bookings.push(k); return [200, { ok: true, booking: k }];
    }
    case "club.cancel": { const k = c.bookings.find((x) => x.id === b.id && x.status === "confirmed"); if (!k) return [404, { error: "not_found" }]; k.status = "cancelled"; const e = c.experiences.find((x) => x.id === k.experience_id); if (e) e.seats_left += k.tickets; return [200, { ok: true }]; }
    case "club.daily": { const d = c.daily[+b.i]; if (!d) return [404, { error: "not_found" }]; d.done = d.done ? 0 : 1; return [200, { ok: true, all: c.daily.every((x) => x.done) }]; }
    case "club.family": { const m = c.family_missions[+b.i]; if (!m) return [404, { error: "not_found" }]; if (m.stage < 2) { m.stage++; if (m.stage === 2) c.points += 10; } return [200, { ok: true, stage: m.stage, points: c.points }]; }
    case "club.chat.send": { const x = c.circles.find((y) => y.id === b.circle) || c.circles[0], t = clean(b.text); if (!t) return [400, { error: "empty", message: "Write a message first." }]; if (!x.joined) return [403, { error: "not_member", message: "Join the circle first." }]; x.messages.push(["me", t]); return [200, { ok: true }]; }
    case "club.circle.join": { const x = c.circles.find((y) => y.id === b.circle); if (!x) return [404, { error: "not_found" }]; x.joined = true; x.members++; return [200, { ok: true }]; }
    case "club.cheer": { const x = c.spotlight_posts.find((y) => y.id === b.id); if (!x) return [404, { error: "not_found" }]; x.cheered = !x.cheered; x.cheers += x.cheered ? 1 : -1; return [200, { ok: true, cheers: x.cheers }]; }
    case "club.ptm": { const s = c.school.ptm; if (!s.slots.includes(b.slot)) return [400, { error: "bad_slot", message: "Pick one of the slots." }]; s.booked = b.slot; return [200, { ok: true }]; }
    case "club.watch": { const v = c.videos[+b.i]; if (!v) return [404, { error: "not_found" }]; v.watched = !v.watched; return [200, { ok: true }]; }
    case "club.spotlight": c.competition.registered = !c.competition.registered; return [200, { ok: true, registered: c.competition.registered }];
    case "settings.set": { if (!["approve", "chat", "limit", "notif"].includes(b.key)) return [400, { error: "bad_setting" }]; st.settings[b.key] = b.key === "limit" ? Math.max(15, Math.min(180, +b.value || 60)) : b.value; return [200, { ok: true }]; }
    case "form.send": { const t = clean(b.text, 500); if (!t) return [400, { error: "empty", message: "Write something first." }]; st.forms.push({ kind: clean(b.kind, 60), text: t, by: who.role, at: Date.now() }); return [200, { ok: true }]; }
  }
  return [400, { error: "unknown_action" }];
}
function cartItems(f, items) {
  return Object.entries(items || {}).map(([id, q]) => { const p = f.products.find((x) => x.id === id && x.status === "live"), qty = Math.max(0, Math.min(20, Math.floor(+q || 0))); return p && qty ? { product_id: p.id, qty, price_paise: p.price_paise } : null; }).filter(Boolean);
}

/* ---------- the hub service ---------- */
export async function createHub({ resolve = learnResolve, file = DATA, persist = true } = {}) {
  let state = {}; if (persist) { try { state = JSON.parse(await readFile(file, "utf8")); } catch {} }
  const cache = new Map();
  let saveT = null; const save = () => { if (!persist) return; clearTimeout(saveT); saveT = setTimeout(async () => { try { await mkdir(path.dirname(file), { recursive: true }); await writeFile(file, JSON.stringify(state)); } catch {} }, 200); };
  async function who(token, childIx) {
    if (!token || token.length > 400) return null;
    const k = token + "|" + (childIx || 0), hit = cache.get(k); if (hit && hit.exp > Date.now()) return hit.who;
    const w = await resolve(token, childIx).catch(() => null); if (w) cache.set(k, { who: w, exp: Date.now() + 30e3 }); return w;
  }
  const familyOf = (w) => (state[w.family] ||= seed(w));
  return {
    state: () => state,
    async handle(req, res, url, send, body) {
      const w = await who(req.headers["x-sk-learn"], url.searchParams.get("child"));
      if (!w) return send(res, 401, { error: "signed_out", message: "Please sign in again." });
      if (w.role !== "student" && w.role !== "parent") return send(res, 403, { error: "forbidden", message: "FLY, Bazaar and Club views are for families." });
      const st = familyOf(w);
      if (req.method === "GET" && url.pathname === "/api/hub") return send(res, 200, view(st, w));
      if (req.method === "POST" && url.pathname === "/api/hub/act") { const b = await body(req); const [code, out] = act(st, w, b || {}); if (code === 200) save(); return send(res, code, out); }
      return send(res, 404, { error: "not_found" });
    },
  };
}
