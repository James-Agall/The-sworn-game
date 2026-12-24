// Battle tactics step 4 (PLAN-local-llm-npcs.md Phase 4b): colony-assault tactics, picked once per nightly raid
// when it spawns (raids.ts spawnRaid), in code. They only set the raid groups' march objective (RaidGroup.objective,
// the same lever the model's target choice uses, raidStrategy.ts); everything after contact is the ordinary fight.
//   diversion: 2+ groups and an outlying building (barn, market, smithy) guarded less than the Town Center: the
//     smallest group marches on it to pull the defenders out; the main group (the horde) still goes for the Town Center.
//   siege / starve: the Town Center is walled (SIEGE_MIN_WALLS wall / gate tiles within SIEGE_WALL_TILES) and an
//     outlying building stands outside those walls: no group assaults the walls; they all go for the outside
//     buildings (the farms first), to starve the colony. What that costs the town is only the food it can no longer
//     reach: fields raiders hold or cut off from their Barn stand still, the rest and the stores go on (economy.ts
//     markCutOffFields, Q2.2).
//   pitched (none of these, or easy difficulty): every group on the Town Center, as before.
// Then (Q2.6, not on easy) against a walled Town Center every group left marching on it marches on the walls' weak
// point instead (weakPoint.ts pickWeakPoint: a gap, else the wall / gate cheapest to break).
// Only a building the raiders can walk to; a Blood Night keeps its own theme.
import { TileType, isGateTile } from "@colony/shared/protocol";
import { isWallTile } from "../buildingTiles.js";
import { state } from "../state.js";

import { findAdjacentWalkable, findPath, isWalkableTile } from "../pathfinding.js";
import { raidTargets, type RaidTarget } from "../raidStrategy.js";
import { townCentersOfClan } from "../clans.js";
import { inBounds, tileIndex } from "../tiles.js";
import type { RaidGroup, TileCoord } from "../types.js";
import { pickWeakPoint, weakSpots, type BreachJudge, type WeakPoint, type WeakSpot } from "./weakPoint.js";

export const SIEGE_WALL_TILES = 12;
export const SIEGE_MIN_WALLS = 24;
// One night in three (James 2026-12-09), only against a building guarded less than the Town Center, and only part of
// the raid goes: the horde keeps testing the walls.
export const SIEGE_CHANCE = 1 / 3;
export type AssaultPick = { id: "pitched" | "diversion" | "siege"; reason: string };
// Every raid's pick (tests and the debug log read it).
export const assaultLog: { tick: number; raidId: string; pick: AssaultPick; weak?: WeakPoint[] }[] = [];

const wallish = (x: number, y: number) => {
  if (!inBounds(x, y)) return false;
  const t = state.tiles[tileIndex(x, y)] as TileType;
  return isWallTile(t) || isGateTile(t);
};
function wallsAround(c: TileCoord): number {
  let n = 0;
  for (let dy = -SIEGE_WALL_TILES; dy <= SIEGE_WALL_TILES; dy++) for (let dx = -SIEGE_WALL_TILES; dx <= SIEGE_WALL_TILES; dx++) if (wallish(c.x + dx, c.y + dy)) n++;
  return n;
}
// A wall or gate on the straight line between two tiles (ends excluded): b is outside the walls round a.
function wallBetween(a: TileCoord, b: TileCoord): boolean {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 2);
  for (let i = 1; i < n; i++) {
    const x = Math.round(a.x + ((b.x - a.x) * i) / n), y = Math.round(a.y + ((b.y - a.y) * i) / n);
    if ((x !== b.x || y !== b.y) && wallish(x, y)) return true;
  }
  return false;
}
const homeOf = (g: RaidGroup) => g.homes.values().next().value as TileCoord | undefined;
// Bounded: the search stays in the box round the two ends (REACH_BOX_TILES margin), each (home, target) once per pick.
const REACH_BOX_TILES = 24;
const reachCache = new Map<string, boolean>();
function reachable(g: RaidGroup, t: RaidTarget): boolean {
  const from = homeOf(g);
  const beside = findAdjacentWalkable(t.x, t.y);
  if (!from || !beside) return false;
  const key = `${from.x},${from.y}>${beside.x},${beside.y}`;
  let ok = reachCache.get(key);
  if (ok === undefined) {
    const x0 = Math.min(from.x, beside.x) - REACH_BOX_TILES, x1 = Math.max(from.x, beside.x) + REACH_BOX_TILES;
    const y0 = Math.min(from.y, beside.y) - REACH_BOX_TILES, y1 = Math.max(from.y, beside.y) + REACH_BOX_TILES;
    ok = !!findPath(from, beside, (x, y) => x < x0 || x > x1 || y < y0 || y > y1);
    reachCache.set(key, ok);
  }
  return ok;
}
function aim(g: RaidGroup, t: RaidTarget) {
  g.objective = { x: t.x, y: t.y, tile: state.tiles[tileIndex(t.x, t.y)] };
}

// breach: the mobs' breach rules (raids.ts passes combat.ts's); without them only a gap is a weak point.
export function pickRaidAssault(groups: RaidGroup[], clan: number, raidId: string, random: () => number = Math.random, breach?: BreachJudge): AssaultPick {
  // Raiders' routes: the colony's gates are shut to them (hostileMover).
  const prevMover = state.hostileMover;
  state.hostileMover = true;
  reachCache.clear();
  let pick: AssaultPick;
  let weak: WeakPoint[] = [];
  try {
    pick = choose(groups, clan, random);
    weak = aimAtWeakPoint(groups, clan, random, breach);
  } finally {
    state.hostileMover = prevMover;
    reachCache.clear();
  }
  if (pick.id !== "pitched") for (const g of groups) g.assaultPlanned = true;
  assaultLog.push({ tick: state.cycleTick, raidId, pick, ...(weak.length ? { weak } : {}) });
  if (assaultLog.length > 50) assaultLog.shift();
  return pick;
}

function aimAtWeakPoint(groups: RaidGroup[], clan: number, random: () => number, breach?: BreachJudge): WeakPoint[] {
  const tc = townCentersOfClan(clan)[0];
  if (state.difficulty === "easy" || !tc || wallsAround(tc) < SIEGE_MIN_WALLS) return [];
  const out: WeakPoint[] = [];
  for (const g of groups) {
    const from = homeOf(g);
    const w = !g.objective && from ? pickWeakPoint(from, tc, SIEGE_WALL_TILES, random, breach) : null;
    if (!w) continue;
    g.objective = { x: w.x, y: w.y, tile: state.tiles[tileIndex(w.x, w.y)], at: w.at, breach: true };
    out.push(w);
  }
  return out;
}

// Q4.14: where a night raid may strike the clan's walls (aimAtWeakPoint's own rules), for raids gathering anywhere round
// `box` (raids.ts raidBox); `why` = no raid goes for the walls.
export function colonyWeakSpots(clan: number, box: { x0: number; y0: number; x1: number; y1: number }, judge: BreachJudge): { spots: WeakSpot[]; why?: string } {
  const tc = townCentersOfClan(clan)[0];
  if (!tc) return { spots: [], why: "No Town Center to defend" };
  if (state.difficulty === "easy") return { spots: [], why: "On Easy, raiders do not look for weak points" };
  if (wallsAround(tc) < SIEGE_MIN_WALLS) return { spots: [], why: `Too few walls round the Town Center (under ${SIEGE_MIN_WALLS}): raiders walk straight in` };
  const prev = state.hostileMover;
  state.hostileMover = true;
  try {
    const froms: TileCoord[] = [];
    for (let k = 0; k <= 4; k++) {
      const x = Math.round(box.x0 + ((box.x1 - box.x0) * k) / 4), y = Math.round(box.y0 + ((box.y1 - box.y0) * k) / 4);
      for (const t of [{ x, y: box.y0 }, { x, y: box.y1 }, { x: box.x0, y }, { x: box.x1, y }]) {
        const at = isWalkableTile(t.x, t.y) ? t : findAdjacentWalkable(t.x, t.y);
        if (at && !froms.some((f) => f.x === at.x && f.y === at.y)) froms.push(at);
      }
    }
    const spots = weakSpots(froms, tc, SIEGE_WALL_TILES, judge);
    return spots.length ? { spots } : { spots, why: "The walls do not stand in a raid's way" };
  } finally {
    state.hostileMover = prev;
  }
}

function choose(groups: RaidGroup[], clan: number, random: () => number): AssaultPick {
  const none: AssaultPick = { id: "pitched", reason: "" };
  if (state.difficulty === "easy" || groups.length === 0) return none;
  const lead = groups.find((g) => g.isHorde) ?? groups[0];
  const from = homeOf(lead);
  const tc = townCentersOfClan(clan)[0];
  if (!from || !tc) return none;
  const targets = raidTargets(from, clan);
  const home = targets.find((t) => t.id === "towncenter");
  const outlying = targets.filter((t) => t.id !== "towncenter");
  if (!home || outlying.length === 0) return none;
  // Siege / starve: walls round the Town Center, a weakly guarded building outside them, two or more groups, and a
  // one-in-three roll. The smaller half of the groups go for the outside buildings; the horde keeps the Town Center.
  if (groups.length >= 2 && wallsAround(tc) >= SIEGE_MIN_WALLS) {
    const outside = outlying.filter((t) => t.guard < home.guard && wallBetween(tc, t)).sort((a, b) => (a.id === "farms" ? -1 : b.id === "farms" ? 1 : a.guard - b.guard));
    const raiders = groups.filter((g) => g !== lead).sort((a, b) => a.memberIds.length - b.memberIds.length).slice(0, Math.max(1, Math.floor(groups.length / 2)));
    const plan = raiders.flatMap((g, i) => {
      const t = [...outside.slice(i % Math.max(1, outside.length)), ...outside].find((o) => reachable(g, o));
      return t ? [[g, t] as const] : [];
    });
    if (plan.length > 0 && random() < SIEGE_CHANCE) {
      for (const [g, t] of plan) aim(g, t);
      return { id: "siege", reason: `walled town: ${[...new Set(plan.map(([, t]) => t.id))].join(",")}` };
    }
  }
  // Diversion: a weaker spot for the smallest group.
  if (groups.length >= 2) {
    const small = groups.filter((g) => g !== lead).sort((a, b) => a.memberIds.length - b.memberIds.length)[0];
    const decoy = outlying.filter((t) => t.guard < home.guard && reachable(small, t)).sort((a, b) => a.guard - b.guard)[0];
    if (decoy) {
      aim(small, decoy);
      return { id: "diversion", reason: `${decoy.id} (guard ${decoy.guard} < ${home.guard})` };
    }
  }
  return none;
}
