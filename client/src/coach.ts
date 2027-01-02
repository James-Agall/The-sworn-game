// coach.ts (client): the coach of a player's first day. The server says which step is on (server/src/coach.ts); this is its
// card, the glow on the part of the screen it speaks of, the arrow to the place, and the straw target by the Town Center.
import { Container, Sprite } from "pixi.js";
import { COACH_READ, COACH_HITS, type CoachStep, type CoachView } from "@colony/shared/coach";
import { FOUND_CAMP_COST, type HeroLifeSnapshot } from "@colony/shared/herolife";
import { TileType } from "@colony/shared/protocol";
import { loadTexture } from "./atlas";
import { keyName } from "./keymap";
import { ZONE_TOOL_WHEAT } from "@colony/shared/zones";

export type CoachMessage = { type: "coach"; what: CoachStep | "skip" | "off" | "restart" };

// up: in strategy mode. Build tools exist only up there, so a building step first says how to get there.
interface Words { title: string; text: (v: CoachView, up: boolean) => string; glow?: (up: boolean) => string | TileType[]; arrow?: string }
const k = keyName;
const upFirst = (up: boolean, text: string) => (up ? text : `Press ${k("Tab")} to go up to strategy mode. ${text}`);
const WORDS: Record<CoachStep, Words> = {
  walk: { title: "Walk", text: () => `${k("W")} ${k("A")} ${k("S")} ${k("D")} walk your hero. The mouse wheel zooms.` },
  gather: { title: "Gather by hand", text: () => `Stand beside a tree or a rock and hold ${k("E")}. What you gather goes into your pack.`, arrow: "Tree" },
  books: { title: "Your tavern", text: () => "Press F8, then Hero, then Your taverns. Set your prices and menu there, and hire hands when guests go unserved.", arrow: "Your tavern" },
  shift: { title: "Work an evening", text: () => "Go to your tavern, open Your taverns again and choose Work a shift. A good evening in the kitchen brings more gold and a better name.", arrow: "Your tavern" },
  shelter: { title: "Make a shelter", text: () => `Press ${k("`")} for your pack and build a Lean-to. You rest faster beside it.`, glow: () => "#hero-btn" },
  hunt: { title: "Hunt", text: () => "Find a deer, boar or hare and strike it: left click. It gives meat and hide." },
  camp: { title: "Found your town", text: () => `With ${FOUND_CAMP_COST.wood} wood and ${FOUND_CAMP_COST.rock} rock in your pack, press ${k("`")} and choose Found a camp. Two settlers join you.` },
  ride: { title: "Ride", text: () => `Your horse waits beside you. Press ${k("E")} next to it to mount, and ${k("E")} again to get off.` },
  troops: { title: "Lead your soldiers", text: () => `${k("F")}: follow me. ${k("H")}: hold here. ${k("C")}: charge. Try one.` },
  repair: { title: "Mend what burned", text: (_v, up) => upFirst(up, "Click a burned building, then Repair. Your builder does the work."), arrow: "Burned building" },
  bar: { title: "Your town at a glance", text: () => "The bar along the top shows your stores, how many days of food are left, and how bold your enemies are.", glow: () => "#colony-header" },
  view: { title: "See it from above", text: () => `Press ${k("Tab")}. From up there you build, give out work and command soldiers.`, glow: () => "#strategy-btn" },
  home: { title: "Build a home", text: (_v, up) => upFirst(up, "Open Build on the right, pick Cottage and click the ground. Your builder raises it, and more people can move in."), glow: () => [TileType.House] },
  job: { title: "Give someone a job", text: (_v, up) => upFirst(up, "Build a Lumberjack: it is free, and the nearest villager with nothing to do takes the work."), glow: () => [TileType.LumberjackPost] },
  food: { title: "Feed your people", text: (_v, up) => upFirst(up, "Everyone eats at dawn. Paint a Wheat field, or build a Hunter's Hut."), glow: () => [ZONE_TOOL_WHEAT as TileType, TileType.HunterHut] },
  ground: { title: "Back to your hero", text: () => `Press ${k("Tab")} again to come back down.`, glow: () => "#strategy-btn" },
  goals: { title: "What to aim for", text: () => `The card at the top right lists what your town needs to grow. ${k(".")} hides or shows it.`, glow: () => "#goal-tracker" },
  tavern: { title: "Hire at the tavern", text: (v) => `Fighters for hire wait in ${v.place ? `the tavern of ${v.place}` : "town taverns"}. Follow the arrow and talk to the keeper with ${k("E")}. They bring their own weapons.`, arrow: "Tavern" },
  arm: { title: "Train a soldier", text: (_v, up) => upFirst(up, "Build a Militia Camp, click it and choose Train unit. Militia can start with no gear."), glow: () => [TileType.MilitiaPost] },
  fight: { title: "Learn to fight", text: (v) => `Left click strikes: hit the straw man ${COACH_HITS} times (${v.count?.[0] ?? 0} of ${COACH_HITS}). Then dodge: tap Shift. In a real fight, hold the right mouse button to raise a shield.`, arrow: "Straw man" },
  night: { title: "Raiders tonight", text: () => "They come around nightfall and go home at dawn. Stand by your Town Center with your soldiers.", arrow: "Town Center" },
  dawn: { title: "Hold until dawn", text: () => "Live through a raid on your feet and your town has found its own. If you are beaten, the next raid is another chance.", arrow: "Town Center" },
};

export function setupCoach(deps: {
  send: (m: CoachMessage | { type: "modeTipSeen"; tip: "strategy" }) => void;
  toScreen: (tx: number, ty: number) => { x: number; y: number }; // the middle of a tile, page px
  me: () => { x: number; y: number } | undefined; // tiles
  toolButton: (t: TileType) => HTMLElement | undefined;
  up: () => boolean;
  away: () => boolean; // indoors, on the world map or in the menu: the card waits
  layer: Container; tile: () => number; zOf: (x: number, y: number) => number;
}) {
  const style = document.createElement("style");
  style.textContent = `#coach-card{position:fixed;left:16px;top:60px;z-index:12;width:286px;box-sizing:border-box;padding:12px 14px;background:var(--panel);color:var(--ink);font:15px/1.4 var(--font-sans)}
#coach-card[hidden],#coach-arrow[hidden]{display:none}#coach-card h3{margin:0 0 4px;font:500 20px var(--font-title);color:var(--gold,#f0c070)}
#coach-card p{margin:0 0 8px}#coach-card .coach-row{display:flex;align-items:center;gap:6px}#coach-card .coach-n{margin-right:auto;font-size:13px;color:var(--ink-faint)}
#coach-card.coach-done h3::after{content:" \\2713";color:#8fd16a}
.coach-glow{animation:coach-glow 1.5s ease-in-out infinite!important;outline:3px solid #f6cf6b!important;outline-offset:-3px}
@keyframes coach-glow{50%{outline-color:#f6cf6b55;box-shadow:0 0 18px #f6cf6baa}}
#coach-arrow{position:fixed;left:0;top:0;z-index:7;pointer-events:none;display:flex;flex-direction:column;align-items:center;font:600 14px var(--font-sans);color:#fff3d0;text-shadow:0 1px 3px #000,0 0 2px #000}
#coach-arrow i{display:block;width:0;height:0;border:13px solid transparent;border-top:20px solid #f6cf6b;border-bottom:0;filter:drop-shadow(0 2px 2px #000a)}
@media(prefers-reduced-motion:reduce){.coach-glow{animation:none!important}}`;
  document.head.append(style);
  const card = document.createElement("section"), head = document.createElement("h3"), text = document.createElement("p"), row = document.createElement("div"), n = document.createElement("span");
  card.id = "coach-card"; card.hidden = true; card.setAttribute("role", "status"); card.setAttribute("aria-live", "polite");
  card.addEventListener("pointerdown", (e) => e.stopPropagation());
  row.className = "coach-row"; n.className = "coach-n";
  const button = (label: string, title: string, on: () => void) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "cmd-btn"; b.textContent = label; b.title = title;
    b.addEventListener("click", () => { b.blur(); on(); });
    return b;
  };
  const read = button("Got it", "On to the next step", () => step && deps.send({ type: "coach", what: step.id }));
  const skip = button("Skip", "Leave this step out", () => deps.send({ type: "coach", what: "skip" }));
  const off = button("Turn off", "Put the coach away. The Guide's first page brings it back", () => deps.send({ type: "coach", what: "off" }));
  row.append(n, read, skip, off);
  card.append(head, text, row);
  const arrow = document.createElement("div"), tip = document.createElement("i"), label = document.createElement("span");
  arrow.id = "coach-arrow"; arrow.hidden = true; arrow.append(label, tip);
  document.body.append(card, arrow);

  let step: CoachView | undefined, next: CoachView | undefined, until = 0, lit: Element[] = [], sig = "";
  let straw: Sprite | undefined, strawAt = "", shake = 0, hits = 0;
  const light = (els: (Element | null | undefined)[]) => {
    const now = els.filter((e): e is Element => !!e);
    if (now.length === lit.length && now.every((e, i) => e === lit[i])) return;
    for (const e of lit) e.classList.remove("coach-glow");
    for (const e of now) e.classList.add("coach-glow");
    lit = now;
  };
  // Under the list of keys, or in its place when that is put away.
  let placed = -Infinity;
  const place = (now: number) => {
    if (now - placed < 250) return;
    placed = now;
    const keys = document.getElementById("key-strip"), r = keys && !keys.hidden && keys.getClientRects().length ? keys.getBoundingClientRect() : null;
    const has = (c: string) => document.body.classList.contains(c);
    card.style.left = `${r ? r.left : has("strategy-mode") ? (has("stockpile-open") ? 566 : 282) : has("stockpile-open") ? 300 : 16}px`;
    card.style.top = `${r ? r.bottom + 10 : 60}px`;
  };
  const show = (v: CoachView | undefined) => {
    if (step?.id === "view" && v && v.id !== "view") deps.send({ type: "modeTipSeen", tip: "strategy" }); // that tip says the same
    step = v;
    sig = "";
    card.classList.remove("coach-done");
  };
  const dummy = (at: [number, number] | undefined) => {
    const key = at ? at.join() : "";
    if (key === strawAt) return;
    strawAt = key;
    straw?.destroy();
    straw = undefined;
    if (!at) return;
    const T = deps.tile(), s = (straw = new Sprite()), x = (at[0] + 0.5) * T, y = (at[1] + 1) * T - 2;
    s.anchor.set(0.5, 1);
    s.position.set(x, y);
    s.zIndex = deps.zOf(x, y);
    deps.layer.addChild(s);
    void loadTexture("/sprites/straw-man.png").then((t) => { if (s.destroyed) return; s.texture = t; s.scale.set((T * 1.25) / t.height); }).catch(() => {});
  };

  return {
    on: () => !card.hidden,
    // Every hero snapshot.
    onLife(life: HeroLifeSnapshot) {
      dummy(life.coachDummy);
      const v = life.coach;
      if ((v?.count?.[0] ?? 0) > hits) shake = performance.now();
      hits = v?.count?.[0] ?? 0;
      if (step && v?.id !== step.id && !until) {
        // A step just done keeps its card for a moment, ticked.
        next = v;
        until = performance.now() + 1100;
        card.classList.add("coach-done");
      } else if (until) next = v;
      else if (!step) show(v);
      else step = v;
    },
    tick(now: number) {
      if (until && now > until) { until = 0; show(next); }
      if (straw) straw.rotation = now - shake < 450 ? Math.sin((now - shake) / 35) * 0.16 * (1 - (now - shake) / 450) : 0;
      const v = step, away = deps.away();
      card.hidden = !v || away;
      if (!v || away) { light([]); arrow.hidden = true; return; }
      place(now);
      const w = WORDS[v.id], up = deps.up(), s = `${v.id}|${v.n}|${up}|${v.count ?? ""}|${v.place ?? ""}|${k("Tab")}${k("E")}${k("W")}`;
      if (s !== sig) {
        sig = s;
        head.textContent = w.title;
        text.textContent = w.text(v, up);
        n.textContent = `${v.n} of ${v.of}`;
        read.hidden = !COACH_READ.includes(v.id);
        skip.hidden = !read.hidden;
      }
      const g = w.glow?.(up);
      if (until || !g) light([]);
      else if (typeof g === "string") light([document.querySelector(g)]);
      else if (!up) light([document.getElementById("strategy-btn")]);
      else if (document.getElementById("build-panel")!.classList.contains("collapsed")) light([document.getElementById("build-panel-toggle")]);
      else light(g.map(deps.toolButton));
      // The arrow: over the place while it is on the screen, else at the edge towards it, with the distance.
      const me = deps.me();
      arrow.hidden = !v.at || !w.arrow || !!until;
      if (!v.at || arrow.hidden) return;
      const p = deps.toScreen(v.at.x, v.at.y), W = innerWidth, H = innerHeight, m = 90, low = up ? 120 : 260, on = p.x > m && p.x < W - m && p.y > m && p.y < H - low;
      // (The bottom of the screen belongs to the hotbar.)
      const cx = W / 2, cy = H / 2, dx = p.x - cx, dy = p.y - cy, f = on ? 1 : Math.min((cx - m) / Math.max(1, Math.abs(dx)), (dy > 0 ? H - low - cy : cy - m) / Math.max(1, Math.abs(dy)));
      const lift = on ? Math.abs(deps.toScreen(v.at.x + 1, v.at.y).x - p.x) * 0.95 : 0;
      const far = me ? Math.round(Math.hypot(v.at.x - me.x, v.at.y - me.y)) : 0, bob = Math.sin(now / 260) * 4;
      label.textContent = far > 8 ? `${w.arrow}, ${far} tiles` : w.arrow!;
      tip.style.transform = on ? "" : `rotate(${Math.atan2(dy, dx) - Math.PI / 2}rad)`;
      arrow.style.transform = `translate(${Math.round(cx + dx * f)}px,${Math.round(cy + dy * f - lift + bob)}px) translate(-50%,-100%)`;
    },
    // Another world.
    reset() { until = 0; next = undefined; show(undefined); dummy(undefined); light([]); card.hidden = arrow.hidden = true; },
  };
}
