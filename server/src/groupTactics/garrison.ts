// Q7.7: how the garrison of a camp or fort fights at home (a site's mobs, never a raid). Picked by the same picker as the
// rest, each once per garrison; everyone stays within the site's leash.
//   hold_breach: the walls are open somewhere near home (broken, or an open gate) and the enemy is on that side: melee in a
//     half ring just inside the gap, so those who come through meet several at once, archers behind them.
//   sally: engines or archers stand off and shoot (SALLY_GAP_TILES or more away) and the odds allow it: the riders, else the
//     front half, run out at them; the rest keep home. Over once they have struck, or after SALLY_TICKS.
//   lure_in: an open camp, not hopelessly outmatched: the fighters step aside to both sides of the fire and wait, the archers behind it; when
//     the enemy reaches the fire they close from both sides.
//   last_stand: heavy losses, losing, already home: a ring round the hearth or keep, archers inside it. Backs to the fire
//     they do not run at once (morale is LAST_STAND_MORALE at the least when they form it; tactics.ts holds a rout off for it).
import { TICK_RATE, TILE_SIZE, TileType, isGateTile } from "@colony/shared/protocol";
import { isWallTile } from "../buildingTiles.js";
import { MORALE_WINNING_RATIO } from "../constants.js";
import { mobRole } from "../mobRoles.js";
import { isWalkableTile } from "../pathfinding.js";
import { isMoraleAnchor } from "../regimentState.js";
import { colonists, sites, state } from "../state.js";
import { LAST_STAND_HOME_TILES, LAST_STAND_LOSSES, LAST_STAND_MORALE, clearMobTarget, sendFlankers } from "../tactics.js";
import { inBounds, tileIndex, tileOfPixel, tileToPixelCenter } from "../tiles.js";
import type { EnemyUnit, GroupPlan, Mob, RegimentState, TileCoord } from "../types.js";
import { isSiegeKind } from "../unitKinds.js";
import { holdPost } from "./hold.js";
import { routeOpen, spreadPosts } from "./routes.js";
import type { GroupTactic, TacticView } from "./types.js";

type P = { x: number; y: number };
export const BREACH_SEARCH_TILES = 12, BREACH_MAX_WIDTH = 4, BREACH_HOLD_TICKS = 40 * TICK_RATE;
export const SALLY_GAP_TILES = 5, SALLY_REACH_TILES = 13, SALLY_TICKS = 15 * TICK_RATE;
export const LURE_SIDE_TILES = 5, LURE_STRIKE_TILES = 3, LURE_TICKS = 25 * TICK_RATE;
export const LAST_STAND_TICKS = 60 * TICK_RATE;
const HOME_TILES = LAST_STAND_HOME_TILES;

const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y) / TILE_SIZE;
const free = (members: Mob[]) => members.filter((m) => m.groupId === null && !isMoraleAnchor(m));
export function garrisonHome(reg: RegimentState, members: Mob[]): P {
  const s = sites.get(members.find((m) => m.siteId)?.siteId ?? "");
  return s ? tileToPixelCenter({ x: s.homeX / TILE_SIZE | 0, y: s.homeY / TILE_SIZE | 0 }) : { x: reg.homeX, y: reg.homeY };
}
const wallAt = (x: number, y: number) => {
  if (!inBounds(x, y)) return false;
  const t = state.tiles[tileIndex(x, y)] as TileType;
  return isWallTile(t) || isGateTile(t);
};
// Walls round home: met in at least three of the four directions.
export function wallsRound(home: P): boolean {
  const c = tileOfPixel(home.x, home.y);
  return [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => { for (let k = 1; k <= BREACH_SEARCH_TILES; k++) if (wallAt(c.x + dx * k, c.y + dy * k)) return true; return false; }).length >= 3;
}
// The enemies that shoot from a distance: engines first, then archers.
export const standoffs = (units: EnemyUnit[]) => units.filter((u) => u.type === "colonist" && (u.rear || isSiegeKind(colonists.get(u.id)?.kind ?? "")));

export const enginesIn = (units: EnemyUnit[]) => units.filter((u) => u.type === "colonist" && isSiegeKind(colonists.get(u.id)?.kind ?? "")).length;

export interface Breach { tile: TileCoord; in: TileCoord }
// The gap in the walls round `home` nearest the enemy: a walkable run of at most BREACH_MAX_WIDTH tiles with wall at both ends.
export function findBreach(home: TileCoord, enemy: TileCoord): Breach | null {
  let best: Breach | null = null, bestD = Infinity;
  for (let dy = -BREACH_SEARCH_TILES; dy <= BREACH_SEARCH_TILES; dy++) for (let dx = -BREACH_SEARCH_TILES; dx <= BREACH_SEARCH_TILES; dx++) {
    const x = home.x + dx, y = home.y + dy;
    if (!isWalkableTile(x, y)) continue;
    for (const c of [{ x: 1, y: 0 }, { x: 0, y: 1 }]) {
      if (!wallAt(x - c.x, y - c.y)) continue; // the run's first tile
      let w = 1;
      while (w <= BREACH_MAX_WIDTH && isWalkableTile(x + c.x * w, y + c.y * w)) w++;
      if (w > BREACH_MAX_WIDTH || !wallAt(x + c.x * w, y + c.y * w)) continue;
      const mid = { x: x + c.x * ((w - 1) >> 1), y: y + c.y * ((w - 1) >> 1) }, a = { x: c.y, y: c.x };
      const side = (home.x - mid.x) * a.x + (home.y - mid.y) * a.y, foe = (enemy.x - mid.x) * a.x + (enemy.y - mid.y) * a.y;
      // Home on the inside, and open ground both ways (not the corner of a hut).
      if (side === 0 || !isWalkableTile(mid.x + a.x, mid.y + a.y) || !isWalkableTile(mid.x - a.x, mid.y - a.y)) continue;
      const d = Math.hypot(mid.x - enemy.x, mid.y - enemy.y) + (Math.sign(foe) === Math.sign(side) ? 6 : 0);
      if (d < bestD) (bestD = d), (best = { tile: mid, in: { x: a.x * Math.sign(side), y: a.y * Math.sign(side) } });
    }
  }
  return best;
}
// Half a ring inside the gap for the melee (nobody in the gap itself), the archers a few tiles further in.
export function breachPosts(b: Breach, members: readonly { id: string; melee: boolean }[]): Map<string, P> {
  const out = new Map<string, P>(), used = new Set<number>(), side = { x: b.in.y, y: b.in.x };
  const spots = (rows: [number, number][]) => rows.map(([d, s]) => ({ x: b.tile.x + b.in.x * d + side.x * s, y: b.tile.y + b.in.y * d + side.y * s })).filter((t) => isWalkableTile(t.x, t.y));
  const melee = spots([[2, 0], [2, -1], [2, 1], [1, -2], [1, 2], [3, -1], [3, 1], [3, 0], [2, -2], [2, 2], [3, -2], [3, 2]]);
  const ranged = spots([[5, 0], [5, -1], [5, 1], [5, -2], [5, 2], [4, 0], [4, -1], [4, 1], [6, 0], [6, 1], [6, -1]]);
  for (const m of members) {
    const t = [...(m.melee ? melee : ranged), ...(m.melee ? ranged : melee)].find((t) => !used.has(tileIndex(t.x, t.y)));
    if (!t) continue;
    used.add(tileIndex(t.x, t.y));
    out.set(m.id, tileToPixelCenter(t));
  }
  return out;
}

const once = (reg: RegimentState, id: "hold_breach" | "sally" | "lure_in" | "last_stand") => (reg.usedOnce ??= []).push(id);
function post(plan: GroupPlan, reg: RegimentState, members: Mob[], posts: Map<string, P>, ticks: number) {
  reg.flankIds = [];
  plan.posts = posts;
  plan.untilTick = state.cycleTick + ticks;
  for (const m of members) {
    if (!posts.has(m.id)) continue;
    plan.ids.add(m.id);
    if (m.tactic === "flank") m.tactic = null;
    clearMobTarget(m);
  }
}
const stepPost: GroupTactic["step"] = (plan, _reg, mob, dt) => {
  const at = plan.posts?.get(mob.id);
  return at ? holdPost(mob, at, dt) : null;
};
const late = (plan: GroupPlan) => state.cycleTick >= (plan.untilTick ?? 0);
const at = (v: TacticView, id: "hold_breach" | "sally" | "lure_in" | "last_stand") => v.contact && !!v.site && !v.used.includes(id);

export const holdBreach: GroupTactic = {
  id: "hold_breach",
  legal: (v) => at(v, "hold_breach") && v.size >= 4 && v.ratio < MORALE_WINNING_RATIO && v.homeTiles <= BREACH_SEARCH_TILES,
  score: (v) => 0.66 + 0.2 * Math.max(0, 1 - v.ratio),
  resolve(reg, members, s) {
    if (free(members).length < 3) return null;
    const home = garrisonHome(reg, members), b = findBreach(tileOfPixel(home.x, home.y), tileOfPixel(s.ex, s.ey));
    if (!b) return null;
    // Not once the enemy is inside in numbers: that fight is no longer at the gap.
    const inside = s.units.filter((u) => { const t = tileOfPixel(u.x, u.y); return (t.x - b.tile.x) * b.in.x + (t.y - b.tile.y) * b.in.y > 1; }).length;
    return inside * 2 > s.units.length ? null : b;
  },
  start(plan, reg, members, _at, params) {
    once(reg, "hold_breach");
    const b = params as Breach;
    plan.point = tileToPixelCenter(b.tile);
    post(plan, reg, members, breachPosts(b, free(members)), BREACH_HOLD_TICKS);
  },
  check: (plan, reg) => (late(plan) || reg.ratio > MORALE_WINNING_RATIO ? "done" : "running"),
  step: stepPost,
};

export const sally: GroupTactic = {
  id: "sally",
  legal: (v) => at(v, "sally") && v.difficulty !== "easy" && v.size >= 5 && v.ratio >= 0.6 && v.gapTiles >= SALLY_GAP_TILES && (v.enemySiege ?? 0) + v.enemyRear > 0
    && ((v.enemySiege ?? 0) > 0 || v.enemyRear * 2 >= v.enemySoldiers),
  score: (v) => 0.7 + ((v.enemySiege ?? 0) > 0 ? 0.1 : 0),
  resolve(reg, members, s) {
    const home = garrisonHome(reg, members), all = free(members), riders = all.filter((m) => mobRole(m) === "fast");
    const targets = standoffs(s.units).filter((u) => dist(u, home) <= SALLY_REACH_TILES);
    if (!targets.length) return null;
    const engine = (u: EnemyUnit) => (isSiegeKind(colonists.get(u.id)?.kind ?? "") ? 0 : 1);
    const target = targets.sort((a, b) => engine(a) - engine(b) || dist(a, home) - dist(b, home))[0];
    const front = all.filter((m) => m.melee).sort((a, b) => dist(a, target) - dist(b, target));
    const out = riders.length >= 2 ? riders : front.slice(0, Math.max(2, Math.ceil(front.length / 2)));
    if (out.length < 2 || !routeOpen(out[0], [target], [])) return null;
    return { target, out };
  },
  start(plan, reg, members, _at, params) {
    const { target, out } = params as { target: EnemyUnit; out: Mob[] };
    once(reg, "sally");
    const home = garrisonHome(reg, members), rest = free(members).filter((m) => !out.includes(m));
    post(plan, reg, rest, spreadPosts(home, rest.map((m) => m.id), 3), SALLY_TICKS);
    plan.wingIds = out.map((m) => m.id);
    sendFlankers(reg, out, [{ x: target.x, y: target.y }], target.id, "sally", `at ${colonists.get(target.id)?.kind ?? target.id}`);
  },
  // Over when none of them is still on the way (they fight where they struck), or time is up.
  check: (plan, _reg, members) => (late(plan) || !members.some((m) => plan.wingIds?.includes(m.id) && m.tactic === "flank") ? "done" : "running"),
  step: stepPost,
};

export const lureIn: GroupTactic = {
  id: "lure_in",
  legal: (v) => at(v, "lure_in") && v.difficulty !== "easy" && !v.walled && v.size >= 6 && v.ratio >= 0.3 && v.ratio < MORALE_WINNING_RATIO && v.losses < 0.3
    && v.gapTiles >= 5 && v.homeTiles <= HOME_TILES + 3,
  score: () => 0.67,
  resolve(reg, members, s) {
    const home = garrisonHome(reg, members), d = dist(home, { x: s.ex, y: s.ey }) || 1, all = free(members), melee = all.filter((m) => m.melee);
    if (melee.length < 4 || s.units.some((u) => dist(u, home) <= LURE_STRIKE_TILES + 1)) return null;
    const dx = (s.ex - home.x) / TILE_SIZE / d, dy = (s.ey - home.y) / TILE_SIZE / d;
    const spot = (along: number, across: number): P | null => {
      const t = tileOfPixel(home.x + (dx * along - dy * across) * TILE_SIZE, home.y + (dy * along + dx * across) * TILE_SIZE);
      return isWalkableTile(t.x, t.y) ? tileToPixelCenter(t) : null;
    };
    const left = spot(0, -LURE_SIDE_TILES), right = spot(0, LURE_SIDE_TILES), back = spot(-4, 0) ?? home;
    return left && right && routeOpen(home, [left], []) && routeOpen(home, [right], []) ? { home, left, right, back, melee, ranged: all.filter((m) => !m.melee), side: (m: Mob) => (m.x - home.x) * -dy + (m.y - home.y) * dx } : null;
  },
  start(plan, reg, members, _at, params) {
    const p = params as { home: P; left: P; right: P; back: P; melee: Mob[]; ranged: Mob[]; side: (m: Mob) => number };
    once(reg, "lure_in");
    const byside = [...p.melee].sort((a, b) => p.side(a) - p.side(b)).map((m) => m.id), half = byside.length >> 1;
    post(plan, reg, members, new Map([...spreadPosts(p.left, byside.slice(0, half), 2), ...spreadPosts(p.right, byside.slice(half), 2), ...spreadPosts(p.back, p.ranged.map((m) => m.id), 2)]), LURE_TICKS);
    plan.point = p.home;
  },
  check: (plan, _reg, _members, s) => (late(plan) || s.units.some((u) => dist(u, plan.point!) <= LURE_STRIKE_TILES) ? "done" : "running"),
  step: stepPost,
};

export const lastStand: GroupTactic = {
  id: "last_stand",
  legal: (v) => at(v, "last_stand") && v.losses >= LAST_STAND_LOSSES && v.ratio < 0.8 && v.homeTiles <= HOME_TILES,
  score: (v) => 0.8 + 0.2 * (0.8 - v.ratio),
  resolve: (_reg, members) => (free(members).length >= 2 ? true : null),
  start(plan, reg, members) {
    once(reg, "last_stand");
    reg.morale = Math.max(reg.morale, LAST_STAND_MORALE);
    const home = garrisonHome(reg, members), c = tileOfPixel(home.x, home.y), all = free(members), posts = new Map<string, P>();
    const ring = [[0, -2], [2, 0], [0, 2], [-2, 0], [1, -2], [2, 1], [-1, 2], [-2, -1], [-1, -2], [2, -1], [1, 2], [-2, 1]].map(([x, y]) => ({ x: c.x + x, y: c.y + y })).filter((t) => isWalkableTile(t.x, t.y));
    const melee = all.filter((m) => m.melee);
    // Spread evenly round it, so no side is left open.
    melee.forEach((m, i) => { const t = ring[melee.length >= ring.length ? i : Math.floor((i * ring.length) / melee.length)]; posts.set(m.id, t ? tileToPixelCenter(t) : home); });
    for (const [id, at] of spreadPosts(home, all.filter((m) => !m.melee).map((m) => m.id), 1)) posts.set(id, at);
    plan.point = home;
    post(plan, reg, members, posts, LAST_STAND_TICKS);
  },
  check: (plan, reg) => (late(plan) || reg.ratio > MORALE_WINNING_RATIO ? "done" : "running"),
  step: stepPost,
};
export const GARRISON_TACTICS: readonly GroupTactic[] = [holdBreach, sally, lureIn, lastStand];
