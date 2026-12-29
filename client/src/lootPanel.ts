// Q3b.2 the party pack (server/src/spoils.ts): gear off the field, carried with the army. One row per piece (tier, slot,
// condition, what it came off) with Deposit (next to the Town Center or a storage chest, like any goods) / Equip on (the
// hero or a soldier with you) / Leave, and the prisoners walking with the hero. Built like the store panel (parchment,
// left side); opened from the Hero menu, which shows how much waits.
import { conditionLabel, cultureName, type ClientMessage, type LootAct, type LootPieceView, type LootView } from "@colony/shared/protocol";

const STORE_WHY = "Stand next to your Town Center or a storage chest to deposit";

export interface LootPanelUi {
  onLoot(m: { view?: LootView; count?: number }): void;
  open(): void;
}

export function setupLootPanel(deps: { send: (m: ClientMessage) => void; count: (n: number) => void }): LootPanelUi {
  const panel = document.createElement("div");
  panel.id = "loot-panel";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Party pack");
  panel.hidden = true;
  document.body.append(panel);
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

  function row(p: LootPieceView, v: LootView): HTMLTableRowElement {
    const tr = el("tr");
    const name = el("td");
    // Q3b.5: a rare piece shows its name (hero-only).
    name.append(el("span", p.name ? "loot-rare" : "", `${p.name ? `${p.name}, rare ` : p.culture ? `${cultureName(p.culture)} ` : ""}T${p.tier} ${p.slot === "weapon" ? "weapon" : "armour"}`), el("div", "store-why", p.from));
    // Q3b.4: worn pieces are weaker and worth less until repaired.
    const cond = el("td", p.condition < 40 ? "loot-worn" : "", `${p.condition}% ${conditionLabel(p.condition)}`);
    const cell = el("td", "loot-acts");
    cell.append(
      p.name ? button("To your pack", "Put it in your own pack (a rare piece: no shop sells one and no trader buys it)", () => act("deposit", p.id))
        : button("Deposit", v.atStore ? "Into the town's armoury (its condition stays with it" + (p.culture ? `, but not its ${cultureName(p.culture)} look)` : ")") : STORE_WHY, () => act("deposit", p.id), !!v.atStore),
      button("Equip", "Put it on whoever is chosen above", () => act("equip", p.id, target)),
    );
    cell.append(button("Leave", "Leave it on the field", () => act("leave", p.id)));
    tr.append(name, cond, cell);
    return tr;
  }
  function table(list: LootPieceView[], v: LootView) {
    const t = el("table", "store-goods");
    const hr = el("tr");
    for (const h of ["Piece", "Condition", ""]) hr.append(el("th", "", h));
    const head = el("thead");
    head.append(hr);
    const body = el("tbody");
    body.append(...list.map((p) => row(p, v)));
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
    head.append(el("span", "", "Party pack"), x);
    panel.append(head);
    if (v.result) panel.append(el("div", "bp-row store-result", v.result));
    // Q4.8: beaten enemies the troops took alive walk with the hero, bound.
    const held = v.captives;
    if (held) {
      const s = held.n === 1 ? "" : "s", box = el("div", "bp-row loot-prisoners"), acts = el("div", "loot-acts");
      box.append(el("b", "", `${held.n} prisoner${s} with you, bound`), el("div", "store-why", `${held.who}. Near your town a guard leads them to ${v.freeCells ? "the Prison" : v.cells ? "the Town Hall: every cell is taken" : "the Town Hall: you have no Prison"}.`));
      acts.append(
        button(`Ransom (${held.ransom} gold)`, "Their own people pay for them and they go home", () => act("ransom")),
        button("Let go", "Mercy is talked about: renown for your clan", () => act("free")),
      );
      box.append(acts);
      panel.append(box);
    }
    const who = el("div", "bp-row");
    const sel = el("select");
    sel.id = "loot-target";
    if (!v.targets.some((t) => t.id === target)) target = "hero";
    for (const t of v.targets) sel.append(new Option(t.label, t.id, false, t.id === target));
    sel.addEventListener("change", () => (target = sel.value));
    who.append(el("span", "", "Equip on: "), sel);
    if (v.carried.length) panel.append(who);
    panel.append(el("div", "bp-row", `Carried ${v.carried.length} / ${v.carryCap} (each soldier with you carries more, pack mules and army wagons most)`));
    if (v.carried.length) {
      panel.append(table(v.carried, v));
      const all = el("div", "bp-row");
      all.append(button("Deposit all", v.atStore ? "Everything into the town's armoury; rare pieces into your own pack" : STORE_WHY, () => act("depositAll"), !!v.atStore));
      if (!v.atStore) all.append(el("span", "store-why", ` ${STORE_WHY}`));
      panel.append(all);
    } else panel.append(el("div", "bp-row store-why", "Empty. After a won fight your troops put the gear of the fallen in here; E beside a body strips it yourself."));
    const stock = (s: number[], worn?: number[]) => s.map((n, i) => `T${i + 1} ${n}${worn?.[i] ? ` (${worn[i]} worn)` : ""}`).join(" · ");
    panel.append(el("div", "bp-row store-foot store-why", `Armoury: weapons ${stock(v.stock.weapon, v.stockWorn?.weapon)}; armour ${stock(v.stock.armour, v.stockWorn?.armour)}`));
    // Q3b.4: repair kits the smith made go with the army; one mends what the hero wears.
    const kits = el("div", "bp-row");
    kits.append(
      el("span", "", `Repair kits with the army: ${v.kits ?? 0} `),
      button("Use a kit on yourself", "Mends each worn piece you wear by 30% (a kit in your pack goes first)", () => {
        deps.send({ type: "useRepairKit" });
        window.setTimeout(() => act("open"), 150);
      }, (v.kits ?? 0) > 0),
    );
    panel.append(kits);
  }

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !panel.hidden) close();
  });

  return {
    onLoot(m) {
      if (m.count !== undefined) deps.count(m.count);
      // The answer to something done here: not a window that opens by itself.
      if (m.view) render(m.view);
    },
    open: () => (panel.hidden ? act("open") : close()),
  };
}
