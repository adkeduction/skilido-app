// The one page of HQ that opens without signing in: an opening and its application form, at /apply/<token>. It shows the title, department and description and nothing else from HQ.
// /apply/interviews is for our own interviewers. They have no Hiring tab, so the notice they get opens their interviews here; it needs a sign-in like the rest of HQ.
import { lazy, Suspense, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react"; import { useRoute } from "wouter"; import { useQuery } from "@tanstack/react-query"; import { ArrowLeft, FileText, Upload, X } from "lucide-react";
import { api, ApiError, useToast, type Any } from "./lib.tsx"; import { Drawn, Empty, Wait } from "./ui.tsx"; import { Preview } from "./preview.tsx"; import "./hiring.css";

const MyInterviews = lazy(() => import("./hiring.tsx").then((m) => ({ default: m.MyInterviews }))), MOST = 5_000_000;
const Top = ({ children }: { children?: ReactNode }) => <header className="hi-ptop"><span className="brand"><img src="/mark.png" alt="" width="28" height="28" />Skilido</span>{children}</header>;
const Say = () => { const t = useToast(); return <div className="toasts">{t && <div key={t.n} className={"toast" + (t.bad ? " bad" : "")} role={t.bad ? "alert" : "status"}><Drawn bad={t.bad} />{t.text}</div>}</div>; };

export default function Apply() { const [, p] = useRoute("/apply/:token"), token = p?.token || ""; return token === "interviews" ? <Mine /> : <Opening token={token} />; }
function Mine() {
  const q = useQuery<Any>({ queryKey: ["boot"], queryFn: () => api("/boot"), staleTime: 5 * 60_000, retry: false }), e = q.error as ApiError | null; useEffect(() => { document.title = "My interviews, Skilido HQ"; }, []);
  return <div className="hi-page"><Top><a className="btn q" href="/"><ArrowLeft />Back to HQ</a></Top><main className="hi-mine"><h1>My interviews</h1>{q.data ? <Suspense fallback={<Wait n={4} />}><MyInterviews /></Suspense> : e ? <div className="list"><Empty act={e.status === 401 ? <a className="btn p" href="/">Sign in</a> : <button type="button" className="btn" onClick={() => q.refetch()}>Try again</button>}>{e.status === 401 ? "Sign in to HQ first, then open your interview again." : e.message}</Empty></div> : <Wait n={4} />}</main><Preview /><Say /></div>;
}

const KIND = (f: File) => (/\.(pdf|docx)$/i.test(f.name) ? "" : /\.doc$/i.test(f.name) ? "This is an older Word file. Save it as PDF or DOCX and choose it again." : "Choose a PDF or Word (DOCX) file.");
function Opening({ token }: { token: string }) {
  const q = useQuery<Any>({ queryKey: ["apply", token], queryFn: () => api("/apply/" + encodeURIComponent(token)), retry: (n, e) => n < 2 && !((e as ApiError).status >= 400), refetchOnWindowFocus: false }), [sent, done] = useState(false), o = q.data, e = q.error as ApiError | null;
  useEffect(() => { document.title = o ? `${o.title}, Skilido` : "Apply, Skilido"; }, [o]); useEffect(() => { if (sent) scrollTo(0, 0); }, [sent]);
  return <div className="hi-page"><Top />{sent ? <main className="hi-thanks" role="status"><span className="hi-ok"><Drawn /></span><h1>Thank you for applying</h1><p>We have your application for {o?.title}. If it is a match, we will contact you by email or phone.</p></main>
    : o ? <main className="hi-apply"><section><p className="hi-dept">{o.dept}</p><h1>{o.title}</h1>{o.description && <p className="hi-about pre">{o.description}</p>}</section><Form token={token} title={o.title} done={() => done(true)} /></main>
    : e ? <main className="hi-thanks"><h1>{e.status === 404 ? "This opening isn't taking applications" : "The page couldn't be opened"}</h1><p>{e.status === 404 ? "It may have been filled, or the link may be incomplete. Check the link with whoever sent it to you." : e.message}</p>{e.status !== 404 && <button type="button" className="btn" onClick={() => q.refetch()}>Try again</button>}</main> : <main className="hi-apply" aria-busy><Wait n={5} /></main>}</div>;
}
function Form({ token, title, done }: { token: string; title: string; done: () => void }) {
  const id = useId(), form = useRef<HTMLFormElement>(null), pick = useRef<HTMLInputElement>(null), [file, setFile] = useState<File | null>(null), [e, err] = useState<{ m: string; f?: string } | null>(null), [busy, wait] = useState(false), [over, drag] = useState(false);
  const no = (m: string, f?: string) => { err({ m, f }); if (f) form.current?.querySelector<HTMLElement>(f === "resume" ? ".hi-drop button" : `[name="${f}"]`)?.focus(); }, choose = (f?: File | null) => { if (!f) return; const bad = KIND(f) || (f.size > MOST ? "The resume can be up to 5 MB." : f.size ? "" : "That file is empty."); if (bad) return no(bad, "resume"); setFile(f); err(null); };
  const send = async (x: FormEvent<HTMLFormElement>) => {
    x.preventDefault(); if (busy) return; const d = new FormData(x.currentTarget), v = (k: string) => String(d.get(k) || "").trim();
    if (!v("name")) return no("Your name is needed.", "name"); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v("email"))) return no("Enter your email address, like name@example.com.", "email"); if (!/^\+?[0-9][0-9 ()-]{6,18}$/.test(v("phone"))) return no("Enter your phone number, digits only.", "phone"); if (!file) return no("Attach your resume.", "resume");
    d.set("resume", file, file.name); wait(true); err(null);
    try { const r = await fetch("/api/apply/" + encodeURIComponent(token), { method: "POST", headers: { "x-hq": "1" }, body: d }), j = await r.json().catch(() => null); if (r.ok) return done(); no(j?.error || "Your application didn't get through. Try again.", ["name", "email", "phone", "note", "resume"].includes(j?.field) ? j.field : undefined); } catch { no("Your application didn't get through. Check your connection and try again."); } finally { wait(false); }
  };
  const Line = (k: string, label: string, p: Any) => <div className="field"><label htmlFor={id + k}><span className="small soft">{label}</span></label><input id={id + k} name={k} className="in" aria-invalid={e?.f === k} aria-describedby={e?.f === k ? id + "e" : undefined} onChange={() => e?.f === k && err(null)} {...p} />{e?.f === k && <span className="err" id={id + "e"} role="alert">{e.m}</span>}</div>;
  return <form ref={form} className="hi-pform" noValidate onSubmit={send} aria-label={`Apply for ${title}`}><h2>Apply</h2>
    {Line("name", "Full name", { autoComplete: "name", maxLength: 120 })}{Line("email", "Email", { type: "email", autoComplete: "email", inputMode: "email", maxLength: 160 })}{Line("phone", "Phone", { type: "tel", autoComplete: "tel", inputMode: "tel", maxLength: 20 })}
    <div className="field"><span className="small soft" id={id + "r"}>Resume</span><div className={"hi-drop" + (over ? " over" : "") + (e?.f === "resume" ? " bad" : "")} onDragOver={(x) => { x.preventDefault(); drag(true); }} onDragLeave={() => drag(false)} onDrop={(x) => { x.preventDefault(); drag(false); choose(x.dataTransfer.files[0]); }}>
      {file ? <><FileText aria-hidden /><span className="grow trunc">{file.name}</span><button type="button" className="btn q i s" aria-label="Remove this file" onClick={() => setFile(null)}><X /></button></> : <><button type="button" className="btn" aria-describedby={id + "r"} onClick={() => pick.current?.click()}><Upload />Choose a file</button><span className="small soft">PDF or Word (DOCX), up to 5 MB</span></>}
      <input ref={pick} type="file" className="vh" tabIndex={-1} aria-hidden accept=".pdf,.docx" onChange={(x) => { choose(x.target.files?.[0]); x.target.value = ""; }} /></div>{e?.f === "resume" && <span className="err" role="alert">{e.m}</span>}</div>
    <div className="field"><label htmlFor={id + "n"}><span className="small soft">Anything you want us to know <span className="faint">(optional)</span></span></label><textarea id={id + "n"} name="note" className="in" rows={4} maxLength={2000} />{e?.f === "note" && <span className="err" role="alert">{e.m}</span>}</div>
    <div className="hi-trap" aria-hidden="true"><label>Leave this empty<input name="website" tabIndex={-1} autoComplete="off" data-1p-ignore data-lpignore="true" data-bwignore /></label></div>
    {e && !e.f && <p className="err" role="alert">{e.m}</p>}<button className="btn p hi-send" disabled={busy}>{busy ? "Sending…" : "Send application"}</button><p className="tiny faint">We use these details only to consider you for work at Skilido.</p></form>;
}
