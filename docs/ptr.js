/* Pull to reload: pull down at the top of a page and the Chompo spoon spins,
   then the opening splash shows (the spoon keeps spinning at the top) while the page reloads. */
(() => {
  const intro = document.getElementById("intro");
  if (!intro) return;
  const splash = intro.cloneNode(true); // kept for later, the first one removes itself
  splash.id = "intro";
  const svg = intro.querySelector("svg").outerHTML.replace(/biteIntro/g, "bitePull").replace(/width="96" height="96"/, 'width="30" height="30"');

  const css = document.createElement("style");
  css.textContent = `
#pullSpoon{position:fixed;top:calc(env(safe-area-inset-top,0px) + 10px);left:50%;z-index:60;width:40px;height:40px;margin-left:-20px;border-radius:50%;
  background:var(--surface,#f8efe2);box-shadow:0 4px 14px rgba(74,46,28,.18);display:grid;place-items:center;pointer-events:none;opacity:0;transform:translateY(-60px)}
#pullSpoon.back{transition:transform .25s ease,opacity .25s ease}
#pullSpoon.spin svg{animation:pullSpin .7s linear infinite}
#intro.reload .intro-in{animation:none}
#pullSpoon.over{z-index:10000}
@keyframes pullSpin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion: reduce){#pullSpoon.spin svg{animation:none}}`;
  document.head.appendChild(css);

  const spoon = document.createElement("div");
  spoon.id = "pullSpoon";
  spoon.setAttribute("aria-hidden", "true");
  spoon.innerHTML = svg;
  document.body.appendChild(spoon);
  const icon = spoon.firstChild;

  const PULL = 80;
  let startY = null, dist = 0, busy = false;

  // Only start a pull at the very top, and not inside a pop-up, a full-screen camera/video, or a box that is itself scrolled.
  const canPull = (el) => {
    if (busy || window.scrollY > 0 || document.querySelector("#layer .scrim") || document.getElementById("intro")) return false;
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      if (n.scrollTop > 0) return false;
      if (n.nodeType === 1 && getComputedStyle(n).position === "fixed") return false;
      if (n.matches && n.matches("input,textarea,select,video,canvas,[data-nopull]")) return false;
    }
    return true;
  };
  const draw = () => {
    const p = Math.min(dist, PULL * 1.5);
    spoon.style.opacity = String(Math.min(1, p / PULL));
    spoon.style.transform = `translateY(${p * 0.7 - 50}px) scale(${0.5 + 0.5 * Math.min(1, p / PULL)})`;
    icon.style.transform = `rotate(${p * 4}deg)`;
  };
  const reset = () => {
    spoon.classList.add("back");
    spoon.style.opacity = "0";
    spoon.style.transform = "translateY(-60px)";
    setTimeout(() => spoon.classList.remove("back"), 260);
  };

  addEventListener("touchstart", (e) => {
    startY = e.touches.length === 1 && canPull(e.target) ? e.touches[0].clientY : null;
    dist = 0;
  }, { passive: true });

  addEventListener("touchmove", (e) => {
    if (startY === null || busy) return;
    const dy = e.touches[0].clientY - startY;
    if (dy <= 0 || window.scrollY > 0) { if (dist) { dist = 0; draw(); } return; }
    dist = dy * 0.55;
    if (e.cancelable) e.preventDefault(); // keep the page still while pulling
    draw();
  }, { passive: false });

  addEventListener("touchend", () => {
    if (startY === null || busy) return;
    startY = null;
    if (dist < PULL) { reset(); return; }
    busy = true;
    try { navigator.vibrate && navigator.vibrate(10); } catch (err) {}
    spoon.classList.add("back", "spin");
    icon.style.transform = "";
    spoon.style.transform = `translateY(${PULL * 0.7 - 50}px)`;
    // Let the spoon spin for a moment, then bring back the splash and reload.
    setTimeout(() => {
      spoon.classList.add("over"); // the spoon keeps spinning at the top, over the splash
      splash.classList.add("reload", "out");
      document.body.appendChild(splash);
      requestAnimationFrame(() => requestAnimationFrame(() => splash.classList.remove("out")));
      setTimeout(() => location.reload(), 650);
    }, 450);
  });
  addEventListener("touchcancel", () => { if (!busy && startY !== null) { startY = null; reset(); } });
})();
