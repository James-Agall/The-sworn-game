// Night raids' weak point (QUEUE-2026-12-19 Q2.6), picked when the raid spawns (groupTactics/assault.ts): against a
// walled Town Center a raid marches on the weakest point of the walls: a gap it can walk through first, else the
// wall / closed gate cheapest to break (combat.ts breachStepCost: HP, so material and damage, and towers) plus
// WEAK_DEFENDER_COST per guard / soldier post near it. The raiders have no scouting model, so they judge by eye: each cost is off by
// up to +-WEAK_JUDGE_ERROR, and walking round to it counts WEAK_WALK_COST per tile.
import { TileType, isGateTile } from "@colony/shared/protocol";
import { isWallTile } from "../buildingTiles.js";
import { colonists, state } from "../state.js";
import { tileIndicesOf } from "../chunks.js";
import { findAdjacentWalkable, findPath, isWalkableTile } from "../pathfinding.js";
import { isGuardOrMilitiaKind } from "../unitKinds.js";
import { inBounds, tileIndex, tileOfPixel } from "../tiles.js";
import type { TileCoord } from "../types.js";

export const WEAK_DEFENDER_TILES = 4;
export const WEAK_DEFENDER_COST = 6;
export const WEAK_WALK_COST = 0.1;
export const WEAK_JUDGE_ERROR = 0.2;
const GAP_MAX_WIDTH = 3;

// The mobs' breach rules (combat.ts isBreachObstacle / breachStepCost), passed in by the caller: importing combat.ts
// here would put the tactics in an import loop.
export interface BreachJudge { obstacle(x: number, y: number): boolean; cost(x: number, y: number): number }
export interface WeakPoint { kind: "gap" | "gate" | "wall"; x: number; y: number; at: TileCoord }
const wallish = (x: number, y: number) => {
  if (!inBounds(x, y)) return false;
  const t = state.tiles[tileIndex(x, y)] as TileType;
  return isWallTile(t) || isGateTile(t);
};
// A walkable tile in an opening of at most GAP_MAX_WIDTH tiles between two wall / gate tiles in a line.
function inGap(x: number, y: number): boolean {
  for (const [ax, ay] of [[1, 0], [0, 1]]) {
    let width = 1, ends = 0;
    for (const s of [1, -1]) {
      let k = 1;
      while (k <= GAP_MAX_WIDTH && isWalkableTile(x + ax * k * s, y + ay * k * s)) k++;
      if (wallish(x + ax * k * s, y + ay * k * s)) ends++;
      width += k - 1;
    }
    if (ends === 2 && width <= GAP_MAX_WIDTH) return true;
  }
  return false;
}
function defendersNear(x: number, y: number): number {
  const r = WEAK_DEFENDER_TILES;
  let n = 0;
  for (const c of colonists.values()) {
    if (!isGuardOrMilitiaKind(c.kind)) continue;
    const t = tileOfPixel(c.x, c.y);
    if (Math.max(Math.abs(t.x - x), Math.abs(t.y - y)) <= r) n++;
  }
  for (const k of [TileType.ArcherPost, TileType.KnightPost]) for (const i of tileIndicesOf(k)) {
    if (Math.max(Math.abs((i % state.WORLD_TILES_X) - x), Math.abs(Math.floor(i / state.WORLD_TILES_X) - y)) <= r) n++;
  }
  return n;
}
// The weak point of the walls round `tc` (within `radius` tiles) for raiders at `from` (gates shut to them: the
// caller sets state.hostileMover). null: the walls do not block the way, or no judge to weigh them by.
export function pickWeakPoint(from: TileCoord, tc: TileCoord, radius: number, random: () => number, judge?: BreachJudge): WeakPoint | null {
  const ring = (x: number, y: number) => Math.max(Math.abs(x - tc.x), Math.abs(y - tc.y));
  const beside = findAdjacentWalkable(tc.x, tc.y);
  if (!beside) return null;
  const route = findPath(from, beside);
  if (route) {
    // A way in: the first opening in the walls on it (the walls do not block the way otherwise).
    const gap = route.find((t) => ring(t.x, t.y) <= radius && inGap(t.x, t.y));
    return gap ? { kind: "gap", x: gap.x, y: gap.y, at: gap } : null;
  }
  if (!judge) return null;
  let best: WeakPoint | null = null, bestCost = Infinity;
  for (const w of wallSpots(tc, radius, judge)) {
    const judged = w.cost * (1 + WEAK_JUDGE_ERROR * (2 * random() - 1));
    const cost = judged + WEAK_WALK_COST * Math.hypot(w.at.x - from.x, w.at.y - from.y);
    if (cost < bestCost) {
      bestCost = cost;
      best = { kind: w.kind, x: w.x, y: w.y, at: w.at };
    }
  }
  return best;
}

// Every wall / closed gate that can be struck from outside, with what breaking it costs (no error of judgement).
function wallSpots(tc: TileCoord, radius: number, judge: BreachJudge): (WeakPoint & { cost: number })[] {
  const ring = (x: number, y: number) => Math.max(Math.abs(x - tc.x), Math.abs(y - tc.y));
  const out: (WeakPoint & { cost: number })[] = [];
  for (let y = tc.y - radius; y <= tc.y + radius; y++) for (let x = tc.x - radius; x <= tc.x + radius; x++) {
    if (!judge.obstacle(x, y)) continue;
    // Struck from outside: the open tile beside it farthest from the Town Center.
    let at: TileCoord | null = null;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (isWalkableTile(nx, ny) && ring(nx, ny) > ring(x, y) && (!at || ring(nx, ny) > ring(at.x, at.y))) at = { x: nx, y: ny };
    }
    if (!at) continue;
    out.push({ kind: isGateTile(state.tiles[tileIndex(x, y)] as TileType) ? "gate" : "wall", x, y, at, cost: judge.cost(x, y) + WEAK_DEFENDER_COST * defendersNear(x, y) });
  }
  return out;
}

// Q4.14, the player's overlay: every spot pickWeakPoint could answer for raiders at any of `froms`, whatever their error
// of judgement; `first` = the answer without one.
export interface WeakSpot { kind: WeakPoint["kind"]; x: number; y: number; first: boolean }
export function weakSpots(froms: TileCoord[], tc: TileCoord, radius: number, judge: BreachJudge): WeakSpot[] {
  const out = new Map<number, WeakSpot>();
  const add = (w: WeakPoint, first: boolean) => {
    const i = tileIndex(w.x, w.y);
    out.set(i, { kind: w.kind, x: w.x, y: w.y, first: first || out.get(i)?.first === true });
  };
  const beside = findAdjacentWalkable(tc.x, tc.y);
  if (!beside) return [];
  let spots: (WeakPoint & { cost: number })[] | undefined;
  for (const from of froms) {
    if (findPath(from, beside)) {
      const gap = pickWeakPoint(from, tc, radius, () => 0.5);
      if (gap) add(gap, true);
      continue;
    }
    spots ??= wallSpots(tc, radius, judge);
    const costs = spots.map((w) => ({ w, walk: WEAK_WALK_COST * Math.hypot(w.at.x - from.x, w.at.y - from.y) }));
    let surest = Infinity, best = Infinity, first: WeakPoint | null = null;
    for (const { w, walk } of costs) {
      surest = Math.min(surest, w.cost * (1 + WEAK_JUDGE_ERROR) + walk);
      if (w.cost + walk < best) { best = w.cost + walk; first = w; }
    }
    for (const { w, walk } of costs) if (w.cost * (1 - WEAK_JUDGE_ERROR) + walk <= surest) add(w, w === first);
  }
  return Array.from(out.values());
}
