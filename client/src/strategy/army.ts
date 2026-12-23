// Q4.1 the party screen: everyone in the army in one place (who follows the hero, who waits at home, in a garrison
// or away, who is laid up), each with tier, wage, food, unpaid days and gear, plus dismiss and promote. The server
// sends it only on request (opening, then once a second while open: townRecruit.ts armyRoster); its totals are the
// Towns window's own (armyUpkeep.ts soldierUpkeep). Opened from the strategy top bar ("Army") or Shift+P.
import type { ClientMessage, ServerMessage } from "@colony/shared/protocol";
import { TROOPS, type ArmyMember, type ArmyPlace, type ArmySnapshot } from "@colony/shared/towns";
import "./towns.css";

const PLACES: [ArmyPlace | "all", string][] = [["all", "Everyone"], ["follow", "Following"], ["indoors", "Indoors"], ["home", "At home"], ["garrison", "Garrisons"], ["away", "Away"], ["down", "Knocked out"]];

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
const days = (n: number | null) => (n === null ? "-" : `${n} day${n === 1 ? "" : "s"}`);
const troop = (m: ArmyMember) => (m.kind === "hero" ? (m.role ? `Hero, ${m.role.toLowerCase()}` : "Hero") : TROOPS[m.kind].label);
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
    summary.textContent = `${a.soldiers} soldier${a.soldiers === 1 ? "" : "s"} · ${d.followers} of ${d.followMax} follow you · food ${a.food} a day · wages ${a.wages} gold a day · ${d.gold} gold`;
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
    main.append(el("p", "tw-note", `Carry: ${a.pack} of ${a.capacity} food packed · spoils ${d.spoils.carried} of ${d.spoils.cap} pieces · ${d.spoils.kits} repair kit${d.spoils.kits === 1 ? "" : "s"}.${a.unpaid || a.unfed ? ` ${[a.unpaid ? `${a.unpaid} unpaid` : "", a.unfed ? `${a.unfed} unfed` : ""].filter(Boolean).join(", ")}: soldiers leave after a few dawns without pay or food.` : ""}`));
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
      if (m.kind !== "hero") {
        // A second click to confirm: a dismissed soldier is gone from the army.
        acts.append(button(leaving === m.id ? "Really dismiss?" : "Dismiss", m.noDismiss, () => {
          if (leaving === m.id) send({ type: "townDismiss", id: m.id, army: true });
          leaving = leaving === m.id ? "" : m.id;
          render();
        }));
        for (const p of m.promotions) acts.append(button(`Make ${TROOPS[p.to].label.toLowerCase()} (${p.cost} gold)`, p.blocked, () => send({ type: "townPromote", id: m.id, to: p.to, army: true })));
      }
      tr.append(acts);
      table.append(tr);
    }
    if (list.length) main.append(table);
    main.append(el("p", "tw-note", "Your own soldiers rise with their camp; hired ones are promoted here. A dismissed mercenary goes home; your own soldier goes back to the village and the gear to the armoury."));
    main.scrollTop = scroll;
  }

  return {
    toggle,
    onMessage(message: Extract<ServerMessage, { type: "army" }>) {
      data = message;
      const next = JSON.stringify(message);
      if (next !== shown) {
        shown = next;
        render();
      }
    },
  };
}
