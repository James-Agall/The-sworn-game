// tavernPanel.ts: the window of the taverns you run (shared/src/tavern.ts, server/src/taverns.ts): tonight's guests and
// what they bring, prices, menu, staff, the last days' books, a shift in the kitchen; and buying or building another.
import {
  TAVERN_BUILD_COST, TAVERN_FAME_MAX, TAVERN_MENUS, TAVERN_NAME_MAX, TAVERN_PRICES, TAVERN_ROLES, tavernWages,
  type TavernCard, type TavernMenu, type TavernPrice, type TavernRole, type TavernTraffic, type TavernView,
} from "@colony/shared/tavern";
import type { ClientMessage } from "@colony/shared/protocol";
import { openMiniGame } from "./minigames/overlay";

const ASK_MS = 3000;
let instance: ((x?: number, y?: number) => void) | undefined;
export const openTaverns = (x?: number, y?: number) => instance?.(x, y);

type Kid = Node | string | false | undefined;
const el = (tag: string, cls = "", ...kids: Kid[]) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter((k): k is Node | string => !!k)); return e; };
const traffic = (t: TavernTraffic) => `${t.total < 4 ? "Quiet" : t.total < 9 ? "Fair" : t.total < 14 ? "Busy" : "Very busy"}: ${t.people >= 2 ? "people near by" : "few people near"}, ${t.roads >= 4 ? "on a good road" : t.roads > 0 ? "near a road" : "no road"}${t.danger ? ", and an enemy camp scares half away" : ""}${t.shared ? `, shared with ${t.shared > 1 ? `${t.shared} other houses` : "another house"} of yours` : ""}`;
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

export function setupTavernPanel(deps: { send: (m: ClientMessage) => void }) {
  const panel = el("section");
  panel.id = "tavern-panel"; panel.hidden = true;
  panel.setAttribute("role", "dialog"); panel.setAttribute("aria-label", "Your taverns");
  document.body.append(panel);
  let view: TavernView | undefined, pick: string | undefined, timer = 0;
  const close = () => { panel.hidden = true; window.clearInterval(timer); };
  const button = (label: string, title: string, on: () => void, why = "", key = "") => {
    const b = el("button", "econ-btn", label) as HTMLButtonElement;
    b.disabled = !!why; b.title = why || title;
    if (key) b.dataset.tavern = key;
    b.onclick = () => { b.blur(); on(); };
    return b;
  };
  const ask = () => { const [x, y] = (pick ?? "").split(",").map(Number); deps.send(pick ? { type: "tavern", op: "open", x, y } : { type: "tavern", op: "open" }); };
  // One choice out of a few, side by side.
  const choice = <K extends string>(name: string, all: Record<K, { label: string }>, now: K, note: (k: K) => string, set: (k: K) => void) => el("div", "tv-row", el("b", "", name),
    el("div", "tv-choice", ...(Object.keys(all) as K[]).map((k) => { const b = button(all[k].label, note(k), () => set(k), "", `${name.toLowerCase()}:${k}`); b.setAttribute("aria-pressed", String(k === now)); return b; })), el("small", "", note(now)));

  function card(t: TavernCard): HTMLElement {
    const at = { x: t.x, y: t.y }, e = t.tonight, set = (m: { price?: TavernPrice; menu?: TavernMenu; name?: string }) => deps.send({ type: "tavern", op: "set", ...at, ...m });
    const name = el("input", "tv-name") as HTMLInputElement;
    name.value = t.name; name.maxLength = TAVERN_NAME_MAX; name.setAttribute("aria-label", "The tavern's name"); name.title = "Click to rename";
    name.onchange = () => set({ name: name.value });
    name.onkeydown = (k) => { if (k.key === "Enter") name.blur(); };
    const fame = el("span", "tv-fame"); fame.title = `Good name ${t.fame} of ${TAVERN_FAME_MAX}: it brings more guests. Serve everyone, keep a good menu, work good shifts`;
    for (let i = 0; i < TAVERN_FAME_MAX; i++) fame.append(el("i", i < t.fame ? "on" : ""));
    const staff = (Object.keys(TAVERN_ROLES) as TavernRole[]).map((role) => {
      const r = TAVERN_ROLES[role], n = t.staff[role], go = (to: number) => deps.send({ type: "tavern", op: "staff", ...at, role, n: to });
      return el("div", "tv-row", el("b", "", r.label), el("div", "tv-step", button("−", `Let one go`, () => go(n - 1), n ? "" : "None to let go", `less:${role}`), el("span", "", `${n}/${r.max}`), button("+", `Hire one: ${r.wage} gold a day`, () => go(n + 1), n < r.max ? "" : "No room for more", `more:${role}`)), el("small", "", `${r.what}; ${r.wage} gold a day each`));
    });
    const most = Math.max(1, ...t.book.map((b) => Math.abs(b.income - b.costs)));
    const book = t.book.length ? el("div", "tv-book", ...t.book.map((b) => { const net = b.income - b.costs, bar = el("i", net < 0 ? "loss" : ""); bar.style.height = `${Math.round((Math.abs(net) / most) * 34) + 2}px`; const d = el("div", "", el("span", "", signed(net)), bar, el("small", "", `${b.guests} in`)); d.title = `Day ${b.day + 1}: ${b.guests} guests, ${b.away} turned away; took ${b.income}, paid ${b.costs}${b.shift !== undefined ? `; your shift scored ${b.shift}` : ""}`; return d; })) : el("p", "tv-dim", "The first evening is settled at dawn.");
    return el("div", "tv-card",
      el("div", "tv-top", name, fame), el("p", "tv-dim", `Level ${t.level}, ${t.where}. ${traffic(t.traffic)}.`),
      t.shut ? el("p", "tv-warn", `${t.shut}.`) : el("div", "tv-tonight", el("span", "", el("b", "", String(e.guests)), ` of ${e.want} guests`), el("span", "", el("b", "", String(e.seats)), " seats"), el("span", "", el("b", "", String(e.serve)), " can be served"), el("span", e.income - e.costs < 0 ? "loss" : "gain", el("b", "", signed(e.income - e.costs)), " gold tonight")),
      !t.shut && e.tip ? el("p", "tv-warn", `${e.tip}.`) : undefined,
      choice("Prices", TAVERN_PRICES, t.price, (k) => `${TAVERN_PRICES[k].gold} gold a guest${k === "cheap" ? ", draws a crowd" : k === "dear" ? ", fewer come" : ""}`, (price) => set({ price })),
      choice("Menu", TAVERN_MENUS, t.menu, (k) => `${TAVERN_MENUS[k].what}${TAVERN_MENUS[k].spend ? `: ${TAVERN_MENUS[k].spend} gold more a guest, ${TAVERN_MENUS[k].cost} for the food` : ""}`, (menu) => set({ menu })),
      ...staff,
      el("div", "tv-acts",
        button(t.shift === undefined ? "Work a shift" : `Work a shift (today's best ${t.shift})`, "Cook for an evening: tips now, more takings at dawn, and a better name", () => { close(); openMiniGame(t.x, t.y); }, t.kitchen, "shift"),
        t.enlarge && button(`Enlarge (${t.enlarge.gold} gold)`, "More seats", () => deps.send({ type: "tavern", op: "enlarge", ...at }), t.enlarge.why, "enlarge")),
      el("h4", "", `The books${tavernWages(t) ? ` · wages ${tavernWages(t)} a day` : ""}`), book, el("p", "tv-dim", `Earned so far: ${t.earned} gold`));
  }
  function render() {
    if (!view || panel.hidden || (panel.contains(document.activeElement) && document.activeElement instanceof HTMLInputElement)) return;
    const v = view, focused = v.taverns.find((t) => `${t.x},${t.y}` === pick) ?? v.taverns[0], top = panel.scrollTop;
    const shut = button("✕", "Close", close); shut.setAttribute("aria-label", "Close");
    const more: HTMLElement[] = [], s = v.sale, cost = Object.entries(TAVERN_BUILD_COST).map(([k, n]) => `${n} ${k}`).join(", ");
    if (s) more.push(el("div", "tv-offer", el("div", "", el("b", "", `The tavern of ${s.town}`), el("small", "", `Level ${s.level}, ${s.tiles} paces away. ${traffic(s.traffic)}.`), s.why ? el("small", "tv-warn", `${s.why}.`) : undefined), button(`Buy (${s.gold} gold)`, "It stays in the town, and pays you every dawn", () => { pick = `${s.x},${s.y}`; deps.send({ type: "tavern", op: "buy", x: s.x, y: s.y }); }, s.why, "buy")));
    more.push(el("div", "tv-offer", el("div", "", el("b", "", "Build one where you stand"), el("small", "", `${traffic(v.here.traffic)}. Costs ${cost}.`), v.here.why ? el("small", "tv-warn", `${v.here.why}.`) : undefined), button("Build here", "Beside your hero, on free ground no town claims", () => { pick = undefined; deps.send({ type: "tavern", op: "build" }); }, v.here.why, "build")));
    panel.replaceChildren(el("header", "", el("h3", "", "Your taverns"), el("span", "tv-gold", `${v.gold} gold`), shut),
      ...(v.taverns.length > 1 ? [el("div", "tv-tabs", ...v.taverns.map((t) => { const b = button(t.name, t.where, () => { pick = `${t.x},${t.y}`; render(); }); b.setAttribute("aria-pressed", String(t === focused)); return b; }))] : []),
      focused ? card(focused) : el("p", "", "You have no tavern yet. Towns and roads bring the guests: buy a town's house from its keeper, or build your own by a busy road."),
      el("h4", "", focused ? "Another house" : "A house of your own"), ...more);
    panel.scrollTop = top;
  }
  instance = (x, y) => {
    pick = x === undefined ? pick : `${x},${y}`;
    panel.hidden = false; render(); ask();
    deps.send({ type: "coach", what: "books" });
    window.clearInterval(timer); timer = window.setInterval(() => { if (!document.hidden) ask(); }, ASK_MS);
  };
  return { onView(v: TavernView) {
    // From the keeper's own words: the window opens by itself.
    if (panel.hidden && v.focus) { view = v; return instance!(...(v.focus.split(",").map(Number) as [number, number])); }
    view = v; if (v.focus) pick = v.taverns.some((t) => `${t.x},${t.y}` === v.focus) ? v.focus : pick;
    render();
  } };
}
