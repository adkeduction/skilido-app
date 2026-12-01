/* Only browsers too old to run FLY at all load this (nomodule): show a clear message instead of a blank page. */
(function () {
  var box = document.createElement("div");
  box.setAttribute("role", "alert");
  box.style.cssText = "max-width:420px;margin:15vh auto;padding:24px;font:18px/1.5 system-ui,sans-serif;color:#1D1B4B;text-align:center;background:#FFF8E7;border-radius:20px";
  box.innerHTML = "<b style='font-size:24px'>FLY needs a newer browser</b><br><br>Please update Chrome or Safari on this phone (Settings &rarr; Software update, or the Play Store), then open fly.skilido.com again.";
  var show = function () { document.body.appendChild(box); };
  if (document.body) show(); else document.addEventListener("DOMContentLoaded", show);
})();
