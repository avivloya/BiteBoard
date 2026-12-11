// Chompo website: the first-run tutorial. It walks through the real site, opening each tab and
// putting a rounded square around the real button, with the rest dimmed and a small card explaining it.
// Shown once after sign-up; Settings > Help and support > Replay tutorial shows it again.
(function(){
const SEEN="chompo:tour-seen";
const STEPS=[
  {hash:"#today",title:"Welcome to Chompo",body:"Snap your food, see your calories, hit your goal. Here's a quick tour."},
  {hash:"#today",sel:".snap-big",title:"Snap a meal",body:"Take a photo of your plate and Chompo counts the calories and macros for you."},
  {hash:"#today",sel:'nav.tabs a[data-tab="today"]',title:"Today",body:"Calories left, your food log and your streak, all on one page."},
  {hash:"#explore",sel:'nav.tabs a[data-tab="explore"]',title:"Recipes",body:"Healthy meals that fit your calories, with cooking videos at the top. Save the ones you love."},
  {hash:"#account",sel:'nav.tabs a[data-tab="account"]',title:"Account",body:"Your profile, friends, boards and messages live here."},
  {hash:"#account",sel:".acct-top .x-tools-sm",title:"Logging tools",body:"Tap the screwdriver for every way to log a meal. Snap and quick add are free. Live camera, voice and more come with Chompo Pro."},
  {hash:"#account",sel:".acct-top .gear",title:"Settings",body:"Change your goals, units and language. You can replay this tour from Help and support."},
  {hash:"#account",sel:".bitey-fab",title:"Meet Bitey",body:"Bitey, your AI helper, answers anything about food, recipes or Chompo. Bitey comes with Chompo Pro."},
  {hash:"#today",title:"You're all set!",body:"Start by snapping your next meal. Every day you log keeps your streak going."},
];
const BITEY=`<svg viewBox="0 0 64 64" aria-hidden="true"><defs><mask id="tourbm"><rect width="64" height="64" fill="#fff"/><circle cx="51" cy="12" r="11"/><circle cx="61" cy="27" r="8.5"/><circle cx="38" cy="3" r="8"/></mask></defs><g mask="url(#tourbm)"><circle cx="32" cy="32" r="28" fill="#e2ceb1"/><circle cx="24" cy="30" r="3.5" fill="#6b4026"/><circle cx="38" cy="30" r="3.5" fill="#6b4026"/><path d="M23 40q8 7 16 0" stroke="#6b4026" stroke-width="3" fill="none" stroke-linecap="round"/></g></svg>`;

const css=document.createElement("style");
css.textContent=`
.tour{position:fixed;inset:0;z-index:90}
.tour-catch{position:absolute;inset:0}
.tour-hole{position:fixed;border-radius:18px;box-shadow:0 0 0 200vmax rgba(40,24,14,.62);outline:3px solid #f8efe2;outline-offset:0;pointer-events:none;
  transition:left .32s cubic-bezier(.2,.8,.2,1),top .32s cubic-bezier(.2,.8,.2,1),width .32s cubic-bezier(.2,.8,.2,1),height .32s cubic-bezier(.2,.8,.2,1),opacity .25s;animation:tourPulse 1.8s ease-in-out infinite}
.tour-hole.none{left:50%!important;top:50%!important;width:0!important;height:0!important;outline-color:transparent;animation:none}
@keyframes tourPulse{0%,100%{outline-offset:0;filter:drop-shadow(0 0 0 rgba(248,239,226,0))}50%{outline-offset:3px;filter:drop-shadow(0 0 10px rgba(248,239,226,.7))}}
.tour-card{position:fixed;left:50%;width:min(380px,calc(100vw - 32px));transform:translateX(-50%);background:var(--surface);color:var(--ink);border:1px solid var(--line);border-radius:22px;padding:18px;
  box-shadow:0 14px 40px rgba(60,35,20,.35);animation:tourIn .28s cubic-bezier(.2,.8,.2,1)}
@keyframes tourIn{from{opacity:0;transform:translateX(-50%) translateY(8px)}to{opacity:1;transform:translateX(-50%)}}
.tour-card h3{margin:0 0 4px;font-size:20px;font-weight:800;letter-spacing:-.3px}
.tour-card p{margin:0;color:var(--muted);font-size:15px;line-height:1.4}
.tour-card.center{text-align:center}
.tour-av{width:64px;height:64px;border-radius:50%;background:#6b4026;display:grid;place-items:center;margin:0 auto 8px}
.tour-av svg{width:62%;height:62%}
.tour-dots{display:flex;gap:5px;justify-content:center;margin-top:14px}
.tour-dots i{width:6px;height:6px;border-radius:3px;background:var(--line);transition:width .25s}
.tour-dots i.on{width:18px;background:var(--accent,#6b4026)}
.tour-row{display:flex;align-items:center;justify-content:space-between;margin-top:12px;gap:8px}
.tour-row .skip{background:none;border:0;color:var(--muted);font-weight:600;font-size:15px;padding:8px 2px;cursor:pointer}
.tour-row .btns{display:flex;gap:8px;margin-inline-start:auto}
.tour-row .btns button{border:0;border-radius:999px;padding:10px 18px;font-weight:700;font-size:15px;cursor:pointer;background:var(--surface-2);color:var(--ink)}
.tour-row button:focus:not(:focus-visible){outline:none;box-shadow:none}
.tour-row .btns button.go{background:#6b4026;color:#fff8ee}
@media (prefers-reduced-motion: reduce){.tour-hole,.tour-card{transition:none;animation:none}}`;
document.head.appendChild(css);

let step=null,root=null,timer=0;
const seen=()=>{try{return !!localStorage.getItem(SEEN)}catch(e){return true}};
const markSeen=()=>{try{localStorage.setItem(SEEN,"1")}catch(e){}};

const holdPro=on=>{window.ChompoProNudge=window.ChompoProNudge||{};window.ChompoProNudge.hold=on};
function start(){step=0;holdPro(true);show()}
function stop(){step=null;markSeen();holdPro(false);root?.remove();root=null;removeEventListener("resize",place);removeEventListener("scroll",place)}
function go(n){if(n>=STEPS.length){stop();return}step=n;show()}

function show(){
  if(!root){
    root=document.createElement("div");root.className="tour";root.setAttribute("role","dialog");root.setAttribute("aria-modal","true");
    root.innerHTML=`<div class="tour-catch"></div><div class="tour-hole none"></div><div class="tour-card-wrap"></div>`;
    root.addEventListener("click",e=>{const b=e.target.closest("[data-tour]");if(!b)return;const a=b.dataset.tour;
      if(a==="next")go(step+1);if(a==="back")go(step-1);if(a==="skip"){stop();location.hash="#today"}});
    document.body.appendChild(root);addEventListener("resize",place);addEventListener("scroll",place,{passive:true});
  }
  const s=STEPS[step];
  root.querySelector(".tour-card-wrap").innerHTML="";
  if(typeof closeSheet==="function")closeSheet();
  if(location.hash!==s.hash)location.hash=s.hash;
  clearTimeout(timer);
  timer=setTimeout(()=>{
    const el=s.sel&&document.querySelector(s.sel);
    if(el){const r=el.getBoundingClientRect();if(r.top<70||r.bottom>innerHeight-90)el.scrollIntoView({block:"center"})}
    else if(!s.sel)scrollTo(0,0);
    setTimeout(()=>{place();card();setTimeout(place,250)},el?120:0);
  },380);
}

function target(){const s=STEPS[step];const el=s&&s.sel&&document.querySelector(s.sel);if(!el)return null;const r=el.getBoundingClientRect();return r.width||r.height?r:null}

function place(){
  if(step===null||!root)return;
  const r=target(),h=root.querySelector(".tour-hole"),pad=8;
  if(!r){h.classList.add("none");return}
  h.classList.remove("none");
  // Keep the square fully on screen, so the tab bar's squares aren't cut off at the bottom.
  const L=Math.max(4,r.left-pad),T=Math.max(4,r.top-pad),R=Math.min(innerWidth-4,r.right+pad),B=Math.min(innerHeight-4,r.bottom+pad),H=B-T;
  Object.assign(h.style,{left:L+"px",top:T+"px",width:R-L+"px",height:H+"px",borderRadius:Math.min(18,H/2)+"px"});
  const c=root.querySelector(".tour-card");if(c)posCard(c,r);
}
function posCard(c,r){
  c.style.top=c.style.bottom="";
  if(!r){c.style.top="28vh";return}
  if(r.top+r.height/2<innerHeight/2)c.style.top=r.bottom+22+"px";else c.style.bottom=innerHeight-r.top+22+"px";
}
function card(){
  if(step===null||!root)return;
  const s=STEPS[step],r=target(),last=step===STEPS.length-1;
  const wrap=root.querySelector(".tour-card-wrap");
  wrap.innerHTML=`<div class="tour-card${r?"":" center"}">${r?"":`<div class="tour-av">${BITEY}</div>`}<h3>${s.title}</h3><p>${s.body}</p>
    <div class="tour-dots">${STEPS.map((_,i)=>`<i class="${i===step?"on":""}"></i>`).join("")}</div>
    <div class="tour-row">${last?"":`<button class="skip" data-tour="skip">Skip</button>`}<span class="btns">${step>0&&!last?`<button data-tour="back">Back</button>`:""}<button class="go" data-tour="next">${step===0?"Start tour":last?"Let's go":"Next"}</button></span></div></div>`;
  posCard(wrap.firstElementChild,r);
}

addEventListener("keydown",e=>{if(step===null)return;if(e.key==="Escape")stop();if(e.key==="ArrowRight")go(step+1);if(e.key==="ArrowLeft"&&step>0)go(step-1)});

// Start once a signed-up person is in the app, the opening screen is gone and nothing else is open.
const poll=setInterval(()=>{
  if(seen()){clearInterval(poll);return}
  try{
    if(step!==null||!S.ready||!S.profile||UI.ob||document.getElementById("intro")||$("#layer")?.innerHTML)return;
  }catch(e){return}
  clearInterval(poll);setTimeout(()=>{if(step===null&&!seen())start()},600);
},800);

window.chompoTour={start,replay:()=>setTimeout(start,250)};
})();
