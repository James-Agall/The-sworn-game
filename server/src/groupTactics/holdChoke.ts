// hold the choke: an outnumbered group (ratio under 1) with a real narrows within CHOKE_SEARCH_TILES of it - a
// passage at most CHOKE_MAX_WIDTH tiles wide and CHOKE_MIN_LENGTH long (a bridge, a road between rocks, a ford), or
// a gap in a wall (a gate) - nearer to it than to the enemy, and a bounded route there, takes it: melee on the
// narrows and just in front of it, ranged / casters behind, each holding its post and fighting what comes within
// reach. Once per group; it ends when the odds turn (ratio over MORALE_WINNING_RATIO) or after CHOKE_HOLD_TICKS,
// and the group picks again. The search is a fixed window (at most (2 x CHOKE_SEARCH_TILES + 1)^2 tiles, a few
// lookups each) and runs only at pick time.
import { TICK_RATE, TileType, isGateTile } from "@colony/shared/protocol";
import { isDamageableBuilding, isWallTile } from "../buildingTiles.js";
import { isMoraleAnchor } from "../regimentState.js";
import { MORALE_WINNING_RATIO } from "../constants.js";
import { state } from "../state.js";

import { livingTowersNear } from "../combat.js";
import { GATE_TOWER_RANGE_TILES } from "../constants.js";
import { isWalkableTile } from "../pathfinding.js";
import { inBounds, tileIndex, tileOfPixel, tileToPixelCenter } from "../tiles.js";
import type { TileCoord } from "../types.js";
import { holdPost } from "./hold.js";
import { routeOpen } from "./routes.js";
import type { GroupTactic } from "./types.js";

export const CHOKE_SEARCH_TILES = 8;
export const CHOKE_MAX_WIDTH = 2;
export const CHOKE_MIN_LENGTH = 3;
export const CHOKE_HOLD_TICKS = 30 * TICK_RATE;
export const CHOKE_RAID_MAX_RATIO = 0.6;

export interface Choke { tile: TileCoord; along: TileCoord; across: TileCoord; enemySide: number }

const walk = (x: number, y: number) => isWalkableTile(x, y);
const wallAt = (x: number, y: number) => {
  if (!inBounds(x, y)) return false;
  const t = state.tiles[tileIndex(x, y)] as TileType;
  return isWallTile(t) || isGateTile(t);
};
// A building (not a wall or gate) on either side of the passage along its length: a lane between buildings.
function builtNear(x: number, y: number, along: TileCoord, across: TileCoord): boolean {
  for (let k = -1; k <= 1; k++) for (const s of [1, -1]) for (let j = 1; j <= CHOKE_MAX_WIDTH; j++) {
    const tx = x + along.x * k + across.x * j * s, ty = y + along.y * k + across.y * j * s;
    if (!inBounds(tx, ty) || walk(tx, ty)) continue;
    const t = state.tiles[tileIndex(tx, ty)] as TileType;
    if (!wallAt(tx, ty) && isDamageableBuilding(t)) return true;
    break;
  }
  return false;
}

// A wall or gate on / within 1 tile of the passage through (x, y), along its length (CHOKE_MIN_LENGTH + 2).
function wallNear(x: number, y: number, along: TileCoord): boolean {
  const reach = Math.floor(CHOKE_MIN_LENGTH / 2) + 2;
  for (let k = -reach; k <= reach; k++) for (let j = -1; j <= 1; j++) {
    const tx = x + along.x * k + along.y * j, ty = y + along.y * k + along.x * j;
    if (wallAt(tx, ty)) return true;
  }
  return false;
}

// Walkable tiles across the passage through (x, y) (itself included), counting at most cap + 1.
function widthAt(x: number, y: number, c: TileCoord, cap: number): number {
  let w = 1;
  for (const s of [1, -1]) for (let k = 1; k <= cap && walk(x + c.x * k * s, y + c.y * k * s); k++) w++;
  return w;
}

// The narrows nearest the group (tile coordinates), or null.
// ourSide: the choke must be nearer g than the enemy (a group taking ground it can reach first); off (friendly
// groups, g = their posts) it only must not have the enemy on it (within 1 tile).
// natural (attacking raids): narrows of the land, or a gate / gap in a wall - never a lane between buildings (the
// colony's own streets).
// noWalls (friendly groups): never a gate or a gap in a wall, nor a narrows with a wall / gate tile within 1 (posts
// there would stand in or just outside the gate and keep it open; the walls are held by their own posts).
export function findChoke(g: TileCoord, e: TileCoord, radius = CHOKE_SEARCH_TILES, ourSide = true, natural = false, noWalls = false): Choke | null {
  let best: Choke | null = null;
  let bestD = Infinity;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const x = g.x + dx, y = g.y + dy;
      const d = Math.max(Math.abs(dx), Math.abs(dy));
      if (d >= bestD || !walk(x, y)) continue;
      // On our side of the fight: nearer the group than the enemy.
      if (Math.max(Math.abs(x - e.x), Math.abs(y - e.y)) <= (ourSide ? d : 1)) continue;
      for (const along of [{ x: 0, y: 1 }, { x: 1, y: 0 }]) {
        const across = { x: along.y, y: along.x };
        if (widthAt(x, y, across, CHOKE_MAX_WIDTH) > CHOKE_MAX_WIDTH) continue;
        // A passage, not a dead end: open two tiles on along both ways.
        if (!walk(x + along.x * 2, y + along.y * 2) || !walk(x - along.x * 2, y - along.y * 2)) continue;
        const half = Math.floor(CHOKE_MIN_LENGTH / 2);
        let long = true;
        for (let k = -half; k <= half && long; k++) {
          const px = x + along.x * k, py = y + along.y * k;
          long = walk(px, py) && widthAt(px, py, across, CHOKE_MAX_WIDTH) <= CHOKE_MAX_WIDTH;
        }
        // A gate / gap in a wall is a choke however thin the wall.
        const gap = wallAt(x + across.x, y + across.y) || wallAt(x - across.x, y - across.y);
        if (!long && !gap) continue;
        if (natural && builtNear(x, y, along, across)) continue;
        if (noWalls && (gap || wallNear(x, y, along))) continue;
        const toEnemy = (e.x - x) * along.x + (e.y - y) * along.y;
        best = { tile: { x, y }, along, across, enemySide: toEnemy >= 0 ? 1 : -1 };
        bestD = d;
        break;
      }
    }
  }
  return best;
}

// Posts: melee on the narrows and the tile in front of it first, ranged behind; every corridor tile once.
// ownSide (friendly groups): nobody past the narrows on the enemy's side.
export function chokePosts(c: Choke, members: readonly { id: string; melee: boolean }[], ownSide = false): Map<string, { x: number; y: number }> {
  const posts = new Map<string, { x: number; y: number }>();
  const used = new Set<number>();
  const tilesAt = (k: number) => {
    const out: TileCoord[] = [];
    const bx = c.tile.x + c.along.x * k * c.enemySide, by = c.tile.y + c.along.y * k * c.enemySide;
    for (const j of [0, 1, -1]) {
      const x = bx + c.across.x * j, y = by + c.across.y * j;
      if (walk(x, y) && !used.has(tileIndex(x, y))) out.push({ x, y });
    }
    return out;
  };
  const take = (m: { id: string }, ks: number[]) => {
    for (const k of ks) {
      const t = tilesAt(k)[0];
      if (!t) continue;
      used.add(tileIndex(t.x, t.y));
      posts.set(m.id, tileToPixelCenter(t));
      return;
    }
  };
  for (const m of members) if (m.melee) take(m, ownSide ? [0, -1, -2, -3] : [0, 1, -1, 2, -2]);
  for (const m of members) if (!m.melee) take(m, ownSide ? [-2, -3, -4, -1, -5, -6] : [-2, -3, -4, -1, -5]);
  return posts;
}

export const holdChoke: GroupTactic = {
  id: "hold_choke",
  // A raid (the attacker) only when clearly outmatched, never in a lane between buildings or under towers (resolve).
  legal: (v) => v.contact && v.size >= 3 && v.ratio < (v.raid ? CHOKE_RAID_MAX_RATIO : 1) && !v.heldChoke,
  score: (v) => 0.55 + 0.3 * (1 - v.ratio),
  resolve(reg, members, at) {
    // Someone free to post (not all still in formation / leaders).
    if (!members.some((m) => m.groupId === null && !isMoraleAnchor(m))) return null;
    const c = findChoke(tileOfPixel(at.cx, at.cy), tileOfPixel(at.ex, at.ey), CHOKE_SEARCH_TILES, true, reg.raid);
    if (!c) return null;
    // A raid never stands at a choke under the colony's towers (it would just be shot).
    if (reg.raid && livingTowersNear(c.tile.x, c.tile.y, GATE_TOWER_RANGE_TILES).length > 0) return null;
    return routeOpen({ x: at.cx, y: at.cy }, [tileToPixelCenter(c.tile)], at.units.filter((u) => u.type === "colonist")) ? c : null;
  },
  start(plan, reg, members, _at, params) {
    const c = params as Choke;
    reg.heldChoke = true;
    reg.flankIds = [];
    plan.choke = tileToPixelCenter(c.tile);
    plan.untilTick = state.cycleTick + CHOKE_HOLD_TICKS;
    plan.posts = chokePosts(c, members.filter((m) => m.groupId === null && !isMoraleAnchor(m)));
    for (const m of members) {
      if (!plan.posts.has(m.id)) continue;
      plan.ids.add(m.id);
      if (m.tactic === "flank") m.tactic = null;
    }
  },
  check(plan, reg) {
    return state.cycleTick >= (plan.untilTick ?? 0) || reg.ratio > MORALE_WINNING_RATIO ? "done" : "running";
  },
  step(plan, _reg, mob, dt) {
    const post = plan.posts?.get(mob.id);
    return post ? holdPost(mob, post, dt) : null;
  },
};

