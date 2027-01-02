// Crafting window (PLAN-CRAFTING-2026-12-10 step 2; after Stonehearth's crafting orders, in the game's parchment).
// Craft button / Shift+C / clicking a workshop. A tab per trade (every workshop type with recipes), grouped Craft /
// Metal / Food; per tab a Recipes view (search, item grid by category, a recipe card with Make N / Keep N) and an
// Orders view (the trade's ONE shared order list: reorder, cancel, progress, why stuck). The game keeps running.
// Server / player text goes in with textContent only.
import {
  type ItemId, type Recipe, PROFESSION_LABEL, PROGRESSION, PROGRESSION_BUILDING_LABEL, RECIPE_CATEGORY_LABEL, TRADE_TOOLS,
  stationRecipes, tradeTiles,
} from "@colony/shared/progression";
import { TileType } from "@colony/shared/protocol";
import type { ClientMessage, ForgeRow, ProgressionSnapshot, StationOrder, TradeInfo } from "@colony/shared/protocol";
import { craftWhere } from "@colony/shared/workplaces";
import { goodIconUrl, iconUrl, ITEM_ICON } from "./spriteRegistry";
import { TOOLS } from "./tools";
import "./craftWindow.css";

export interface CraftWindowDeps {
  send: (msg: ClientMessage) => void;
  latest: () => ProgressionSnapshot | undefined;
  stock: () => Record<string, number | undefined>;
  stockLabel: (key: string) => string;
}
export interface CraftWindowUi {
  open(tile?: number): void;
  close(): void;
  toggle(): void;
  isOpen(): boolean;
  refresh(): void;
}

// Tab groups; a trade not listed here goes under Craft.
const TRADE_GROUPS: { label: string; tiles: TileType[] }[] = [
  { label: "Craft", tiles: [TileType.CarpentersShop, TileType.MasonsYard, TileType.TailorShop, TileType.ClayPit, TileType.Kiln, TileType.Glassworks, TileType.Dock, TileType.Shipyard] },
  { label: "Metal", tiles: [TileType.CharcoalBurner, TileType.Bloomery, TileType.Blacksmith, TileType.StampMill, TileType.Mint] },
  { label: "Food", tiles: [TileType.Mill, TileType.Bakery, TileType.Brewery, TileType.Smokehouse, TileType.Dairy, TileType.SaltWorks, TileType.ForagerHut] },
];
const MAX_QTY = 999;

let instance: CraftWindowUi | undefined;
// Opens the window (on the trade of workshop tile type `tile`, if given). No-op before setup.
export function openCraftWindow(tile?: number) {
  instance?.open(tile);
}
// Crafting plan step 5: the workshop type the hero is inside (main.ts, from the interior view); "Make it myself" works
// only there (the server checks the hero stands at its crafting block).
let heroInside: number | null = null;
export function setCraftHeroInside(tile: number | null) {
  if (tile === heroInside) return;
  heroInside = tile;
  instance?.refresh();
}
export function isTradeTile(tile: number): boolean {
  return stationRecipes(tile).length > 0;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
// An item / stock icon; a missing file leaves the lettered chip behind it.
function icon(src: string | undefined, label: string, cls = "cw-icon"): HTMLElement {
  const box = el("span", cls);
  box.dataset.letter = label.slice(0, 1).toUpperCase();
  if (src) {
    const img = el("img");
    img.src = src;
    img.alt = "";
    img.addEventListener("error", () => img.remove());
    box.append(img);
  }
  return box;
}
const itemIcon = (id: ItemId, cls?: string) => icon(ITEM_ICON[`item:${id}`], PROGRESSION.items[id].label, cls);
const tradeLabel = (t: number) => PROGRESSION_BUILDING_LABEL[t as TileType] ?? TOOLS.find((d) => d.tile === t)?.label ?? "Workshop";
const professionLabel = (t: number) => {
  const prof = PROGRESSION.stations[t as TileType];
  return prof ? PROFESSION_LABEL[prof] : "Crafter";
};

export function setupCraftWindow(deps: CraftWindowDeps): CraftWindowUi {
  const root = el("section", "menu-scroll");
  root.id = "craft-window";
  root.hidden = true;
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", "Crafting orders");
  const head = el("header", "cw-head");
  const title = el("h2");
  const sub = el("span", "cw-sub");
  const closeBtn = el("button", "cw-close", "×");
  closeBtn.setAttribute("aria-label", "Close crafting");
  head.append(title, sub, closeBtn);
  const tabsEl = el("nav", "cw-trades");
  tabsEl.setAttribute("aria-label", "Crafters");
  const main = el("div", "cw-main");
  const views = el("div", "cw-views");
  const recipesTab = el("button", "", "Recipes");
  const ordersTab = el("button", "");
  views.append(recipesTab, ordersTab);
  const search = el("input", "cw-search");
  search.type = "search";
  search.placeholder = "Type to search";
  search.setAttribute("aria-label", "Search recipes");
  const gridEl = el("div", "cw-grid");
  const left = el("div", "cw-left");
  left.append(search, gridEl);
  const cardEl = el("div", "cw-card");
  const recipesView = el("div", "cw-recipes");
  recipesView.append(left, cardEl);
  const ordersView = el("div", "cw-orders");
  const foot = el("footer", "cw-foot");
  main.append(views, recipesView, ordersView, foot);
  const body = el("div", "cw-body");
  body.append(tabsEl, main);
  root.append(head, body);
  document.body.append(root);

  let trade: number = tradeTiles()[0];
  let view: "recipes" | "orders" = "recipes";
  const selected = new Map<number, string>();
  let makeQty = 1, keepQty = 1;
  let sig = "";

  const info = (t: number): TradeInfo | undefined => deps.latest()?.trades?.find((x) => x.tile === t);
  const itemCount = (id: ItemId) => (deps.latest()?.items[id] ?? []).reduce((a, b) => a + b, 0);
  const isOpenAll = () => deps.latest()?.open === true;
  // Why this trade's crafters cannot make `r` yet ("" = they can): greyed in the grid.
  function lockReason(r: Recipe, ti: TradeInfo | undefined): string {
    if (isOpenAll()) return "";
    if (!ti || ti.built === 0) return `Build a ${tradeLabel(r.station as number)} first`;
    if ((r.stationLevel ?? 1) > ti.level) return `Needs a level-${r.stationLevel} ${tradeLabel(r.station as number)}`;
    if ((r.workerLevel ?? 1) > Math.max(1, ti.crafterLevel)) return `Needs a level-${r.workerLevel} ${professionLabel(r.station as number)}`;
    return "";
  }
  const orderOf = (t: number, recipeId: string) => info(t)?.orders.find((o) => o.recipeId === recipeId);
  // add: `amount` goes on top of the order as the server has it (this view may be a click or a finished batch behind).
  const setOrder = (recipeId: string, mode: StationOrder["mode"], amount: number, at?: number, add = false) => {
    deps.send({ type: "setTradeOrder", tile: trade, recipeId, mode, amount, ...(at !== undefined ? { at } : {}), ...(add ? { add } : {}) });
  };

  function renderTabs() {
    const p = deps.latest();
    tabsEl.replaceChildren();
    const all = tradeTiles();
    const groups = TRADE_GROUPS.map((g) => ({ label: g.label, tiles: g.tiles.filter((t) => all.includes(t)) }));
    const rest = all.filter((t) => !TRADE_GROUPS.some((g) => g.tiles.includes(t)));
    groups[0].tiles.push(...rest);
    for (const g of groups) {
      if (g.tiles.length === 0) continue;
      tabsEl.append(el("div", "cw-group", g.label));
      for (const t of g.tiles) {
        const ti = info(t);
        const b = el("button", "cw-trade");
        b.setAttribute("aria-pressed", String(t === trade));
        const built = isOpenAll() || (ti?.built ?? 0) > 0;
        b.classList.toggle("unbuilt", !built);
        const name = el("span", "cw-trade-name", tradeLabel(t));
        const meta = el("span", "cw-trade-meta", built ? (ti?.crafters ? `${ti.crafters}× L${ti.crafterLevel}` : "no crafter") : "not built");
        b.append(name, meta);
        const needs = p && !p.open ? p.locked[t] : undefined;
        b.title = built
          ? `${tradeLabel(t)}: ${ti?.built ?? 0} built, ${ti?.crafters ?? 0} ${professionLabel(t).toLowerCase()}${ti?.crafters === 1 ? "" : "s"}`
          : needs ? `Not built. To build one: ${needs.join(", ")}` : "Not built yet: place one from the Build menu";
        b.addEventListener("click", () => {
          trade = t;
          sig = "";
          refresh();
        });
        tabsEl.append(b);
      }
    }
  }

  // What a trade makes besides its recipes: the forge's weapons and armour, and the goods worked from the stores all day.
  interface Extra { id: string; label: string; icon: string; forge?: ForgeRow; steady?: NonNullable<TradeInfo["steady"]> }
  function extras(ti: TradeInfo | undefined): Extra[] {
    return [
      ...(ti?.forge ?? []).map((f) => ({ id: `forge:${f.slot}:${f.tier}`, label: f.label, icon: iconUrl(`gear/stock_${f.slot}_t${f.tier}`), forge: f })),
      ...(ti?.steady ? [{ id: "steady", label: deps.stockLabel(ti.steady.output), icon: goodIconUrl(ti.steady.output), steady: ti.steady }] : []),
    ];
  }
  function renderExtra(x: Extra, ti: TradeInfo | undefined) {
    cardEl.replaceChildren();
    const stock = deps.stock(), f = x.forge, s = x.steady;
    const top = el("div", "cw-card-top"), names = el("div");
    names.append(el("h3", "", x.label), el("div", "cw-muted", f ? `Tier ${f.tier} · ${f.seconds}s each` : `makes ${s!.amount}`));
    top.append(icon(x.icon, x.label, "cw-icon big"), names);
    const stats = el("div", "cw-stats");
    stats.append(el("span", "", f ? `${f.have} in the armoury` : `${Math.floor(stock[s!.output] ?? 0)} in store`));
    if (f?.queued) stats.append(el("span", "", `${f.queued} being forged`));
    if (s?.cap !== undefined) stats.append(el("span", "", `up to ${s.cap}`));
    cardEl.append(top, stats, el("p", "cw-desc", f
      ? "For the armoury: your soldiers take the best piece they can use, and the hero can take one from the armoury too."
      : `The ${professionLabel(trade).toLowerCase()} makes this whenever no order is waiting and the materials are in store.`));
    cardEl.append(el("div", "cw-h", "Ingredients"));
    const ing = el("ul", "cw-ing");
    const line = (pic: HTMLElement, label: string, have: number, need: number) => {
      const li = el("li");
      li.classList.toggle("short", have < need);
      li.append(pic, el("span", "cw-ing-name", label), el("span", "cw-ing-n", `${Math.floor(have)}/${need}`));
      ing.append(li);
    };
    for (const [k, n] of Object.entries(f?.stock ?? s?.inputs ?? {})) line(icon(goodIconUrl(k), deps.stockLabel(k)), deps.stockLabel(k), stock[k] ?? 0, n);
    for (const [id, n] of Object.entries(f?.items ?? {}) as [ItemId, number][]) line(itemIcon(id), PROGRESSION.items[id].label, itemCount(id), n);
    cardEl.append(ing);
    if (!f) return void (ti?.built && !ti.crafters && cardEl.append(el("div", "cw-lock", `No ${professionLabel(trade).toLowerCase()} posted there`)));
    if (f.reason) cardEl.append(el("div", "cw-lock", f.reason));
    const acts = el("div", "cw-acts"), row = el("div", "cw-act"), btn = el("button", "cw-btn", "Forge");
    btn.disabled = !!f.reason;
    btn.title = f.reason || "Paid for now, then forged one after another";
    btn.addEventListener("click", () => deps.send({ type: "forgeGear", slot: f.slot, tier: f.tier, n: makeQty }));
    row.append(btn, stepper(Math.min(makeQty, 20), (n) => { makeQty = Math.min(20, n); sig = ""; refresh(); }), el("span", "cw-muted", "as far as the materials go"));
    acts.append(row);
    cardEl.append(acts);
  }

  function renderGrid(recipes: Recipe[], ti: TradeInfo | undefined) {
    gridEl.replaceChildren();
    const q = search.value.trim().toLowerCase();
    const shown = recipes.filter((r) => !q || `${r.label} ${PROGRESSION.items[r.output].label}`.toLowerCase().includes(q));
    const extra = extras(ti).filter((x) => !q || x.label.toLowerCase().includes(q));
    if (shown.length === 0 && extra.length === 0) gridEl.append(el("div", "cw-empty", "No recipe matches."));
    for (const [group, title] of [["forge", RECIPE_CATEGORY_LABEL.arms], ["steady", "Made all the time"]] as const) {
      const rows = extra.filter((x) => (group === "forge") === !!x.forge);
      if (!rows.length) continue;
      gridEl.append(el("div", "cw-cat", title));
      const row = el("div", "cw-cells");
      for (const x of rows) {
        const b = el("button", "cw-cell");
        b.append(icon(x.icon, x.label));
        b.classList.toggle("locked", !!x.forge?.reason);
        b.setAttribute("aria-pressed", String(selected.get(trade) === x.id));
        if (x.forge?.queued) b.append(el("span", "cw-badge", String(x.forge.queued)));
        b.title = `${x.label}${x.forge?.reason ? ` (${x.forge.reason})` : ""}`;
        b.setAttribute("aria-label", b.title);
        b.addEventListener("click", () => { selected.set(trade, x.id); makeQty = 1; sig = ""; refresh(); });
        row.append(b);
      }
      gridEl.append(row);
    }
    for (const [cat, label] of Object.entries(RECIPE_CATEGORY_LABEL)) {
      const inCat = shown.filter((r) => r.category === cat);
      if (inCat.length === 0) continue;
      gridEl.append(el("div", "cw-cat", label));
      const row = el("div", "cw-cells");
      for (const r of inCat) {
        const b = el("button", "cw-cell");
        b.append(itemIcon(r.output));
        const lock = lockReason(r, ti);
        b.classList.toggle("locked", !!lock);
        b.setAttribute("aria-pressed", String(selected.get(trade) === r.id));
        const o = orderOf(trade, r.id);
        if (o) b.append(el("span", "cw-badge", o.mode === "make" ? String(o.amount) : `≥${o.amount}`));
        b.title = `${r.label}${lock ? ` (${lock})` : ""}`;
        b.setAttribute("aria-label", b.title);
        b.addEventListener("click", () => {
          selected.set(trade, r.id);
          makeQty = keepQty = 1;
          sig = "";
          refresh();
        });
        row.append(b);
      }
      gridEl.append(row);
    }
  }

  // "- 3 +" stepper; `set` gets the new value.
  function stepper(value: number, set: (n: number) => void): HTMLElement {
    const box = el("span", "cw-step");
    const minus = el("button", "", "−"), plus = el("button", "", "+");
    minus.setAttribute("aria-label", "Fewer");
    plus.setAttribute("aria-label", "More");
    minus.disabled = value <= 1;
    plus.disabled = value >= MAX_QTY;
    const step = (e: MouseEvent) => (e.shiftKey ? 10 : 1);
    minus.addEventListener("click", (e) => set(Math.max(1, value - step(e))));
    plus.addEventListener("click", (e) => set(Math.min(MAX_QTY, value + step(e))));
    box.append(minus, el("b", "", String(value)), plus);
    return box;
  }

  function renderCard(r: Recipe | undefined, ti: TradeInfo | undefined) {
    cardEl.replaceChildren();
    if (!r) {
      cardEl.append(el("p", "cw-empty", "Pick a recipe."));
      return;
    }
    const item = PROGRESSION.items[r.output];
    const top = el("div", "cw-card-top");
    const names = el("div");
    names.append(el("h3", "", item.label), el("div", "cw-muted", `${r.label}${r.amount > 1 ? ` · makes ${r.amount}` : ""} · ${r.seconds ?? 30}s`));
    top.append(itemIcon(r.output, "cw-icon big"), names);
    const stats = el("div", "cw-stats");
    stats.append(el("span", "", `${itemCount(r.output)} in store`));
    if (r.cap !== undefined) stats.append(el("span", "", r.autoCap !== undefined ? `made unasked up to ${r.autoCap}, orders up to ${r.cap}` : `cap ${r.cap}`));
    cardEl.append(top, stats, el("p", "cw-desc", item.desc));

    cardEl.append(el("div", "cw-h", "Ingredients"));
    const ing = el("ul", "cw-ing");
    const stock = deps.stock();
    const line = (iconEl: HTMLElement, label: string, have: number, need: number, kept = false) => {
      const li = el("li");
      li.classList.toggle("short", have < need);
      li.append(iconEl, el("span", "cw-ing-name", kept ? `${label} (kept)` : label), el("span", "cw-ing-n", `${Math.floor(have)}/${need}`));
      ing.append(li);
    };
    for (const [k, n] of Object.entries(r.stock ?? {})) line(icon(goodIconUrl(k), deps.stockLabel(k)), deps.stockLabel(k), stock[k] ?? 0, n ?? 0);
    for (const [id, n] of Object.entries(r.items ?? {}) as [ItemId, number][]) line(itemIcon(id), PROGRESSION.items[id].label, itemCount(id), n);
    const tools = TRADE_TOOLS[r.station as TileType] ?? {};
    for (const [id, n] of Object.entries(r.needs ?? {}) as [ItemId, number][]) if (!(id in tools)) line(itemIcon(id), PROGRESSION.items[id].label, itemCount(id), n, true);
    if (ing.childElementCount === 0) ing.append(el("li", "cw-muted", "Nothing: just work"));
    cardEl.append(ing);
    const toolIds = Object.keys(tools) as ItemId[];
    if (toolIds.length > 0) {
      const t = el("div", "cw-tool");
      const missing = toolIds.filter((id) => itemCount(id) < (tools[id] ?? 1));
      t.classList.toggle("short", missing.length > 0);
      t.append(el("span", "", `Trade tool: ${toolIds.map((id) => PROGRESSION.items[id].label).join(" + ")}`), el("b", "", missing.length ? " (missing)" : " (in store)"));
      cardEl.append(t);
    }

    const lock = lockReason(r, ti);
    if (lock) cardEl.append(el("div", "cw-lock", lock));
    const o = orderOf(trade, r.id);
    if (o) cardEl.append(el("div", "cw-current", `Order: ${o.mode === "make" ? `make ${o.amount} more` : `keep ${o.amount} in store`} · ${o.status}`));
    const built = isOpenAll() || (ti?.built ?? 0) > 0;
    const acts = el("div", "cw-acts");
    const makeRow = el("div", "cw-act");
    const makeBtn = el("button", "cw-btn", "Make");
    makeBtn.disabled = !built;
    makeBtn.title = "Add to the orders: the crafters make this many, then the order is done";
    makeBtn.addEventListener("click", () => {
      setOrder(r.id, "make", makeQty, undefined, true);
      view = "orders";
      sig = "";
      refresh();
    });
    makeRow.append(makeBtn, stepper(makeQty, (n) => { makeQty = n; sig = ""; refresh(); }), el("span", "cw-muted", "right now"));
    const keepRow = el("div", "cw-act");
    const keepBtn = el("button", "cw-btn", "Keep");
    const cap = r.cap;
    keepBtn.disabled = !built;
    keepBtn.title = "Keep this many in store: the crafters top it up whenever it runs low";
    keepBtn.addEventListener("click", () => {
      setOrder(r.id, "keep", keepQty);
      view = "orders";
      sig = "";
      refresh();
    });
    keepRow.append(keepBtn, stepper(Math.min(keepQty, cap ?? MAX_QTY), (n) => { keepQty = Math.min(n, cap ?? MAX_QTY); sig = ""; refresh(); }), el("span", "cw-muted", "in store"));
    acts.append(makeRow, keepRow);
    const self = el("button", "cw-btn cw-self", "Make it myself");
    const here = heroInside === trade;
    self.disabled = !here;
    self.title = here ? "Make one batch yourself (stand at the crafting block)" : `To make it yourself, ${craftWhere(trade as TileType)}`;
    self.addEventListener("click", () => deps.send({ type: "heroCraft", recipe: r.id }));
    acts.append(self);
    if (!here) acts.append(el("div", "cw-muted cw-where", `Make it yourself: ${craftWhere(trade as TileType)}.`));
    cardEl.append(acts);
  }

  function renderOrders(recipes: Recipe[], ti: TradeInfo | undefined) {
    ordersView.replaceChildren();
    const orders = ti?.orders ?? [];
    if (ti?.making.length) ordersView.append(el("div", "cw-making", `Making now: ${ti.making.join(", ")}`));
    if (orders.length === 0) ordersView.append(el("p", "cw-empty", "No orders. The crafters make whatever is needed (each recipe up to its cap). Add an order from Recipes to put something first."));
    const list = el("ol", "cw-olist");
    orders.forEach((o, i) => {
      const r = recipes.find((q) => q.id === o.recipeId);
      if (!r) return;
      const li = el("li");
      const stuck = !/^(Making|Ready|Stocked)/.test(o.status);
      li.classList.toggle("stuck", stuck);
      const text = el("div", "cw-o-text");
      const have = itemCount(r.output);
      const goal = o.mode === "make" ? `Make ${o.amount} more${o.done ? ` (${o.done} made)` : ""}` : `Keep ${o.amount} (${have} in store)`;
      text.append(el("b", "", PROGRESSION.items[r.output].label), el("span", "cw-muted", ` · ${goal}`), el("div", "cw-o-status", o.status));
      const bar = el("progress");
      bar.max = 1;
      bar.value = o.mode === "make" ? (o.done ?? 0) / ((o.done ?? 0) + o.amount) : Math.min(1, have / Math.max(1, o.amount));
      bar.setAttribute("aria-label", "Progress");
      text.append(bar);
      const btns = el("div", "cw-o-btns");
      const mk = (label: string, aria: string, fn: () => void, disabled = false) => {
        const b = el("button", "", label);
        b.setAttribute("aria-label", aria);
        b.title = aria;
        b.disabled = disabled;
        b.addEventListener("click", fn);
        btns.append(b);
      };
      mk("▲", "Move up", () => setOrder(o.recipeId, o.mode, 0, i - 1, true), i === 0);
      mk("▼", "Move down", () => setOrder(o.recipeId, o.mode, 0, i + 1, true), i === orders.length - 1);
      mk("✕", "Cancel order", () => setOrder(o.recipeId, "auto", 0));
      li.append(itemIcon(r.output), text, btns);
      li.addEventListener("dblclick", () => {
        selected.set(trade, r.id);
        view = "recipes";
        sig = "";
        refresh();
      });
      list.append(li);
    });
    ordersView.append(list);
    const auto = recipes.filter((r) => !r.orderOnly && !orders.some((o) => o.recipeId === r.id));
    if (auto.length) ordersView.append(el("p", "cw-muted cw-auto", `After the orders, auto-crafting: ${auto.map((r) => PROGRESSION.items[r.output].label).join(", ")}.`));
  }

  function renderFoot(r: Recipe | undefined, ti: TradeInfo | undefined) {
    foot.replaceChildren();
    const p = deps.latest();
    const ws = el("div");
    ws.append(el("span", "cw-h", "Workshop"));
    const built = ti?.built ?? 0;
    const needs = p && !p.open ? p.locked[trade] : undefined;
    ws.append(el("span", built ? "" : "cw-bad", built
      ? `${tradeLabel(trade)}: ${built} built, best level ${ti!.level}${ti?.tool ? ` · waiting for a ${ti.tool}` : ""}`
      : needs ? `None. To build one: ${needs.join(", ")}` : `None. Place a ${tradeLabel(trade)} from the Build menu`));
    const lv = el("div");
    lv.append(el("span", "cw-h", "Level requirement"));
    const need = Math.max(r?.workerLevel ?? 1, 1);
    const station = r?.stationLevel ?? 1;
    const okW = (ti?.crafterLevel ?? 0) >= need, okS = (ti?.level ?? 0) >= station;
    const parts = [need > 1 ? `${professionLabel(trade)} level ${need}` : "", station > 1 ? `${tradeLabel(trade)} level ${station}` : ""].filter(Boolean);
    lv.append(el("span", parts.length && !(okW && okS) ? "cw-bad" : "", parts.length ? parts.join(", ") : "None required"));
    foot.append(ws, lv);
  }

  function refresh() {
    if (root.hidden) return;
    const p = deps.latest();
    const ti = info(trade);
    const recipes = stationRecipes(trade);
    const extra = extras(ti).find((x) => x.id === selected.get(trade));
    const recipe = extra ? undefined : recipes.find((r) => r.id === selected.get(trade)) ?? recipes[0];
    if (recipe) selected.set(trade, recipe.id);
    const stock = deps.stock();
    const s = JSON.stringify([p?.trades, p?.items, p?.locked, p?.open, stock, trade, view, selected.get(trade), makeQty, keepQty, search.value, heroInside]);
    if (s === sig) return;
    sig = s;
    title.textContent = `${tradeLabel(trade)} Crafting Orders`;
    sub.textContent = ti && ti.built ? `${ti.crafters} ${professionLabel(trade).toLowerCase()}${ti.crafters === 1 ? "" : "s"}${ti.crafters ? `, best level ${ti.crafterLevel}` : ""}` : "not built yet";
    recipesTab.setAttribute("aria-pressed", String(view === "recipes"));
    ordersTab.setAttribute("aria-pressed", String(view === "orders"));
    ordersTab.textContent = `Orders · ${ti?.orders.length ?? 0}`;
    recipesView.hidden = view !== "recipes";
    ordersView.hidden = view !== "orders";
    renderTabs();
    if (view === "recipes") {
      renderGrid(recipes, ti);
      if (extra) renderExtra(extra, ti);
      else renderCard(recipe, ti);
    } else renderOrders(recipes, ti);
    renderFoot(recipe, ti);
  }

  function open(tile?: number) {
    if (tile !== undefined && isTradeTile(tile)) trade = tile;
    else if (tile === undefined && root.hidden && !(info(trade)?.built)) {
      const first = tradeTiles().find((t) => (info(t)?.built ?? 0) > 0);
      if (first !== undefined) trade = first;
    }
    root.hidden = false;
    sig = "";
    refresh();
  }
  function close() {
    root.hidden = true;
  }
  recipesTab.addEventListener("click", () => { view = "recipes"; refresh(); });
  ordersTab.addEventListener("click", () => { view = "orders"; refresh(); });
  search.addEventListener("input", () => refresh());
  closeBtn.addEventListener("click", close);
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !root.hidden) close();
  });
  instance = { open, close, toggle: () => (root.hidden ? open() : close()), isOpen: () => !root.hidden, refresh };
  return instance;
}
