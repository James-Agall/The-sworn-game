// Q3b.2 the loot screen (server/src/spoils.ts): after a battle the troops gather the bodies' gear here; hand-looted
// pieces are carried with the army. One row per piece (tier, slot, condition, what it came off) with Keep / Equip on
// (the hero or a soldier with you) / Carry / Leave; "Keep all" sends the whole pile to the armoury. Built like the
// store panel (parchment, left side). The "Spoils (N)" button shows while pieces wait and opens it.
import { conditionLabel, cultureName, type ClientMessage, type LootAct, type LootPieceView, type LootView } from "@colony/shared/protocol";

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
    // Q3b.5: a rare piece shows its name (hero-only; Keep puts it in your pack).
    name.append(el("span", p.name ? "loot-rare" : "", `${p.name ? `${p.name}, rare ` : p.culture ? `${cultureName(p.culture)} ` : ""}T${p.tier} ${p.slot === "weapon" ? "weapon" : "armour"}`), el("div", "store-why", p.from));
    // Q3b.4: worn pieces are weaker and worth less until repaired.
    const cond = el("td", p.condition < 40 ? "loot-worn" : "", `${p.condition}% ${conditionLabel(p.condition)}`);
    const cell = el("td", "loot-acts");
    cell.append(
      button("Keep", p.name ? "Put it in your pack (a rare piece: no shop sells one and no trader buys it)" : "Send it to the colony's armoury (its condition stays with it" + (p.culture ? `, but not its ${cultureName(p.culture)} look)` : ")"), () => act("keep", p.id)),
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
    // Q3b.6: freed captives: settle them, recruit them (militia following you) or send them home (renown and standing
    // with their town).
    const freed = v.captives?.filter((g) => !g.enemy) ?? [], held = v.captives?.filter((g) => g.enemy) ?? [];
    // Q4.8: beaten enemies the troops took alive: ransom them, recruit them or let them go.
    if (held.length) {
      panel.append(el("div", "bp-row", `Prisoners${v.renown !== undefined ? ` · clan renown ${v.renown}` : ""}`));
      const t = el("table", "store-goods loot-captives loot-prisoners");
      const body = el("tbody");
      for (const g of held) {
        const tr = el("tr"), name = el("td"), cell = el("td", "loot-acts");
        name.append(el("span", "", `${g.n} prisoner${g.n === 1 ? "" : "s"}`), el("div", "store-why", `${g.enemy!.who}; undecided, they slip away at the second dawn`));
        cell.append(
          button(`Ransom (${g.enemy!.ransom} gold)`, "Their own people pay for them and they go home", () => act("captive", g.id, "ransom")),
          button("Recruit", `They follow you as level-1 soldiers (room for ${v.partyRoom ?? 0} in your party; the rest stay prisoners)`, () => act("captive", g.id, "recruit"), (v.partyRoom ?? 0) > 0),
          button("Let go", "Mercy is talked about: renown for your clan", () => act("captive", g.id, "free")),
        );
        tr.append(name, cell);
        body.append(tr);
      }
      t.append(body);
      panel.append(t);
    }
    if (freed.length) {
      panel.append(el("div", "bp-row", `Freed captives${v.renown !== undefined ? ` · clan renown ${v.renown}` : ""}`));
      const t = el("table", "store-goods loot-captives");
      const body = el("tbody");
      for (const g of freed) {
        const tr = el("tr");
        const name = el("td");
        name.append(el("span", "", `${g.n} captive${g.n === 1 ? "" : "s"}`), el("div", "store-why", `from ${g.from}${g.home ? `; folk of ${g.home}` : ""}`));
        const cell = el("td", "loot-acts");
        if (g.returning !== undefined) cell.append(el("span", "store-why", `On the road to ${g.home} (${g.returning} s)`));
        else
          cell.append(
            button("Settle", "They join your village where there are beds (the rest wait at the camp)", () => act("captive", g.id, "settle")),
            button("Recruit", `They follow you as level-1 militia (room for ${v.partyRoom ?? 0} in your party; the rest settle)`, () => act("captive", g.id, "recruit"), (v.partyRoom ?? 0) > 0),
            button("Return home", g.home ? `Send them home to ${g.home}: renown for your clan and standing with ${g.home}` : "No town stands to take them home", () => act("captive", g.id, "return"), !!g.home),
          );
        tr.append(name, cell);
        body.append(tr);
      }
      t.append(body);
      panel.append(t);
    }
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
      if (m.count !== undefined) {
        badge.hidden = m.count <= 0;
        badge.textContent = `Spoils (${m.count})`;
      }
      if (m.view) {
        const n = m.view.pile.length + m.view.carried.length + (m.view.captives?.filter((g) => g.returning === undefined).length ?? 0);
        badge.hidden = n <= 0;
        badge.textContent = `Spoils (${n})`;
        render(m.view);
      }
    },
  };
}
