// Q3b.2 the loot screen (server/src/spoils.ts): after a battle the troops gather the bodies' gear here; hand-looted
// pieces are carried with the army. One row per piece (tier, slot, condition, what it came off) with Keep / Equip on
// (the hero or a soldier with you) / Carry / Leave; "Keep all" sends the whole pile to the armoury. Built like the
// store panel (parchment, left side). The "Spoils (N)" button shows while pieces wait and opens it.
import type { ClientMessage, LootAct, LootPieceView, LootView } from "@colony/shared/protocol";

export interface LootPanelUi {
  onLoot(m: { view?: LootView; count?: number }): void;
}

export function setupLootPanel(deps: { send: (m: ClientMessage) => void }): LootPanelUi {
  const panel = document.createElement("div");
  panel.id = "loot-panel";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Spoils");
  panel.hidden = true;
  const badge = document.createElement("button");
  badge.id = "loot-badge";
  badge.className = "econ-btn";
  badge.hidden = true;
  badge.title = "Sort the spoils: keep, equip, carry or leave each piece";
  badge.addEventListener("click", () => {
    badge.blur();
    act("open");
  });
  document.body.append(panel, badge);
  let target = "hero";

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  };
  function act(a: LootAct, id?: string, to?: string) {
    deps.send({ type: "lootAct", act: a, ...(id ? { id } : {}), ...(to ? { to } : {}) });
  }
  const button = (label: string, title: string, on: () => void, enabled = true) => {
    const b = el("button", "econ-btn", label);
    b.title = title;
    b.disabled = !enabled;
    b.addEventListener("click", () => {
      b.blur();
      on();
    });
    return b;
  };
  const close = () => {
    panel.hidden = true;
    act("close");
  };

  function row(p: LootPieceView, carried: boolean, v: LootView): HTMLTableRowElement {
    const tr = el("tr");
    const name = el("td");
    name.append(el("span", "", `T${p.tier} ${p.slot === "weapon" ? "weapon" : "armour"}`), el("div", "store-why", p.from));
    const cond = el("td", p.condition < 40 ? "loot-worn" : "", `${p.condition}%`);
    const cell = el("td", "loot-acts");
    cell.append(
      button("Keep", "Send it to the colony's armoury (its condition stays with it)", () => act("keep", p.id)),
      button("Equip", "Put it on whoever is chosen above", () => act("equip", p.id, target)),
    );
    if (!carried) cell.append(button("Carry", "It goes with the army", () => act("carry", p.id), v.carried.length < v.carryCap));
    cell.append(button("Leave", "Leave it on the field", () => act("leave", p.id)));
    tr.append(name, cond, cell);
    return tr;
  }
  function table(list: LootPieceView[], carried: boolean, v: LootView) {
    const t = el("table", "store-goods");
    const hr = el("tr");
    for (const h of ["Piece", "Condition", ""]) hr.append(el("th", "", h));
    const head = el("thead");
    head.append(hr);
    const body = el("tbody");
    body.append(...list.map((p) => row(p, carried, v)));
    t.append(head, body);
    return t;
  }

  function render(v: LootView) {
    panel.hidden = false;
    panel.replaceChildren();
    const head = el("div", "bp-head");
    const x = el("button", "", "×");
    x.setAttribute("aria-label", "Close");
    x.addEventListener("click", close);
    head.append(el("span", "", "Spoils"), x);
    panel.append(head);
    if (v.result) panel.append(el("div", "bp-row store-result", v.result));
    const who = el("div", "bp-row");
    const sel = el("select");
    sel.id = "loot-target";
    if (!v.targets.some((t) => t.id === target)) target = "hero";
    for (const t of v.targets) sel.append(new Option(t.label, t.id, false, t.id === target));
    sel.addEventListener("change", () => (target = sel.value));
    who.append(el("span", "", "Equip on: "), sel);
    panel.append(who);
    panel.append(el("div", "bp-row", v.pile.length ? `Gathered from the field (${v.pile.length})` : "Nothing gathered from the field"));
    if (v.pile.length) {
      panel.append(table(v.pile, false, v));
      const all = el("div", "bp-row");
      all.append(button("Keep all", "Send every gathered piece to the armoury", () => act("keepAll")));
      panel.append(all);
    }
    panel.append(el("div", "bp-row", `Carried with the army (${v.carried.length} / ${v.carryCap})`));
    if (v.carried.length) panel.append(table(v.carried, true, v));
    const stock = (s: number[]) => s.map((n, i) => `T${i + 1} ${n}`).join(" · ");
    panel.append(el("div", "bp-row store-foot store-why", `Armoury: weapons ${stock(v.stock.weapon)}; armour ${stock(v.stock.armour)}`));
  }

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !panel.hidden) close();
  });

  return {
    onLoot(m) {
      if (m.count !== undefined) {
        badge.hidden = m.count <= 0;
        badge.textContent = `Spoils (${m.count})`;
      }
      if (m.view) {
        const n = m.view.pile.length + m.view.carried.length;
        badge.hidden = n <= 0;
        badge.textContent = `Spoils (${n})`;
        render(m.view);
      }
    },
  };
}
