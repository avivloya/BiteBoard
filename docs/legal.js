// Chompo website: cookie notice and keyboard access (compliance pass, 2026-12-10).
// - Cookie notice: the site only uses strictly necessary storage (sign-in, your settings, offline copy),
//   so this is a notice with a link to the cookie policy, not an opt-in. If optional cookies (analytics,
//   ads) are ever added, they must stay off until someone taps Accept, with Reject just as easy.
// - Keyboard: anything clickable that isn't a real button or link gets tabindex and role="button",
//   and Enter or Space presses it.
(function () {
  "use strict";
  const KEY = "chompo:cookie-ok";

  function cookieNotice() {
    let seen = false;
    try { seen = !!localStorage.getItem(KEY); } catch (e) { seen = true; }
    if (seen || document.getElementById("cookieNote")) return;
    const el = document.createElement("div");
    el.id = "cookieNote";
    el.setAttribute("role", "region");
    el.setAttribute("aria-label", "Cookie notice");
    el.innerHTML = '<p>Chompo only uses the storage it needs to work, like keeping you signed in. No ads or tracking cookies. <a href="cookies.html" target="_blank" rel="noopener">Cookie policy</a></p><button type="button" class="btn primary sm">OK</button>';
    const st = document.createElement("style");
    st.textContent = "#cookieNote{position:fixed;left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 84px);z-index:9000;max-width:520px;margin:0 auto;display:flex;gap:12px;align-items:center;padding:12px 14px;border-radius:16px;background:var(--surface,#f8efe2);color:var(--ink,#4a2e1c);box-shadow:0 10px 30px rgba(30,20,13,.22);font-size:13px;line-height:1.4}#cookieNote p{margin:0;flex:1}#cookieNote a{color:inherit;font-weight:700}#cookieNote .btn{flex:none;min-width:64px;justify-content:center}@media(min-width:900px){#cookieNote{bottom:20px}}";
    document.head.appendChild(st);
    el.querySelector("button").addEventListener("click", () => {
      try { localStorage.setItem(KEY, String(Date.now())); } catch (e) {}
      el.remove();
    });
    document.body.appendChild(el);
  }
  // Wait for the opening animation, then show it.
  setTimeout(cookieNotice, 1600);

  // ---------- Keyboard access ----------
  const CLICKY = "i.btn,span.btn,div.btn,[data-friend]:not(button):not(a),[data-st-tap],[data-open]:not(button):not(a)";
  function fix(root) {
    (root.querySelectorAll ? root : document).querySelectorAll(CLICKY).forEach((el) => {
      if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "0");
      if (!el.hasAttribute("role")) el.setAttribute("role", "button");
    });
    // Every picture needs alt text. Ones without any are treated as decoration.
    (root.querySelectorAll ? root : document).querySelectorAll("img:not([alt])").forEach((img) => img.setAttribute("alt", ""));
  }
  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; fix(document); });
  }).observe(document.body, { childList: true, subtree: true });
  fix(document);

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const t = e.target;
    if (!(t instanceof HTMLElement) || t.matches("button,a,input,textarea,select,summary,[contenteditable=true],article.card")) return;
    if (t.getAttribute("role") !== "button") return;
    e.preventDefault();
    t.click();
  });
})();
