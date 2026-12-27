// visitors.ts: worker shops phase B (docs/colony2d/PLAN-worker-shops.md "Phase B"; WORKER-SHOPS-2026-12-04.md). Folk from
// nearby settlements (and travelling traders) walk in by day, browse a few of a clan's stores (shops.ts storeShelf /
// sellFromColonyStore: goods leave the stockpile, gold comes in), and walk home, or take a room at one of the clan's
// taverns for the night (lodging pays gold at each dawn, meals and ale extra) and shop again in the morning.
// Cheap by design: one decision per clan every VISITOR_DECIDE_SECONDS, a hard cap on visitors, ordinary mob movement
// (one path per leg, the long home <-> colony legs cached per day), state changes only on arrival; lodgers are records.
// Visitors walk from their home settlement and back as friendly movers: the clan's gates on "auto" open for them
// (combat.ts friendlyNearGate), a gate the player closed keeps them out (they wait, then go home).
import { COMMON_DISHES, type CommonDishId, DISHES } from "@colony/shared/cooking";
import type { ItemId } from "@colony/shared/progression";
import type { TradeGood } from "@colony/shared/protocol";
import { dishKnown } from "./progression.js";
import { fameChance, fameVisitors } from "./minigames/save.js";
import { TICK_RATE, TILE_SIZE, TileType, type MobKind } from "@colony/shared/protocol";
import {
  LODGING_GOLD, LODGING_MAX_NIGHTS, LODGING_ROOMS_PER_LEVEL, MEAL_GOLD, SHOP_DEFAULT_RESERVE, SHOP_ITEM_RESERVE, SHOP_TRADE_BY_TILE,
  VISITOR_BASE_CAP, VISITOR_BROWSE_SECONDS, VISITOR_BUDGET, VISITOR_BUY_CHANCE, VISITOR_DECIDE_SECONDS, VISITOR_DETOUR, VISITOR_GATE_WAIT_SECONDS, VISITOR_ROUTE_CACHE_MAX, VISITOR_SPEED, VISITOR_VIEW_TILES,
  VISITOR_FAR_TILES, VISITOR_HARD_CAP, VISITOR_LATE_FRACTION, VISITOR_RANGE_TILES, VISITOR_SPAWN_CHANCE, VISITOR_STORES, VISITOR_TIER_WEIGHT,
  VISITOR_TRADER_CHANCE,
} from "@colony/shared/shops";
import { itemCount, takeItem } from "./items.js";
import { gameDay } from "./today.js";
import type { Mob, SiteState, TileCoord, TownCenter } from "./types.js";
import { mobs, players, raidGroups, sites, state } from "./state.js";
import { getBuildingLevel, inBounds, isNightNow, ownerAt, tileIndex, dayTicksAt } from "./tiles.js";
import { tileIndicesOf } from "./chunks.js";
import { findAdjacentWalkable, isWalkableTile } from "./pathfinding.js";
import { clanById, clanIdAtIndex, forEachClan, townCentersOfClan, withClan } from "./clans.js";
import { standingTown, tierOf } from "./diplomacy.js";
import { isDuskNow } from "./structures.js";
import { spawnGuardian } from "./worldgen.js";
import { despawnMob } from "./tactics.js";
import { advanceAlongPath, findPath } from "./pathfinding.js";
import { tileOfPixel } from "./tiles.js";
import { MOB_KIND_CONFIG } from "./constants.js";
import { broadcastEvent } from "./net.js";

import { noteStoreIncome, sellFromColonyStore, storeShelf } from "./shops.js";
import { festivalOf } from "./festivals.js";
import { GAME_DAY_TICKS } from "./constants.js";

// A visitor asleep at a tavern (no body until it leaves in the morning).
export interface Lodger {
  id: string;
  clan: number;
  tavern: string;
  from: string;
  fromName: string;
  trader: boolean;
  budget: number;
  spent: number;
  nights: number;
  paidDay: number;
  exitX: number;
  exitY: number;
}

const active = new Set<string>();
let lodgers: Lodger[] = [];
let nextDecideTick = 0;
let lastDay = -1;

const xyKey = (x: number, y: number) => `${x},${y}`;
const keyXY = (k: string) => k.split(",").map(Number) as [number, number];
const rnd = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1));

// Living visitors of a clan (prunes bodies that are gone).
export function visitorsOf(clan: number): Mob[] {
  const out: Mob[] = [];
  for (const id of active) {
    const m = mobs.get(id);
    if (!m?.visitor || m.hp <= 0) { active.delete(id); continue; }
    if (m.visitor.clan === clan) out.push(m);
  }
  return out;
}
export const lodgersOf = (clan: number) => lodgers.filter((l) => l.clan === clan);

// The clan's store anchors with something on the shelf (runs in the clan's context).
function openStores(clan: number): [number, number][] {
  const out: [number, number][] = [];
  for (const t of Object.keys(SHOP_TRADE_BY_TILE).map(Number) as TileType[]) {
    for (const i of tileIndicesOf(t)) {
      if (ownerAt(i) !== 0 || clanIdAtIndex(i) !== clan) continue;
      const x = i % state.WORLD_TILES_X, y = Math.floor(i / state.WORLD_TILES_X);
      if ((storeShelf(x, y)?.entries.length ?? 0) > 0) out.push([x, y]);
    }
  }
  return out;
}

// ---- taverns ----
function taverns(clan: number): { key: string; level: number; rooms: number }[] {
  const out: { key: string; level: number; rooms: number }[] = [];
  for (const i of tileIndicesOf(TileType.Tavern)) {
    if (ownerAt(i) !== 0 || clanIdAtIndex(i) !== clan) continue;
    const x = i % state.WORLD_TILES_X, y = Math.floor(i / state.WORLD_TILES_X);
    const level = Math.max(1, Math.min(3, getBuildingLevel(x, y)));
    out.push({ key: xyKey(x, y), level, rooms: level * LODGING_ROOMS_PER_LEVEL });
  }
  return out;
}
function occupancy(key: string): number {
  let n = lodgers.filter((l) => l.tavern === key).length;
  for (const id of active) if (mobs.get(id)?.visitor?.tavern === key) n++;
  return n;
}
// A tavern of the clan with a free room (the best first), or null.
export function freeTavern(clan: number): { key: string; level: number; rooms: number } | null {
  return taverns(clan).sort((a, b) => b.level - a.level).find((t) => occupancy(t.key) < t.rooms) ?? null;
}
// Food and ale above their reserves (runs in the clan's context): a better stay.
const wellStocked = () => (itemCount("bread") > SHOP_ITEM_RESERVE || (state.stock.meat ?? 0) > SHOP_DEFAULT_RESERVE.meat || (state.stock.grain ?? 0) >= SHOP_DEFAULT_RESERVE.grain + 2) && itemCount("ale") > SHOP_ITEM_RESERVE;

// ---- how many may come ----
function sourcesFor(clan: number, tc: TownCenter): { s: SiteState; w: number; d: number }[] {
  const out: { s: SiteState; w: number; d: number }[] = [];
  for (const s of sites.values()) {
    if (!standingTown(s) || s.provoked || s.threat) continue;
    const tier = tierOf(clan, s);
    if (tier === "hostile" || tier === "wary") continue;
    const d = Math.hypot(s.keepX - tc.x, s.keepY - tc.y);
    if (d <= VISITOR_RANGE_TILES) out.push({ s, w: VISITOR_TIER_WEIGHT[tier], d });
  }
  return out;
}
function roadNear(tc: TownCenter): boolean {
  for (let y = tc.y - 3; y <= tc.y + 3; y++) for (let x = tc.x - 3; x <= tc.x + 3; x++) {
    if (!inBounds(x, y)) continue;
    const t = state.tiles[tileIndex(x, y)];
    if (t === TileType.Road || t === TileType.CobbleRoad) return true;
  }
  return false;
}
// Better relations, a road at the Town Center, a festival / market day and a good tavern bring more.
export function visitorCap(clan: number, tc: TownCenter, sources: { w: number }[]): number {
  let cap = VISITOR_BASE_CAP + Math.floor(sources.reduce((a, b) => a + b.w, 0));
  if (roadNear(tc)) cap++;
  if (festivalOf(clan)) cap += 2;
  if (taverns(clan).some((t) => t.level >= 2) && withClan(clanById(clan), wellStocked)) cap++;
  // Q7b.2: the tavern's good name.
  cap += withClan(clanById(clan), fameVisitors);
  return sources.length ? Math.min(VISITOR_HARD_CAP, cap) : 0;
}

// ---- the per-tick entry (sim.ts) ----
export function updateVisitors() {
  const day = gameDay();
  if (lastDay < 0) lastDay = day;
  if (day !== lastDay) {
    lastDay = day;
    lodgersDawn();
  }
  if (state.cycleTick < nextDecideTick) return;
  nextDecideTick = state.cycleTick + VISITOR_DECIDE_SECONDS * TICK_RATE;
  forEachClan((clan) => decide(clan.id));
}

const dayFraction = () => (state.cycleTick % GAME_DAY_TICKS) / Math.max(1, dayTicksAt());

function decide(clan: number) {
  if (isNightNow() || isDuskNow() || raidGroups.size > 0) return;
  const tc = townCentersOfClan(clan).find((t) => (t.clan ?? 0) === clan) ?? townCentersOfClan(clan)[0];
  if (!tc) return;
  const sources = sourcesFor(clan, tc);
  if (visitorsOf(clan).length >= visitorCap(clan, tc, sources)) return;
  if (Math.random() > VISITOR_SPAWN_CHANCE * withClan(clanById(clan), fameChance)) return;
  spawnVisitor(clan, tc, sources);
}

// Where a visitor sets out from and comes home to: the home settlement's yard post nearest the colony (its gates sit
// on the yard posts), else a walkable tile by its keep.
export function homeTile(s: SiteState, tc: { x: number; y: number }): { x: number; y: number } | null {
  let best: { x: number; y: number } | null = null;
  let bd = Infinity;
  for (const i of s.posts) {
    const x = i % state.WORLD_TILES_X, y = Math.floor(i / state.WORLD_TILES_X);
    const d = Math.hypot(x - tc.x, y - tc.y);
    if (d < bd && isWalkableTile(x, y)) { bd = d; best = { x, y }; }
  }
  return best ?? findAdjacentWalkable(s.keepX, s.keepY);
}

// One visitor from a weighted source; null when nobody can come (no open store, no source, no room for one who needs it).
export function spawnVisitor(clan: number, tc: TownCenter, sources = sourcesFor(clan, tc), opts: { trader?: boolean } = {}): Mob | null {
  if (!sources.length) return null;
  const stores = openStores(clan);
  if (!stores.length) return null;
  let r = Math.random() * sources.reduce((a, b) => a + b.w, 0);
  const src = sources.find((x) => (r -= x.w) < 0) ?? sources[0];
  const late = dayFraction() > VISITOR_LATE_FRACTION;
  const home = homeTile(src.s, tc);
  if (!home) return null;
  // Can it walk in, shop and walk home by daylight? If not it needs a room (none free: it does not set out).
  const tripTicks = (2 * src.d * VISITOR_DETOUR * TILE_SIZE) / (MOB_KIND_CONFIG.townFarmer.speed * VISITOR_SPEED) * TICK_RATE + VISITOR_STORES * 15 * TICK_RATE;
  const daylight = Math.max(0, dayTicksAt() - (state.cycleTick % GAME_DAY_TICKS));
  const wantsRoom = late || src.d > VISITOR_FAR_TILES || tripTicks > daylight;
  if (wantsRoom && (late || tripTicks > daylight) && !freeTavern(clan)) return null;
  const entry = home;
  const trader = opts.trader ?? Math.random() < VISITOR_TRADER_CHANCE;
  const [b0, b1] = trader ? VISITOR_BUDGET.trader : VISITOR_BUDGET.villager;
  const budget = rnd(b0, b1);
  const picks = stores.sort((a, b) => Math.hypot(a[0] - entry.x, a[1] - entry.y) - Math.hypot(b[0] - entry.x, b[1] - entry.y)).slice(0, VISITOR_STORES * 2)
    .sort(() => Math.random() - 0.5).slice(0, VISITOR_STORES).map(([x, y]) => xyKey(x, y));
  const m = spawnGuardian((trader ? "townHerald" : "townFarmer") as MobKind, entry, src.s.id, "fort", false);
  m.passive = true;
  const exit = { x: (entry.x + 0.5) * TILE_SIZE, y: (entry.y + 0.5) * TILE_SIZE };
  m.visitor = { clan, from: src.s.id, fromName: src.s.name, trader, budget, spent: 0, stores: picks, leg: "in", untilTick: 0, goalX: exit.x, goalY: exit.y, exitX: exit.x, exitY: exit.y, wantsRoom, bornTick: state.cycleTick };
  // One who wants a room books it now (so the rooms are never over-promised); none free: home before dusk.
  if (wantsRoom) m.visitor.tavern = freeTavern(clan)?.key;
  active.add(m.id);
  nextLeg(m);
  return m;
}

// Walkable tile beside a building's anchor, as a pixel goal.
function doorOf(key: string): { x: number; y: number } | null {
  const [x, y] = keyXY(key);
  const d = inBounds(x, y) ? findAdjacentWalkable(x, y) : null;
  return d ? { x: (d.x + 0.5) * TILE_SIZE, y: (d.y + 0.5) * TILE_SIZE } : null;
}

// Pick the next leg: the next store, else a room (if it wants one and there is one), else home.
function nextLeg(m: Mob) {
  const v = m.visitor!;
  const closing = isDuskNow() || isNightNow();
  while (!closing && v.stores.length && v.budget - v.spent >= 1) {
    const door = doorOf(v.stores[0]);
    if (door) return Object.assign(v, { leg: "in", goalX: door.x, goalY: door.y });
    v.stores.shift();
  }
  v.stores = [];
  if (v.wantsRoom || closing) {
    const t = v.tavern ? { key: v.tavern } : freeTavern(v.clan);
    const door = t ? doorOf(t.key) : null;
    if (t && door) return Object.assign(v, { leg: "lodge", tavern: t.key, goalX: door.x, goalY: door.y });
  }
  Object.assign(v, { leg: "out", tavern: undefined, goalX: v.exitX, goalY: v.exitY });
}

// Long legs (home <-> the colony) are planned once and kept for the day; short ones (store to store) use the path cache.
const routes = new Map<string, { day: number; path: TileCoord[] | null }>();
function routeTo(from: TileCoord, to: TileCoord): TileCoord[] | null {
  const k = `${tileIndex(from.x, from.y)}>${tileIndex(to.x, to.y)}`;
  const day = gameDay();
  const hit = routes.get(k);
  if (hit && hit.day === day && hit.path) return hit.path.slice();
  const prev = state.hostileMover;
  state.hostileMover = false;
  let path: TileCoord[] | null;
  try { path = findPath(from, to); } finally { state.hostileMover = prev; }
  if (path && path.length > 30) {
    if (routes.size >= VISITOR_ROUTE_CACHE_MAX) routes.clear();
    routes.set(k, { day, path: path.slice() });
  }
  return path;
}

// Out of every player's sight (a lost visitor may only vanish then).
function unseen(m: Mob): boolean {
  for (const p of players.values()) if (!p.dead && Math.hypot(p.x - m.x, p.y - m.y) <= VISITOR_VIEW_TILES * TILE_SIZE) return false;
  return true;
}

// A gate that will not let it through (closed by the player): wait a little, then give up and go home.
function blocked(m: Mob) {
  const v = m.visitor!;
  v.blockedSince ??= state.cycleTick;
  if (state.cycleTick - v.blockedSince < VISITOR_GATE_WAIT_SECONDS * TICK_RATE || v.leg === "out") return;
  v.blockedSince = undefined;
  v.gaveUp = true;
  v.stores = [];
  v.wantsRoom = false;
  v.tavern = undefined;
  Object.assign(v, { leg: "out", goalX: v.exitX, goalY: v.exitY });
  m.path = [];
  m.repathCooldown = 0;
}

// sim.ts: instead of updateMob for a visitor (runs as a friendly mover: gates on "auto" let it through).
export function updateVisitor(m: Mob, dt: number) {
  const v = m.visitor!;
  const now = state.cycleTick;
  if (m.hp <= 0) return leave(m);
  if (now - v.bornTick > GAME_DAY_TICKS * 1.5 && (now % TICK_RATE === 0) && unseen(m)) return leave(m);
  if (v.leg === "browse") {
    if (now < v.untilTick) return;
    shopAt(m, v.stores.shift()!);
    return nextLeg(m);
  }
  if (Math.hypot(v.goalX - m.x, v.goalY - m.y) <= TILE_SIZE * 0.9) {
    m.path = [];
    if (v.leg === "in") return Object.assign(v, { leg: "browse", untilTick: now + VISITOR_BROWSE_SECONDS * TICK_RATE });
    if (v.leg === "lodge") return takeRoom(m);
    return leave(m);
  }
  // Dusk: whoever is still shopping heads for a room or home (checked twice a second, not every tick).
  if (v.leg === "in" && now % (TICK_RATE / 2) === 0 && (isDuskNow() || isNightNow())) {
    v.stores = [];
    nextLeg(m);
    m.path = [];
  }
  const prev = state.hostileMover;
  state.hostileMover = false;
  try {
    if (m.path.length === 0) {
      if (m.repathCooldown > 0) { m.repathCooldown--; return; }
      m.repathCooldown = TICK_RATE;
      const path = routeTo(tileOfPixel(m.x, m.y), tileOfPixel(v.goalX, v.goalY));
      if (!path || path.length === 0) return blocked(m);
      m.path = path;
    }
    advanceAlongPath(m, dt, m.speed * VISITOR_SPEED);
    // The path was dropped in front of a gate that closed on it: wait there, replanning once a second.
    if (m.path.length === 0 && Math.hypot(v.goalX - m.x, v.goalY - m.y) > TILE_SIZE * 0.9) blocked(m);
    else v.blockedSince = undefined;
  } finally {
    state.hostileMover = prev;
  }
}

// Gates (combat.ts friendlyNearGate): a visitor from a settlement at Neutral or better, or a travelling trader, is a
// friend at the clan's gates.
export function visitorWelcome(m: Mob): boolean {
  const v = m.visitor;
  if (!v || m.hp <= 0) return false;
  if (v.trader) return true;
  const s = sites.get(v.from);
  if (!s || !standingTown(s)) return false;
  const tier = tierOf(v.clan, s);
  return tier !== "hostile" && tier !== "wary";
}

// Buys at one store (runs in the store's clan context): each row on the shelf, a chance by the price setting's speed.
function shopAt(m: Mob, key: string) {
  const v = m.visitor!;
  const [x, y] = keyXY(key);
  withClan(clanById(v.clan), () => {
    const shelf = storeShelf(x, y);
    if (!shelf) return;
    let first = true;
    for (const row of shelf.entries.sort(() => Math.random() - 0.5)) {
      if (Math.random() >= VISITOR_BUY_CHANCE * shelf.speed) continue;
      const want = rnd(1, 4) * (v.trader ? 3 : 1);
      const n = Math.min(want, row.qty, Math.floor((v.budget - v.spent) / Math.max(0.01, row.unit)));
      if (n <= 0) continue;
      const sale = sellFromColonyStore(x, y, row.entry.key, n, 1, `Visitor from ${v.fromName}`, first);
      if (sale.qty > 0) first = false;
      v.spent += sale.gold;
    }
  });
}

function leave(m: Mob) {
  const v = m.visitor!;
  active.delete(m.id);
  despawnMob(m);
  if (v.spent > 0) withClan(clanById(v.clan), () => broadcastEvent("build", `A ${v.trader ? "travelling trader" : "visitor"} from ${v.fromName} spent ${v.spent} gold at your stores`));
}

// Into a room (the body goes; the lodger record stays until it leaves in the morning).
function takeRoom(m: Mob) {
  const v = m.visitor!;
  const t = taverns(v.clan).find((x) => x.key === v.tavern);
  if (!t || lodgers.filter((l) => l.tavern === t.key).length >= t.rooms) {
    Object.assign(v, { tavern: undefined, wantsRoom: false });
    return nextLeg(m);
  }
  const nights = Math.min(LODGING_MAX_NIGHTS, 1 + (t.level >= 2 ? 1 : 0) + (withClan(clanById(v.clan), wellStocked) ? 1 : 0));
  lodgers.push({ id: m.id, clan: v.clan, tavern: t.key, from: v.from, fromName: v.fromName, trader: v.trader, budget: v.budget, spent: v.spent, nights, paidDay: gameDay(), exitX: v.exitX, exitY: v.exitY });
  active.delete(m.id);
  despawnMob(m);
}

// Q7.1: the tavern cooks the dearest dish of the recipe book the stores can spare; the guest pays its price. It is made from
// the goods, for the guest alone: the soldiers' dishes are left, and nobody of yours gains by it.
export function tavernDish(): number {
  const spare = (id: CommonDishId) =>
    Object.entries(DISHES[id].items ?? {}).every(([k, n]) => itemCount(k as ItemId) >= n + SHOP_ITEM_RESERVE) &&
    Object.entries(DISHES[id].stock ?? {}).every(([k, n]) => (state.stock[k as TradeGood] ?? 0) >= n + SHOP_DEFAULT_RESERVE[k as TradeGood]);
  const id = COMMON_DISHES.filter((d) => dishKnown(d) && spare(d)).sort((a, b) => DISHES[b].price! - DISHES[a].price!)[0];
  if (!id) return 0;
  for (const [k, n] of Object.entries(DISHES[id].items ?? {})) takeItem(k as ItemId, n);
  for (const [k, n] of Object.entries(DISHES[id].stock ?? {})) state.stock[k as TradeGood] -= n;
  return DISHES[id].price!;
}
// Dawn: each lodger pays for every night spent since it last paid (once per night), with a meal and a mug of ale when
// the colony has them above their reserves; one whose stay is over comes out to shop, then goes home.
export function lodgersDawn() {
  const day = gameDay();
  const paid = new Map<number, number>();
  const stay: Lodger[] = [];
  for (const l of lodgers) {
    const [tx, ty] = keyXY(l.tavern);
    if (!inBounds(tx, ty) || state.tiles[tileIndex(tx, ty)] !== TileType.Tavern) continue;
    const level = Math.max(1, Math.min(3, getBuildingLevel(tx, ty)));
    const nights = Math.min(l.nights, Math.max(0, day - l.paidDay));
    if (nights > 0) {
      const gold = withClan(clanById(l.clan), () => {
        let g = 0;
        for (let i = 0; i < nights; i++) {
          let night = LODGING_GOLD[level - 1];
          const dish = tavernDish();
          if (dish) night += dish;
          else if (itemCount("bread") > SHOP_ITEM_RESERVE) { takeItem("bread", 1); night += MEAL_GOLD; }
          else if ((state.stock.meat ?? 0) > SHOP_DEFAULT_RESERVE.meat) { state.stock.meat -= 1; night += MEAL_GOLD; }
          else if ((state.stock.grain ?? 0) >= SHOP_DEFAULT_RESERVE.grain + 2) { state.stock.grain -= 2; night += MEAL_GOLD; }
          state.stock.gold = (state.stock.gold ?? 0) + night;
          noteStoreIncome(tx, ty, night, `Lodger from ${l.fromName}: a night${night > LODGING_GOLD[level - 1] ? " and a meal" : ""} (${night} gold)`);
          g += night + sellFromColonyStore(tx, ty, "ale", 1, 1, `Lodger from ${l.fromName}`).gold;
        }
        return g;
      });
      l.spent += gold;
      l.nights -= nights;
      l.paidDay = day;
      paid.set(l.clan, (paid.get(l.clan) ?? 0) + gold);
    }
    if (l.nights > 0) stay.push(l);
    else wakeLodger(l, tx, ty);
  }
  lodgers = stay;
  for (const [clan, gold] of paid) if (gold > 0) withClan(clanById(clan), () => broadcastEvent("build", `Lodgers at your tavern paid ${gold} gold (rooms, meals, ale)`));
}

// The morning after: out of the tavern, a look round the stores, then home.
function wakeLodger(l: Lodger, tx: number, ty: number) {
  const door = findAdjacentWalkable(tx, ty);
  const s = sites.get(l.from);
  if (!door || !s) return;
  const m = spawnGuardian((l.trader ? "townHerald" : "townFarmer") as MobKind, door, s.id, "fort", false);
  m.passive = true;
  const stores = withClan(clanById(l.clan), () => openStores(l.clan)).sort(() => Math.random() - 0.5).slice(0, VISITOR_STORES).map(([x, y]) => xyKey(x, y));
  m.visitor = { clan: l.clan, from: l.from, fromName: l.fromName, trader: l.trader, budget: l.budget + l.spent, spent: l.spent, stores, leg: "in", untilTick: 0, goalX: m.x, goalY: m.y, exitX: l.exitX, exitY: l.exitY, wantsRoom: false, bornTick: state.cycleTick };
  active.add(m.id);
  nextLeg(m);
}

// ---- saves (top-level `shops.lodgers`; visitors on the road ride on their mobs) ----
export function lodgersForSave(): Lodger[] {
  return lodgers.map((l) => ({ ...l }));
}
export function restoreVisitors(saved: unknown) {
  lodgers = Array.isArray(saved) ? (saved as Lodger[]).filter((l) => l && typeof l.id === "string" && typeof l.tavern === "string" && Number.isFinite(l.nights)).map((l) => ({ ...l })) : [];
  active.clear();
  for (const m of mobs.values()) if (m.visitor) active.add(m.id);
  nextDecideTick = 0;
  lastDay = -1;
}
