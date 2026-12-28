// The one page of HQ that opens without signing in: an opening and its application form, at /apply/<token>. It shows the title, department and description and nothing else from HQ.
// /apply/interviews is for our own interviewers. They have no Hiring tab, so the notice they get opens their interviews here; it needs a sign-in like the rest of HQ.
import { lazy, Suspense, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react"; import { useRoute } from "wouter"; import { useQuery } from "@tanstack/react-query"; import { ArrowDown, ArrowLeft, Briefcase, Building2, Check, Clock, FileText, MapPin, Plus, Upload, Users, X } from "lucide-react";
import { api, ApiError, useToast, type Any, boot } from "./lib.tsx"; import { Drawn, Empty, Wait } from "./ui.tsx"; import { Preview } from "./preview.tsx"; import "./hiring.css";

const MyInterviews = lazy(() => import("./hiring.tsx").then((m) => ({ default: m.MyInterviews }))), MOST = 5_000_000;
// The official wordmark as it is: the white one on the navy head, the dark one elsewhere.
const Top = ({ children, navy }: { children?: ReactNode; navy?: boolean }) => <header className="hi-ptop"><span className="brand"><img src={navy ? "/skilido-light.webp" : "/skilido.webp"} alt="Skilido" style={{ width: "auto", height: 30 }} /></span>{children}</header>;
const Say = () => { const t = useToast(); return <div className="toasts">{t && <div key={t.n} className={"toast" + (t.bad ? " bad" : "")} role={t.bad ? "alert" : "status"}><Drawn bad={t.bad} />{t.text}</div>}</div>; };

export default function Apply() { const [, p] = useRoute("/apply/:token"), token = p?.token || ""; return token === "interviews" ? <Mine /> : <Opening token={token} />; }
function Mine() {
  const q = useQuery<Any>({ queryKey: ["boot"], queryFn: boot, staleTime: 5 * 60_000, retry: false }), e = q.error as ApiError | null; useEffect(() => { document.title = "My interviews, Skilido HQ"; }, []);
  return <div className="hi-page"><Top><a className="btn q" href="/"><ArrowLeft />Back to HQ</a></Top><main className="hi-mine"><h1>My interviews</h1>{q.data ? <Suspense fallback={<Wait n={4} />}><MyInterviews /></Suspense> : e ? <div className="list"><Empty act={e.status === 401 ? <a className="btn p" href="/">Sign in</a> : <button type="button" className="btn" onClick={() => q.refetch()}>Try again</button>}>{e.status === 401 ? "Sign in to HQ first, then open your interview again." : e.message}</Empty></div> : <Wait n={4} />}</main><Preview /><Say /></div>;
}

const KIND = (f: File) => (/\.(pdf|docx)$/i.test(f.name) ? "" : /\.doc$/i.test(f.name) ? "This is an older Word file. Save it as PDF or DOCX and choose it again." : "Choose a PDF or Word (DOCX) file.");
const STEP: Any = { screening: "Screening", shortlisted: "Shortlist", exam: "Assessment", interview: "Interview" };
function Opening({ token }: { token: string }) {
  const q = useQuery<Any>({ queryKey: ["apply", token], queryFn: () => api("/apply/" + encodeURIComponent(token)), retry: (n, e) => n < 2 && !((e as ApiError).status >= 400), refetchOnWindowFocus: false }), [sent, done] = useState(false), o = q.data, e = q.error as ApiError | null;
  useEffect(() => { document.title = o ? `${o.title}, Skilido` : "Apply, Skilido"; }, [o]); useEffect(() => { if (sent) scrollTo(0, 0); }, [sent]);
  if (!o) return <div className="hi-page"><Top />{e ? <main className="hi-thanks"><h1>{e.status === 404 ? "This opening isn't taking applications" : "The page couldn't be opened"}</h1><p>{e.status === 404 ? "It may have been filled, or the link may be incomplete. Check the link with whoever sent it to you." : e.message}</p>{e.status !== 404 && <button type="button" className="btn" onClick={() => q.refetch()}>Try again</button>}</main> : <main className="hi-apply" aria-busy><Wait n={5} /></main>}</div>;
  const route = ["Apply", ...o.steps.map((x: string) => STEP[x]), "Offer"], facts: [any, string][] = [[Building2, o.dept], [MapPin, o.location], [Clock, o.job_type], [Briefcase, o.experience && `${o.experience} experience`], [Users, o.positions > 1 ? `${o.positions} openings` : ""]];
  return <div className="hi-page">
    <div className="hi-hero"><Top navy />
      <div className="hi-head"><h1>{sent ? "Your application is in" : o.title}</h1>
        {sent ? <p className="hi-lead">Thank you for applying for {o.title}. We have sent a note to your email address, and we will write again about the next step.</p>
          : <><ul className="hi-facts">{facts.filter(([, v]) => v).map(([I, v]) => <li key={v}><I aria-hidden />{v}</li>)}</ul><a className="hi-jump" href="#apply" onClick={(x) => { x.preventDefault(); document.getElementById("apply")?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" }); }}>Apply now<ArrowDown aria-hidden /></a></>}
        <ol className="hi-route" aria-label="How we hire for this role">{route.map((x, i) => <li key={x} className={i === 0 ? (sent ? "done" : "now") : sent && i === 1 ? "now" : ""} aria-current={i === (sent ? 1 : 0) ? "step" : undefined}><i>{sent && i === 0 ? <Check aria-hidden /> : null}</i>{x}</li>)}</ol>
      </div>
    </div>
    {!sent && <main className="hi-apply">{o.description ? <section className="hi-role"><h2>About the role</h2><p className="hi-about pre">{o.description}</p></section> : <section />}<Form token={token} o={o} done={() => done(true)} /></main>}</div>;
}
type Job = { role: string; company: string; from: string; to: string };
function Form({ token, o, done }: { token: string; o: Any; done: () => void }) {
  const id = useId(), form = useRef<HTMLFormElement>(null), pick = useRef<HTMLInputElement>(null), [file, setFile] = useState<File | null>(null), [e, err] = useState<{ m: string; f?: string } | null>(null), [busy, wait] = useState(false), [over, drag] = useState(false), [jobs, setJobs] = useState<Job[]>([]);
  const no = (m: string, f?: string) => { err({ m, f }); if (f) form.current?.querySelector<HTMLElement>(f === "resume" ? ".hi-drop button" : `[name="${f}"]`)?.focus(); }, choose = (f?: File | null) => { if (!f) return; const bad = KIND(f) || (f.size > MOST ? "The resume can be up to 5 MB." : f.size ? "" : "That file is empty."); if (bad) return no(bad, "resume"); setFile(f); err(null); };
  const send = async (x: FormEvent<HTMLFormElement>) => {
    x.preventDefault(); if (busy) return; const d = new FormData(x.currentTarget), v = (k: string) => String(d.get(k) || "").trim();
    if (!v("name")) return no("Your name is needed.", "name"); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v("email"))) return no("Enter your email address, like name@example.com.", "email"); if (!/^\+?[0-9][0-9 ()-]{6,18}$/.test(v("phone"))) return no("Enter your phone number, digits only.", "phone"); if (!v("city")) return no("Which city are you in?", "city"); if (!v("experience")) return no("Choose your experience.", "experience");
    const answers: Any = {}; for (const q of o.questions) { const a = v(q.id); if (q.required && !a) return no("This one needs an answer.", q.id); if (a) answers[q.id] = a; d.delete(q.id); } if (!file) return no("Attach your resume.", "resume");
    d.set("resume", file, file.name); d.set("answers", JSON.stringify(answers)); d.set("history", JSON.stringify(jobs)); wait(true); err(null);
    try { const r = await fetch("/api/apply/" + encodeURIComponent(token), { method: "POST", headers: { "x-hq": "1" }, body: d }), j = await r.json().catch(() => null); if (r.ok) return done(); no(j?.error || "Your application didn't get through. Try again.", j?.field); } catch { no("Your application didn't get through. Check your connection and try again."); } finally { wait(false); }
  };
  const bad = (k: string) => e?.f === k && <span className="err" id={id + "e"} role="alert">{e.m}</span>, a11y = (k: string) => ({ id: id + k, name: k, "aria-invalid": e?.f === k, "aria-describedby": e?.f === k ? id + "e" : undefined, onChange: () => { if (e?.f === k) err(null); } });
  const Field = (k: string, label: ReactNode, control: ReactNode, wide = false) => <div className={"field" + (wide ? " w" : "")} key={k}><label htmlFor={id + k}>{label}</label>{control}{bad(k)}</div>;
  const Line = (k: string, label: ReactNode, p: Any = {}, wide = false) => Field(k, label, <input className="in" {...a11y(k)} {...p} />, wide);
  const Pick = (k: string, label: ReactNode, list: string[], wide = false) => Field(k, label, <select className="in" {...a11y(k)} defaultValue=""><option value="">Choose</option>{list.map((x) => <option key={x}>{x}</option>)}</select>, wide);
  const opt = (t: string, need = false) => <>{t}{!need && <span className="faint"> (optional)</span>}</>;
  const edit = (i: number, k: keyof Job, v: string) => setJobs((l) => l.map((j, n) => (n === i ? { ...j, [k]: v } : j)));
  return <form ref={form} id="apply" className="hi-pform" noValidate onSubmit={send} aria-label={`Apply for ${o.title}`}>
    <fieldset><legend>About you</legend>{Line("name", "Full name", { autoComplete: "name", maxLength: 120 }, true)}{Line("email", "Email", { type: "email", autoComplete: "email", inputMode: "email", maxLength: 160 })}{Line("phone", "Phone", { type: "tel", autoComplete: "tel", inputMode: "tel", maxLength: 20 })}{Line("city", "City you live in", { autoComplete: "address-level2", maxLength: 80 })}{Line("linkedin", opt("LinkedIn profile"), { type: "url", inputMode: "url", placeholder: "https://www.linkedin.com/in/", maxLength: 200 })}</fieldset>
    <fieldset><legend>Your experience</legend>{Pick("experience", "Total experience", o.choices.experience)}{Pick("qualification", opt("Highest qualification"), o.choices.qualification)}{Pick("notice", opt("When can you join?"), o.choices.notice, true)}
      {jobs.map((j, i) => <div className="hi-job" key={i} role="group" aria-label={`Job ${i + 1}`}>{([["role", "Role"], ["company", "Where"], ["from", "From year"], ["to", "To year"]] as const).map(([k, l]) => <label key={k} className={k}><span>{l}</span><input className="in" value={j[k]} maxLength={k === "from" || k === "to" ? 20 : 100} inputMode={k === "from" || k === "to" ? "numeric" : "text"} onChange={(x) => edit(i, k, x.target.value)} /></label>)}<button type="button" className="btn q s hi-drop-job" onClick={() => setJobs((l) => l.filter((_, n) => n !== i))}><X />Remove</button></div>)}
      {jobs.length < 5 && <button type="button" className="hi-add" onClick={() => setJobs((l) => [...l, { role: "", company: "", from: "", to: "" }])}><Plus aria-hidden />{jobs.length ? "Add another job" : "Add a job you have done"}</button>}</fieldset>
    {!!o.questions.length && <fieldset><legend>A few questions</legend>{o.questions.map((q: Any) => { const label = opt(q.label, q.required); return q.type === "select" ? Pick(q.id, label, q.options, true) : q.type === "yesno" ? Pick(q.id, label, ["Yes", "No"], true) : q.type === "long" ? Field(q.id, label, <textarea className="in" rows={4} maxLength={2000} {...a11y(q.id)} />, true) : Line(q.id, label, { maxLength: 300 }, true); })}</fieldset>}
    <fieldset><legend>Resume</legend>
      <div className="field w"><div className={"hi-drop" + (over ? " over" : "") + (e?.f === "resume" ? " bad" : "")} onDragOver={(x) => { x.preventDefault(); drag(true); }} onDragLeave={() => drag(false)} onDrop={(x) => { x.preventDefault(); drag(false); choose(x.dataTransfer.files[0]); }}>
        {file ? <><FileText aria-hidden /><span className="grow trunc">{file.name}</span><button type="button" className="btn q i s" aria-label="Remove this file" onClick={() => setFile(null)}><X /></button></> : <><button type="button" className="btn" onClick={() => pick.current?.click()}><Upload />Attach your resume</button><span className="small soft">PDF or Word (DOCX), up to 5 MB</span></>}
        <input ref={pick} type="file" className="vh" tabIndex={-1} aria-hidden accept=".pdf,.docx" onChange={(x) => { choose(x.target.files?.[0]); x.target.value = ""; }} /></div>{bad("resume")}</div>
      {Field("note", opt("Anything else you want us to know"), <textarea className="in" rows={4} maxLength={2000} {...a11y("note")} />, true)}</fieldset>
    <div className="hi-trap" aria-hidden="true"><label>Leave this empty<input name="website" tabIndex={-1} autoComplete="off" data-1p-ignore data-lpignore="true" data-bwignore /></label></div>
    {e && !e.f && <p className="err" role="alert">{e.m}</p>}<button className="btn p hi-send" disabled={busy}>{busy ? "Sending…" : "Send application"}</button><p className="tiny faint">We use these details only to consider you for work at Skilido.</p></form>;
}
