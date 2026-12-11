// Chompo website: stories. Short videos on your profile that disappear after 24 hours.
// Tap your own profile picture (Account) to add one, filmed with the same Chompo camera as posts.
// A brown ring around someone's picture means they have a story; tap it to watch
// (tap the right side for next, left side for back, hold to pause).
// People you follow with a story show up as a row of circles at the top of Today.
// Stories live in the Supabase "stories" table (migration 0022), shared with the phone app.
// Loaded after index.html's main script and extras.js; it uses their helpers (S, UI, $, esc, avatar, openCamera...).
(()=>{
"use strict";
const sb=()=>window.SnapCloud&&window.SnapCloud.sb;
const on=()=>S.mode==="db"&&!!uidUser&&!!sb();
const DAY=864e5;
let ST=[]; // live stories, oldest first: {id, owner, video, meta, at}
let loaded=false,busy=false;
const seen=new Set((()=>{try{return JSON.parse(localStorage.getItem("chompo:story-seen")||"[]")}catch(e){return []}})());
const saveSeen=()=>{try{localStorage.setItem("chompo:story-seen",JSON.stringify([...seen].slice(-400)))}catch(e){}};

const live=()=>ST.filter(s=>s.at+DAY>Date.now()&&!isBlocked(s.owner));
const storiesOf=id=>live().filter(s=>s.owner===id);
const hasStory=id=>storiesOf(id).length>0;
const allSeen=id=>storiesOf(id).every(s=>seen.has(s.id));
// You first, then people you follow with stories you haven't watched, then the ones you've seen.
const rowIds=()=>{const ids=[...new Set(live().map(s=>s.owner))].filter(id=>id!==uidUser&&S.friends.includes(id)&&S.people[id]);
  const last=id=>Math.max(...storiesOf(id).map(s=>s.at));
  return ids.sort((a,b)=>(allSeen(a)-allSeen(b))||last(b)-last(a))};

async function load(){
  if(!on()||busy)return;busy=true;
  try{const{data,error}=await sb().from("stories").select("id,owner,video,meta,created_at").gt("expires_at",new Date().toISOString()).order("created_at",{ascending:true}).limit(500);
    if(!error){ST=(data||[]).map(r=>({id:r.id,owner:r.owner,video:r.video,meta:r.meta||{},at:Date.parse(r.created_at)}));loaded=true;if(!$("#story"))render()}}
  catch(e){}finally{busy=false}}
let chan=null;
function listen(){if(chan||!on())return;
  try{chan=sb().channel("stories-"+Math.random().toString(36).slice(2,8)).on("postgres_changes",{event:"*",schema:"public",table:"stories"},()=>setTimeout(load,300)).subscribe()}catch(e){}}
setInterval(()=>{if(on()&&!document.hidden)load()},5*60*1000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&on())load()});

// ---------- the ring around a picture ----------
const ring=(id,html,size)=>hasStory(id)?`<button class="st-ring ${allSeen(id)?"seen":""}" data-story-open="${esc(id)}" aria-label="See @${esc(S.people[id]?.handle||"")}'s story" style="--s:${size}px">${html}</button>`:html;

// ---------- Today: a row of circles ----------
function rowHtml(){
  const ids=on()?rowIds():[],mine=on()&&hasStory(uidUser); // always shown, so your own circle is there to add a story
  const me=(uidUser&&S.people[uidUser])||{name:S.profile?.name,photo:S.profile?.photo};
  const bub=(id,label,inner,cls="")=>`<div class="st-bub ${cls}">${inner}<small data-notr>${esc(label)}</small></div>`;
  return `<div class="st-row" role="list" aria-label="Stories">
    ${bub(uidUser,"Your story",mine?`<button class="st-ring ${allSeen(uidUser)?"seen":""}" data-story-open="${esc(uidUser)}" aria-label="See your story" style="--s:62px">${avatar(me,62)}</button>`
      :`<button class="st-ring add" data-story="add" aria-label="Add to your story" style="--s:62px">${avatar(me,62)}<i class="st-plus"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M3 12h18" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/></svg></i></button>`)}
    ${ids.map(id=>bub(id,S.people[id].handle,ring(id,avatar(S.people[id],62),62))).join("")}</div>`}
const _today=viewToday;
viewToday=function(){const h=_today();if(UI.day!==todayKey())return h;const r=rowHtml();return r?h.replace('<div class="today-grid">',r+'<div class="today-grid">'):h};

// ---------- Account: your picture adds to your story; changing it moved to Edit profile ----------
const PLUS='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
const _acct=viewAccount;
viewAccount=function(){let h=_acct();if(!on())return h;
  return h.replace(/<button class="pic" data-act="edit-profile" aria-label="Change profile picture">([\s\S]*?)<i class="pic-edit">[\s\S]*?<\/i><\/button>/,
    (m,av)=>`<button class="pic ${hasStory(uidUser)?"st-has "+(allSeen(uidUser)?"seen":""):""}" data-story="me" aria-label="${hasStory(uidUser)?"Your story":"Add to your story"}">${av}<i class="pic-edit">${PLUS}</i></button>`)};

// ---------- someone's profile: ring on their picture ----------
const _person=personPage;
personPage=function(id){_person(id);if(!on()||!hasStory(id))return;const av=$("#pp .pp-pic>.avatar");
  if(av){const w=document.createElement("div");w.innerHTML=ring(id,"",96);const b=w.firstChild;av.replaceWith(b);b.appendChild(av)}};

// ---------- adding ----------
function addStory(){
  if(!on()){toast("Sign in with Google (Account › Settings) to share a story.");return}
  if(!assets){toast("Stories need an account. Try again in a moment.");return}
  openCamera(async v=>{if(!v||!v.blob)return;
    toast("Sharing to your story…");
    try{const{url}=await assets.upload(v.blob);
      const meta={speed:v.speed||1,filter:v.filter&&v.filter!=="none"?v.filter:undefined,mirror:v.mirror||undefined,cuts:v.cuts||undefined,music:v.music||undefined,mvol:v.music?v.mvol:undefined,ovol:v.ovol,texts:v.texts||undefined};
      const{data,error}=await sb().from("stories").insert({video:url,meta:JSON.parse(JSON.stringify(meta))}).select("id,owner,video,meta,created_at").single();
      if(error)throw error;
      ST.push({id:data.id,owner:data.owner,video:data.video,meta:data.meta||{},at:Date.parse(data.created_at)});
      toast("Added to your story ✓");render()}
    catch(e){toast(/allowed on Chompo/.test(e?.message||"")?e.message:"Couldn't share your story. Check your connection and try again.")}
  },{story:true});
}
function meSheet(){
  openSheet(`<div class="inner"><button class="close" data-act="close" aria-label="Close">✕</button><h2 style="font-size:22px">Your story</h2>
    <div style="display:grid;gap:8px"><button class="btn primary" data-story="add">Add to your story</button><button class="btn" data-story-open="${esc(uidUser)}">See your story</button>
    <button class="btn ghost" data-act="edit-profile">Change profile picture</button></div></div>`)}

// ---------- watching ----------
const V={list:[],who:[],wi:0,i:0,held:false,t:0};
const vSt=s=>({video:s.video,...s.meta});
function openViewer(id){
  const who=id===uidUser?[id]:(()=>{const r=rowIds();return r.includes(id)?r.slice(r.indexOf(id)):[id]})();
  Object.assign(V,{who,wi:0});startPerson(true)}
function startPerson(first){
  const id=V.who[V.wi];V.list=storiesOf(id);if(!V.list.length)return closeViewer();
  const firstNew=V.list.findIndex(s=>!seen.has(s.id));V.i=firstNew<0?0:firstNew;
  if(first){document.body.classList.add("cam-open");const el=document.createElement("div");el.id="story";el.className="st-view";el.setAttribute("role","dialog");el.setAttribute("aria-label","Story");document.body.appendChild(el)}
  show()}
function show(){
  const el=$("#story");if(!el)return;const s=V.list[V.i],id=s.owner,p=S.people[id]||(id===uidUser?{name:S.profile?.name,photo:S.profile?.photo,handle:S.profile?.handle}:{});
  seen.add(s.id);saveSeen();const r=vSt(s);
  el.innerHTML=`<div class="st-stage">${vMedia(r,'class="st-vid" autoplay playsinline')}${vTexts(r)}</div>
    <div class="st-top"><div class="st-bars">${V.list.map((x,j)=>`<i><b style="width:${j<V.i?100:0}%"></b></i>`).join("")}</div>
      <div class="st-head">${avatar(p,34)}<b data-notr>${esc(p.handle||p.name||"")}</b>${vb(id,p.handle,14)}<small>${ago(s.at)}</small><span style="flex:1"></span>
      ${id===uidUser?`<button class="st-btn" data-st="del" aria-label="Delete this story"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button>`:`<button class="st-btn" data-st="report" aria-label="Report">⋯</button>`}
      <button class="st-btn" data-st="close" aria-label="Close"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div></div>
    <div class="st-tap prev" data-st-tap="prev"></div><div class="st-tap next" data-st-tap="next"></div>
    ${id===uidUser?`<button class="st-add" data-story="add">${PLUS} Add to your story</button>`:""}`;
  const v=el.querySelector(".st-vid");if(!v)return;V.held=false;
  const bar=el.querySelectorAll(".st-bars b")[V.i];
  // Cut clips: the player skips them; when the last part is cut it pauses at the start, so treat that as the end.
  v.addEventListener("timeupdate",()=>{if(v.duration&&bar)bar.style.width=Math.min(100,v.currentTime/v.duration*100)+"%"});
  v.addEventListener("ended",step);
  v.addEventListener("pause",()=>{if(!V.held&&$("#story")&&v.isConnected&&(v.ended||v.currentTime<0.3||v.currentTime>=v.duration-0.3))step()});
  const p0=v.play();if(p0)p0.catch(()=>{v.muted=true;v.play().catch(()=>{})});
}
function step(){if(V.stepping)return;V.stepping=true;setTimeout(()=>V.stepping=false,250);go(1)}
function go(d){
  const n=V.i+d;
  if(n>=0&&n<V.list.length){V.i=n;return show()}
  if(n<0){if(V.wi>0){V.wi--;V.list=storiesOf(V.who[V.wi]);V.i=Math.max(0,V.list.length-1);return show()}V.i=0;return show()}
  if(V.wi<V.who.length-1){V.wi++;return startPerson(false)}
  closeViewer()}
function closeViewer(){$("#story")?.remove();if(!$("#cam"))document.body.classList.remove("cam-open");render()}
async function delStory(){const s=V.list[V.i];if(!s)return;
  try{const{error}=await sb().from("stories").delete().eq("id",s.id);if(error)throw error;ST=ST.filter(x=>x.id!==s.id);toast("Story deleted");
    V.list=storiesOf(uidUser);if(!V.list.length)return closeViewer();V.i=Math.min(V.i,V.list.length-1);show()}
  catch(e){toast("Couldn't delete it. Try again.")}}

// Hold anywhere to pause; a quick tap on the left or right side goes back or forward.
document.addEventListener("pointerdown",e=>{const t=e.target.closest?.("[data-st-tap]");if(!t||!$("#story"))return;
  V.down={t:Date.now(),side:t.dataset.stTap};clearTimeout(V.ht);V.ht=setTimeout(()=>{V.held=true;$("#story .st-vid")?.pause();$("#story")?.classList.add("held")},220)});
const up=()=>{if(!V.down)return;const d=V.down;V.down=null;clearTimeout(V.ht);
  if(V.held){V.held=false;$("#story")?.classList.remove("held");$("#story .st-vid")?.play().catch(()=>{});return}
  if(Date.now()-d.t<400)go(d.side==="next"?1:-1)};
document.addEventListener("pointerup",up);document.addEventListener("pointercancel",up);
document.addEventListener("keydown",e=>{if(!$("#story"))return;if(e.key==="Escape")closeViewer();if(e.key==="ArrowRight")go(1);if(e.key==="ArrowLeft")go(-1)});

document.addEventListener("click",e=>{
  const o=e.target.closest?.("[data-story-open]");
  if(o){e.preventDefault();e.stopPropagation();closeSheet();openViewer(o.dataset.storyOpen);return}
  const a=e.target.closest?.("[data-story]");
  if(a){e.preventDefault();e.stopPropagation();const k=a.dataset.story;
    if(k==="me"){if(hasStory(uidUser))meSheet();else addStory()}
    if(k==="add"){closeSheet();if($("#story")){$("#story").remove();document.body.classList.remove("cam-open")}addStory()}
    return}
  const b=e.target.closest?.("[data-st]");if(!b)return;const k=b.dataset.st;
  if(k==="close")closeViewer();
  if(k==="del")delStory();
  if(k==="report"){V.held=true;$("#story .st-vid")?.pause();$("#story")?.insertAdjacentHTML("beforeend",`<div class="st-menu"><button data-st="report-go">Report this story</button><button data-st="menu-x">Cancel</button></div>`)}
  if(k==="menu-x"||k==="report-go"){$("#story .st-menu")?.remove();V.held=false;$("#story .st-vid")?.play().catch(()=>{})}
  if(k==="report-go"){const s=V.list[V.i];if(s){try{sb().from("reports").insert({reporter:uidUser,kind:"user",target:"story:"+s.id,reason:"Story",target_user:s.owner}).then(()=>{},()=>{})}catch(_){}toast("Thanks. Chompo will take a look.")}}
},true);

// Start once signed in (index.html finishes loading the account a little after this file runs).
const _render=render;
render=function(){_render();if(on()&&!loaded&&!busy){load();listen()}};

const css=document.createElement("style");css.textContent=`
.st-row{display:flex;gap:14px;overflow-x:auto;padding:4px 2px 14px;margin:-4px -2px 6px;scrollbar-width:none;-webkit-overflow-scrolling:touch}
.st-row::-webkit-scrollbar{display:none}
.st-bub{display:grid;justify-items:center;gap:5px;flex:none;width:72px}
.st-bub small{font-size:11.5px;font-weight:600;color:var(--ink);max-width:72px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.st-ring{position:relative;border:0;padding:3.5px;border-radius:50%;cursor:pointer;background:conic-gradient(from 210deg,var(--accent),#a8693d,#4a2e1c,var(--accent));display:inline-grid;place-items:center;flex:none}
.st-ring>.avatar{box-shadow:0 0 0 3px var(--bg)}
.st-ring.seen{background:var(--line)}
.st-ring.add{background:none}
.st-plus{position:absolute;right:-1px;bottom:-1px;width:22px;height:22px;border-radius:50%;background:var(--accent);color:var(--accent-ink);font-style:normal;font-weight:800;font-size:16px;line-height:1;display:grid;place-items:center;border:2px solid var(--bg)}
.st-plus svg{width:10px;height:10px;display:block}
.acct .pic.st-has>.avatar{outline:4px solid var(--accent);outline-offset:4px}
.acct .pic.st-has.seen>.avatar{outline-color:var(--line)}
.st-view{position:fixed;inset:0;z-index:300;background:#1d140d;color:#fff;touch-action:none;-webkit-user-select:none;user-select:none}
.st-stage{position:absolute;inset:0;container-type:inline-size;display:grid;place-items:center}
.st-stage>video,.st-stage>chompo-slides{width:100%;height:100%;object-fit:cover}
.st-stage .v-texts{position:absolute;inset:0}
.st-top{position:absolute;left:0;right:0;top:0;padding:calc(env(safe-area-inset-top) + 8px) 10px 24px;background:linear-gradient(rgba(29,20,13,.55),transparent);z-index:3}
.st-bars{display:flex;gap:4px}.st-bars i{flex:1;height:3px;border-radius:2px;background:rgba(255,255,255,.35);overflow:hidden}.st-bars b{display:block;height:100%;background:#fff}
.st-head{display:flex;align-items:center;gap:8px;margin-top:10px}.st-head b{font-size:14.5px}.st-head small{opacity:.8;font-size:13px}
.st-btn{width:38px;height:38px;border:0;border-radius:50%;background:rgba(255,255,255,.16);color:#fff;display:grid;place-items:center;cursor:pointer;font:inherit;font-size:20px;font-weight:800}
.st-tap{position:absolute;top:90px;bottom:90px;z-index:2}.st-tap.prev{left:0;width:33%}.st-tap.next{right:0;width:67%}
.st-menu{position:absolute;left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom) + 16px);z-index:4;display:grid;gap:8px}.st-menu button{border:0;border-radius:16px;padding:15px;font:inherit;font-weight:700;background:var(--surface);color:var(--ink);cursor:pointer}.st-menu button:first-child{color:var(--warn)}
.st-view.held .st-top,.st-view.held .st-add{opacity:0;transition:opacity .2s}
.st-add{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(env(safe-area-inset-bottom) + 22px);z-index:3;display:flex;gap:6px;align-items:center;border:0;border-radius:999px;padding:12px 20px;background:var(--bg);color:var(--ink);font:inherit;font-weight:700;cursor:pointer}
`;document.head.appendChild(css);
window.ChompoStories={load,open:openViewer,add:addStory};
})();
