// Every employee's own settings: details, working hours, private routine, reminders, alerts and department subjects. Each part saves on its own.
import "./settings.css";
import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { api, day, inr, refresh, toast, useBoot, useGet, type Any } from "./lib.tsx";
import { Empty, FormModal, Load, Sect, Tick } from "./ui.tsx";

const DAYS: [string, string][] = [["1", "Mon"], ["2", "Tue"], ["3", "Wed"], ["4", "Thu"], ["5", "Fri"], ["6", "Sat"], ["7", "Sun"]];
const OFTEN: Any = { day: "Every day", week: "Every week", month: "Every month" }, REPEAT: Any = { none: "Once", day: "Every day", week: "Every week", month: "Every month" };
const KINDS: [string, string, string][] = [["team", "Work and team updates", "New work, comments and changes"], ["due", "Due and late work", "What is due or past its date"], ["reminder", "My reminders and routine", "The times you set here"], ["chat", "Chat messages", "Muted chats stay muted"], ["announcement", "Announcements", "Ones you must confirm always alert"], ["dept", "Department subjects", "Chosen under My department"]];
const clock = (t?: string) => (t ? new Date(`2000-01-01T${t.slice(0, 5)}:00`).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "");
const ist = (d: string) => new Date(new Date(d).getTime() + 330 * 60_000).toISOString().slice(0, 16);
const whenText = (d: string) => new Date(d).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
/** Saves, says so, and shows the fresh values. Returns false when the server refused. */
const save = async (path: string, body: Any, said = "Saved") => { try { await api(path, body); toast(said); refresh(); return true; } catch (e: any) { toast(e.message, true); return false; } };

const Switch = ({ on, set, label, off }: { on: boolean; set: () => void; label: string; off?: boolean }) => <button type="button" role="switch" className="switch" aria-checked={on} aria-label={label} disabled={off} onClick={set}><i /></button>;
const Line = ({ t, sub, children }: { t: string; sub?: string; children?: any }) => <div className="item"><span className="grow"><b>{t}</b>{sub && <><br /><span className="sub">{sub}</span></>}</span>{children}</div>;

export default function Settings() {
  const q = useGet("/me/settings"), me = useGet("/me");
  return <Load q={q}>{(d: Any) => <div className="st">
    {d.viewing && <p className="note">You are looking at someone else's screens. Nothing can be changed, and their private routine and reminders are not shown.</p>}
    <Details d={d} mine={me.data?.private || {}} />
    <Hours work={d.work} off={d.viewing} />
    <Routine d={d} />
    {!d.viewing && <Reminders rows={d.reminders} />}
    <Alerts alerts={d.alerts} off={d.viewing} />
    <Department d={d} />
  </div>}</Load>;
}

function Details({ d, mine }: { d: Any; mine: Any }) {
  const [f, set] = useState(""), l = d.locked;
  const row = (t: string, v: any) => <div><dt>{t}</dt><dd>{v || <span className="faint">Not set</span>}</dd></div>;
  return <Sect title="My details" act={!d.viewing && <button type="button" className="btn s" onClick={() => set("mine")}><Pencil />Edit</button>}>
    <dl className="me-dl">{row("Phone", mine.phone)}{row("Personal email", mine.personal_email)}{row("Home address", mine.address)}{row("Emergency contact", mine.emergency)}</dl>
    <p className="soft small st-note">The details below are kept by HR.</p>
    <dl className="me-dl st-note">{row("Name", l.name)}{row("Title", l.title)}{row("Department", l.departments)}{row("Head", l.head)}{row("Joined", l.joined_on && day(l.joined_on, true))}{row("Employee code", l.employee_code)}{!d.viewing && row("Monthly salary", l.salary_month != null && inr(l.salary_month))}{row("Access", l.role)}</dl>
    {!d.viewing && <button type="button" className="btn st-add" onClick={() => set("ask")}>Ask HR to change</button>}
    {f === "mine" && <FormModal title="Edit my details" fields={{ phone: { t: "text", label: "Phone", big: true }, personal_email: { t: "text", label: "Personal email", hint: "For your letters after you leave", big: true }, address: { t: "long", label: "Home address" }, emergency: { t: "text", label: "Emergency contact", hint: "Name and phone number", big: true } }} init={{ phone: mine.phone || "", personal_email: mine.personal_email || "", address: mine.address || "", emergency: mine.emergency || "" }} close={() => set("")} send={async (v) => { await api("/me/details", v); refresh(); toast("Saved"); }} />}
    {f === "ask" && <FormModal title="Ask HR to change a detail" intro="This goes to the Head of HR. Nothing changes until they change it." go="Send" fields={{ words: { t: "long", label: "What should change", req: true } }} close={() => set("")} send={async (v) => { await api("/me/ask-change", v); refresh(); toast("Sent to HR"); }} />}
  </Sect>;
}

function Hours({ work, off }: { work: Any; off: boolean }) {
  const [v, set] = useState<Any>({ days: work.days || [], from: work.from || "", to: work.to || "" }), [busy, wait] = useState(false);
  return <Sect title="Working hours">
    <form className="list st-box" onSubmit={async (e) => { e.preventDefault(); wait(true); await save("/me/settings", { work: v }); wait(false); }}>
      <div className="chips2" role="group" aria-label="Days you usually work">{DAYS.map(([k, label]) => { const on = v.days.includes(+k); return <button type="button" key={k} role="checkbox" aria-checked={on} disabled={off} onClick={() => set({ ...v, days: on ? v.days.filter((x: number) => x !== +k) : [...v.days, +k] })}>{label}</button>; })}</div>
      <div className="st-times"><label><span className="small soft">Start</span><input className="in" type="time" disabled={off} value={v.from} onChange={(e) => set({ ...v, from: e.target.value })} /></label><label><span className="small soft">End</span><input className="in" type="time" disabled={off} value={v.to} onChange={(e) => set({ ...v, to: e.target.value })} /></label>{!off && <button className="btn p" disabled={busy}>Save hours</button>}</div>
    </form>
    <p className="soft small st-note">Your head and HR can see this. It does not change attendance, late marks or pay.</p>
  </Sect>;
}

function Routine({ d }: { d: Any }) {
  const [edit, set] = useState<Any | null>(null), given = d.duties.filter((x: Any) => !x.own), mine = d.routine;
  const about = (x: Any) => [OFTEN[x.cadence] || (x.cadence === "quarter" ? "Every quarter" : "Every year"), x.days?.length ? x.days.map((n: number) => DAYS[n - 1][1]).join(" ") : "", clock(x.at_time), x.remind ? "reminder on" : ""].filter(Boolean).join(" · ");
  return <Sect title="My routine">
    <div className="list">{mine.map((x: Any) => <div className="item" key={x.id}><span className="grow"><b>{x.text}</b><br /><span className="sub">{about(x)}</span></span><button type="button" className="btn s" aria-label={`Change ${x.text}`} onClick={() => set(x)}>Change</button></div>)}
      {given.map((x: Any) => <Line key={x.id} t={x.text} sub={`${about(x)} · set by your head`} />)}
      {!mine.length && !given.length && <Empty>Nothing in your routine yet.</Empty>}</div>
    {!d.viewing && <button type="button" className="btn st-add" onClick={() => set({})}><Plus />Add to my routine</button>}
    <p className="soft small st-note">What you add is private to you. It shows on Today. Time reminders can arrive up to 10 minutes late.</p>
    {edit && <FormModal title={edit.id ? "Change routine item" : "Add to my routine"} fields={{ text: { t: "text", label: "What you do", req: true, big: true }, cadence: { t: "select", label: "How often", req: true, o: Object.entries(OFTEN) }, days: { t: "many", label: "Days (leave empty for every day)", o: DAYS, big: true }, at_time: { t: "time", label: "Time" }, remind: { t: "bool", label: "Remind me then", opt: false } }}
      init={edit.id ? { text: edit.text, cadence: edit.cadence, days: (edit.days || []).map(String), at_time: edit.at_time?.slice(0, 5) || "", remind: edit.remind } : { cadence: "day", days: [], remind: false }}
      foot={edit.id ? <button type="button" className="btn q bad" onClick={async () => { if (await save(`/me/routine/${edit.id}`, { remove: true }, "Removed")) set(null); }}>Remove</button> : undefined}
      close={() => set(null)} send={async (v) => { await api(edit.id ? `/me/routine/${edit.id}` : "/me/routine", v); refresh(); toast("Saved"); }} />}
  </Sect>;
}

function Reminders({ rows }: { rows: Any[] }) {
  const [edit, set] = useState<Any | null>(null);
  return <Sect title="Reminders">
    <div className="list">{rows.map((r: Any) => <div className="item" key={r.id}><Tick on={false} label={`Finish ${r.text}`} set={() => void save(`/me/reminder/${r.id}`, { done: true }, "Done")} /><span className="grow"><b>{r.text}</b><br /><span className="sub">{whenText(r.due_at)} · {REPEAT[r.repeat]}</span></span><button type="button" className="btn s" aria-label={`Change ${r.text}`} onClick={() => set(r)}>Change</button></div>)}
      {!rows.length && <Empty>No reminders waiting.</Empty>}</div>
    <button type="button" className="btn st-add" onClick={() => set({})}><Plus />Add a reminder</button>
    <p className="soft small st-note">Times are India time. A reminder can arrive up to 10 minutes late.</p>
    {edit && <FormModal title={edit.id ? "Change reminder" : "Add a reminder"} fields={{ text: { t: "text", label: "Remind me to", req: true, big: true }, when: { t: "when", label: "When", req: true, big: true }, repeat: { t: "select", label: "Repeat", req: true, o: Object.entries(REPEAT) } }}
      init={edit.id ? { text: edit.text, when: ist(edit.due_at), repeat: edit.repeat, href: edit.href || "" } : { repeat: "none" }}
      foot={edit.id ? <button type="button" className="btn q bad" onClick={async () => { if (await save(`/me/reminder/${edit.id}`, { remove: true }, "Removed")) set(null); }}>Remove</button> : undefined}
      close={() => set(null)} send={async (v) => { await api(edit.id ? `/me/reminder/${edit.id}` : "/me/reminder", v); refresh(); toast("Saved"); }} />}
  </Sect>;
}

function Alerts({ alerts, off }: { alerts: Any; off: boolean }) {
  const [muted, set] = useState<string[]>(alerts.off || []), [quiet, setQ] = useState({ from: alerts.quiet?.from || "", to: alerts.quiet?.to || "" });
  const send = (list: string[], q = alerts.quiet) => save("/me/settings", { alerts: { off: list, quiet: q } });
  const flip = async (k: string) => { const next = muted.includes(k) ? muted.filter((x) => x !== k) : [...muted, k]; set(next); if (!(await send(next))) set(muted); };
  return <Sect title="Notifications">
    <div className="list"><Line t="Approvals waiting for you" sub="Always on"><Switch on off label="Approvals waiting for you, always on" set={() => {}} /></Line>
      {KINDS.map(([k, t, sub]) => <Line key={k} t={t} sub={sub}><Switch on={!muted.includes(k)} off={off} label={t} set={() => void flip(k)} /></Line>)}</div>
    <form className="list st-box st-note" onSubmit={(e) => { e.preventDefault(); void send(muted, quiet.from || quiet.to ? quiet : null); }}>
      <b>Quiet hours</b>
      <div className="st-times"><label><span className="small soft">From</span><input className="in" type="time" disabled={off} value={quiet.from} onChange={(e) => setQ({ ...quiet, from: e.target.value })} /></label><label><span className="small soft">Until</span><input className="in" type="time" disabled={off} value={quiet.to} onChange={(e) => setQ({ ...quiet, to: e.target.value })} /></label>{!off && <button className="btn p">Save quiet hours</button>}</div>
    </form>
    <p className="soft small st-note">These choices are for phone and computer alerts only. Everything still appears in HQ notifications.</p>
  </Sect>;
}

function Department({ d }: { d: Any }) {
  const b = useBoot(), [muted, set] = useState<string[]>(d.dept.off || []), [home, setHome] = useState<string>(d.dept.home || "/");
  if (!d.topics.length && !d.homes.length) return null;
  const send = (off: string[], h: string) => save("/me/settings", { dept: { off, home: h } }), name = (code: string) => b.depts.find((x: Any) => x.code === code)?.name || code, many = new Set(d.topics.map((t: Any) => t.dept)).size > 1;
  return <Sect title="My department">
    <div className="list">{d.topics.map((t: Any) => <Line key={t.id} t={t.label} sub={many ? name(t.dept) : "Alert me about these"}><Switch on={!muted.includes(t.id)} off={d.viewing} label={t.label} set={async () => { const next = muted.includes(t.id) ? muted.filter((x) => x !== t.id) : [...muted, t.id]; set(next); if (!(await send(next, home))) set(muted); }} /></Line>)}
      {!!d.homes.length && <Line t="HQ opens on"><select className="in" aria-label="HQ opens on" disabled={d.viewing} value={home} onChange={async (e) => { const h = e.target.value; setHome(h); if (!(await send(muted, h))) setHome(home); }}>{d.homes.map(([k, l]: [string, string]) => <option key={k} value={k}>{l}</option>)}</select></Line>}</div>
  </Sect>;
}
