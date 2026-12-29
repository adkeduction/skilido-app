// Sales to renewal on one page. Every number opens the records behind it.
import { useState } from "react";
import { useGet } from "./lib.tsx";
import { Empty, Head, Load, Modal, useGo } from "./ui.tsx";
import "./srm.css";

type Any = any;
const GROUPS = ["Sales", "Money", "Operations", "Retention"];

export default function Lifecycle() {
  const [f, set] = useState({ period: "year", owner: "", product: "", city: "" }), [open, setOpen] = useState<{ title: string; items: Any[] } | null>(null), go = useGo();
  const q = useGet<Any>(`/lifecycle?${new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString()}`);
  const see = (href: string) => { setOpen(null); go(href.startsWith("/") ? href : "?r=" + href); };
  const pick = (k: keyof typeof f, label: string, o: [string, string][]) => <select className="in" style={{ width: "auto", flex: "1 1 140px", maxWidth: 220 }} aria-label={label} value={f[k]} onChange={(e) => set({ ...f, [k]: e.target.value })}>{o.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>;
  return <>{!location.pathname.startsWith("/w/") && <Head title="School lifecycle" />}
    <Load q={q}>{(d) => <>
      <div className="row wrap" style={{ marginBottom: 14 }}>
        {pick("period", "Period", [["month", "This month"], ["quarter", "This quarter"], ["year", "This financial year"], ["all", "All time"]])}
        {!!d.filters.owner.length && pick("owner", "Salesperson", [["", "All salespeople"], ...d.filters.owner.map((x: Any) => [x.id, x.name] as [string, string])])}
        {pick("product", "Programme", [["", "All programmes"], ...d.filters.product.map((x: Any) => [x.id, x.name] as [string, string])])}
        {pick("city", "City", [["", "All cities"], ...d.filters.city.map((x: string) => [x, x] as [string, string])])}
      </div>
      {GROUPS.map((g) => { const tiles = d.tiles.filter((t: Any) => t.group === g); return <section className="sect" key={g}><header><h2>{g}</h2></header>
        <div className="lc">{tiles.map((t: Any) => <button key={t.key} type="button" className={"lc-t" + (t.items.length ? (["late", "overdue", "issues", "owed"].includes(t.key) ? " bad" : ["today", "pending", "risk", "watch"].includes(t.key) ? " warn" : "") : "")} disabled={!t.items.length} onClick={() => setOpen({ title: t.label, items: t.items })}><span>{t.label}</span><b>{t.value ?? "No data"}</b>{t.sub && <small>{t.sub}</small>}</button>)}</div>
        {g === "Money" && !d.money && <p className="small soft">Collections and outstanding amounts are shown to Finance and the CEO.</p>}</section>; })}
      <section className="sect"><header><h2>Pipeline by stage</h2></header><div className="lc-funnel">{d.funnel.map((s: Any) => { const most = Math.max(1, ...d.funnel.map((x: Any) => x.n)); return <button key={s.key} type="button" disabled={!s.n} onClick={() => setOpen({ title: s.label, items: s.items })}><span>{s.label}</span><i><i style={{ width: `${(100 * s.n) / most}%` }} /></i><b>{s.n}</b><small>{s.n ? s.value : ""}</small></button>; })}</div></section>
      {d.tables.map((t: Any) => <section className="sect" key={t.key}><header><h2>{t.title}</h2></header><div className="pr-scroll"><table className="lc-table"><thead><tr>{t.cols.map((c: string) => <th key={c}>{c}</th>)}</tr></thead><tbody>{t.rows.map((r: Any) => <tr key={r.id}>{r.cells.map((c: string, i: number) => <td key={i}>{i === 0 && t.key === "people" ? <button type="button" className="linkish" onClick={() => set({ ...f, owner: r.id })}>{c}</button> : c}</td>)}</tr>)}</tbody></table></div></section>)}
    </>}</Load>
    {open && <Modal title={open.title} close={() => setOpen(null)}><div className="db">{open.items.length ? <div className="list">{open.items.map((x, i) => <button key={i} type="button" className="item go" disabled={!x.href} onClick={() => see(x.href)}><span className="grow"><span className="ttl">{x.title}</span>{x.sub && <span className="sub">{x.sub}</span>}</span>{x.right && <span className="num small">{x.right}</span>}</button>)}</div> : <Empty>Nothing here.</Empty>}</div></Modal>}
  </>;
}
