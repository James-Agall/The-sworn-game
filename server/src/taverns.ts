// taverns.ts: a clan's taverns as houses it runs (rules and numbers in shared/src/tavern.ts). A tavern of your own is run
// wherever it stands, in your town or alone by a road; one bought in another town stays on that town's ground and pays you
// while the town will have you. The evening is settled once, at dawn. Lodgers and shoppers (visitors.ts) are apart from it.
import { TILE_SIZE, TileType, isRoadTile } from "@colony/shared/protocol";
import {
  TAVERN_BOOK_DAYS, TAVERN_BUILD_COST, TAVERN_DANGER_MULT, TAVERN_DANGER_TILES, TAVERN_ENLARGE_GOLD, TAVERN_FAME_MAX, TAVERN_MAX_LEVEL, TAVERN_MENUS, TAVERN_PEOPLE_MAX,
  TAVERN_PEOPLE_TILES, TAVERN_PRICES, TAVERN_REACH_TILES, TAVERN_ROADS_MAX, TAVERN_ROAD_TILES, TAVERN_ROLES, TAVERN_SHARE_TILES, TAVERN_WILD_MIN, cleanTavernName, tavernBuyGold, tavernEvening, tavernName,
  type TavernCard, type TavernRec, type TavernRole, type TavernTraffic, type TavernView,
} from "@colony/shared/tavern";
import { tileIndicesOf } from "./chunks.js";
import { clanIdAtIndex, clanTownCenters, forEachClan, setTileClan } from "./clans.js";
import { resolveTavernPlacement } from "./construction.js";
import { standingTown, tierOf } from "./diplomacy.js";
import { broadcastEvent, sendTo } from "./net.js";
import { siteByNum } from "./siteLookup.js";
import { buildingLevel, colonists, sites, state } from "./state.js";
import { getBuildingLevel, inBounds, ownerAt, resourceKey, tileIndex } from "./tiles.js";
import { tavernHooks } from "./tavernHooks.js";
import { gameDay } from "./today.js";
import type { Player, SiteState } from "./types.js";

const at = (x: number, y: number) => (inBounds(x, y) ? (state.tiles[tileIndex(x, y)] as TileType) : undefined);
const toRect = (s: SiteState, x: number, y: number) => Math.hypot(Math.max(s.x0 - x, 0, x - s.x1), Math.max(s.y0 - y, 0, y - s.y1));
const levelOf = (x: number, y: number) => Math.max(1, Math.min(TAVERN_MAX_LEVEL, getBuildingLevel(x, y)));
const tilesFrom = (p: Player, x: number, y: number) => { const q = p.interior ? { x: p.interior.tx, y: p.interior.ty } : { x: p.x / TILE_SIZE - 0.5, y: p.y / TILE_SIZE - 0.5 }; return Math.hypot(q.x - x, q.y - y); };

// Who passes: people living near (your own and towns'), roads close by; an enemy camp near the road keeps half away, and
// two houses of yours side by side share the same guests.
export function trafficAt(x: number, y: number): TavernTraffic {
  let people = TAVERN_WILD_MIN, danger = false, paved = 0;
  for (const s of sites.values()) {
    const d = toRect(s, x, y), town: boolean = standingTown(s);
    if (town) { if (d <= TAVERN_PEOPLE_TILES) people += (5 + 3 * s.tier) * (1 - d / (TAVERN_PEOPLE_TILES * 1.5)); }
    else if (s.faction !== "human" && !s.cleared && !s.captured && d <= TAVERN_DANGER_TILES) danger = true;
  }
  const px = TAVERN_PEOPLE_TILES * TILE_SIZE, cx = (x + 0.5) * TILE_SIZE, cy = (y + 0.5) * TILE_SIZE;
  let own = 0;
  for (const c of colonists.values()) if (c.person && !c.person.child && Math.abs(c.x - cx) <= px && Math.abs(c.y - cy) <= px) own++;
  people += own * 0.3;
  for (let dy = -TAVERN_ROAD_TILES; dy <= TAVERN_ROAD_TILES; dy++) for (let dx = -TAVERN_ROAD_TILES; dx <= TAVERN_ROAD_TILES; dx++) { const t = at(x + dx, y + dy); if (t !== undefined && isRoadTile(t)) paved += t === TileType.CobbleRoad ? 1.5 : 1; }
  people = Math.min(TAVERN_PEOPLE_MAX, people);
  const roads = Math.min(TAVERN_ROADS_MAX, paved / 3), shared = (state.progress.taverns ?? []).filter((t) => (t.x !== x || t.y !== y) && Math.hypot(t.x - x, t.y - y) <= TAVERN_SHARE_TILES).length;
  return { people: Math.round(people * 10) / 10, roads: Math.round(roads * 10) / 10, danger, shared, total: Math.round(((people + roads) / (1 + shared)) * (danger ? TAVERN_DANGER_MULT : 1) * 10) / 10 };
}

// ---- who owns what (in the clan's context) ----
const newRec = (x: number, y: number, town?: string): TavernRec => ({ x, y, name: tavernName(x, y), ...(town ? { town } : {}), price: "fair", menu: "plain", staff: { hand: 0, cook: 0, bard: 0 }, fame: 2, earned: 0, book: [] });
// The clan's houses now: every tavern on its own ground has a book; one that burned, or a town lost, drops out of it.
export function taverns(): TavernRec[] {
  const list = (state.progress.taverns ??= []), kept = list.filter((t) => {
    if (at(t.x, t.y) === TileType.Tavern) {
      const owner = ownerAt(tileIndex(t.x, t.y));
      if (owner === 0 && clanIdAtIndex(tileIndex(t.x, t.y)) === state.clan.id) { delete t.town; return true; }
      const s = owner ? siteByNum(owner) : undefined;
      if (t.town && s && s.id === t.town && standingTown(s)) return true;
    }
    broadcastEvent("build", `${t.name} is yours no longer`);
    return false;
  });
  for (const i of tileIndicesOf(TileType.Tavern)) {
    if (ownerAt(i) !== 0 || clanIdAtIndex(i) !== state.clan.id) continue;
    const x = i % state.WORLD_TILES_X, y = Math.floor(i / state.WORLD_TILES_X);
    if (!kept.some((t) => t.x === x && t.y === y)) kept.push(newRec(x, y));
  }
  state.progress.taverns = kept;
  return kept;
}
// Without tidying the list: cheap enough for a talk or a round of the kitchen game.
export const ownTavern = (x: number, y: number) => state.progress.taverns?.find((t) => t.x === x && t.y === y);
const shutWhy = (t: TavernRec) => { const s = t.town ? sites.get(t.town) : undefined, tier = s && tierOf(state.clan.id, s); return tier === "hostile" ? `${s!.name} will have nothing to do with you: the door stays shut` : ""; };

// ---- the evening, at dawn (sim.ts) ----
let lastDay = -1;
export function updateTaverns() {
  const day = gameDay();
  if (lastDay < 0 || day < lastDay) lastDay = day;
  if (day === lastDay) return;
  lastDay = day;
  forEachClan(() => tavernDawn());
}
export function tavernDawn() {
  const day = gameDay() - 1;
  let total = 0, n = 0, left = false;
  for (const t of taverns()) {
    if ((t.book.at(-1)?.day ?? -1) >= day) continue; // settled already (a save loaded at dawn)
    const e = shutWhy(t) ? undefined : tavernEvening(t, trafficAt(t.x, t.y).total, levelOf(t.x, t.y)), net = e ? e.income - e.costs : 0;
    const have = state.stock.gold ?? 0;
    // Nobody works for nothing: with the wages owed and no gold, the staff go.
    if (have + net < 0) { t.staff = { hand: 0, cook: 0, bard: 0 }; left = true; }
    state.stock.gold = Math.max(0, have + net);
    t.earned += net;
    if (e) { t.fame = Math.max(0, Math.min(TAVERN_FAME_MAX, t.fame + e.fame)); total += net; n++; }
    t.book = [...t.book, { day, guests: e?.guests ?? 0, away: e?.away ?? 0, income: e?.income ?? 0, costs: e?.costs ?? 0, ...(t.shift !== undefined ? { shift: t.shift } : {}) }].slice(-TAVERN_BOOK_DAYS);
    delete t.shift;
  }
  if (n && total) broadcastEvent("build", `${n > 1 ? "Your taverns" : state.progress.taverns![0].name} ${total > 0 ? `brought ${total}` : `cost ${-total}`} gold last night`);
  if (left) broadcastEvent("build", "There was no gold for the tavern's wages: the staff have left");
}

// ---- buying, building, running ----
function saleAt(p: Player, x: number, y: number) {
  const s = siteByNum(ownerAt(tileIndex(x, y)));
  if (!s || !standingTown(s) || ownTavern(x, y)) return undefined;
  const traffic = trafficAt(x, y), level = levelOf(x, y), gold = tavernBuyGold(traffic.total, level), tier = tierOf(p.clan ?? 0, s);
  const why = tier === "hostile" || tier === "wary" ? `${s.name} does not trust you enough` : tilesFrom(p, x, y) > TAVERN_REACH_TILES ? "Come to its door" : !state.creative && (state.stock.gold ?? 0) < gold ? `Needs ${gold} gold` : "";
  return { x, y, town: s.name, site: s, gold, traffic, level, why, tiles: Math.round(tilesFrom(p, x, y)) };
}
const nearestSale = (p: Player) => {
  let best: { i: number; d: number } | undefined;
  for (const i of tileIndicesOf(TileType.Tavern)) {
    const x = i % state.WORLD_TILES_X, y = Math.floor(i / state.WORLD_TILES_X), d = tilesFrom(p, x, y);
    if (ownerAt(i) && !ownTavern(x, y) && (!best || d < best.d) && standingTown(siteByNum(ownerAt(i)))) best = { i, d };
  }
  return best && saleAt(p, best.i % state.WORLD_TILES_X, Math.floor(best.i / state.WORLD_TILES_X));
};
export function buyTavern(p: Player, x: number, y: number): string {
  const sale = at(x, y) === TileType.Tavern ? saleAt(p, x, y) : undefined;
  if (!sale) return "That is not for sale";
  if (sale.why) return sale.why;
  if (!state.creative) state.stock.gold -= sale.gold;
  sale.site.stock.gold = (sale.site.stock.gold ?? 0) + sale.gold;
  const rec = newRec(x, y, sale.site.id);
  (state.progress.taverns ??= []).push(rec);
  broadcastEvent("milestone", `${rec.name} in ${sale.town} is yours`);
  return "";
}
// Free ground beside the hero that no town claims.
const SPOTS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
function spotBy(p: Player) {
  const mx = Math.floor(p.x / TILE_SIZE), my = Math.floor(p.y / TILE_SIZE);
  for (const [dx, dy] of SPOTS) {
    const x = mx + dx, y = my + dy, i = inBounds(x, y) ? tileIndex(x, y) : -1;
    if (i >= 0 && state.tiles[i] === TileType.Empty && ownerAt(i) === 0 && !(clanIdAtIndex(i) && clanIdAtIndex(i) !== state.clan.id) && at(x, y + 1) === TileType.Empty) return { x, y };
  }
}
const costText = Object.entries(TAVERN_BUILD_COST).map(([k, n]) => `${n} ${k}`).join(", ");
function buildWhy(p: Player): string {
  if (p.interior || p.dead) return "Go outside first";
  if (!state.creative && Object.entries(TAVERN_BUILD_COST).some(([k, n]) => (state.stock[k as "gold"] ?? 0) < n)) return `Needs ${costText} in your stores`;
  return spotBy(p) ? "" : "No free, unclaimed ground beside you";
}
export function raiseTavern(x: number, y: number): TavernRec {
  resolveTavernPlacement(x, y);
  setTileClan(tileIndex(x, y), state.clan.id);
  const rec = newRec(x, y);
  (state.progress.taverns ??= []).push(rec);
  return rec;
}
function buildTavern(p: Player): string {
  const why = buildWhy(p), spot = why ? undefined : spotBy(p);
  if (!spot) return why;
  if (!state.creative) for (const [k, n] of Object.entries(TAVERN_BUILD_COST)) state.stock[k as "gold"] -= n;
  const rec = raiseTavern(spot.x, spot.y);
  broadcastEvent("milestone", `${rec.name} opens its doors`);
  return "";
}
// The kitchen game's score (minigames/kitchen.ts): the day's best counts.
export function noteShift(x: number, y: number, score: number) {
  taverns();
  const t = ownTavern(x, y);
  if (t) t.shift = Math.max(t.shift ?? 0, Math.round(score));
}

// ---- the window ----
function cardOf(p: Player, t: TavernRec): TavernCard {
  const level = levelOf(t.x, t.y), traffic = trafficAt(t.x, t.y), gold = TAVERN_ENLARGE_GOLD[level] ?? 0, near = tilesFrom(p, t.x, t.y) <= 3.4, tc = clanTownCenters()[0], shut = shutWhy(t);
  return {
    ...t, level, traffic, near, where: t.town ? `in ${sites.get(t.town)?.name ?? "a town"}` : tc && Math.hypot(tc.x - t.x, tc.y - t.y) <= 20 ? "in your town" : "by the road",
    kitchen: near ? "" : "Go to the tavern to work a shift", tonight: tavernEvening(t, traffic.total, level), ...(shut ? { shut } : {}),
    ...(level < TAVERN_MAX_LEVEL ? { enlarge: { gold, why: !state.creative && (state.stock.gold ?? 0) < gold ? `Needs ${gold} gold` : "" } } : {}),
  };
}
export function tavernView(p: Player, focus?: string): TavernView {
  const sale = nearestSale(p), tx = Math.floor((p.interior ? (p.interior.tx + 0.5) * TILE_SIZE : p.x) / TILE_SIZE), ty = Math.floor((p.interior ? (p.interior.ty + 0.5) * TILE_SIZE : p.y) / TILE_SIZE);
  return {
    gold: Math.floor(state.stock.gold ?? 0), taverns: taverns().map((t) => cardOf(p, t)), ...(focus ? { focus } : {}), here: { traffic: trafficAt(tx, ty), why: buildWhy(p) },
    ...(sale ? { sale: { x: sale.x, y: sale.y, town: sale.town, gold: sale.gold, traffic: sale.traffic, level: sale.level, why: sale.why, tiles: sale.tiles } } : {}),
  };
}
function openBooks(p: Player, x?: number, y?: number) { sendTo(p, { type: "tavern", view: tavernView(p, x === undefined ? undefined : `${x},${y}`) }); }

tavernHooks.open = openBooks;
tavernHooks.offer = (p, x, y) => {
  if (ownTavern(x, y) || (ownerAt(tileIndex(x, y)) === 0 && clanIdAtIndex(tileIndex(x, y)) === state.clan.id)) return "Show me the books of my house.";
  const sale = saleAt(p, x, y);
  return sale ? `Would you sell this house? (${sale.gold} gold)` : "";
};

export function handleTavern(p: Player, m: Record<string, unknown>) {
  const x = m.x as number, y = m.y as number, whole = Number.isInteger(x) && Number.isInteger(y), t = whole ? (taverns(), ownTavern(x, y)) : undefined;
  let why = "";
  if (m.op === "buy" && whole) why = buyTavern(p, x, y);
  else if (m.op === "build") why = buildTavern(p);
  else if (m.op === "enlarge" && t) {
    const e = cardOf(p, t).enlarge;
    if (!e) why = "It is as large as it gets";
    else if (e.why) why = e.why;
    else { if (!state.creative) state.stock.gold -= e.gold; buildingLevel.set(resourceKey(x, y), levelOf(x, y) + 1); broadcastEvent("upgrade", `${t.name} is larger now`); }
  } else if (m.op === "set" && t) {
    if (typeof m.price === "string" && Object.hasOwn(TAVERN_PRICES, m.price)) t.price = m.price as TavernRec["price"];
    if (typeof m.menu === "string" && Object.hasOwn(TAVERN_MENUS, m.menu)) t.menu = m.menu as TavernRec["menu"];
    const name = cleanTavernName(m.name);
    if (name) t.name = name;
  } else if (m.op === "staff" && t && typeof m.role === "string" && Object.hasOwn(TAVERN_ROLES, m.role) && Number.isInteger(m.n)) t.staff[m.role as TavernRole] = Math.max(0, Math.min(TAVERN_ROLES[m.role as TavernRole].max, m.n as number));
  if (why) sendTo(p, { type: "event", category: "build", text: why });
  const built = m.op === "build" && !why ? state.progress.taverns!.at(-1) : undefined;
  openBooks(p, ...(built ? [built.x, built.y] as const : whole ? [x, y] as const : []));
}
