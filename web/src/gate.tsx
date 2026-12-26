// Sign in: a code to your Skilido email trusts this device for 30 days; each day after that it asks for your PIN, or your fingerprint or face.
import { useEffect, useRef, useState } from "react"; import { ArrowRight, Delete, Fingerprint, Smartphone } from "lucide-react";
import { api, qc, type Any } from "./lib.tsx"; import "./gate.css";

const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)), text = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const touch = () => matchMedia("(pointer:coarse)").matches;
/** A phone or tablet that can check a fingerprint or face. Laptops use the PIN. */
export const canBio = async () => touch() && !!window.PublicKeyCredential && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false));
export async function enrolBio() {
  const o = await api("/me/bio/start", {}), c = (await navigator.credentials.create({ publicKey: { challenge: bytes(o.challenge), rp: { name: "Skilido HQ" }, user: { id: bytes(o.user), name: o.name, displayName: o.name }, pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }], authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" }, attestation: "none", timeout: 60_000 } })) as PublicKeyCredential, r = c.response as AuthenticatorAttestationResponse, key = r.getPublicKey?.();
  if (!key) throw new Error("This phone's check isn't supported. Keep using your PIN.");
  await api("/me/bio", { id: c.id, publicKey: text(key), clientDataJSON: text(r.clientDataJSON), authenticatorData: text(r.getAuthenticatorData()) });
}
async function useBio() {
  const o = await api("/signin/bio/start", {}), c = (await navigator.credentials.get({ publicKey: { challenge: bytes(o.challenge), rpId: location.hostname, allowCredentials: [{ type: "public-key", id: bytes(o.id), transports: ["internal"] }], userVerification: "required", timeout: 60_000 } })) as PublicKeyCredential, r = c.response as AuthenticatorAssertionResponse;
  await api("/signin/bio", { clientDataJSON: text(r.clientDataJSON), authenticatorData: text(r.authenticatorData), signature: text(r.signature) });
}
const enter = () => { sessionStorage.removeItem("hq:signin"); history.replaceState(null, "", "/"); return qc.resetQueries({ queryKey: ["boot"] }); };

/** The soft blue sweeps behind the sign-in card. */
const Sweep = ({ at }: { at: "top" | "foot" }) => <svg className={"sweep " + at} viewBox="0 0 400 220" preserveAspectRatio="none" aria-hidden><path d="M120 0H400V210C360 120 270 45 120 0Z" /><path d="M230 0H400V150C385 85 330 35 230 0Z" /><path d="M335 0H400V92C390 55 368 24 335 0Z" /></svg>;

/** Six boxes over one real field, so pasting, autofill from Mail and a keyboard all work. */
function Six({ v, set, label, secret, keys, disabled, bad }: { v: string; set: (v: string) => void; label: string; secret?: boolean; keys?: boolean; disabled?: boolean; bad?: boolean }) {
  const r = useRef<HTMLInputElement>(null), pad = keys && touch(), put = (x: string) => set(x.replace(/\D/g, "").slice(0, 6));
  useEffect(() => { if (!disabled && !pad) r.current?.focus(); }, [disabled, pad, label]);
  return <><div className={"six" + (bad ? " bad" : "") + (secret ? " secret" : "")}>{[0, 1, 2, 3, 4, 5].map((i) => <span key={i} aria-hidden className={i === v.length ? "at" : v[i] ? "on" : ""}>{v[i] ? (secret ? <i /> : v[i]) : ""}</span>)}
    <input ref={r} aria-label={label} inputMode={pad ? "none" : "numeric"} autoComplete={secret ? "off" : "one-time-code"} type={secret ? "password" : "text"} value={v} disabled={disabled} onChange={(e) => put(e.target.value)} /></div>
    {pad && <div className="pinpad">{["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "x"].map((k) => k === "" ? <span key="gap" /> : <button type="button" key={k} disabled={disabled} aria-label={k === "x" ? "Delete" : k} onClick={() => put(k === "x" ? v.slice(0, -1) : v + k)}>{k === "x" ? <Delete aria-hidden /> : k}</button>)}</div>}</>;
}

export function EmailGate({ start }: { start: Any }) {
  const kept = (() => { try { return JSON.parse(sessionStorage.getItem("hq:signin") || "null"); } catch { return null; } })();
  const [step, setStep] = useState<"email" | "code" | "new" | "again" | "bio" | "pin">(kept?.step || (start.device ? "pin" : "email")), [email, setEmail] = useState<string>(kept?.email || ""), [reset, setReset] = useState<boolean>(!!kept?.reset);
  const [n, setN] = useState(""), [first, setFirst] = useState(""), [e, err] = useState(""), [note, say] = useState(""), [busy, wait] = useState(false), [bio, setBio] = useState<boolean>(false);
  useEffect(() => { void canBio().then(setBio); }, []);
  // kept while they go to their mail app, which can make a phone reload this page
  useEffect(() => { if (step === "code") sessionStorage.setItem("hq:signin", JSON.stringify({ step, email, reset })); else sessionStorage.removeItem("hq:signin"); }, [step, email, reset]);
  const go = (s: typeof step) => { setN(""); err(""); say(""); setStep(s); };
  const run = async (f: () => Promise<unknown>) => { wait(true); err(""); say(""); try { await f(); } catch (x: any) { if (x?.name !== "NotAllowedError") err(x.message); setN(""); if (x?.status === 401 && step === "pin" && /email/i.test(x.message)) { setStep("email"); } } wait(false); };
  const send = () => run(async () => { await api("/signin/code", { email }); if (step === "code") say("A new code is on its way."); else go("code"); });
  useEffect(() => {
    if (n.length !== 6 || busy) return;
    if (step === "code") void run(async () => { const r = await api("/signin/verify", { email, code: n, reset }); if (r.step === "in") await enter(); else go("new"); });
    else if (step === "new") { setFirst(n); go("again"); }
    else if (step === "again") { if (n !== first) { go("new"); err("The two PINs didn't match. Choose again."); } else void run(async () => { try { await api("/signin/pin/set", { pin: n }); } catch (x: any) { go(x.status === 401 ? "email" : "new"); throw x; } if (await canBio()) go("bio"); else await enter(); }); }
    else if (step === "pin") void run(async () => { await api("/signin/pin", { pin: n }); await enter(); });
  }, [n]);
  const other = () => { void api("/signin/forget", {}).catch(() => {}); setReset(false); setEmail(""); go("email"); };
  const said = <div aria-live="polite">{e && <p className="gate-err">{e}</p>}{note && <p className="soft">{note}</p>}</div>;
  return <div className="gate art"><Sweep at="top" /><Sweep at="foot" /><div className="door"><div className="card"><div className="brand"><img src="/skilido.webp" alt="Skilido" width="134" height="40" /><b>HQ</b></div>
    {step === "email" && <form onSubmit={(x) => { x.preventDefault(); void send(); }}><h1>{reset ? "Reset your PIN" : "Welcome to HQ"}</h1><p>We'll email a 6-digit code to your Skilido address.</p><label className="field"><span>Skilido email</span><input className="in" type="email" name="email" autoComplete="email" autoCapitalize="none" autoFocus={!touch()} required placeholder={`name@${start.email}`} value={email} onChange={(x) => setEmail(x.target.value)} /></label>{said}<button className="btn p go" disabled={busy}>{busy ? "Sending…" : "Send verification code"}<ArrowRight aria-hidden /></button>{reset && start.device && <button type="button" className="link" onClick={() => { setReset(false); go("pin"); }}>Back to PIN</button>}</form>}
    {step === "code" && <div><h1>Check your email</h1><p>Enter the code sent to <b>{email}</b>. It works for 10 minutes.</p><Six v={n} set={setN} label="Code from your email" disabled={busy} bad={!!e} />{said}<button type="button" className="btn p go" disabled={busy || n.length !== 6} onClick={() => void run(async () => { const r = await api("/signin/verify", { email, code: n, reset }); if (r.step === "in") await enter(); else go("new"); })}>Verify & sign in<ArrowRight aria-hidden /></button><div className="pair"><button type="button" className="link" disabled={busy} onClick={() => void send()}>Send a new code</button><button type="button" className="link" onClick={() => go("email")}>Use another email</button></div></div>}
    {(step === "new" || step === "again") && <div><h1>{step === "new" ? "Choose a 6-digit PIN" : "Enter it once more"}</h1><p>You'll use this PIN each day, on your phone and your laptop.</p><Six v={n} set={setN} label={step === "new" ? "New PIN" : "New PIN again"} secret keys disabled={busy} bad={!!e} />{said}</div>}
    {step === "bio" && <div><span className="finger"><Fingerprint aria-hidden /></span><h1>Skip the PIN on this phone?</h1><p>Open HQ with your fingerprint or face. Your PIN still works.</p>{said}<button type="button" className="btn p" disabled={busy} onClick={() => void run(async () => { await enrolBio(); await enter(); })}>Turn it on</button><button type="button" className="link" onClick={() => void enter()}>Not now</button></div>}
    {step === "pin" && <div><h1>{start.device ? `Hello, ${start.device.name}` : "Enter your PIN"}</h1><p>Enter your 6-digit PIN.</p><Six v={n} set={setN} label="Your PIN" secret keys disabled={busy} bad={!!e} />{said}{start.device?.bio && bio && <button type="button" className="btn" disabled={busy} onClick={() => void run(async () => { await useBio(); await enter(); })}><Fingerprint aria-hidden />Use fingerprint or face</button>}<div className="pair"><button type="button" className="link" onClick={() => { setReset(true); go("email"); }}>Forgot PIN</button><button type="button" className="link" onClick={other}>Not you?</button></div></div>}
    {!touch() && <a className="install" href="/install"><Smartphone aria-hidden />Install the app on your phone</a>}
  </div></div></div>;
}
