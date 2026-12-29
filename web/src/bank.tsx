// Bank and payroll details: each person's own, and the list Finance pays from.
import { useState } from "react"; import { Download, Eye, Landmark, Pencil } from "lucide-react";
import { api, day, refresh, s, toast, useGet, type Any } from "./lib.tsx"; import { Do, FormModal, Load, Pill, Sect } from "./ui.tsx"; import { csv } from "./sheet.tsx";

const spaced = (n?: string) => (n ? n.replace(/(.{4})(?=.)/g, "$1 ") : "");
const Lines = ({ r }: { r: Any }) => <dl className="me-dl">{([["Name on the account", r.holder], ["Account number", r.account ? spaced(r.account) : `Ending ${r.account_last4}`], ["IFSC", r.ifsc], ["Bank", r.bank_name], ["PAN", r.pan || `Ending ${r.pan_last4}`], ["UAN", r.uan]] as [string, string][]).map(([l, v]) => <div key={l}><dt>{l}</dt><dd className="num">{v || <span className="faint">Not added</span>}</dd></div>)}</dl>;

export function MyBank() {
  const q = useGet("/me/bank"), [edit, set] = useState(false);
  return <Load q={q} n={3}>{(d: Any) => { const cur = d.current, wait = d.waiting, from = wait || cur || {}; return <>
    <Sect title="Salary account" act={<button type="button" className={"btn s" + (cur ? "" : " p")} onClick={() => set(true)}>{cur ? <><Pencil />Change</> : <><Landmark />Add my bank details</>}</button>}>
      {wait && <div className="bankwait" role="status"><Pill t="warn">With Finance</Pill><span className="grow">Your change to {wait.bank_name}, ending {wait.account_last4}, was sent {day(wait.sent_at)}. Salary goes to the account below until it is approved.</span><Do cls="btn q s" run={() => api("/me/bank/withdraw", {}).then(() => { refresh(); toast("Withdrawn"); })}>Withdraw</Do></div>}
      {!wait && d.refused && <p className="note" style={{ marginBottom: 10 }}>Your last change was not approved: {d.refused.note}</p>}
      {cur ? <Lines r={cur} /> : <p className="soft small">Add these once so your salary can be paid and your payslips and letters are complete. Changing them later needs Finance to approve.</p>}
    </Sect>
    {edit && <FormModal title={cur ? "Change bank details" : "Add my bank details"} intro={cur ? "Finance checks the change before it takes effect." : "Check the account number with your passbook or a cancelled cheque. After this, a change needs Finance to approve."} go={cur ? "Send to Finance" : "Save"} fields={{
      holder: { t: "text", label: "Name on the account", req: true, big: true }, account: { t: "text", label: "Account number", req: true, big: true }, account_again: { t: "text", label: "Account number again", req: true, big: true },
      ifsc: { t: "text", label: "IFSC", req: true }, bank_name: { t: "text", label: "Bank", req: true }, pan: { t: "text", label: "PAN", req: true }, uan: { t: "text", label: "UAN, if you have one" },
      ...(cur ? { why: { t: "text", label: "Why are you changing it?", req: true, big: true } } : {}) }}
      init={{ holder: from.holder || "", account: "", account_again: "", ifsc: from.ifsc || "", bank_name: from.bank_name || "", pan: from.pan || "", uan: from.uan || "", why: "" }}
      close={() => set(false)} send={async (v) => { const r = await api("/me/bank", v); refresh(); toast(r.state === "waiting" ? "Sent to Finance" : "Saved"); }} />}
  </>; }}</Load>;
}

/** Finance and the CEO: changes to approve, everyone's account, and the file for the salary transfer. */
export function BankBook() {
  const q = useGet("/pay-details"), [full, setFull] = useState<Record<string, Any>>({}), [no, refuse] = useState<Any | null>(null);
  const see = (id: string) => api(`/pay-details/${id}/full`).then((r) => setFull((o) => ({ ...o, [id]: r }))).catch((e) => toast(e.message, true));
  const file = () => api("/pay-details/export").then((rows: Any[]) => csv("Salary accounts", ["Name", "Name on the account", "Account number", "IFSC", "Bank", "PAN", "UAN"], rows.map((r) => [r.name, r.holder, `'${r.account}`, r.ifsc, r.bank_name, r.pan, r.uan ? `'${r.uan}` : ""]))).catch((e) => toast(e.message, true));
  const number = (r: Any) => full[r.id] ? <span className="num">{spaced(full[r.id].account)}</span> : <button type="button" className="btn q s" onClick={() => see(r.id)} aria-label={`Show the account number of ${r.name}`}><Eye />Ending {r.account_last4}</button>;
  return <Load q={q} n={3}>{(d: Any) => <>
    {!!d.waiting.length && <Sect title="Bank changes to approve" n={d.waiting.length}><div className="list">{d.waiting.map((r: Any) => <div className="bankrow" key={r.id}>
      <div className="grow"><b>{r.name}</b><span className="soft small">{r.why}</span>
        <div className="bankpair">{r.was && <div><small>Now</small><span>{r.was.bank_name}, {r.was.ifsc}</span>{number({ ...r.was, name: r.name })}</div>}<div className="new"><small>Asked for</small><span>{r.bank_name}, {r.ifsc}</span>{number(r)}</div></div></div>
      <div className="row">{r.mine ? <span className="soft small">Someone else approves yours</span> : <><button type="button" className="btn q s" onClick={() => refuse(r)}>Refuse</button><Do cls="btn yes s" run={() => api(`/pay-details/${r.id}/decide`, { yes: true }).then(() => { refresh(); toast("Approved"); })}>Approve</Do></>}</div></div>)}</div></Sect>}
    <Sect title="Salary accounts" n={d.current.length || undefined} act={d.current.length ? <button type="button" className="btn s" onClick={file}><Download />Excel</button> : undefined}>
      {d.current.length ? <div className="list">{d.current.map((r: Any) => <div className="bankrow" key={r.id}><div className="grow"><b>{r.name}</b><span className="soft small">{r.holder}, {r.bank_name}, {r.ifsc}</span></div>{number(r)}</div>)}</div> : <p className="soft small">Nobody has added bank details yet.</p>}
      {!!d.missing.length && <p className="soft small" style={{ marginTop: 10 }}>Still to add ({s(d.missing.length, "person", "people")}): {d.missing.slice(0, 8).map((x: Any) => x.name).join(", ")}{d.missing.length > 8 ? ` and ${d.missing.length - 8} more` : ""}.</p>}
    </Sect>
    {no && <FormModal title={`Refuse ${no.name}'s change`} go="Refuse" bad fields={{ note: { t: "text", label: "Why, so they can fix it", req: true, big: true } }} close={() => refuse(null)} send={async (v) => { await api(`/pay-details/${no.id}/decide`, { yes: false, note: v.note }); refresh(); }} />}
  </>}</Load>;
}
