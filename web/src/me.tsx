// The profile: a person's details, attendance, leave, payslips and documents. Work and targets live in the main tabs, not here.
import { MyBank } from "./bank.tsx"; import { SignatureCard } from "./signature.tsx";
import "./me.css";
import { lazy, Suspense, useState } from "react";
import { CalendarCheck, Download, Eye, FileText, IdCard, LogOut, Pencil, Plane, ReceiptText, Settings as Gear } from "lucide-react";
import { Link, Redirect } from "wouter";
import { api, day, forgetSchools, inr, month, refresh, toast, useBoot, useGet, type Any } from "./lib.tsx";
import { Ava, Back, Empty, FormModal, Load, Sect, Sections, useNarrow } from "./ui.tsx";
import { stopPush } from "./push.tsx";
import { useOpenDoc, type Doc } from "./preview.tsx";
import { useEffect } from "react";
import { PunchCard } from "./punch.tsx";
import { canBio, enrolBio } from "./gate.tsx";
import { Folder, MyCalendar, MyLeave } from "./hr.tsx";

const Mine = lazy(() => import("./settings.tsx"));
const Company = lazy(() => import("./places.tsx").then((m: any) => ({ default: m.Settings as React.ComponentType<any> })));
const TABS = [["details", "Details", IdCard, "Phone, bank account and work details"], ["attendance", "Attendance", CalendarCheck, "Punch in and out, and your month"], ["leave", "Leave", Plane, "Ask for leave and see what is left"], ["payslips", "Payslips", ReceiptText, "View and download each month"], ["documents", "Documents", FileText, "Your papers and what is missing"], ["settings", "Settings", Gear, "Notifications, chat, reminders and sign out"]] as const;

export default function Profile({ tab }: { tab: "" | "details" | "attendance" | "leave" | "payslips" | "documents" | "settings" }) {
  const b = useBoot(), phone = useNarrow(), q = useGet("/me"), tabs = TABS.filter(([k]) => b.punches || (k !== "attendance" && k !== "leave"));
  if (!b.punches && (tab === "attendance" || tab === "leave")) return <Redirect to="/me" />;
  return <Load q={q}>{(d: Any) => <div className="me">
    {tab === "" ? <><header className="me-head"><Ava l name={d.person.name} /><div className="grow"><h1>{d.person.name}</h1><p className="soft">{[d.person.title, d.person.employee_code].filter(Boolean).join(", ")}</p></div><Link className="btn s" href="/me/details">My details</Link></header>
      <Sections label="Profile" rows={tabs.filter(([k]) => k !== "details" && !(phone && (k === "attendance" || k === "leave"))).map(([k, l, I, sub]) => ({ to: `/me/${k}`, l, I, sub }))} /></>
      : <><Back to="/me">My profile</Back><div className="head"><h1>{tabs.find(([k]) => k === tab)?.[1]}</h1></div></>}
    {tab === "details" && <Details d={d} />}
    {tab === "attendance" && <><PunchCard /><MyCalendar /></>}
    {tab === "leave" && <MyLeave />}
    {tab === "payslips" && <Payslips id={b.me.id} />}
    {tab === "documents" && <Folder id="me" me={b.me.id} />}
    {tab === "settings" && <><Suspense fallback={null}><Mine /></Suspense>{b.me.ceo && <SignatureCard />}<ThisDevice />{(b.me.ceo || b.money || b.hr || b.me.admin) && <Suspense fallback={null}><Company inside /></Suspense>}</>}
  </div>}</Load>;
}

function Details({ d }: { d: Any }) {
  const b = useBoot(), l = useGet("/me/settings").data?.locked as Any | undefined, [edit, set] = useState(false), [ask, setAsk] = useState(false), [work, setWork] = useState(false), x = d.private || {}, p = d.person;
  const row = (l: string, v: any) => <div><dt>{l}</dt><dd>{v || <span className="faint">Not added</span>}</dd></div>;
  return <>
    <Sect title="My details" act={<button type="button" className="btn s" onClick={() => set(true)}><Pencil />Edit</button>}>
      <dl className="me-dl">{row("Phone", x.phone)}{row("Personal email", x.personal_email)}{row("Home address", x.address)}{row("Emergency contact", x.emergency)}</dl>
    </Sect>
    <MyBank />
    <Sect title="Work" act={b.hr ? <button type="button" className="btn s" onClick={() => setWork(true)}><Pencil />Edit</button> : undefined}>
      <dl className="me-dl">{row("Email", p.email)}{l && <>{row("Title", l.title)}{row("Department", l.departments)}</>}{row("Reports to", p.manager)}{row("Joined", p.joined_on && day(p.joined_on, true))}{row("Date of birth", x.born_on && day(x.born_on, true))}{l?.employee_code && row("Employee code", l.employee_code)}{!b.viewing && l?.salary_month != null && row("Monthly salary", inr(l.salary_month))}{l?.role && row("Access", l.role)}</dl>
      {!b.hr && !b.viewing && <button type="button" className="btn" style={{ marginTop: 12 }} onClick={() => setAsk(true)}>Ask HR to change</button>}
    </Sect>
    {ask && <FormModal title="Ask HR to change a detail" intro="This goes to the Head of HR. Nothing changes until they change it." go="Send" fields={{ words: { t: "long", label: "What should change", req: true } }} close={() => setAsk(false)} send={async (v) => { await api("/me/ask-change", v); refresh(); toast("Sent to HR"); }} />}
    {work && <FormModal title="Edit work details" fields={{ joined_on: { t: "date", label: "Joined", big: true }, born_on: { t: "date", label: "Date of birth", big: true }, }} init={{ joined_on: p.joined_on || "", born_on: x.born_on || "" }}
      close={() => setWork(false)} send={async ({ joined_on, ...rest }: Any) => { if (joined_on) await api(`/people/${p.id}`, { joined_on }, "PATCH"); await api(`/people/${p.id}/pay`, rest); refresh(); toast("Saved"); }} />}
    {edit && <FormModal title="Edit my details" fields={{ phone: { t: "text", label: "Phone", big: true }, personal_email: { t: "text", label: "Personal email", hint: "For your letters after you leave", big: true }, address: { t: "long", label: "Home address" }, emergency: { t: "text", label: "Emergency contact", hint: "Name and phone number", big: true } }} init={{ phone: x.phone || "", personal_email: x.personal_email || "", address: x.address || "", emergency: x.emergency || "" }} close={() => set(false)} send={async (v) => { await api("/me/details", v); refresh(); toast("Saved"); }} />}
  </>;
}

function ThisDevice() {
  const b = useBoot(), [phone, setPhone] = useState(false);
  useEffect(() => { void canBio().then(setPhone); }, []);
  return <>
    <Sect title="This device">
      {b.emailSignin && phone && <div className="list"><div className="item wrap"><span className="grow" style={{ minWidth: 200 }}><b>Fingerprint or face</b><br /><span className="sub">Open HQ on this phone without typing your PIN</span></span><button type="button" className="btn" onClick={() => void enrolBio().then(() => toast("Fingerprint or face is on")).catch((e: any) => { if (e.name !== "NotAllowedError") toast(e.message, true); })}>Turn on</button></div></div>}
      <button type="button" className="btn me-out" onClick={() => (forgetSchools(b.me.id), stopPush()).then(() => api("/logout", {})).then(() => location.assign("/"))}><LogOut />Sign out</button>
    </Sect>
  </>;
}

function Payslips({ id }: { id: string }) {
  const q = useGet("/doc/payslips/", id), open = useOpenDoc();
  return <Load q={q} n={3}>{(d: Any) => d.docs.length ? <ul className="slips">{d.docs.map((x: Doc & { net: number; month: string; label: string }) => <li key={x.src}>
    <span className="slip-m"><b>{x.month ? month(x.month) : x.label}</b><span className="num">{x.month ? x.month.slice(0, 4) : ""}</span></span>
    <span className="grow"><b className="num">{inr(x.net)}</b><br /><span className="sub">Net pay</span></span>
    <button type="button" className="btn i" aria-label={`View ${x.name}`} onClick={() => open(x)}><Eye /></button>
    <a className="btn p i" aria-label={`Download ${x.name}`} href={x.save} download><Download /></a>
  </li>)}</ul> : <div className="list"><Empty>Each month's payslip appears here once the salary is paid.</Empty></div>}</Load>;
}
