// ownWork.ts (F4, FIXES-2026-12-28): villagers with nothing to do see for themselves what the town is short of. A free
// villager without a building site, a field, animals or loose goods waiting goes out near its Town Center and brings
// home, by hand: food first while food is short (berries, fruit, mushrooms; fish where there is water), then wood, then
// stone. While food is short up to OWN_WORK.foodShare of them do so before anything else. They stop at a small store
// (OWN_WORK.want, a good deal over what a new town starts with): a camp, hut or quarry stays the way to more, and the woods round the town stay standing.
// Numbers set by hand (the Work tab in manual mode) decide the order for that person, and a 1 sends them out however
// full the store is. Work set off for a person (Work tab, strategy mode) is kept to, and a post or an order always comes first.
// Trips are runtime only: after a load everybody decides anew.
import { TICK_RATE, TILE_SIZE, TileType, isWaterTile } from "@colony/shared/protocol";
import type { WorkType } from "@colony/shared/work";
import type { Colonist } from "./types.js";
import { colonists, forageRegrow, reservedResourceTiles, state } from "./state.js";
import { COLONIST_SPEED, FORAGE_FRUIT_YIELD, FORAGE_REGROW_TICKS, FORAGE_RIPE_TO_PICKED } from "./constants.js";
import { advanceAlongPath, findAdjacentWalkable, findPath } from "./pathfinding.js";
import { inBounds, resourceKey, tileIndex, tileOfPixel } from "./tiles.js";
import { broadcastTileUpdate } from "./net.js";
import { setTile, tileIndicesOf } from "./chunks.js";
import { clanById, withClan } from "./clans.js";
import { landFish } from "./fishing.js";

// What the trips need from files that need work.ts themselves: handed over by work.ts, so this file stays out of the loop.
interface Links {
  chopTree(tx: number, ty: number): { wood: number; chops: number };
  releaseResourceReservation(c: Colonist): void;
  foodDaysNow(): number | null;
  isFreeVillager(c: Colonist): boolean;
  planForage(c: Colonist): { tx: number; ty: number; path: Colonist["path"] } | null;
  labourMult(c: Colonist): number;
}
let links: Links;
export const linkOwnWork = (l: Links) => { links = l; };

export const OWN_WORK = {
  // Days of food under which food comes first, and at which nobody goes out for it any more.
  foodLow: 4, foodEnough: 8, foodShare: 0.6,
  want: { wood: 200, rock: 150 },
  // How far from the Town Center they go (berries: as far as a Forager's Hut, 25), further for water.
  reachTiles: 25, waterTiles: 40,
  // Seconds at the spot: a bush, a catch, one stroke at a tree, a load of stone.
  seconds: { fruit: 4, fish: 28, stroke: 4, stone: 24 },
  fish: 2, stone: 2,
};
// On in the game; SWORN_OWN_WORK=0 leaves idle villagers idle (the older test suites count their stores that way).
export const ownWorkOn = () => process.env.SWORN_OWN_WORK !== "0" && !state.legacyStaff;

type Goal = "food" | "wood" | "stone";
type Kind = "fruit" | "fish" | "wood" | "stone";
interface Trip { kind: Kind; tx: number; ty: number; phase: "go" | "work" | "home"; ticks: number; load: number }
const trips = new Map<string, Trip>();
const TYPE: Record<Kind, WorkType> = { fruit: "hunting", fish: "hunting", wood: "woodcutting", stone: "mining" };
const LABEL: Record<Kind, string> = { fruit: "Picking fruit for the town", fish: "Fishing for the town", wood: "Cutting wood for the town", stone: "Gathering stone for the town" };

export const ownWorkType = (id: string): WorkType | undefined => { const t = trips.get(id); return t && TYPE[t.kind]; };
export const ownWorkLabel = (id: string): string | undefined => { const t = trips.get(id); return t && LABEL[t.kind]; };
export const hasOwnWork = (id: string) => trips.has(id);
export function resetOwnWork() { trips.clear(); needs.clear(); }

export function cancelOwnWork(c: Colonist) {
  if (!trips.delete(c.id)) return;
  links.releaseResourceReservation(c);
  c.targetResourceX = c.targetResourceY = -1;
  c.path = [];
  c.state = "idle";
}

// What a clan is short of, looked at once a second.
interface Needs { at: number; days: number; hands: number }
const needs = new Map<number, Needs>();
function needsOf(clan: number): Needs {
  const had = needs.get(clan);
  if (had && state.cycleTick >= had.at && state.cycleTick - had.at < TICK_RATE) return had;
  let hands = 0;
  for (const c of colonists.values()) if ((c.clan ?? 0) === clan && links.isFreeVillager(c)) hands++;
  const n = { at: state.cycleTick, days: withClan(clanById(clan), () => links.foodDaysNow()) ?? Infinity, hands };
  needs.set(clan, n);
  return n;
}
export const foodShort = (clan: number) => ownWorkOn() && needsOf(clan).days < OWN_WORK.foodLow;
// Food is short and too few are out for it: before any other work.
export function foodCallsFirst(clan: number): boolean {
  if (!foodShort(clan)) return false;
  let out = 0;
  for (const [id, t] of trips) if ((t.kind === "fruit" || t.kind === "fish") && (colonists.get(id)?.clan ?? 0) === clan) out++;
  return out < Math.ceil(needsOf(clan).hands * OWN_WORK.foodShare);
}

function goals(clan: number): Goal[] {
  const n = needsOf(clan), out: Goal[] = [];
  if (foodCallsFirst(clan)) out.push("food");
  const short = ([["wood", state.stock.wood / OWN_WORK.want.wood], ["stone", state.stock.rock / OWN_WORK.want.rock]] as [Goal, number][])
    .filter(([, f]) => f < 1);
  // Wood before stone, unless stone is far scarcer.
  if (short.length === 2 && short[1][1] < short[0][1] - 0.5) short.reverse();
  out.push(...short.map(([g]) => g));
  if (!out.includes("food") && n.days < OWN_WORK.foodEnough) out.push("food");
  return out;
}

const cheb = (ax: number, ay: number, bx: number, by: number) => Math.max(Math.abs(ax - bx), Math.abs(ay - by));

// The nearest reachable spot of these tiles round the villager's Town Center.
function nearest(c: Colonist, tiles: readonly TileType[], reach = OWN_WORK.reachTiles): { tx: number; ty: number; path: Colonist["path"] } | null {
  const spots: { tx: number; ty: number; d: number }[] = [];
  for (const t of tiles) for (const i of tileIndicesOf(t)) {
    const tx = i % state.WORLD_TILES_X, ty = Math.floor(i / state.WORLD_TILES_X);
    if (cheb(tx, ty, c.postX, c.postY) > reach || reservedResourceTiles.has(resourceKey(tx, ty))) continue;
    spots.push({ tx, ty, d: (tx + 0.5 - c.x / TILE_SIZE) ** 2 + (ty + 0.5 - c.y / TILE_SIZE) ** 2 });
  }
  spots.sort((a, b) => a.d - b.d);
  const from = tileOfPixel(c.x, c.y);
  for (const s of spots.slice(0, 6)) {
    const at = findAdjacentWalkable(s.tx, s.ty), path = at ? findPath(from, at) : null;
    if (path) return { tx: s.tx, ty: s.ty, path };
  }
  return null;
}
const WATER = (Object.values(TileType).filter((t) => typeof t === "number") as TileType[]).filter((t) => isWaterTile(t));

function plan(c: Colonist, goal: Goal, allowed: (t: WorkType) => boolean): (Trip & { path: Colonist["path"] }) | null {
  const trip = (kind: Kind, s: { tx: number; ty: number; path: Colonist["path"] } | null) => s && { kind, tx: s.tx, ty: s.ty, path: s.path, phase: "go" as const, ticks: 0, load: 0 };
  if (goal === "wood") return allowed("woodcutting") ? trip("wood", nearest(c, [TileType.Tree])) : null;
  if (goal === "stone") return allowed("mining") ? trip("stone", nearest(c, [TileType.Rock])) : null;
  if (!allowed("hunting")) return null;
  return trip("fruit", links.planForage(c)) ?? trip("fish", nearest(c, WATER, OWN_WORK.waterTiles));
}

// Sends an idle villager out for what the town needs most. True: it is on its way.
export function startOwnWork(c: Colonist, allowed: (t: WorkType) => boolean, byHand?: (t: WorkType) => number): boolean {
  if (!ownWorkOn()) return false;
  const list = goals(c.clan ?? 0);
  if (byHand) {
    const at = (g: Goal) => byHand(g === "food" ? "hunting" : g === "wood" ? "woodcutting" : "mining");
    for (const g of ["food", "wood", "stone"] as const) if (at(g) === 1 && !list.includes(g)) list.push(g);
    list.sort((a, b) => at(a) - at(b));
  }
  for (const g of list) {
    const t = plan(c, g, allowed);
    if (!t) continue;
    const { path, ...trip } = t;
    trips.set(c.id, trip);
    // Water takes any number of anglers; a plant, a tree and a rock one person each.
    if (t.kind !== "fish") reservedResourceTiles.set(resourceKey(t.tx, t.ty), c.id);
    c.targetResourceX = t.tx;
    c.targetResourceY = t.ty;
    c.path = path;
    return true;
  }
  return false;
}

const secondsOf = (t: Trip) => OWN_WORK.seconds[t.kind === "wood" ? "stroke" : t.kind];
const standing = (t: Trip): boolean => {
  const tile = state.tiles[tileIndex(t.tx, t.ty)] as TileType;
  return t.kind === "fruit" ? FORAGE_RIPE_TO_PICKED[tile] !== undefined : t.kind === "fish" ? isWaterTile(tile) : tile === (t.kind === "wood" ? TileType.Tree : TileType.Rock);
};

// One tick of the trip. False: it is over (or could not go on) and the villager decides anew.
export function stepOwnWork(c: Colonist, dt: number): boolean {
  const t = trips.get(c.id);
  if (!t) return false;
  const at = tileOfPixel(c.x, c.y);
  if (t.phase === "home") {
    c.state = "toPost";
    advanceAlongPath(c, dt, COLONIST_SPEED);
    if (c.path.length > 0) return true;
    if (cheb(at.x, at.y, c.postX, c.postY) > 3 && !walkTo(c, c.postX, c.postY)) return end(c);
    if (c.path.length > 0) return true;
    if (t.kind === "wood") state.stock.wood += t.load;
    else if (t.kind === "stone") state.stock.rock += t.load;
    else if (t.kind === "fruit") state.stock.fruit += t.load;
    else landFish(t.tx, t.ty, t.load, 0);
    return end(c);
  }
  if (!inBounds(t.tx, t.ty) || !standing(t)) return end(c);
  if (t.phase === "go") {
    c.state = "toResource";
    advanceAlongPath(c, dt, COLONIST_SPEED);
    if (c.path.length > 0) return true;
    // Called away (night, a meal): the way there again.
    if (cheb(at.x, at.y, t.tx, t.ty) > 1) return walkTo(c, t.tx, t.ty) && c.path.length > 0 ? true : end(c);
    t.phase = "work";
    t.ticks = Math.round(secondsOf(t) * TICK_RATE);
    return true;
  }
  if (cheb(at.x, at.y, t.tx, t.ty) > 1) return end(c);
  c.state = "gathering";
  t.ticks -= links.labourMult(c);
  if (t.ticks > 0) return true;
  if (t.kind === "wood") {
    const hit = links.chopTree(t.tx, t.ty);
    if (!hit.wood && hit.chops > 0) {
      t.ticks = Math.round(secondsOf(t) * TICK_RATE);
      return true;
    }
    t.load = hit.wood;
  } else if (t.kind === "fruit") {
    const i = tileIndex(t.tx, t.ty), ripe = state.tiles[i] as TileType, picked = FORAGE_RIPE_TO_PICKED[ripe]!;
    setTile(i, picked);
    broadcastTileUpdate(t.tx, t.ty, picked);
    forageRegrow.set(i, FORAGE_REGROW_TICKS);
    t.load = FORAGE_FRUIT_YIELD[ripe] ?? 0;
  } else t.load = t.kind === "fish" ? OWN_WORK.fish : OWN_WORK.stone;
  links.releaseResourceReservation(c);
  c.targetResourceX = c.targetResourceY = -1;
  t.phase = "home";
  walkTo(c, c.postX, c.postY);
  return true;
}
function walkTo(c: Colonist, x: number, y: number): boolean {
  const to = findAdjacentWalkable(x, y), path = to ? findPath(tileOfPixel(c.x, c.y), to) : null;
  c.path = path ?? [];
  return !!path;
}
function end(c: Colonist): false {
  cancelOwnWork(c);
  return false;
}
export function pruneOwnWork() {
  for (const id of trips.keys()) if (!colonists.has(id)) trips.delete(id);
}
