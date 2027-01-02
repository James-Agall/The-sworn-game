import { goodIconUrl } from "./spriteRegistry";
import { SPECIAL_BY_ID, specialSheetUrl } from "@colony/shared/specialCast";
import { keyName } from "./keymap";
import { sound } from "./soundTriggers";
import { openTaverns } from "./tavernPanel";
import { miniGameOpen } from "./minigames/overlay";
import { vitalMeter, updateVitals } from "./vitals";
// Solo hero phases 1-3 (docs PLAN-solo-hero.md; server/src/herolife.ts): the client side. Self-contained DOM: the
// dialogue panel (portrait, short lines, 2-6 choices; 1-6 picks, Esc says farewell), needs meters + a Pack button in
// the hero bar, the pack / skills / actions panel, and a hold-E progress ring. E (held) = interact: the server talks,
// gathers or starts station work; with nothing there the main view's building panel opens (fallback).
import {
  HERO_SKILL_LABEL, PACK_GOODS, PACK_LABEL, PACK_WEIGHT, PERSONAL_BUILDS, type DialogueSnapshot, type HeroLifeSnapshot,
  type PackGood, type PersonalBuild,
} from "@colony/shared/herolife";
import type { ServerMessage } from "@colony/shared/protocol";
import type { FamilyMemberSnapshot } from "@colony/shared/herolife";
import { COURT_AXES, COURT_AXIS_HELP, COURT_AXIS_LABEL } from "@colony/shared/court";
import { DISHES, MEAL_LABEL, mealEffectText, type MealBuff } from "@colony/shared/cooking";
import { QUALITY_GRADES } from "@colony/shared/progression";

// Meal buff icons: optional painted /sprites/icons/buff_<kind>.png, else these stand-ins (SPRITES.md #117).
const MEAL_ICON_STANDIN: Record<MealBuff, string> = { stamina: "/sprites/icons/item_bread.png", warmth: "/sprites/icons/stat_warmth.png", work: "/sprites/icons/work_cooking.png" };

export interface HeroLifeDeps {
  send: (msg: object) => void;
  openBuildingInfo: (tx: number, ty: number) => void;
  fallbackInteract: () => void;
  // Strategy view / a typing field / a modal: E does nothing.
  blocked: () => boolean;
  // Opens the one hero sheet (pack left, character centre, family right): the hero bar's Pack / Family buttons.
  openSheet: () => void;
  // Stardew phase 5a (herotools.ts): the hotbar tool in hand and the faced tile, sent with E.
  interactFields?: () => object;
  useInterior?: () => boolean;
  // A talk ended or a new one opened: the worker's shop panel belongs to the old talk and goes.
  closeShop?: () => void;
  // The speaker as drawn in the world, facing the front (none: a letter on their colour).
  portrait?: (id: string) => HTMLCanvasElement | undefined;
}

export interface HeroLifeUi {
  onMessage: (m: ServerMessage) => void;
  onLife: (life: HeroLifeSnapshot) => void;
}

const CSS = `
#hero-bar { width: 250px; }
#hl-dialogue { position: fixed; left: 50%; bottom: 96px; transform: translateX(-50%); z-index: 30; width: min(520px, calc(100vw - 32px));
  display: flex; gap: 10px; padding: 10px 12px; box-sizing: border-box; overflow: hidden; background: var(--burn-sm, none), var(--paper, #e8d9b5); background-color: var(--parch-mid, #e2cfa2);
  border: 1px solid var(--wood-dark, #4a2f18); border-radius: 4px; box-shadow: 0 4px 14px rgba(0,0,0,.6); font-size: 13px; color: #2b1a0b; }
#hl-dialogue[hidden] { display: none; }
#hl-portrait { flex: 0 0 56px; height: 56px; border-radius: 50%; display: flex; align-items: center; justify-content: center;
  font: bold 24px var(--font-serif, serif); color: #fff; text-shadow: 0 1px 2px #000; border: 2px solid var(--wood-dark, #4a2f18); }
#hl-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; overflow-y: auto; overscroll-behavior: contain; }
#hl-who { font-family: var(--font-serif, serif); font-weight: bold; }
#hl-who small { font-weight: normal; opacity: .75; margin-left: 6px; }
#hl-text { white-space: pre-wrap; line-height: 1.35; }
#hl-choices { display: grid; grid-template-columns: 1fr 1fr; gap: 3px; }
#hl-recruit { border: 1px solid currentColor; border-radius: 4px; padding: 4px 8px; margin: 4px 0; font-size: 12px; opacity: .9; }
#hl-recruit[hidden] { display: none; }
#hl-choices button { text-align: left; font-size: 12px; padding: 3px 6px; }
#hl-choices button[disabled] { opacity: .5; }
#hl-choices .hl-hint-line { display: block; font-size: 11px; opacity: .8; margin-top: 1px; font-style: italic; white-space: normal; }
.hl-court-line { line-height: 1.35; }
#hl-talk-prompt { position: fixed; left: 50%; top: calc(42% + 52px); transform: translateX(-50%); z-index: 25; pointer-events: none; padding: 3px 10px;
  background: rgba(30,20,10,.78); color: #f3e6c4; border: 1px solid var(--wood-dark, #4a2f18); border-radius: 4px; font-size: 13px; white-space: nowrap; }
#hl-talk-prompt[hidden] { display: none; }
/* Strategy view: the camera is not on the hero, so the prompt at the screen centre would sit over the windows. */
body.strategy-mode #hl-talk-prompt, body.facing-site #hl-talk-prompt { display: none; }
#hl-ring { position: fixed; left: 50%; top: 42%; width: 34px; height: 34px; margin: -17px 0 0 -17px; border-radius: 50%; z-index: 25;
  pointer-events: none; background: conic-gradient(#f2c94c var(--p, 0%), rgba(0,0,0,.35) 0); -webkit-mask: radial-gradient(circle, transparent 10px, #000 11px);
  mask: radial-gradient(circle, transparent 10px, #000 11px); }
#hl-ring[hidden] { display: none; }
#hl-ring-label { position: fixed; left: 50%; top: calc(42% + 22px); transform: translateX(-50%); z-index: 25; pointer-events: none;
  font-size: 11px; color: #fff; text-shadow: 0 0 3px #000; white-space: nowrap; }
#hl-ring-label[hidden] { display: none; }
#hl-ring.bite { width: 52px; height: 52px; margin: -26px 0 0 -26px; background: #e2542c; }
#hl-ring-label.bite { font-size: 17px; font-weight: 700; color: #ffd9a0; }
.hl-needs { display: flex; gap: 4px; align-items: center; font-size: 10px; }
.hl-needs .hb-meter { flex: 1; height: 6px; }
#hl-food { background: #e69138; }
#hl-rest { background: #6fa8dc; }
#hl-status { font-size: 10px; color: #f0917c; min-height: 0; }
#hs-needs .hl-food { background: #e69138; }
#hs-needs .hl-rest { background: #6fa8dc; }
#hs-needs .hl-energy { background: #5cc34a; }
#hero-bar #hl-meals { grid-row: 4; grid-column: 1 / -1; }
#hl-meals { display: flex; flex-wrap: wrap; gap: 4px; font-size: 10px; }
#hl-meals[hidden] { display: none; }
.hl-meal { display: inline-flex; align-items: center; gap: 3px; padding: 1px 5px 1px 2px; border-radius: 9px; background: rgba(92, 64, 28, 0.18); }
.hl-meal img { width: 16px; height: 16px; object-fit: contain; }
.hl-kitchen .hl-dish { margin: 4px 0; padding: 4px; border-top: 1px solid rgba(92, 64, 28, 0.25); font-size: 11px; }
.hl-kitchen .hl-dish button { margin: 3px 4px 0 0; }
`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, text = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text) e.textContent = text;
  return e;
}

export function setupHeroLife(deps: HeroLifeDeps): HeroLifeUi {
  const style = el("style");
  style.textContent = CSS+`\n#hl-text{max-height:300px;overflow-y:auto;overscroll-behavior:contain}.hl-chat-line{margin:5px 0;padding:6px 8px;border-radius:5px;background:rgba(111,78,36,.08)}.hl-chat-player{background:rgba(52,84,96,.12);margin-left:20px}.hl-chat-npc{margin-right:20px}`;
  document.head.appendChild(style);

  // Dialogue panel.
  const dlg = el("div", { id: "hl-dialogue", hidden: "" });
  const portrait = el("div", { id: "hl-portrait" });
  const body = el("div", { id: "hl-body" });
  const who = el("div", { id: "hl-who" });
  const text = el("div", { id: "hl-text" });
  const choicesEl = el("div", { id: "hl-choices" });
  const thinking=el('div',{role:'status','aria-live':'polite'});
  const form=document.createElement('form');form.hidden=true;form.style.cssText='display:flex;gap:6px;margin-top:10px';
  const input=document.createElement('input');input.type='text';input.maxLength=120;input.setAttribute('aria-label','Talk');input.placeholder='What would you like to say? (Enter: talk or walk on)';input.style.cssText='flex:1;min-width:0;padding:8px';
  const speak=el('button',{type:'submit',class:'cmd-btn'},'Talk');form.append(input,speak);
  form.addEventListener('submit',e=>{e.preventDefault();if(!input.value.trim()){focusAfterReply=false;input.blur();return;} // Enter with nothing typed: hands free, to walk on while you talk
    if(!current?.canType||current.thinking)return;focusAfterReply=true;deps.send({type:'dialogueText',text:input.value.slice(0,120)});input.value='';});
  // Releases are let through, so a movement key held as the box took focus is not left stuck down.
  input.addEventListener('keydown',e=>{if(e.key!=='Escape')e.stopPropagation();});
  window.addEventListener('keydown',e=>{
    if(e.key!=='Enter'||e.repeat||dlg.hidden||form.hidden||e.target instanceof HTMLElement&&e.target.closest('input,textarea,select,button'))return;
    e.preventDefault();e.stopImmediatePropagation();input.focus({preventScroll:true});
  },true);
  const deal=el('div',{id:'hl-recruit',hidden:''});
  body.append(who, deal, text, thinking, choicesEl,form);
  dlg.append(portrait, body);
  document.body.appendChild(dlg);
  // Q1.2: "E: Talk to <name>" while someone is in talking range (the server sends the nearest name as life.talkName).
  const talkPrompt = el("div", { id: "hl-talk-prompt", hidden: "" });
  document.body.appendChild(talkPrompt);
  // At the foot of the screen, below the hero at its centre; the tools and the hero's bar are hidden meanwhile (ironSkin.css).
  function placeDialogue() {
    if (dlg.hidden) return;
    dlg.style.bottom = "12px";
    dlg.style.maxHeight = `${Math.max(140, Math.round(window.innerHeight / 2 - 40))}px`;
  }
  window.addEventListener("resize", placeDialogue);
  let current: DialogueSnapshot | null = null;
  let focusAfterReply=false;

  // Progress ring.
  const ring = el("div", { id: "hl-ring", hidden: "" });
  const ringLabel = el("div", { id: "hl-ring-label", hidden: "" });
  document.body.append(ring, ringLabel);

  // Needs + Pack button in the hero bar (if it is there).
  const bar = document.getElementById("hero-bar");
  const needs = el("div", { class: "hl-needs", title: "Food and rest: below a quarter you slow down and stop healing" });
  const foodM = el("div", { class: "hb-meter" });
  const foodF = el("div", { id: "hl-food", class: "hb-fill" });
  foodM.appendChild(foodF);
  const restM = el("div", { class: "hb-meter" });
  const restF = el("div", { id: "hl-rest", class: "hb-fill" });
  restM.appendChild(restF);
  const loadT = el("span", {}, "0/40");
  needs.append(el("span", {}, "Food"), foodM, el("span", {}, "Rest"), restM, loadT);
  const status = el("div", { id: "hl-status" });
  const vitals=el('div',{class:'vital-row',id:'hero-vitals'});
  vitals.append(vitalMeter('health','Health',100),vitalMeter('food','Food',100),vitalMeter('rest','Rest',100));
  bar?.append(vitals);
  // Cooking (shared/src/cooking.ts): the active meal buffs under the vitals (icon, grade, time left).
  const mealsEl = el("div", { id: "hl-meals", hidden: "" });
  bar?.append(mealsEl);
  const packBtn = el("button", { class: "cmd-btn", id: "hl-pack-btn", title: "Inventory: equipment, armour and spells" }, "Inventory");
  const famBtn = el("button", { class: "cmd-btn", id: "hl-family-btn", title: "Hero sheet: your family, spouse, children, kin and the succession order" }, "Family");
  if (bar) {
    bar.insertBefore(needs, bar.querySelector(".hb-keys"));
    bar.insertBefore(status, bar.querySelector(".hb-keys"));
    bar.querySelector(".hb-keys")?.insertBefore(packBtn, bar.querySelector(".hb-hint"));
    bar.querySelector(".hb-keys")?.insertBefore(famBtn, bar.querySelector(".hb-hint"));
    const interactBtn = document.getElementById("hb-interact");
    if (interactBtn) interactBtn.title = "Talk / gather (hold) / work next to you (E); Enter opens the building";
  }

  packBtn.innerHTML='<img src="/sprites/hero-hud/backpack.png" alt=""> <span>Inventory</span>';
  document.getElementById('control-buttons')!.insertBefore(famBtn,document.getElementById('menu-dropdown'));
  famBtn.className='control-btn';

  // The hero sheet's columns (index.html #hero-modal): pack and actions left, needs + skills centre, family right.
  const host = (id: string) => document.getElementById(id) ?? document.body.appendChild(el("div", { id, class: "hl-box", hidden: "" }));
  const panel = host("hs-life");
  // Inventory 2026-11-26: carried goods in the hero sheet (icons, quantity, weight, the load bar, drop / deposit).
  const goodsBox = host("hs-goods");
  const needsBox = host("hs-needs");
  const skillsBox = host("hs-skills");
  const famPanel = host("hs-family");
  const carried=el('section',{id:'hero-resources'});
  document.getElementById('goods-scroll')!.prepend(carried);
  const withdraw=el('section',{id:'stock-withdraw'});
  const goodSelect=document.createElement('select');goodSelect.setAttribute('aria-label','Resource to withdraw');
  for(const g of PACK_GOODS){const o=document.createElement('option');o.value=g;o.textContent=PACK_LABEL[g];goodSelect.append(o);}
  withdraw.append(el('small',{},'Take from stockpile at a Town Hall or chest'),goodSelect);
  for(const n of [1,10]){const b=el('button',{class:'cmd-btn'},`Take ${n}`);b.addEventListener('click',()=>deps.send({type:'stockWithdraw',good:goodSelect.value,amount:n}));withdraw.append(b);}
  carried.after(withdraw);
  const personal=el('section',{id:'personal-builds'});
  document.getElementById('build-panel')!.append(personal);
  const familyDialog=el('section',{id:'family-panel',class:'menu-scroll',role:'dialog','aria-label':'Family',hidden:''});
  const familyClose=el('button',{'aria-label':'Close family'},'×');
  familyDialog.append(familyClose,famPanel);document.body.append(familyDialog);
  familyClose.addEventListener('click',()=>familyDialog.hidden=true);
  window.addEventListener('keydown',e=>{if(e.key==='Escape')familyDialog.hidden=true;});
  let life: HeroLifeSnapshot | null = null;
  for (const b of [packBtn, famBtn]) {
    b.addEventListener("click", () => {
      b.blur();
      if(b===famBtn) familyDialog.hidden=!familyDialog.hidden; else deps.openSheet();
    });
  }

  // Family (docs PLAN-family-and-succession.md): read-only; courtship and marriage happen in dialogue.
  function renderFamily() {
    famPanel.textContent = "";
    famPanel.appendChild(el("div", { class: "menu-section" }, "Family"));
    const f = life?.family;
    if (!f) {
      famPanel.appendChild(el("div", {}, "No family yet."));
      renderCourt();
      return;
    }
    famPanel.appendChild(el("h4", {}, `${f.name}${f.gen > 1 ? ` (generation ${f.gen})` : ""}`));
    const row = (a: string, b: string) => {
      const r = el("div", { class: "hl-row" });
      r.append(el("span", {}, a), el("span", {}, b));
      famPanel.appendChild(r);
    };
    const who = (m: FamilyMemberSnapshot) => `${m.ageDays ?? 0} days${m.child ? ", a child" : ""}${m.from ? `, of ${m.from}` : ""}`;
    if (f.spouse) row(`Spouse: ${f.spouse.name}`, who(f.spouse));
    else if (f.betrothed) row(`Betrothed: ${f.betrothed}`, "find a priest");
    else row("Unwed", "");
    for (const c of f.courting) row(`Courting ${c.name}`, `${c.points} / ${c.need}`);
    const list = (title: string, ms: FamilyMemberSnapshot[]) => {
      if (ms.length === 0) return;
      famPanel.appendChild(el("h4", {}, title));
      for (const m of ms) row(m.name, who(m));
    };
    list("Children", f.children);
    list("Parents", f.parents);
    list("Siblings", f.siblings);
    famPanel.appendChild(el("h4", {}, "Succession"));
    famPanel.appendChild(el("div", {}, f.heirs.length ? f.heirs.map((h, i) => `${i + 1}. ${h}`).join("  ") : "Nobody: your line ends with you."));
    if (!f.spouse && !f.betrothed) {
      famPanel.appendChild(el("div", { class: "hl-hint" }, "Court one of your people by talking to them (E), or ask a friendly Elder to \"Speak of family\"."));
    }
    renderCourt();
  }
  // Holding court (shared/src/court.ts): the clan's reputation from your rulings, and a case waiting to be heard.
  function renderCourt() {
    const c = life?.court;
    if (!c) return;
    famPanel.appendChild(el("h4", {}, "Reputation"));
    const r = el("div", { class: "hl-row", title: COURT_AXES.map((a) => `${COURT_AXIS_LABEL[a]}: ${COURT_AXIS_HELP[a]}`).join("\n") });
    r.append(el("span", {}, c.lead ? `Known as ${c.lead}` : "Not yet known"), el("span", {}, COURT_AXES.map((a) => `${COURT_AXIS_LABEL[a]} ${Math.round(c.rep[a])}`).join(" · ")));
    for(const axis of COURT_AXES){const badge=el('img',{src:`/sprites/icons/${axis}.png`,alt:COURT_AXIS_LABEL[axis],title:`${COURT_AXIS_LABEL[axis]}: ${Math.round(c.rep[axis])}`});badge.style.width='24px';badge.style.height='24px';r.prepend(badge);}
    famPanel.appendChild(r);
    const courtLine=el("div",{class:"hl-court-line"},c.line);if(c.pending){const badge=el('img',{src:'/sprites/icons/dispute.png',alt:'Pending dispute'});badge.style.width='24px';badge.style.height='24px';courtLine.prepend(badge);}famPanel.appendChild(courtLine);
    if (c.pending) famPanel.appendChild(el("div", { class: "hl-hint" }, `Waiting for your ruling: ${c.pending}. Press E at the high seat in your hall.`));
  }
  panel.addEventListener("click", (e) => {
    const k = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-cook]");
    if (k) {
      k.blur();
      deps.send({ type: "cook", op: k.dataset.cook, dish: k.dataset.cook === "try" ? potChoice.filter(Boolean).join("+") : k.dataset.dish });
      return;
    }
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-act]");
    if (!b) return;
    b.blur();
    deps.send({ type: "heroAction", action: b.dataset.act, ...(b.dataset.build ? { build: b.dataset.build } : {}) });
  });
  goodsBox.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!b || !life) return;
    const g = b.dataset.good as PackGood | undefined;
    if (b.dataset.drop && g) {
      const have = life.pack[g] ?? 0;
      const qty = b.dataset.drop === "all" ? have : e.shiftKey ? Math.min(10, have) : 1;
      if (qty > 0) deps.send({ type: "dropGood", good: g, qty });
    } else if (b.dataset.act === "deposit") deps.send({ type: "heroAction", action: "deposit", ...(g ? { good: g } : {}) });
  });
  carried.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-act]");
    if (!b) return;
    b.blur();
    deps.send({ type: "heroAction", action: b.dataset.act, ...(b.dataset.build ? { build: b.dataset.build } : {}) });
  });
  personal.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-act]");
    if (!b) return;
    b.blur();
    if (b.dataset.act === "taverns") return openTaverns();
    deps.send({ type: "heroAction", action: b.dataset.act, ...(b.dataset.build ? { build: b.dataset.build } : {}) });
  });

  // Cooking: stamina as a share of the (meal-raised) max; the meal strip; the Kitchen in the Pack panel.
  function staminaPct(l: HeroLifeSnapshot) {
    return Math.round((100 * l.energy) / (l.energyMax ?? 100));
  }
  let lastMeals = "";
  function renderMeals(l: HeroLifeSnapshot) {
    const key = JSON.stringify(l.meals ?? []);
    if (key === lastMeals) return;
    lastMeals = key;
    mealsEl.hidden = !l.meals?.length;
    mealsEl.replaceChildren(...(l.meals ?? []).map((m) => {
      const chip = el("span", { class: "hl-meal", title: `${MEAL_LABEL[m.kind]} (${QUALITY_GRADES[m.grade - 1].label}): ${mealEffectText(m.kind, m.grade)}` });
      const img = el("img", { alt: "", src: `/sprites/icons/buff_${m.kind}.png` });
      img.onerror = () => { img.onerror = null; img.src = MEAL_ICON_STANDIN[m.kind]; };
      const star=el("img",{alt:QUALITY_GRADES[m.grade-1].label,src:`/sprites/icons/quality_${['bronze','silver','gold'][Math.max(0,Math.min(2,m.grade-1))]}.png`});star.style.width='16px';star.style.height='16px';chip.append(star);
      chip.append(img, `${MEAL_LABEL[m.kind]} ${"*".repeat(m.grade)} ${Math.floor(m.left / 60)}:${String(m.left % 60).padStart(2, "0")}`);
      return chip;
    }));
  }
  const potChoice = ["", "", ""];
  function renderKitchen() {
    const k = life?.kitchen;
    if (!k) return;
    const box = el("div", { class: "hl-kitchen" });
    box.append(el("h4", {}, "Kitchen"), el("div", { class: "hl-hint" }, k.station ? `Cooking at ${k.station}. Garden produce sets the dish's grade (best first).` : "To cook, go inside your hall, a house, the tavern, bakery or smokehouse and stand at its hearth or oven."));
    // Q7.1: goods in the pot: the way to find a dish that is not in the book yet.
    if (k.dishes.some((d) => d.hint !== undefined)) {
      const pots: string[] = k.pot ?? [];
      const sel = [0, 1, 2].map((i) => {
        const s = el("select", { "aria-label": `Goods ${i + 1} for the pot`, "data-pot": String(i) }) as HTMLSelectElement;
        s.append(new Option(i < 2 ? "Goods" : "(nothing more)", ""), ...pots.map((g) => new Option(g[0].toUpperCase() + g.slice(1), g)));
        s.value = pots.includes(potChoice[i]) ? potChoice[i] : "";
        s.addEventListener("change", () => { potChoice[i] = s.value; });
        return s;
      });
      const go = el("button", { class: "cmd-btn", "data-cook": "try", title: "The right goods make a new dish; the wrong ones are wasted, one of each" }, "Try it");
      go.disabled = !k.station;
      const row = el("div", { class: "hl-dish" }), pot = el("div", {});
      pot.append(...sel, go);
      row.append(el("strong", {}, "Try something new"), pot);
      box.append(row);
    }
    for (const d of k.dishes) {
      const row = el("div", { class: "hl-dish" });
      if (d.hint !== undefined) {
        row.append(el("strong", {}, "Not found yet"), el("div", {}, d.hint));
        box.append(row);
        continue;
      }
      const have = d.stock.map((n, i) => (n > 0 ? `${n} ${QUALITY_GRADES[i].label}` : "")).filter(Boolean).join(", ") || "none";
      row.append(el("strong", {}, d.label), el("div", {}, `${d.cost} · ${d.effect}${DISHES[d.id].produce ? " (stronger when Good / Fine)" : ""}`), el("div", {}, `In store: ${have}`));
      const cook = el("button", { class: "cmd-btn", "data-cook": "cook", "data-dish": d.id, title: d.cook || `Cook ${d.label.toLowerCase()}` }, "Cook");
      cook.disabled = d.cook !== "";
      const eat = el("button", { class: "cmd-btn", "data-cook": "eat", "data-dish": d.id, title: `Eat the best ${d.label.toLowerCase()} in store` }, "Eat");
      eat.disabled = d.stock.every((n) => n <= 0);
      row.append(el("div", {}), cook, eat);
      box.append(row);
    }
    panel.append(box);
  }

  function renderNeeds() {
    needsBox.textContent = "";
    if (!life) return;
    needsBox.appendChild(el("div", { class: "menu-section" }, "Needs"));
    const row=el('div',{class:'vital-row'});
    row.append(vitalMeter('health','Health',100),vitalMeter('food','Food',life.food),vitalMeter('rest','Rest',life.rest),vitalMeter('energy','Stamina',staminaPct(life)));
    needsBox.append(row);
    const st = [...(life.slow ?? []), ...(life.resting ? ["Resting"] : [])].join(", ");
    needsBox.appendChild(el("div", {}, life.needs ? st || "Fed and rested" : "Needs are off in this game"));
  }

  function renderPanel() {
    if (!life) return;
    panel.textContent = "";
    carried.replaceChildren(el('h4',{},`With hero (${life.weight} / ${life.cap})`));
    const goods=PACK_GOODS.filter(g=>(life!.pack[g]??0)>0);
    if(!goods.length)carried.append(el('p',{},'No resources carried.'));
    for(const g of goods){const row=el('div',{class:'hl-row'});row.append(el('span',{},PACK_LABEL[g]),el('strong',{},String(life.pack[g])));carried.append(row);}
    carried.append(el('button',{'data-act':'deposit',class:'cmd-btn',title:'Deposit carried resources at a Town Center or storage chest'},'Deposit into stockpile'));
    renderGoods();
    const acts=el('div',{class:'hl-actions'});
    acts.append(el('button',{'data-act':'eat',class:'cmd-btn'},'Eat'),el('button',{'data-act':'rest',class:'cmd-btn'},life.resting?'Get up':'Rest'));
    panel.append(acts);
    renderKitchen();
    personal.replaceChildren(el('h4',{},'Build by hand'));
    if(life.canFound)personal.append(el('button',{'data-act':'foundCamp',class:'cmd-btn'},'Found a camp'));
    personal.append(el('button',{'data-act':'taverns',class:'cmd-btn',title:'Build a tavern beside you, or see one for sale'},'A tavern…'));
    for(const[k,d]of Object.entries(PERSONAL_BUILDS)as[PersonalBuild,(typeof PERSONAL_BUILDS)[PersonalBuild]][]){
      const cost=Object.entries(d.cost).map(([g,n])=>`${n} ${g}`).join(' + ');
      personal.append(el('button',{'data-act':'build','data-build':k,class:'cmd-btn',title:`${d.desc} Costs ${cost}.`},d.label));
    }
    skillsBox.textContent = "";
    skillsBox.appendChild(el("div", { class: "menu-section" }, "Skills"));
    const known = life.skills.filter((s) => s.xp > 0);
    if (known.length === 0) skillsBox.appendChild(el("div", {}, "None yet: gather, craft at stations, trade and talk to learn."));
    for (const s of known) {
      const r = el("div", { class: "hl-row" });
      r.append(el("span", {}, `${HERO_SKILL_LABEL[s.id]} L${s.level}`), el("span", {}, s.next === null ? "master" : `${s.next} to next`));
      skillsBox.appendChild(r);
    }
  }

  function renderGoods() {
    if (!life) return;
    const l = life;
    const pct = Math.min(100, Math.round((l.weight / l.cap) * 100));
    const state = l.weight >= l.cap ? "full" : l.weight / l.cap > 0.5 ? "heavy" : "";
    const bar = el("div", { class: `hs-load ${state}`, role: "meter", "aria-valuemin": "0", "aria-valuemax": String(l.cap), "aria-valuenow": String(l.weight), "aria-label": "Carried weight" });
    const fill = el("div", { class: "hs-load-fill" });
    fill.style.width = `${pct}%`;
    bar.append(fill);
    const note = state === "full" ? "Full: you can't gather more" : state === "heavy" ? "Heavy load: you walk slower" : "Over half full slows you";
    const head = el("div", { class: "hs-load-text" });
    head.append(el("strong", {}, `${l.weight} / ${l.cap}`), el("span", {}, note));
    const rows = el("div", { class: "hs-goods-list" });
    const goods = PACK_GOODS.filter((g) => (l.pack[g] ?? 0) > 0);
    if (!goods.length) rows.append(el("p", { class: "hs-inv-empty" }, "Nothing carried. Gather, harvest or pick things up."));
    for (const g of goods) {
      const n = l.pack[g] ?? 0;
      const row = el("div", { class: "hs-good" });
      const icon = el("span", { class: "hs-good-icon", "aria-hidden": "true" }, PACK_LABEL[g].charAt(0));
      const img = el("img", { src: goodIconUrl(g), alt: "" });
      img.addEventListener("error", () => img.remove());
      icon.append(img);
      const info = el("span", { class: "hs-good-info" });
      const name = el("span", { class: "hs-good-name" }, PACK_LABEL[g]);
      name.append(el("span", { class: "hs-good-qty" }, ` ×${n}`));
      info.append(name, el("span", { class: "hs-good-wt" }, `${Math.round(n * PACK_WEIGHT[g] * 10) / 10} weight`));
      const acts = el("span", { class: "hs-good-acts" });
      const one = el("button", { class: "cmd-btn", "data-drop": "one", "data-good": g, title: `Drop 1 ${PACK_LABEL[g].toLowerCase()} on the ground (Shift: 10)`, "aria-label": `Drop 1 ${PACK_LABEL[g]} (Shift: 10)` }, "Drop 1");
      const all = el("button", { class: "cmd-btn", "data-drop": "all", "data-good": g, title: `Drop all ${n} on the ground`, "aria-label": `Drop all ${PACK_LABEL[g]}` }, "All");
      acts.append(one, all);
      row.append(icon, info, acts);
      rows.append(row);
    }
    const dep = el("button", { "data-act": "deposit", class: "cmd-btn", title: "Deposit carried goods into the stockpile at your Town Center (or its hall chest) or a storage chest" }, "Deposit into stockpile");
    if (!goods.length) dep.setAttribute("disabled", "");
    goodsBox.replaceChildren(head, bar, rows, dep);
  }

  let drawnFor = "";
  function drawPortrait(npc: DialogueSnapshot["npc"]) {
    const cast = npc.cast ? SPECIAL_BY_ID.get(npc.cast) : undefined, seen = !cast && npc.look ? deps.portrait?.(npc.look) : undefined;
    portrait.classList.toggle("cast", !!cast);
    portrait.style.background = cast ? `0 -${cast.row * 96}px / 960px auto url("${specialSheetUrl(cast.id)}")` : `#${npc.color.toString(16).padStart(6, "0")}`;
    portrait.replaceChildren(cast ? "" : seen ?? npc.name.replace(/^(Elder|Brother) /, "").charAt(0));
  }
  function renderDialogue(d: DialogueSnapshot) {
    const opening = dlg.hidden;
    // A new talk, or one with someone else replacing the open one: no shop carries over.
    if (opening || current?.npc.name !== d.npc.name || current?.npc.site !== d.npc.site) deps.closeShop?.();
    current = d;
    dlg.hidden = false;
    placeDialogue();
    if (opening || drawnFor !== d.npc.name) { drawnFor = d.npc.name; drawPortrait(d.npc); }
    who.textContent = d.npc.name;
    const sub = el("small", {}, [d.npc.roleLabel, d.npc.site, d.npc.tier].filter(Boolean).join(" · "));
    who.appendChild(sub);
    const r=d.recruit;deal.hidden=!r;
    if(r){
      const rows=[`${r.name}, level ${r.level} ${r.kind}`,`Mood: ${r.mood}`,r.offer?`Offer waiting for your word: ${r.offer}`:'',r.held?`Promised and held: ${r.held}`:'',r.promisesLeft?`They will hear ${r.promisesLeft} more today`:'They are done talking for today'];
      deal.replaceChildren(...rows.filter(Boolean).map(row=>el('div',{},row)));
    }
    if(d.history?.length){
      text.replaceChildren();
      for(const line of [...d.history,...(d.text?[{speaker:'npc' as const,text:d.text}]:[])]){
        const row=el('p',{class:'hl-chat-line hl-chat-'+line.speaker});
        row.textContent=(line.speaker==='player'?'You':d.npc.name)+': '+line.text;text.appendChild(row);
      }
      text.scrollTop=text.scrollHeight;
    }else text.textContent = d.text;
    form.hidden=!d.canType;form.style.display=d.canType?"flex":"none";
    input.readOnly=!!d.thinking;speak.disabled=!!d.thinking;
    thinking.textContent=d.thinking?`${d.npc.name} is ${d.streaming?'speaking':'thinking'}...`:"";
    // Ready to type as soon as it opens, so letters never drive the hero; number keys still pick while the box is empty.
    if(d.canType&&(opening||(focusAfterReply&&!d.thinking)))input.focus({preventScroll:true});
    choicesEl.textContent = "";
    d.choices.forEach((c, i) => {
      const b = el("button", { class: "cmd-btn" }, `${i + 1}. ${c.label}`);
      if (c.disabled) {
        b.disabled = true;
        b.title = c.disabled;
        b.textContent += ` (${c.disabled})`;
      }
      // Court rulings: what this choice would do, in plain words.
      if (c.hint) b.append(el("span", { class: "hl-hint-line" }, c.hint));
      b.addEventListener("click", () => choose(i));
      choicesEl.appendChild(b);
    });
  }
  function closeDialogue() {
    focusAfterReply=false;
    current = null;
    dlg.hidden = true;
    deps.closeShop?.();
  }
  function choose(i: number) {
    focusAfterReply=false;
    if (!current || !current.choices[i] || current.choices[i].disabled) return;
    deps.send({ type: "dialogueChoice", choice: i });
  }

  // E held = interact; 1-6 / Esc / Tab while talking.
  let eDown = false;
  window.addEventListener(
    "keydown",
    (e) => {
      // Phase 7b: a mini game over the talk (haggling) has the keys.
      if (miniGameOpen()) return;
      if (current && !e.ctrlKey && !e.altKey && !e.metaKey) {
        // The interact key still held as the box opens must not type into it.
        if(e.target===input&&e.repeat&&input.value===''&&e.code==='KeyE'){e.preventDefault();return;}
        const typing=e.target instanceof HTMLElement&&!!e.target.closest("input, textarea, select")&&!(e.target===input&&input.value==='');
        const n = typing?NaN:Number(e.key);
        if (Number.isInteger(n) && n >= 1 && n <= current.choices.length && !e.shiftKey) {
          e.preventDefault();
          e.stopImmediatePropagation();
          choose(n - 1);
          return;
        }
        if (e.key === "Escape" || e.key === "Tab") {
          deps.send({type:'dialogueClose'});
          closeDialogue();
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }
      }
      if (e.code !== "KeyE" || e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select")) return;
      if (deps.blocked()) return;
      e.preventDefault();
      eDown = true;
      if(!deps.useInterior?.())deps.send({ type: "interact", ...(deps.interactFields?.() ?? {}) });
    },
    true,
  );
  window.addEventListener("keyup", (e) => {
    if (e.code !== "KeyE" || !eDown) return;
    eDown = false;
    deps.send({ type: "gatherStop" });
  });
  window.addEventListener("blur", () => {
    if (eDown) deps.send({ type: "gatherStop" });
    eDown = false;
  });

  const WORLD_BAR = new Set<string>(["chop", "quarry", "mine", "build"]);
  let lastPanel = "";
  let biting = false;
  let lastNeeds = "";
  let lastFamily = "";
  return {
    onMessage(m) {
      if(m.type==='llmSetting'&&m.mode==='off'&&current)renderDialogue({...current,canType:false,thinking:false});
      if (m.type === "dialogue") {
        if (m.close) closeDialogue();
        else if (m.dialogue) renderDialogue(m.dialogue);
        if(m.openStockpile){ const panel=document.getElementById("economy-panel")!; panel.classList.remove("collapsed"); document.body.classList.add("stockpile-open","interior-stockpile"); const sync=()=>{ if(panel.classList.contains("collapsed")||!document.body.classList.contains("interior-mode")){ document.body.classList.remove("interior-stockpile"); obs.disconnect(); } }; const obs=new MutationObserver(sync); obs.observe(panel,{attributes:true,attributeFilter:["class"]}); obs.observe(document.body,{attributes:true,attributeFilter:["class"]}); }
        if (m.openTrade) deps.openBuildingInfo(m.openTrade.tileX, m.openTrade.tileY);
      } else if (m.type === "interactNone") {
        deps.fallbackInteract();
      }
    },
    onLife(l) {
      life = l;
      // "" : two or more about equally near (E asks which).
      talkPrompt.hidden = l.talkName === undefined;
      if (l.talkName !== undefined) talkPrompt.textContent = `${keyName("E")}: Talk${l.talkName ? ` to ${l.talkName}` : ""}`;
      foodF.style.width = `${l.food}%`;
      restF.style.width = `${l.rest}%`;
      updateVitals("food",l.food);updateVitals("rest",l.rest);updateVitals("energy",staminaPct(l));
      renderMeals(l);
      needs.style.opacity = l.needs ? "1" : "0.45";
      loadT.textContent = `${l.weight}/${l.cap}`;
      const st = [...(l.slow ?? []), ...(l.resting ? ["Resting"] : [])].join(", ");
      if (status.textContent !== st) status.textContent = st;
      const nk = JSON.stringify([Math.round(l.food), Math.round(l.rest), Math.round(l.energy), st, l.needs]);
      if (nk !== lastNeeds) {
        lastNeeds = nk;
        renderNeeds();
      }
      const job = l.gather ?? l.work;
      // The hero's own labour has its bar over the tree, rock or site (game/heroWork.ts).
      const inWorld = !!l.gather?.work && WORLD_BAR.has(l.gather.work.act);
      ring.hidden = !job || inWorld;
      ringLabel.hidden = !job || inWorld;
      if (job) {
        ring.style.setProperty("--p", `${Math.round(job.p * 100)}%`);
        ringLabel.textContent = job.label;
        // Q7.4: a fish is on.
        const bite = !!l.gather?.bite;
        if (bite && !biting) sound.play("arrow_hit", { priority: true, cooldownMs: 0 });
        biting = bite;
        ring.classList.toggle("bite", bite);
        ringLabel.classList.toggle("bite", bite);
      }
      const fk = JSON.stringify([l.family ?? null, l.court ?? null]);
      if (fk !== lastFamily) {
        lastFamily = fk;
        renderFamily();
      }
      const key = JSON.stringify([l.pack, l.skills, l.builds, l.resting, l.weight, l.canFound, l.kitchen ?? null]);
      if (key !== lastPanel) {
        lastPanel = key;
        renderPanel();
      }
    },
  };
}
