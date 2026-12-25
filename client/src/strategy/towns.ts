// Strategy view's Towns window: recruit volunteers, trade, send caravans and look after hired soldiers.
import { BOATS, FAR_BANK } from "@colony/shared/boats";
import { TRADE_GOODS, type ClientMessage, type ServerMessage, type TradeGood } from "@colony/shared/protocol";
import { TROOP_LINES } from "@colony/shared/troopLines";
import { TROOPS, loadGold, type TownSnapshot, type TownsSnapshot } from "@colony/shared/towns";
import { tripText } from "./caravans";
import "./towns.css";

type Tab = "recruit" | "trade" | "talks" | "boats" | "caravans" | "party" | "jobs";
const TABS: [Tab, string][] = [["recruit", "Recruit"], ["trade", "Trade"], ["talks", "Diplomacy"], ["boats", "Boats"], ["caravans", "Caravans"], ["party", "Soldiers"], ["jobs", "Jobs"]];

export interface TownsWindowHooks {
  send: (m: ClientMessage) => void;
  // Move the strategy camera to a tile.
  show: (tx: number, ty: number) => void;
}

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
const good = (g: TradeGood) => g[0].toUpperCase() + g.slice(1);

export function setupTownsWindow(hooks: TownsWindowHooks) {
  const root = el("div", "menu-scroll");
  root.id = "towns-window";
  root.hidden = true;
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", "Towns");
  const head = el("div", "tw-head");
  const summary = el("span", "tw-sub");
  const close = el("button", "tw-close", "×");
  close.type = "button";
  close.setAttribute("aria-label", "Close");
  head.append(el("h2", "", "Towns"), summary, close);
  const tabs = el("div", "tw-tabs");
  const body = el("div", "tw-body");
  root.append(head, tabs, body);
  root.addEventListener("pointerdown", (e) => e.stopPropagation());
  root.addEventListener("wheel", (e) => e.stopPropagation());
  document.body.append(root);

  let tab: Tab = "recruit";
  let town = 0;
  let data: TownsSnapshot | null = null;
  let shown = "";
  let timer = 0;
  let qty = 5;
  let leaving = "";
  const ask = () => hooks.send({ type: "towns" });
  const setOpen = (open: boolean) => {
    root.hidden = !open;
    clearInterval(timer);
    if (open) {
      shown = "";
      ask();
      timer = window.setInterval(ask, 1000);
    }
  };
  close.addEventListener("click", () => setOpen(false));
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !root.hidden) setOpen(false);
  });
  const tabButtons = TABS.map(([id, label]) => {
    const b = el("button", "", label);
    b.type = "button";
    b.addEventListener("click", () => {
      tab = id;
      render();
    });
    tabs.append(b);
    return b;
  });

  // Q4c.3: the harbour chosen for each boat (the list is drawn again every second).
  const bound = new Map<string, string>();
  function townList(d: TownsSnapshot) {
    const list = el("div", "tw-list");
    for (const t of d.towns) {
      const b = el("button", "tw-town");
      b.type = "button";
      b.setAttribute("aria-pressed", String(t.num === town));
      b.append(el("strong", "", t.name), el("span", "", `${t.tier}${t.reason ? "" : " · you are there"}`));
      b.addEventListener("click", () => {
        town = t.num;
        render();
      });
      list.append(b);
    }
    return list;
  }

  function recruit(t: TownSnapshot, into: HTMLElement) {
    if (t.reason) into.append(el("p", "tw-note", t.reason));
    into.append(el("p", "tw-note", `New volunteers in ${t.daysToRefresh} day${t.daysToRefresh === 1 ? "" : "s"}. Better standing brings better troops.`));
    const line = TROOP_LINES[t.line];
    into.append(el("p", "tw-note", `${line.label}: ${line.about}`));
    for (const o of t.offers) {
      const row = el("div", "tw-row");
      row.append(el("span", "tw-name", `${o.name}${o.level > 1 ? ` (level ${o.level})` : ""}`),
        el("span", "tw-meta", `${o.cost} gold${o.wage ? ` · ${o.wage} a day` : " · settles in a free bed"}`),
        button("Hire", o.blocked, () => hooks.send({ type: "townHire", num: t.num, slot: o.slot })));
      into.append(row);
    }
    if (!t.offers.length) into.append(el("p", "tw-note", "Nobody is offering to join just now."));
  }

  // Q4c.3: where to send a boat; one under way can be stopped.
  function sail(d: TownsSnapshot, b: TownsSnapshot["boats"][number]): HTMLElement[] {
    if (b.state.startsWith("Bound")) return [button("Stop", undefined, () => hooks.send({ type: "boatOrder", id: b.id, to: null }))];
    if (b.trade) return b.trade === "back" ? [] : [button("Call it home", undefined, () => hooks.send({ type: "boatOrder", id: b.id, to: null, trade: true }))];
    if (b.ferry) return [button("Stop the ferry", undefined, () => hooks.send({ type: "boatOrder", id: b.id, to: null, ferry: true }))];
    if (b.laidUp) return [button(`Take on a crew of ${BOATS[b.kind].crew}`, undefined, () => hooks.send({ type: "boatCrew", id: b.id, on: true }))];
    const places = [...d.havens, FAR_BANK];
    const to = el("select");
    to.setAttribute("aria-label", "Harbour");
    for (const h of places) to.append(new Option(h === FAR_BANK ? "The far bank" : h, h));
    to.value = bound.get(b.id) ?? places[0];
    to.addEventListener("change", () => bound.set(b.id, to.value));
    return [to, button("Send", b.blocked, () => hooks.send({ type: "boatOrder", id: b.id, to: to.value })),
      button("Trade", b.blocked, () => hooks.send({ type: "boatOrder", id: b.id, to: to.value, trade: true })),
      button("Ferry", b.blocked, () => hooks.send({ type: "boatOrder", id: b.id, to: to.value, ferry: true }))];
  }

  // Q4c.2: a port's boats to buy or hire, then the clan's own.
  function boats(d: TownsSnapshot, t: TownSnapshot, into: HTMLElement) {
    if (!t.boats) into.append(el("p", "tw-note", `${t.name} is no port: only towns by a big river, a lake or the sea sell boats.`));
    for (const o of t.boats ?? []) {
      const row = el("div", "tw-row"), send = (hire: boolean) => hooks.send({ type: "townBoat", num: t.num, kind: o.kind, ...(hire ? { hire } : {}) });
      row.append(el("span", "tw-name", BOATS[o.kind].label), button(`Buy (${o.price} gold)`, o.noBuy, () => send(false)),
        button(`Hire with crew, ${o.days} days (${o.hire} gold)`, o.noHire, () => send(true)));
      into.append(row);
    }
    into.append(el("h3", "", "Your boats"));
    if (!d.boats.length) into.append(el("p", "tw-note", "None yet. Build a Dock or a Shipyard on a shore, or buy one in a port."));
    for (const b of d.boats) {
      const row = el("div", "tw-row");
      row.append(el("span", "tw-name", BOATS[b.kind].label), el("span", "tw-meta", `${b.near} · hull ${b.hp}/${b.maxHp}${b.cargo ? ` · carries ${b.cargo}` : ""}${b.hired ? ` · hired from ${b.hired.from}, ${b.hired.days} days left` : ""} · ${b.state}`),
        ...sail(d, b),
        button("Show", undefined, () => hooks.show(b.x, b.y)));
      into.append(row);
    }
  }

  // Q4.10: war, peace, gifts, tribute and work. War asks twice.
  function talks(t: TownSnapshot, into: HTMLElement) {
    into.append(el("p", t.talks.war ? "tw-warn" : "tw-note", t.talks.state));
    for (const o of t.talks.options) {
      const row = el("div", "tw-row"), key = `${t.num}:${o.act}`, sure = o.act === "war" && leaving !== key;
      row.append(button(o.act === "war" && !sure ? "Really go to war?" : o.label, o.blocked, () => {
        leaving = sure ? key : "";
        if (!sure) hooks.send({ type: "townTalk", num: t.num, act: o.act });
        render();
      }), el("span", "tw-meta", o.blocked ? `${o.note}. ${o.blocked}` : o.note));
      into.append(row);
    }
  }

  function trade(d: TownsSnapshot, t: TownSnapshot, into: HTMLElement) {
    const m = t.market;
    if (!m) {
      into.append(el("p", "tw-note", "No prices yet: send your hero or a soldier there once to see them."));
      return;
    }
    into.append(el("p", "tw-note", m.live ? "Live prices: you have someone there." : `Prices as you last saw them ${m.age === 0 ? "today" : `${m.age} day${m.age === 1 ? "" : "s"} ago`}. ${t.reason}`));
    const amount = el("div", "tw-amount", "Amount:");
    for (const n of [1, 5, 10, 25]) {
      const b = el("button", "", String(n));
      b.type = "button";
      b.setAttribute("aria-pressed", String(n === qty));
      b.addEventListener("click", () => {
        qty = n;
        render();
      });
      amount.append(b);
    }
    const table = el("table", "tw-table");
    const tr = (cells: (string | Node)[], tag: "td" | "th" = "td") => {
      const row = el("tr");
      for (const c of cells) {
        const cell = el(tag);
        cell.append(c);
        row.append(cell);
      }
      table.append(row);
      return row;
    };
    tr(["Good", "They hold", "Buy at", "Sell at", "You hold", "You paid", "They pay elsewhere", "", ""], "th");
    for (const p of m.prices) {
      const mine = d.holdings.find((h) => h.good === p.good)!;
      // The other town that would pay most for this whole amount, as last seen.
      let best: { name: string; gold: number } | null = null;
      for (const other of d.towns) {
        const there = other.num === t.num ? undefined : other.market?.prices.find((x) => x.good === p.good);
        if (!there) continue;
        const gold = loadGold(there.base, "sell", other.market!.discount, there.held, qty, there.ceiling);
        if (!best || gold > best.gold) best = { name: other.name, gold };
      }
      const costHere = loadGold(p.base, "buy", m.discount, p.held, qty);
      const trading = (side: "buy" | "sell") => button(side === "buy" ? "Buy" : "Sell", m.live ? undefined : t.reason,
        () => {
          hooks.send({ type: "tradeWithSite", tileX: t.x, tileY: t.y, good: p.good, qty, side });
          ask();
        });
      const row = tr([good(p.good), String(p.stock), p.buy.toFixed(2), p.sell.toFixed(2), String(mine.have),
        mine.paid === undefined ? "-" : mine.paid.toFixed(2), best ? `${best.gold} at ${best.name}` : "-", trading("buy"), trading("sell")]);
      if (best && p.stock >= qty && best.gold > costHere) {
        row.className = "tw-deal";
        row.title = `Buy ${qty} here for ${costHere} gold, sell them at ${best.name} for ${best.gold}`;
      }
    }
    into.append(amount, table, el("p", "tw-note", "A shaded good makes a profit at this amount: buy it here and sell it where shown."));
  }

  function caravans(d: TownsSnapshot, into: HTMLElement) {
    if (!d.caravans.length) {
      into.append(el("p", "tw-note", "Build a Trading Post to run a caravan. It takes your surplus to a Friendly town or another of your settlements, sells it, and brings goods home."));
      return;
    }
    for (const c of d.caravans) {
      const row = el("div", "tw-row");
      const command = (cmd: "route" | "sendNow" | "auto", extra: { dest?: string; value?: boolean | TradeGood | "" } = {}) => {
        hooks.send({ type: "wagonCommand", tileX: c.x, tileY: c.y, cmd, ...extra });
        ask();
      };
      const dest = el("select");
      dest.setAttribute("aria-label", "Destination");
      dest.append(new Option("Wherever pays best", ""));
      for (const o of c.destinations) dest.append(new Option(o.blocked ? `${o.name} (${o.blocked})` : o.name, o.id));
      dest.value = c.dest ?? "";
      const cargo = el("select");
      cargo.setAttribute("aria-label", "Cargo");
      cargo.append(new Option("Best surplus", ""));
      for (const g of TRADE_GOODS) cargo.append(new Option(good(g), g));
      cargo.value = c.good ?? "";
      const choose = () => command("route", { dest: dest.value, value: cargo.value as TradeGood | "" });
      dest.addEventListener("change", choose);
      cargo.addEventListener("change", choose);
      row.append(el("span", "tw-name", c.status), cargo, el("span", "", "to"), dest,
        button("Send now", c.status === "At its post" ? undefined : c.status, () => command("sendNow")),
        button(c.auto ? "Daily run: on" : "Daily run: off", undefined, () => command("auto", { value: !c.auto })),
        button("Show", undefined, () => hooks.show(c.x, c.y)));
      into.append(row);
      // Q4.6: what its last trips brought home, newest first (the same figures as on the strategy map).
      if (c.trips.length) into.append(el("p", "tw-note", `Last trips: ${[...c.trips].reverse().map((t) => `day ${t.day + 1}, ${t.dest}: ${tripText(t)}`).join(" · ")}. ${c.earned} gold brought home in all.`));
    }
  }

  // Q3.4: the whole army's food and wages a day, mercenaries and your own, and its logistics.
  function upkeep(d: TownsSnapshot, into: HTMLElement) {
    const a = d.army;
    into.append(el("h3", "", "Army upkeep"));
    if (!a.soldiers) into.append(el("p", "tw-note", "No soldiers yet. Every soldier eats and is paid each dawn: mercenaries their full wage, your own trained soldiers half."));
    else {
      const table = el("table", "tw-table");
      const head = el("tr");
      for (const h of ["Troop", "Hired", "Own", "Food a day", "Wages a day"]) head.append(el("th", "", h));
      table.append(head);
      const line = (cells: string[], cls = "") => {
        const tr = el("tr", cls);
        for (const c of cells) tr.append(el("td", "", c));
        table.append(tr);
      };
      for (const r of a.rows) line([TROOPS[r.kind].label, String(r.hired), String(r.own), String(r.food), `${r.wages} gold`]);
      if (a.fleet.length) line(["Ships' crews", "-", String(a.fleet.reduce((n, b) => n + (b.hired ? 0 : b.crew), 0)), String(Math.round(10 * a.fleet.reduce((n, b) => n + b.food, 0)) / 10), `${Math.round(10 * a.fleet.reduce((n, b) => n + b.wages, 0)) / 10} gold`]);
      const hiredN = a.rows.reduce((n, r) => n + r.hired, 0);
      line(["Whole army", String(hiredN), String(a.soldiers - hiredN), String(a.food), `${a.wages} gold`], "tw-total");
      into.append(table);
      const f = (n: number | null) => (n === null ? "-" : `${n} day${n === 1 ? "" : "s"}`);
      const low = [a.foodDays, a.packDays, a.goldDays].some((n) => n !== null && n < 2);
      into.append(el("p", low ? "tw-warn" : "tw-note", `Days left: food ${f(a.foodDays)}${a.packDays === null ? "" : ` · pack for soldiers away ${f(a.packDays)}`} · wages ${f(a.goldDays)}.`));
      const warn = [a.unpaid ? `${a.unpaid} unpaid` : "", a.unfed ? `${a.unfed} unfed` : ""].filter(Boolean).join(", ");
      if (warn) into.append(el("p", "tw-warn", `${warn}: soldiers leave after a few dawns without pay or food.`));
    }
    const qm = a.quartermaster ? `${a.quartermaster.name}, level ${a.quartermaster.level}: the army eats ${Math.round(a.foodMult * 100)}% of its ration` : "none (give a Keep hero the role under Roles in the Party panel)";
    into.append(el("p", "tw-note", `Quartermaster: ${qm}.`));
    const carry = el("div", "tw-row");
    carry.append(el("span", "tw-name", "Carry capacity"), el("span", "tw-meta",
      `load ${a.load} of ${a.capacity}, ${a.pack} of it food, +${a.resupply} food each dawn · backs ${a.carry.backs}, ${a.mules} mule${a.mules === 1 ? "" : "s"} ${a.carry.mules}, ${a.wagons} wagon${a.wagons === 1 ? "" : "s"} ${a.carry.wagons}, ${a.storehouses} cellar${a.storehouses === 1 ? "" : "s"} ${a.carry.stores}`));
    carry.append(button(`Buy pack mule (${a.muleCost} gold)`, d.gold < a.muleCost ? `Needs ${a.muleCost} gold` : undefined, () => hooks.send({ type: "townLogistics", buy: "mule" })),
      button(`Buy wagon (${a.wagonCost} gold)`, d.gold < a.wagonCost ? `Needs ${a.wagonCost} gold` : undefined, () => hooks.send({ type: "townLogistics", buy: "wagon" })));
    into.append(carry, el("p", "tw-note", `Soldiers away from home (${a.away} now) eat from the pack, not the stores.`));
    into.append(el("h3", "tw-gap", "Hired soldiers"), el("p", "tw-note", "Everyone in the army, your own soldiers too, is on the party screen (Army in the top bar, Shift+P)."));
  }

  // Q3.17: how many villagers work each job, one number per job (a big town: no assigning people one by one).
  function jobs(d: TownsSnapshot, into: HTMLElement) {
    const workers = d.jobs.reduce((n, j) => n + j.have, d.jobs[0]?.idle ?? 0);
    into.append(el("h3", "", "Jobs"));
    into.append(el("p", "tw-note", `Set how many villagers work each job. Gaps are filled once a second from idle villagers first, into open posts and the buildings' extra places; people the groups placed are sent back if you lower the number. ${workers >= 20 ? "" : "Optional in a small town: villagers pick work by themselves. "}Clear the box to stop managing a job.`));
    for (const j of d.jobs) {
      const row = el("div", "tw-row");
      const input = el("input");
      input.type = "number";
      input.min = "0";
      input.max = "200";
      input.value = j.target === null ? "" : String(j.target);
      input.placeholder = "-";
      input.setAttribute("aria-label", `${j.label}: how many`);
      input.addEventListener("change", () => {
        const n = input.value.trim() === "" ? null : Math.max(0, Math.floor(Number(input.value)));
        if (n !== null && !Number.isFinite(n)) return;
        hooks.send({ type: "townJobs", work: j.work, count: n });
      });
      const short = j.target !== null && j.target > j.places;
      row.append(el("span", "tw-name", j.label), input, el("span", "tw-meta", `${j.have} working${j.target === null ? "" : ` of ${j.target}`} · ${j.places} post${j.places === 1 ? "" : "s"} · ${j.idle} idle villager${j.idle === 1 ? "" : "s"}`));
      if (short) row.append(el("span", "tw-warn", `only ${j.places} post${j.places === 1 ? "" : "s"}: build or upgrade more`));
      into.append(row);
    }
  }

  function party(d: TownsSnapshot, into: HTMLElement) {
    upkeep(d, into);
    if (!d.soldiers.length) into.append(el("p", "tw-note", "No hired soldiers yet. Recruit them from towns: they take no bed, but are paid every dawn and eat like anyone."));
    for (const s of d.soldiers) {
      const row = el("div", "tw-row");
      row.append(el("span", "tw-name", s.name), el("span", "tw-meta", `${s.troop} · level ${s.level} · ${s.wage} a day${s.unpaid ? " · UNPAID" : ""}`));
      // A second click to confirm: a dismissed soldier is gone for good.
      row.append(button(leaving === s.id ? "Really dismiss?" : "Dismiss", undefined, () => {
        if (leaving === s.id) hooks.send({ type: "townDismiss", id: s.id });
        leaving = leaving === s.id ? "" : s.id;
        render();
      }));
      for (const p of s.promotions) row.append(button(`Make ${p.name.toLowerCase()} (${p.cost} gold)`, p.blocked, () => hooks.send({ type: "townPromote", id: s.id, to: p.to })));
      into.append(row);
    }
  }

  function render() {
    if (!data || root.hidden) return;
    const d = data;
    if (!d.towns.some((t) => t.num === town)) town = d.towns.find((t) => !t.reason)?.num ?? d.towns[0]?.num ?? 0;
    summary.textContent = `${d.gold} gold · soldiers ${d.army.soldiers} · army wages ${d.wages} a day · food ${d.foodPerDay} a day${d.foodDays === null ? "" : ` (${d.foodDays} day${d.foodDays === 1 ? "" : "s"} left)`}`;
    tabButtons.forEach((b, i) => b.setAttribute("aria-pressed", String(TABS[i][0] === tab)));
    const scroll = body.querySelector(".tw-main")?.scrollTop ?? 0;
    const main = el("div", "tw-main");
    body.replaceChildren();
    const t = d.towns.find((x) => x.num === town);
    if (tab === "recruit" || tab === "trade" || tab === "talks" || tab === "boats") {
      if (!t) main.append(el("p", "tw-note", "You have not discovered any towns yet. Explore to find them."));
      else {
        body.append(townList(d));
        const title = el("div", "tw-row");
        // Q3.8: the town's personality, a small label after its standing.
        const meta = el("span", "tw-meta", `${t.tier} (${t.relation})${t.personality ? ` · ${t.personality}` : ""}`);
        if (t.personality) meta.title = t.personality === "aggressive" ? "Spends on soldiers: a bigger garrison, more and better volunteers" : "Spends on trade: fuller stores, cheaper goods";
        title.append(el("h3", "", t.name), meta, button("Show on map", undefined, () => hooks.show(t.x, t.y)));
        main.append(title);
        if (tab === "recruit") recruit(t, main);
        else if (tab === "talks") talks(t, main);
        else if (tab === "boats") boats(d, t, main);
        else trade(d, t, main);
      }
    } else if (tab === "caravans") caravans(d, main);
    else if (tab === "jobs") jobs(d, main);
    else party(d, main);
    body.append(main);
    main.scrollTop = scroll;
  }

  return {
    toggle: () => setOpen(root.hidden),
    onMessage(message: Extract<ServerMessage, { type: "towns" }>) {
      data = message;
      // Redrawn only when something changed, so an open drop-down is left alone.
      const next = JSON.stringify(message);
      if (next !== shown) {
        shown = next;
        render();
      }
    },
  };
}
