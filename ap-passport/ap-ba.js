/* AP Passport: Passport / Before & After tabs */
(() => {
  const tabs = [...document.querySelectorAll(".ba-tabs [role=tab]")];
  if (!tabs.length) return;
  const nav = document.querySelector(".ba-tabs"), ind = nav.querySelector(".ba-ind");
  const panels = { passport: document.getElementById("ap-view"), "before-after": document.getElementById("ap-ba") };
  const place = () => { const t = tabs.find((b) => b.getAttribute("aria-selected") === "true"); ind.style.width = t.offsetWidth + "px"; ind.style.transform = `translateX(${t.offsetLeft - 4}px)`; };
  const show = (key, push) => {
    if (!panels[key]) key = "passport";
    tabs.forEach((b) => { const on = b.dataset.tab === key; b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1; });
    Object.entries(panels).forEach(([k, p]) => { p.hidden = k !== key; });
    if (key !== "before-after") panels["before-after"].querySelectorAll("video").forEach((v) => v.pause());
    else { const p = panels[key]; p.classList.remove("in"); requestAnimationFrame(() => p.classList.add("in")); }
    place();
    if (push) history.replaceState(null, "", key === "passport" ? location.pathname + location.search : "#before-after");
  };
  tabs.forEach((b, i) => {
    b.addEventListener("click", () => { show(b.dataset.tab, true); nav.scrollIntoView({ block: "nearest" }); });
    b.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      const n = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length]; n.focus(); n.click();
    });
  });
  const vids = [...panels["before-after"].querySelectorAll("video")];
  vids.forEach((v) => v.addEventListener("play", () => vids.forEach((o) => o !== v && o.pause())));
  addEventListener("resize", place);
  document.fonts && document.fonts.ready.then(place);
  show(location.hash === "#before-after" ? "before-after" : "passport", false);
})();
