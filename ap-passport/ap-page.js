/* AP Student Passport page: the student picker, and mounting the passport for the chosen student. */
(() => {
  const { students, api } = window.APData, rail = document.getElementById("ap-rail"), view = document.getElementById("ap-view");
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  if (rail) rail.innerHTML = students.map((s) => `<button type="button" class="ap-stu" data-id="${s.id}" aria-pressed="false" aria-label="${esc(s.name)}, ${esc(s.grade)}, overall ${s.overall.score ?? "not assessed"}">
    <span class="t"><span class="av" aria-hidden="true">${esc(s.name[0])}</span><span><b>${esc(s.name)}</b><small>${esc(s.grade)} · ${esc(s.district)}</small></span><span class="sc">${s.overall.score ?? "–"}<i>overall</i></span></span>
    <span class="bars" aria-hidden="true">${s.areas.map((a) => (a.score == null ? `<span class="na"></span>` : `<span style="--c:${a.colour};--h:${a.score}%"></span>`)).join("")}</span></button>`).join("");
  const toast = (m) => { /* read-only page; nothing is saved */ };
  function show(id, push) {
    const s = students.find((x) => x.id === id) || students[0];
    rail?.querySelectorAll(".ap-stu").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.id === s.id)));
    const on = rail?.querySelector(`[data-id="${s.id}"]`); if (on) rail.scrollTo({ left: Math.max(0, on.offsetLeft - rail.offsetLeft - 12), behavior: "auto" });
    const host = document.createElement("div"); view.replaceChildren(host);
    window.SkilidoPassport.mount(host, { api, student: s.id, toast });
    document.title = `${s.name} · AP Student Passport · Skilido One`;
    if (push) history.replaceState(null, "", "#" + s.id);
  }
  rail?.addEventListener("click", (e) => { const b = e.target.closest(".ap-stu"); if (!b) return; show(b.dataset.id, true); const top = view.getBoundingClientRect().top + scrollY - 76; scrollTo({ top, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); });
  addEventListener("hashchange", () => show(location.hash.slice(1)));
  show(location.hash.slice(1), false);
})();
