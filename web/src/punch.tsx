// Punch in and out: the card that shows the day, the camera-and-location sheet, and the report HR and Accounts read.
import "./punch.css";
import { useEffect, useRef, useState } from "react";
import { Camera, CalendarPlus, Check, LocateFixed, LogIn, LogOut, MapPin, PencilLine, Plane, TriangleAlert } from "lucide-react";
import { api, day, iso, month, refresh, s, toast, useBoot, useGet, type Any } from "./lib.tsx";
import { Ava, Empty, FormModal, Head, Load, Modal, Pill, Sect, Table } from "./ui.tsx";
import { sendRaw } from "./files.tsx";
import { preview } from "./preview.tsx";

export const clock = (t: any) => (t ? new Date(t).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "–");
const at = (hm: string) => +hm.slice(0, 2) * 60 + +hm.slice(3, 5), h12 = (hm: string) => `${((+hm.slice(0, 2) + 11) % 12) + 1}:${hm.slice(3, 5)}`;
const minsNow = (d: Date) => { const x = new Date(d.getTime() + 330 * 60_000); return x.getUTCHours() * 60 + x.getUTCMinutes(); };
const metres = (a: Any, b: Any) => { const r = (x: number) => (x * Math.PI) / 180, v = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2; return Math.round(12_742_000 * Math.asin(Math.min(1, Math.sqrt(v)))); };
const useNow = () => { const [n, set] = useState(() => new Date()); useEffect(() => { const t = setInterval(() => set(new Date()), 15_000); return () => clearInterval(t); }, []); return n; };

/** 570 minutes reads as 9 h 30 min. */
export const hm = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m || 0} min`);

/** Three late arrivals are free, the fourth costs half a day, then it starts again. */
function LateDots({ late }: { late: number }) {
  const used = late && late % 4 === 0 ? 4 : late % 4;
  return <span className="pc-dots" role="img" aria-label={`${s(late, "late arrival")} this month`}>{[1, 2, 3].map((i) => <i key={i} className={i <= used ? "on" : ""} />)}<i className={"cut" + (used === 4 ? " on" : "")}>½</i></span>;
}

export function PunchCard({ compact }: { compact?: boolean }) {
  const q = useGet("/punch"), now = useNow(), [open, set] = useState<"in" | "out" | null>(null), d = q.data as Any;
  if (!d) return <div className="pc wait" aria-busy="true" />;
  if (d.source !== "hq") return null;
  const t = d.today, w = d.work_day, from = at(w.start), to = at(w.end), pos = (m: number) => `${Math.max(0, Math.min(100, ((m - from) / (to - from)) * 100))}%`;
  const inM = t?.in_at ? minsNow(new Date(t.in_at)) : null, outM = t?.out_at ? minsNow(new Date(t.out_at)) : null, nextDay = d.yesterday || (t?.out_at && iso(new Date(t.out_at)) > t.on_date), endM = nextDay ? 24 * 60 : outM ?? (inM != null ? minsNow(now) : null);
  const leave = t?.status === "leave", next: "in" | "out" | null = leave ? null : !t?.in_at ? "in" : !t.out_at ? "out" : null;
  const extra = next === "out" ? Math.max(0, Math.floor((now.getTime() - (d.off && !d.yesterday ? +new Date(t.in_at) : Math.max(+new Date(t.in_at), Date.parse(`${d.on}T${w.end}:00+05:30`)))) / 60_000)) : 0;
  const line = leave ? "You are on leave today." : d.yesterday ? `In since ${clock(t.in_at)} yesterday. Punch out when you finish, before 6 in the morning.` : !t?.in_at ? (d.off ? `${d.holiday ? `Holiday: ${d.holiday}` : "Sunday"}. Any work today is overtime.` : minsNow(now) > from + Number(w.grace) ? "You have not punched in. It now counts as late." : `Punch in by ${h12(w.start.slice(0, 3) + String(+w.start.slice(3) + Number(w.grace)).padStart(2, "0"))} to be on time.`) : t.out_at ? `Done for the day. ${clock(t.in_at)} to ${clock(t.out_at)}, ${hm(Math.round(Number(t.hours || 0) * 60))} worked${t.over_min ? `, ${hm(t.over_min)} overtime` : ""}.` : `In since ${clock(t.in_at)}${t.late_min ? `, ${t.late_min} min late` : ""}.${extra ? ` Overtime so far ${hm(extra)}.` : ""}`;
  return <section className={"pc" + (compact ? " compact" : "")} aria-label="Today's attendance">
    <div className="pc-top"><span className="pc-time num">{clock(now)}</span><span className="pc-hours">Office {h12(w.start)} to {h12(w.end)}</span></div>
    <p className="pc-line" role="status">{line}</p>
    <div className="pc-track" aria-hidden><i className="grace" style={{ width: pos(from + Number(w.grace)) }} />{inM != null && <i className={"done" + (t.late_min ? " late" : "")} style={{ left: pos(inM), right: `calc(100% - ${pos(endM!)})` }} />}{inM == null && <i className="nowmark" style={{ left: pos(minsNow(now)) }} />}</div>
    <div className="pc-ends" aria-hidden><span>{h12(w.start)}</span><span>{h12(w.end)}</span></div>
    {next && (next === "out" || !d.off) && <button type="button" className="pc-go" onClick={() => set(next)}>{next === "in" ? <LogIn /> : <LogOut />}{next === "in" ? "Punch in" : "Punch out"}</button>}
    {next === "in" && d.off && <button type="button" className="pc-alt" onClick={() => set(next)}>I am working today</button>}
    <div className="pc-late"><LateDots late={d.late} /><span>{d.late === 0 ? "No late arrivals this month" : d.late % 4 === 0 ? `${s(d.late, "late")} this month, ${d.half_days === 0.5 ? "half a day" : `${d.half_days} days`} to be cut` : d.free === 0 ? "The next late arrival costs half a day" : `${s(d.free, "more late arrival")} free`}</span></div>
    {open && <PunchSheet kind={open} d={d} close={() => set(null)} />}
  </section>;
}

/** Camera and location, side by side with the one button that uses them. Nothing is kept until it is pressed. */
function PunchSheet({ kind, d, close }: { kind: "in" | "out"; d: Any; close: () => void }) {
  const video = useRef<HTMLVideoElement>(null), [cam, setCam] = useState<"wait" | "on" | "off">("wait"), [pos, setPos] = useState<GeolocationPosition | null>(null), [geo, setGeo] = useState(""), [away, setAway] = useState(false), [reason, setReason] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  useEffect(() => {
    let stream: MediaStream | null = null, gone = false;
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: "user", width: { ideal: 720 }, height: { ideal: 720 } }, audio: false }).then((x) => { if (gone) return x.getTracks().forEach((t) => t.stop()); stream = x; if (video.current) { video.current.srcObject = x; void video.current.play().catch(() => {}); } setCam("on"); }).catch(() => setCam("off"));
    if (!navigator.mediaDevices) setCam("off");
    const watch = navigator.geolocation?.watchPosition((p) => { setGeo(""); setPos((was) => (!was || p.coords.accuracy <= was.coords.accuracy || p.timestamp - was.timestamp > 20_000 ? p : was)); }, (e) => setGeo(e.code === 1 ? "Location is blocked. Allow it for this site in your browser settings." : "Your location can't be found yet. Turn on location and move near a window."), { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 });
    if (!navigator.geolocation) setGeo("This device cannot give a location.");
    return () => { gone = true; stream?.getTracks().forEach((t) => t.stop()); if (watch != null) navigator.geolocation.clearWatch(watch); };
  }, []);
  const o = d.office, dist = o && pos ? metres(o, { lat: pos.coords.latitude, lng: pos.coords.longitude }) : null, acc = pos ? Math.round(pos.coords.accuracy) : null, near = dist != null && acc != null && acc <= o.accuracy && dist <= o.radius + Math.min(acc, 20);
  const ready = cam === "on" && !!pos && (away ? reason.trim().length >= 3 : !o || near) && !busy;
  async function go() {
    const v = video.current!; if (!v.videoWidth) return; setBusy(true); setError("");
    try {
      const size = Math.min(v.videoWidth, v.videoHeight, 640), c = document.createElement("canvas"); c.width = c.height = size; const side = Math.min(v.videoWidth, v.videoHeight); c.getContext("2d")!.drawImage(v, (v.videoWidth - side) / 2, (v.videoHeight - side) / 2, side, side, 0, 0, size, size);
      const blob = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("The photo could not be taken. Try again."))), "image/jpeg", 0.82));
      const f = await sendRaw(`/files?name=punch-${iso()}.jpg`, blob);
      const r: Any = await api("/punch", { kind, file_id: f.id, lat: pos!.coords.latitude, lng: pos!.coords.longitude, accuracy: pos!.coords.accuracy, away, reason });
      refresh(); toast(kind === "out" ? "Punched out" : r.late_min ? `Punched in, ${r.late_min} min late` : "Punched in on time"); close();
    } catch (e: any) { setError(e.message); setBusy(false); }
  }
  return <Modal title={kind === "in" ? "Punch in" : "Punch out"} close={close} cls="ps">
    <div className="db ps-body">
      <div className={"ps-cam " + cam}><video ref={video} playsInline muted />{cam !== "on" && <p>{cam === "wait" ? "Opening the camera…" : "The camera is blocked. Allow it for this site in your browser settings, or call HR to enter your time."}</p>}{cam === "on" && <span className="ps-ring" aria-hidden />}</div>
      <div className={"ps-loc " + (away || near ? "ok" : pos && o ? "warn" : "")}><MapPin aria-hidden /><span>{geo ? geo : !pos ? "Finding where you are…" : !o ? `Location found, within about ${acc} m. The office location is not set yet.` : near ? `At the office (about ${dist} m away, ±${acc} m)` : acc! > o.accuracy ? `Location is only accurate to ±${acc} m. Move near a window, or use your phone.` : `About ${dist} m from the office (±${acc} m)`}</span></div>
      {o?.away && <label className="ps-away"><input type="checkbox" checked={away} onChange={(e) => setAway(e.target.checked)} /><span>I am working outside the office</span></label>}
      {away && <input className="in" value={reason} maxLength={200} placeholder="Where? For example, visit to Sunrise School" aria-label="Where you are working" onChange={(e) => setReason(e.target.value)} />}
      {error && <p className="err" role="alert">{error}</p>}
    </div>
    <div className="df ps-foot"><button type="button" className="btn p ps-go" disabled={!ready} onClick={go}>{busy ? "Saving…" : <><Camera />{kind === "in" ? "Take photo and punch in" : "Take photo and punch out"}</>}</button></div>
  </Modal>;
}

/* ── HR and Accounts ── */
export function HrEntry({ close, person }: { close: () => void; person?: string }) {
  return <FormModal title="Enter attendance for someone" go="Save" intro="Use this when someone could not punch, for example when the network was down." fields={{ person_id: { t: "person", label: "Who", req: true, big: true }, on_date: { t: "date", label: "Day", req: true }, in: { t: "time", label: "Came in", req: true }, out: { t: "time", label: "Left" }, reason: { t: "text", label: "Why HR is entering it", req: true, big: true }, files: { t: "files", label: "Proof (photo, screenshot or PDF)", req: true, big: true, most: 1 } }} init={{ person_id: person, on_date: iso(), files: [] }} close={close} send={async (v) => { const r: Any = await api("/punch/hr", v); refresh(); toast(r.late_min ? `Saved, ${r.late_min} min late` : "Saved"); }} />;
}
export const RecordLeave = ({ close, person }: { close: () => void; person?: string }) => <FormModal title="Record leave" go="Record and tell them" intro="For leave already agreed outside HQ. It counts at once. Sundays and holidays are not counted." fields={{ person_id: { t: "person", label: "Who", req: true, big: true }, leave_type: { t: "select", label: "Kind", req: true, o: ["Casual", "Sick", "Unpaid"].map((k) => [k, k]) }, from_on: { t: "date", label: "First day", req: true }, to_on: { t: "date", label: "Last day", req: true }, reason: { t: "text", label: "Why HR is recording it", req: true, big: true } }} init={{ person_id: person, leave_type: "Casual" }} close={close} send={async (v) => { const r: Any = await api("/leave/record", v); refresh(); toast(`${s(r.days, "day")} of leave recorded`); }} />;
export const Holiday = ({ close }: { close: () => void }) => <FormModal title="Declare a holiday" go="Declare and tell everyone" intro="Everyone in HQ gets a notification." fields={{ name: { t: "text", label: "Holiday", req: true, big: true }, on_date: { t: "date", label: "Day", req: true }, to_on: { t: "date", label: "Last day, if more than one" } }} close={close} send={async (v) => { const r: Any = await api("/holidays", v); refresh(); toast(`${s(r.added, "holiday day")} declared`); }} />;

export function OfficePlace({ close, now }: { close: () => void; now: Any }) {
  const [v, set] = useState<Any>(() => ({ lat: "", lng: "", radius: 15, accuracy: 60, away: true, ...(now || {}) })), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  const here = () => { setMsg("Finding where you are…"); navigator.geolocation.getCurrentPosition((p) => { set((o: Any) => ({ ...o, lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) })); setMsg(`Found, accurate to about ${Math.round(p.coords.accuracy)} m.${p.coords.accuracy > 30 ? " For a better fix, use a phone near a window and try again." : ""}`); }, () => setMsg("Location is blocked or unavailable on this device."), { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 }); };
  const save = async () => { setBusy(true); try { await api("/settings", { key: "office", value: v }); refresh(); toast("Office location saved"); close(); } catch (e: any) { setMsg(e.message); setBusy(false); } };
  const num = (k: string, label: string) => <label className="field"><span>{label}</span><input className="in num" inputMode="decimal" value={v[k]} onChange={(e) => set({ ...v, [k]: e.target.value })} /></label>;
  return <Modal title="Office location" close={close}><div className="db stack"><p className="soft">Stand at the office door or your usual desk and press the button. Punches are accepted within the distance below.</p><button type="button" className="btn" onClick={here}><LocateFixed />Use where I am now</button>{msg && <p className="small soft" role="status">{msg}</p>}<div className="pc-pair">{num("lat", "Latitude")}{num("lng", "Longitude")}{num("radius", "Allowed distance (m)")}{num("accuracy", "Least accuracy accepted (±m)")}</div><p className="small soft">Phones indoors are often off by 10 to 30 m, so up to 20 m of that is allowed on top. Laptops are usually less exact than phones.</p><label className="ps-away"><input type="checkbox" checked={v.away} onChange={(e) => set({ ...v, away: e.target.checked })} /><span>Allow “working outside the office”, with a reason</span></label></div><div className="df"><button type="button" className="btn q x-cancel" onClick={close}>Cancel</button><button type="button" className="btn p" disabled={busy || !v.lat} onClick={save}>Save</button></div></Modal>;
}

export function AttendanceReport() {
  const [m, setM] = useState(() => iso().slice(0, 7)), q = useGet("/punch/report", `?month=${m}-01`), [ui, setUi] = useState<"" | "entry" | "leave" | "holiday" | "office">(""), b = useBoot();
  return <><Head title="Attendance report" sub="Late arrivals, half days and missing punch outs">{b.hr && <><button type="button" className="btn p" onClick={() => setUi("entry")}><PencilLine />Enter for someone</button><button type="button" className="btn" onClick={() => setUi("leave")}><Plane />Record leave</button><button type="button" className="btn" onClick={() => setUi("holiday")}><CalendarPlus />Declare holiday</button></>}</Head>
    <div className="row wrap" style={{ marginBottom: 16 }}><input className="in" type="month" style={{ width: 190 }} value={m} max={iso().slice(0, 7)} aria-label="Month" onChange={(e) => e.target.value && setM(e.target.value)} /><span className="grow" />{b.hr && <button type="button" className="btn q" onClick={() => setUi("office")}><MapPin />Office location</button>}</div>
    <Load q={q}>{(d: Any) => <>
      {d.can.hr && !d.office && <p className="note" style={{ marginBottom: 16 }}><TriangleAlert aria-hidden style={{ width: 15, verticalAlign: -2 }} /> The office location is not set, so punches are accepted from anywhere. Set it from the office.</p>}
      <Table rows={d.rows} find={(p: Any) => p.name} empty="Nobody yet." cols={[{ h: "Name", s: (p: Any) => p.name, c: (p: Any) => <span className="row"><Ava name={p.name} /><span className="trunc">{p.name}</span></span> }, { h: "Days in", r: true, hide: true, s: (p: Any) => p.days, c: (p: Any) => p.days }, { h: "Late", r: true, s: (p: Any) => p.late, c: (p: Any) => <span className={p.late >= 4 ? "bad b" : p.late === 3 ? "warn" : ""}>{p.late}</span> }, { h: "Half days cut", r: true, s: (p: Any) => p.half_days, c: (p: Any) => (p.half_days ? <Pill t="bad">{p.half_days} day</Pill> : <span className="faint">–</span>) }, { h: "Hours", r: true, hide: true, s: (p: Any) => p.hours, c: (p: Any) => hm(Math.round(p.hours * 60)) }, { h: "Overtime", r: true, s: (p: Any) => p.over_min, c: (p: Any) => (p.over_min ? hm(p.over_min) : <span className="faint">–</span>) }, { h: "No punch out", r: true, hide: true, s: (p: Any) => p.open, c: (p: Any) => p.open || <span className="faint">–</span> }, { h: "Late on", hide: true, c: (p: Any) => <span className="small soft">{p.dates.map((x: string) => +x.slice(8)).join(", ")}</span> }]} />
      {d.can.hr && <Sect title="Today's punches" n={d.punches.length || undefined}>{d.punches.length ? <div className="list">{d.punches.map((x: Any) => <div className="item" key={x.id}>{x.file_id && x.source === "self" ? <button type="button" className="pc-thumb" aria-label={`Open ${x.name}'s photo`} onClick={() => preview({ name: `${x.name} ${clock(x.at)}.jpg`, src: `/api/files/${x.file_id}`, save: `/api/files/${x.file_id}?save=1` })}><img src={`/api/files/${x.file_id}`} alt="" loading="lazy" /></button> : <span className="pc-thumb"><PencilLine aria-hidden /></span>}<span className="grow"><b>{x.name}</b><br /><span className="sub">{x.kind === "in" ? "In" : "Out"} {clock(x.at)}{x.source === "hr" ? `, entered by ${x.by_name}` : x.distance_m != null ? `, ${x.distance_m} m from the office` : ""}{x.reason ? `, ${x.reason}` : ""}</span></span>{x.place === "away" && <Pill t="warn">Outside</Pill>}{x.source === "self" && x.place === "office" && <Pill t="ok"><Check aria-hidden />Office</Pill>}</div>)}</div> : <div className="list"><Empty>Nobody has punched today.</Empty></div>}</Sect>}
      {d.can.hr && !!d.out.length && <Sect title="Not punched in today" n={d.out.length}><p className="soft small">{d.out.map((x: Any) => x.name).join(", ")}</p></Sect>}
    </>}</Load>
    {ui === "entry" && <HrEntry close={() => setUi("")} />}{ui === "leave" && <RecordLeave close={() => setUi("")} />}{ui === "holiday" && <Holiday close={() => setUi("")} />}{ui === "office" && <OfficePlace now={(q.data as Any)?.office} close={() => setUi("")} />}
  </>;
}
export const monthLabel = (m: string) => month(m, true), dayLabel = (d: string) => day(d);
