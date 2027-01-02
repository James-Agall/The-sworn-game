// Q4.1 the party screen: everyone in the army in one place (who follows the hero, who waits at home, in a garrison
// or away, who is laid up), each with tier, wage, food, unpaid days and gear, plus dismiss and promote. The server
// sends it only on request (opening, then once a second while open: townRecruit.ts armyRoster); its totals are the
// Towns window's own (armyUpkeep.ts soldierUpkeep). Opened from the strategy top bar ("Army") or Shift+P.
import { BOATS } from "@colony/shared/boats";
import type { ClientMessage, ServerMessage } from "@colony/shared/protocol";
import { TROOPS, type ArmyMember, type ArmyPlace, type ArmySnapshot } from "@colony/shared/towns";
import "./towns.css";

const PLACES: [ArmyPlace | "all", string][] = [["all", "Everyone"], ["follow", "Following"], ["march", "Marching"], ["indoors", "Indoors"], ["road", "On the road"], ["home", "At home"], ["garrison", "Garrisons"], ["away", "Away"], ["down", "Knocked out"]];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
}
function button(text: string, blocked: string | undefined, onClick: () => void) {
  const b = el("button", "tw-act", text);
  b.type = "button";
  b.disabled = !!blocked;
  if (blocked) b.title = blocked;
  b.addEventListener("click", onClick);
  return b;
}
// Q4.12: a huge figure (a test world showed 21073.6 days) reads "99+".
const days = (n: number | null) => (n === null ? "-" : n > 99 ? "99+ days" : `${n} day${n === 1 ? "" : "s"}`);
const troop = (m: ArmyMember) => (m.kind === "hero" ? (m.role ? `Hero, ${m.role.toLowerCase()}` : "Hero") : m.troop ?? TROOPS[m.kind].label);
// "A2 80%": armour tier 2 at 80%; nothing when the piece is missing.
const gear = (m: ArmyMember) => [m.armour ? `A${m.armour} ${m.armourCond}%` : "", m.weapon ? `W${m.weapon} ${m.weaponCond}%` : ""].filter(Boolean).join(" · ") || "-";

export function setupArmyWindow(send: (m: ClientMessage) => void) {
  const root = el("div", "menu-scroll");
  root.id = "army-window";
  root.hidden = true;
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", "Army");
  const head = el("div", "tw-head");
  const summary = el("span", "tw-sub");
  const close = el("button", "tw-close", "×");
  close.type = "button";
  close.setAttribute("aria-label", "Close");
  head.append(el("h2", "", "Army"), summary, close);
  const tabs = el("div", "tw-tabs");
  const main = el("div", "tw-main");
  root.append(head, tabs, main);
  root.addEventListener("pointerdown", (e) => e.stopPropagation());
  root.addEventListener("wheel", (e) => e.stopPropagation());
  document.body.append(root);

  // Q4.13 the army strip: one row under the top bar in the strategy view, from the same `army` message (asked once a
  // second while that view is up and the party screen is shut; the screen asks itself while open).
  const strip = el("div");
  strip.id = "army-strip";
  strip.hidden = true;
  strip.setAttribute("aria-label", "Army");
  strip.addEventListener("pointerdown", (e) => e.stopPropagation());
  strip.addEventListener("click", () => { if (!document.body.classList.contains("campaign-mode")) setOpen(true); });
  const style = document.createElement("style");
  style.textContent = `#army-strip{position:fixed;left:50%;top:var(--manage-top);transform:translateX(-50%);z-index:9;display:none;gap:14px;white-space:nowrap;padding:3px 12px;border-radius:3px;background:#241b10ee;color:#e8d9b8;font:13px var(--font-sans)}
body.strategy-mode #army-strip:not([hidden]),body.campaign-mode #army-strip:not([hidden]){display:flex}
#regiment-cards #army-strip{position:static;transform:none;padding:0;margin-left:auto;background:none;cursor:pointer}#regiment-cards #army-strip>:not(.warn){display:none}
body.campaign-mode #army-strip{z-index:96;top:12px;left:auto;right:64px;transform:none}
body.interior-mode #army-strip{display:none}
#army-strip .warn{color:#ffb4a0}`;
  document.head.append(style);
  document.body.append(strip);
  window.setInterval(() => {
    if ((document.body.classList.contains("strategy-mode") || document.body.classList.contains("campaign-mode")) && root.hidden) send({ type: "army" });
  }, 1000);
  function renderStrip(d: ArmySnapshot) {
    const low = (n: number | null) => n !== null && n < 2;
    const s = d.strip, left = (n: number | null) => (n === null ? "-" : n > 99 ? "99+d" : `${n}d`);
    const item = (label: string, value: string, warn = false, title = "") => {
      const e = el("span", warn ? "warn" : "", `${label} ${value}`);
      if (title) e.title = title;
      return e;
    };
    // In strategy mode only what is wrong is said, in the squads' own bar (all of it: the Army window, one click away).
    const host = document.body.classList.contains("campaign-mode") ? document.body : document.querySelector("#regiment-cards .reg-tabs") ?? document.body;
    if (strip.parentElement !== host) host.append(strip);
    strip.hidden = !s.soldiers;
    strip.replaceChildren(
      // On the world map the host lives from its pack; at home from the stores.
      ...(document.body.classList.contains("campaign-mode")
        ? [item("Pack food", left(d.army.supplies[0].days), low(d.army.supplies[0].days), "Days of food the host carries")]
        : [item("Food", left(s.foodDays), low(s.foodDays), "Days of food left for the army")]),
      item("Wages", left(s.goldDays), s.goldDays !== null && s.goldDays < 2, "Days of gold left for wages"),
      item("Morale", String(s.morale), s.morale < 40, "The army's morale: its soldiers' average (a regiment breaks when its own runs out); the clan's happiness sets where it settles"),
      item("Wounded", `${s.wounded}${s.down ? ` (${s.down} down)` : ""}`, s.wounded > 0, "Under half health or knocked out"),
      item("Ammo", left(s.ammo), low(s.ammo), "Days of ammunition the host carries"),
      item("Medicine", left(s.medicine), low(s.medicine), "Days of medicine the host carries"),
      item("Load", `${s.load}/${s.capacity}${s.pace < 1 ? ` (pace ${Math.round(s.pace * 100)}%)` : ""}`, s.pace < 1, "What the host carries against what it can: over that it is slower on the world map"),
    );
  }

  let data: ArmySnapshot | null = null;
  let shown = "";
  let timer = 0;
  let filter: ArmyPlace | "all" = "all";
  let leaving = "";
  const ask = () => send({ type: "army" });
  const setOpen = (open: boolean) => {
    root.hidden = !open;
    clearInterval(timer);
    leaving = "";
    if (open) {
      shown = "";
      ask();
      timer = window.setInterval(ask, 1000);
    }
  };
  const toggle = () => setOpen(root.hidden);
  close.addEventListener("click", () => setOpen(false));
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !root.hidden) return setOpen(false);
    // Shift+P opens / closes it in either view.
    if (e.code === "KeyP" && e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && !e.repeat) {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      e.preventDefault();
      toggle();
    }
  });

  function render() {
    if (!data || root.hidden) return;
    const d = data, a = d.army;
    summary.textContent = `${a.soldiers} soldier${a.soldiers === 1 ? "" : "s"} · ${d.followers} of ${d.followMax} follow you · ${d.marching} march with the army · food ${a.food} a day · wages ${a.wages} gold a day · ${d.gold} gold`;
    const counts = new Map<string, number>([["all", d.members.length]]);
    for (const m of d.members) counts.set(m.place, (counts.get(m.place) ?? 0) + 1);
    tabs.replaceChildren(...PLACES.filter(([id]) => id === "all" || counts.get(id)).map(([id, label]) => {
      const b = el("button", "", `${label} (${counts.get(id) ?? 0})`);
      b.type = "button";
      b.setAttribute("aria-pressed", String(id === filter));
      b.addEventListener("click", () => {
        filter = id;
        render();
      });
      return b;
    }));
    if (filter !== "all" && !counts.get(filter)) filter = "all";
    const scroll = main.scrollTop;
    main.replaceChildren();
    const low = [a.foodDays, a.packDays, a.goldDays].some((n) => n !== null && n < 2);
    main.append(el("p", low ? "tw-warn" : "tw-note", `Days left: food ${days(a.foodDays)}${a.packDays === null ? "" : ` · pack for soldiers away ${days(a.packDays)}`} · wages ${days(a.goldDays)}.`));
    main.append(el("p", "tw-note", `Carry: load ${a.load} of ${a.capacity} · spoils ${d.spoils.carried} of ${d.spoils.cap} pieces · ${d.spoils.kits} repair kit${d.spoils.kits === 1 ? "" : "s"}.${a.unpaid || a.unfed ? ` ${[a.unpaid ? `${a.unpaid} unpaid` : "", a.unfed ? `${a.unfed} unfed` : ""].filter(Boolean).join(", ")}: soldiers leave after a few dawns without pay or food.` : ""}`));
    // Q4b.5: the full kit: each supply, the days it lasts, its load; how full to pack.
    const kit = el("table", "tw-table army-kit"), kitHead = el("tr");
    for (const h of ["Supply", "Packed", "Used a day", "Days left", "Load"]) kitHead.append(el("th", "", h));
    kit.append(kitHead);
    for (const s of a.supplies) {
      const tr = el("tr", s.days !== null && s.days < 2 ? "tw-warn" : "");
      for (const c of [s.label[0].toUpperCase() + s.label.slice(1), String(Math.floor(s.have * 10) / 10), String(s.use), s.days === null ? "-" : String(s.days), String(s.load)]) tr.append(el("td", "", c));
      kit.append(tr);
    }
    const pack = el("p", a.pace < 1 ? "tw-warn" : "tw-note", `Packed for ${a.host} soldier${a.host === 1 ? "" : "s"}: load ${a.load} of ${a.capacity}${a.pace < 1 ? `, overloaded: ${Math.round(a.pace * 100)}% pace on the world map` : ""}. Pack: `);
    for (const f of a.fills) {
      const b = button(f < 1 ? "Light" : f === 1 ? "Full" : "Heavy", undefined, () => send({ type: "townLogistics", fill: f, army: true }));
      b.title = f < 1 ? "Half of what the army can carry" : f === 1 ? "All the army can carry" : "Half as much again: more days, but slower";
      b.setAttribute("aria-pressed", String(f === a.fill));
      pack.append(b, " ");
    }
    // Q4b.7: supply caravans.
    const carts = el("p", "tw-note", a.caravans.length ? `Supply caravans: ${a.caravans.map((v) => `from ${v.from} with ${v.food} food, ${Math.floor(v.seconds / 60)}:${String(v.seconds % 60).padStart(2, "0")} to go${v.risk >= 10 ? `, ${v.risk}% chance of a raid` : ""}`).join("; ")}. `
      : a.caravansHeld ? "Supply caravans are held back. " : "While the army is away a supply caravan leaves your nearest town each dawn. ");
    carts.append(button(a.caravansHeld ? "Send caravans" : "Hold caravans back", undefined, () => send({ type: "townLogistics", caravans: a.caravansHeld, army: true })));
    // Q4b.11: the season and the weather.
    const r = a.roads, more = (n: number) => `${Math.round((n - 1) * 100)}%`;
    const roads = r.kind === "dry" ? null : el("p", "tw-note", `${{ mud: "Mud on the roads", winter: "Winter", snow: "Snow on the roads" }[r.kind]}: the host's way takes ${more(r.host)} longer and a caravan's ${more(r.caravan)}${r.food > 1 ? `; soldiers away eat ${more(r.food)} more, counted in the days left` : ""}.`);
    main.append(kit, pack, carts, ...(roads ? [roads] : []));
    // Q4.2: one order to the whole army (followers and the regiments marching behind them).
    if (d.followers || d.marching) {
      const orders = el("p", "tw-note", "Whole army: ");
      orders.append(button("Follow", undefined, () => send({ type: "armyOrder", order: "follow" })), " ", button("Hold", undefined, () => send({ type: "armyOrder", order: "hold" })), " ", button("Charge", undefined, () => send({ type: "armyOrder", order: "charge" })));
      main.append(orders);
    }
    // Q4.7: how many soldiers stay in each town of yours.
    if (d.garrisons.length) {
      main.append(el("p", "tw-note", "Garrisons: soldiers who stay in a town, meet raiders there, and eat and draw wages as ever. They come from soldiers idle at the town, then from your army while it is near."));
      for (const g of d.garrisons) {
        const row = el("p", "tw-note army-garrison", `${g.name}: ${g.have} of ${g.want} soldiers${g.have ? ` (${g.food} food, ${g.wage} gold a day)` : ""} `);
        for (const n of [-5, -1, 1, 5]) {
          const b = button(n > 0 ? `+${n}` : `\u2212${-n}`, g.want + n < 0 && g.want === 0 ? "Nobody stays here yet" : undefined, () => send({ type: "armyGarrison", town: g.id, count: Math.max(0, g.want + n) }));
          row.append(b, " ");
        }
        main.append(row);
        if (g.hold) main.append(el("p", g.have < g.hold.need ? "tw-warn" : "tw-note", `${g.name} was taken lately: it needs ${g.hold.need} soldiers for ${g.hold.days} more day${g.hold.days === 1 ? "" : "s"}, or its people leave and then rise.`));
      }
    }
    // Q4c.8: the clan's boats, each with its crew and what the crew costs.
    if (a.fleet.length) {
      const ships = el("table", "tw-table army-ships"), shipHead = el("tr");
      for (const h of ["Boat", "Crew", "Food a day", "Wages a day", "Brings in", ""]) shipHead.append(el("th", "", h));
      ships.append(shipHead);
      for (const b of a.fleet) {
        const tr = el("tr", b.unpaid || b.unfed ? "tw-warn" : ""), late = [b.unpaid ? "unpaid" : "", b.unfed ? "unfed" : ""].filter(Boolean).join(", ");
        for (const c of [BOATS[b.kind].label, b.crew ? `${b.crew}${late ? ` (${late})` : ""}` : "none, laid up", b.hired ? "in its hire" : String(b.food), b.hired ? "in its hire" : `${b.wages} gold`, b.fish ? `${b.fish} fish` : "-"]) tr.append(el("td", "", c));
        const act = el("td");
        if (!b.hired) act.append(button(b.crew ? "Pay off crew" : `Take on ${BOATS[b.kind].crew}`, undefined, () => send({ type: "boatCrew", id: b.id, on: !b.crew, army: true })));
        tr.append(act);
        ships.append(tr);
      }
      main.append(ships);
    }
    const list = d.members.filter((m) => filter === "all" || m.place === filter);
    if (!d.members.length) main.append(el("p", "tw-note", "No soldiers yet. Train them at your camps or recruit them from towns (Towns window)."));
    const table = el("table", "tw-table");
    const headRow = el("tr");
    for (const h of ["Name", "Troop", "Lv", "Where", "HP", "Food", "Wage", "Unpaid", "Gear", ""]) headRow.append(el("th", "", h));
    table.append(headRow);
    for (const m of list) {
      const tr = el("tr");
      tr.dataset.id = m.id;
      const cells = [m.name, `${troop(m)}${m.mercenary ? " (hired)" : ""}`, String(m.level), m.where, `${m.hp}/${m.maxHp}`,
        m.kind === "hero" ? "-" : String(m.food), m.kind === "hero" ? "-" : `${m.wage} gold`, m.unpaid ? `${m.unpaid} day${m.unpaid === 1 ? "" : "s"}` : "-", gear(m)];
      for (const c of cells) tr.append(el("td", "", c));
      if (m.unpaid || m.unfed) tr.className = "tw-warn";
      const acts = el("td");
      // Q4.2: who marches with the army, who stays; a marcher may step up into the party while there is room.
      if (m.place === "follow" || m.place === "march") acts.append(button("Stay here", m.noMarch, () => send({ type: "armyMarch", id: m.id, on: false })));
      else if (m.place !== "down" && m.place !== "indoors" && m.place !== "road") acts.append(button("March with army", m.noMarch, () => send({ type: "armyMarch", id: m.id, on: true })));
      if (m.place === "march") acts.append(button("Follow me", d.followers >= d.followMax ? `The party is full (${d.followMax})` : m.noMarch, () => send({ type: "follow", unitIds: [m.id], on: true })));
      if (m.kind !== "hero") {
        // A second click to confirm: a dismissed soldier is gone from the army.
        acts.append(button(leaving === m.id ? "Really dismiss?" : "Dismiss", m.noDismiss, () => {
          if (leaving === m.id) send({ type: "townDismiss", id: m.id, army: true });
          leaving = leaving === m.id ? "" : m.id;
          render();
        }));
        for (const p of m.promotions) acts.append(button(`Make ${p.name.toLowerCase()} (${p.cost} gold)`, p.blocked, () => send({ type: "townPromote", id: m.id, to: p.to, army: true })));
      }
      tr.append(acts);
      table.append(tr);
    }
    if (list.length) main.append(table);
    main.append(el("p", "tw-note", `Up to ${d.followMax} follow you in person; the rest of the army marches behind them as regiments and takes your army orders. A move order sends a regiment off on its own.`));
    main.append(el("p", "tw-note", "Your own soldiers rise with their camp; hired ones are promoted here. A dismissed mercenary goes home; your own soldier goes back to the village and the gear to the armoury."));
    main.scrollTop = scroll;
  }

  return {
    toggle,
    onMessage(message: Extract<ServerMessage, { type: "army" }>) {
      data = message;
      renderStrip(message);
      const next = JSON.stringify(message);
      if (next !== shown) {
        shown = next;
        render();
      }
    },
  };
}
