// townCard.ts: the town at a glance (strategy mode, under the strip): its rank and mood, four counts, what needs doing
// and the next building worth having. The finer lines (each settlement, arms, food stores) unfold under "More".
import type { ColonistSnapshot, ServerMessage } from "@colony/shared/protocol";
import { FUEL_LOW_DAYS } from "@colony/shared/winter";

const PREF = "sworn.towncard";
type Snapshot = Extract<ServerMessage, { type: "snapshot" }>;
const WORKING = new Set(["building", "carrying", "repairing", "toRepair"]);
const SOLDIERS: Partial<Record<ColonistSnapshot["kind"], string>> = {
  knight: "Knights", cavalry: "Cavalry", archer: "Archers", militia: "Militia", spearman: "Spearmen", pikeman: "Pikemen",
  batteringRam: "Rams", catapult: "Catapults", hero: "Heroes",
};
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = "") => {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = text;
  return e;
};
const icon = (name: string) => {
  const i = document.createElement("img");
  i.src = `/sprites/icons/${name}.png`;
  i.alt = "";
  return i;
};
const set = (e: HTMLElement, text: string) => { if (e.textContent !== text) e.textContent = text; };

const title = el("b", "tc-title", "Hamlet"), mood = el("span", "tc-mood"), moodText = el("span", ""), alerts = el("div", "tc-alerts");
mood.append(icon("need_happy"), moodText);
const tile = (name: string, label: string) => {
  const box = el("div", "tc-tile"), n = el("b", "", "0"), text = el("span", "", label);
  box.append(icon(name), n, text);
  return { box, n };
};
const people = tile("room_bedroom", "People"), soldiers = tile("work_fighting", "Soldiers"), free = tile("work_hauling", "Free hands"), builders = tile("work_building", "Builders");
const bar = el("div", "tc-bar"), fill = el("i", "");
bar.append(fill);

export function setTownRank(name: string) { set(title, name); }

export function setupTownCard(card: HTMLElement, lines: Element[], next: HTMLElement) {
  const head = el("div", "tc-head"), tiles = el("div", "tc-tiles"), more = el("button", "tc-more"), details = el("div", "tc-details");
  head.append(title, mood);
  tiles.append(people.box, soldiers.box, free.box, builders.box);
  const picked = lines.find((l) => l.id === "stat-selected");
  details.append(...lines.filter((l) => l !== picked));
  let open = false;
  try { open = localStorage.getItem(PREF) === "open"; } catch { /* folded */ }
  const draw = () => {
    details.hidden = !open;
    more.textContent = open ? "Less ▴" : "More ▾";
    more.setAttribute("aria-expanded", String(open));
  };
  more.type = "button";
  more.addEventListener("click", () => {
    open = !open;
    try { localStorage.setItem(PREF, open ? "open" : "folded"); } catch { /* until the page closes */ }
    draw();
    more.blur();
  });
  draw();
  card.append(head, tiles, bar, alerts, next, more, details);
  // Who is picked stands at the head of their orders.
  if (picked) document.getElementById("cmd-picked")?.append(picked);
}

// What needs the player, worst first: [icon, text, urgent].
function needs(m: Snapshot): [string, string, boolean][] {
  const out: [string, string, boolean][] = [], w = m.winter, s = (n: number) => (n === 1 ? "" : "s");
  if (m.happiness < 35) out.push(["need_sick", m.happiness < 15 ? "Close to mutiny" : "Unhappy: people may leave", true]);
  if (w?.cold && w.coldHomes > 0) out.push(["cold", `${w.coldHomes} cold home${s(w.coldHomes)}`, true]);
  if (m.agri?.sick) out.push(["sick", `${m.agri.sick} sick`, true]);
  if (w && (w.cold || w.prep || w.warning)) {
    if (w.days !== null && w.days < FUEL_LOW_DAYS) out.push(["stat_warmth", `Fuel for ${w.days} cold day${s(w.days)}`, w.cold]);
    if (w.needClothes > 0) out.push(["cold", `${w.needClothes} need warm clothes`, w.cold]);
  }
  if (m.populationCap > 0 && m.population >= m.populationCap) out.push(["room_bedroom", "No free beds: build homes", false]);
  if (m.people && m.people.vacancies > 0 && m.people.free === 0) out.push(["work_hauling", `${m.people.vacancies} post${s(m.people.vacancies)} without a worker`, false]);
  return out;
}

let shown = "";
export function refreshTownCard(m: Snapshot, clan: number) {
  const kinds = new Map<string, number>();
  let army = 0, built = 0, building = 0;
  for (const c of m.colonists) {
    if ((c.clan ?? 0) !== clan) continue;
    const label = SOLDIERS[c.kind];
    if (label) { army++; kinds.set(label, (kinds.get(label) ?? 0) + 1); }
    if (c.kind === "builder") { built++; if (WORKING.has(c.state)) building++; }
  }
  set(people.n, `${m.population}/${m.populationCap}`);
  set(soldiers.n, String(army));
  soldiers.box.title = [...kinds].map(([k, n]) => `${k} ${n}`).join(", ") || "No soldiers yet";
  set(builders.n, `${building}/${built}`);
  builders.box.title = "Builders at work / all builders";
  free.box.hidden = !m.people;
  if (m.people) { set(free.n, String(m.people.free)); free.box.title = `Villagers without a post; ${m.people.vacancies} posts open, ${m.people.children} children, ${m.people.training} in training`; }
  const full = m.populationCap ? Math.min(1, m.population / m.populationCap) : 0;
  fill.style.width = `${Math.round(full * 100)}%`;
  bar.classList.toggle("full", full >= 1);
  bar.title = `${Math.max(0, m.populationCap - m.population)} free beds`;
  set(moodText, `${m.happiness}%`);
  mood.title = "Happiness";
  mood.dataset.mood = m.happiness < 15 ? "bad" : m.happiness < 35 ? "warn" : "good";
  const list = needs(m).slice(0, 4), sig = JSON.stringify(list);
  if (sig === shown) return;
  shown = sig;
  alerts.replaceChildren(...(list.length ? list : [["need_happy", "Nothing needs you now", false] as [string, string, boolean]]).map(([i, text, urgent]) => {
    const row = el("div", urgent ? "tc-need urgent" : list.length ? "tc-need" : "tc-need calm");
    row.append(icon(i), el("span", "", text));
    return row;
  }));
}
