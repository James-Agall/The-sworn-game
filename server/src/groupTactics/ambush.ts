// ambush (step 3): the enemy is coming on (the gap closing, still AMBUSH_MIN_GAP_TILES+ away) and there is cover
// (a walkable tile with trees round it) beside its way in, within AMBUSH_SEARCH_TILES: the group's free members go
// there and wait without moving (they hit only what walks into reach). When an enemy comes within
// AMBUSH_STRIKE_TILES of the spot (or AMBUSH_MAX_TICKS pass) the plan ends and the group picks again: it strikes.
// Once per group.
import { TICK_RATE, TILE_SIZE, TileType } from "@colony/shared/protocol";
import { isMoraleAnchor, tacticsEvent } from "../regimentState.js";
import { state } from "../state.js";
import { clearMobTarget, } from "../tactics.js";
import { isWalkableTile } from "../pathfinding.js";
import { inBounds, tileIndex, tileOfPixel, tileToPixelCenter } from "../tiles.js";
import { holdPost } from "./hold.js";
import { routeOpen, spreadPosts } from "./routes.js";
import type { Mob } from "../types.js";
import type { GroupTactic } from "./types.js";

export const AMBUSH_MIN_GAP_TILES = 6;
export const AMBUSH_SEARCH_TILES = 6;
export const AMBUSH_STRIKE_TILES = 3;
export const AMBUSH_MAX_TICKS = 20 * TICK_RATE;
// Trees round a tile for it to be cover; the spot this far to the side of the enemy's straight way in.
const AMBUSH_COVER_TREES = 3;
const AMBUSH_SIDE_TILES = 3;

function treesAround(x: number, y: number): number {
  let n = 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if ((dx || dy) && inBounds(x + dx, y + dy) && state.tiles[tileIndex(x + dx, y + dy)] === TileType.Tree) n++;
  }
  return n;
}

// The cover tile nearest a point AMBUSH_SIDE_TILES beside the enemy's way to the group (tile coordinates), or null.
export function findAmbushSpot(cx: number, cy: number, ex: number, ey: number): { x: number; y: number } | null {
  const g = tileOfPixel(cx, cy);
  const dl = Math.hypot(ex - cx, ey - cy) || 1;
  const ux = (ex - cx) / dl, uy = (ey - cy) / dl;
  let best: { x: number; y: number } | null = null;
  let bestS = Infinity;
  for (let dy = -AMBUSH_SEARCH_TILES; dy <= AMBUSH_SEARCH_TILES; dy++) {
    for (let dx = -AMBUSH_SEARCH_TILES; dx <= AMBUSH_SEARCH_TILES; dx++) {
      const x = g.x + dx, y = g.y + dy;
      if (!isWalkableTile(x, y) || treesAround(x, y) < AMBUSH_COVER_TREES) continue;
      // Along the way in (toward the enemy, not behind the group) and to its side.
      const along = dx * ux + dy * uy;
      const side = Math.abs(-dx * uy + dy * ux);
      if (along < 0 || along * TILE_SIZE > dl - AMBUSH_STRIKE_TILES * TILE_SIZE) continue;
      const s = Math.abs(side - AMBUSH_SIDE_TILES) + along * 0.25;
      if (s < bestS) {
        bestS = s;
        best = { x, y };
      }
    }
  }
  return best;
}

export const ambush: GroupTactic = {
  id: "ambush",
  legal: (v) => v.contact && v.size >= 3 && v.gapTiles >= AMBUSH_MIN_GAP_TILES && v.closing >= 0.5 && v.losses < 0.3 && !v.used.includes("ambush"),
  // Before the lines meet it beats a flank (which needs the fight joined).
  score: () => 0.68,
  resolve(_reg, members, at) {
    const free = members.filter((m) => m.groupId === null && !isMoraleAnchor(m));
    if (free.length < 3) return null;
    const spot = findAmbushSpot(at.cx, at.cy, at.ex, at.ey);
    if (!spot) return null;
    const p = tileToPixelCenter(spot);
    return routeOpen({ x: at.cx, y: at.cy }, [p], at.units.filter((u) => u.type === "colonist")) ? { p, free } : null;
  },
  start(plan, reg, _members, _at, params) {
    const { p, free } = params as { p: { x: number; y: number }; free: Mob[] };
    (reg.usedOnce ??= []).push("ambush");
    reg.flankIds = [];
    plan.point = p;
    plan.untilTick = state.cycleTick + AMBUSH_MAX_TICKS;
    plan.posts = spreadPosts(p, free.map((m) => m.id), 2);
    for (const m of free) {
      plan.ids.add(m.id);
      if (m.tactic === "flank") m.tactic = null;
      clearMobTarget(m);
    }
  },
  check(plan, reg, _members, at) {
    const p = plan.point!;
    if (at.units.some((u) => Math.hypot(u.x - p.x, u.y - p.y) <= AMBUSH_STRIKE_TILES * TILE_SIZE)) {
      tacticsEvent(reg.id, "ambushStrike");
      return "done";
    }
    return state.cycleTick >= (plan.untilTick ?? 0) ? "done" : "running";
  },
  step(plan, _reg, mob, dt) {
    const post = plan.posts?.get(mob.id);
    return post ? holdPost(mob, post, dt) : null;
  },
};
