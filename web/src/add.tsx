// The + menu: everything that can be added, grouped by whose it is, found by name or by the everyday word for it.
import "./add.css";
import { useState } from "react";
import { Briefcase, CalendarPlus, Camera, CircleHelp, ClipboardCheck, IndianRupee, Megaphone, Plus, ScanLine, Search, ShoppingCart, SquarePen, X, type LucideIcon } from "lucide-react";
import { useBoot, type Any } from "./lib.tsx";
import { DEPT, Modal } from "./ui.tsx";
import { hasFinance } from "./tabs.tsx";

type Item = { id: string; l: string; sub?: string; I: LucideIcon; words: string; group: string };
const WORDS: Record<string, string> = { task: "todo to do work reminder", deal: "sale opportunity pipeline school", visit: "meeting school field", lead: "enquiry contact prospect", post: "social instagram content", campaign: "marketing ads", need: "delivery dispatch send kit", item: "stock inventory goods", issue: "problem bug complaint ticket", feature: "idea request roadmap", holiday: "off leave closed festival", candidate: "hiring applicant resume", opening: "job vacancy hire", paper: "document certificate upload", invoice: "bill client money", session: "training class", content: "lesson course material", school: "customer client institution", quote: "quotation price", filing: "tax gst tds", subscription: "renewal software", asset: "laptop equipment", launch: "onboarding school start", commitment: "promise follow up" };

export function AddMenu({ close, pick }: { close: () => void; pick: (x: string) => void }) {
  const b = useBoot(), [t, set] = useState(""), [i, at] = useState(-1);
  const dept = (c: string) => b.depts.find((d: Any) => d.code === c)?.name || "Other";
  const mine: Item[] = [
    ...(b.punches ? [{ id: "punch", l: "Punch in or out", I: Camera, words: "attendance check in clock", group: "For me" }, { id: "q:leave", l: "Ask for leave", I: CalendarPlus, words: "holiday vacation sick casual off", group: "For me" }] : []),
    { id: "q:expense", l: "Expense claim", I: IndianRupee, words: "reimbursement money spent travel receipt", group: "For me" },
    { id: "k:task", l: "Task", I: ClipboardCheck, words: WORDS.task, group: "For me" },
    { id: "q:help", l: "Ask another team", I: CircleHelp, words: "request help department support", group: "For me" },
    { id: "q:purchase", l: "Purchase request", I: ShoppingCart, words: "buy order need", group: "For me" },
    ...(hasFinance(b) ? [{ id: "scan", l: "Scan a bill", I: ScanLine, words: "camera upload invoice vendor", group: "For me" }] : []),
    ...(b.me.admin ? [{ id: "a:news", l: "Announcement", I: Megaphone, words: "notice tell everyone message", group: "For me" }] : []),
  ];
  const kinds: Item[] = Object.values(b.kinds as Any).filter((k: Any) => k.create && k.id !== "task" && k.id !== "quote").map((k: Any) => ({ id: "k:" + k.id, l: k.one, I: DEPT[k.dept] || Briefcase, words: `${WORDS[k.id] || ""} ${k.label}`, group: dept(k.dept) }));
  const own = b.me.depts.map(dept), rank = (g: string) => (g === "For me" ? 0 : own.includes(g) ? 1 : 2);
  const q = t.trim().toLowerCase(), found = [...mine, ...kinds].filter((x) => !q || q.split(/\s+/).every((w) => `${x.l} ${x.words} ${x.group}`.toLowerCase().includes(w))).sort((a, z) => rank(a.group) - rank(z.group) || a.group.localeCompare(z.group));
  const groups = [...new Set(found.map((x) => x.group))];
  const keys = (e: React.KeyboardEvent) => { if (e.key === "ArrowDown") { e.preventDefault(); at((i + 1) % Math.max(1, found.length)); } if (e.key === "ArrowUp") { e.preventDefault(); at(i > 0 ? i - 1 : Math.max(0, found.length - 1)); } if (e.key === "Enter" && found[i]) { e.preventDefault(); pick(found[i].id); } };
  return <Modal cls="cmd add" close={close} label="Add something"><div className="inner">
    <header className="add-head"><h2>Add</h2><button type="button" className="btn q i" aria-label="Close" onClick={close}><X /></button></header>
    <label className="add-find"><Search aria-hidden /><input autoFocus={matchMedia("(pointer:fine)").matches} role="combobox" aria-expanded="true" aria-controls="add-list" aria-activedescendant={found[i] ? `add${i}` : undefined} aria-label="Search what to add" placeholder="Search: leave, expense, delivery…" value={t} onChange={(e) => { set(e.target.value); at(e.target.value.trim() ? 0 : -1); }} onKeyDown={keys} />{t && <button type="button" aria-label="Clear search" onClick={() => { set(""); at(-1); }}><X /></button>}</label>
    <div className="res add-list" id="add-list" role="listbox">
      {groups.map((g) => <div key={g} role="group" aria-label={g}><h3>{g}</h3><div className="add-grid">{found.map((x, j) => x.group !== g ? null : <button key={x.id} type="button" role="option" id={`add${j}`} aria-selected={i === j} onPointerMove={(e) => { if (e.pointerType === "mouse") at(j); }} onPointerLeave={(e) => { if (e.pointerType === "mouse") at(-1); }} onClick={() => pick(x.id)}><span className="add-i"><x.I aria-hidden /></span><span>{x.l}</span></button>)}</div></div>)}
      {!found.length && <p className="add-none"><SquarePen aria-hidden />Nothing called “{t}”. Try a simpler word.</p>}
    </div>
    <p className="add-hint hidephone">Use the arrow keys, then Enter. <Plus aria-hidden /> opens with C.</p>
  </div></Modal>;
}
