// Battle tactics step 5 (PLAN-local-llm-npcs.md Phase 4b): friendly AI groups - a clan's own soldiers that the player
// has NOT ordered (militia, guards, archers, cavalry, a vassal's levy: the derived army regiments of units.ts
// armyRegimentsNow, one group per regiment card) - run tactics from the same picker and scores as the enemy's.
//
// Player first: a unit in an order group (a player order, a march, a retreat / rout), with a commanded target, or
// following someone, is never part of a friendly group; giving it an order drops it from its group's plan on its
// very next tick (tacticPostOf), and a player-moved rally point wins too.
// Safety: a friendly tactic only ever gives a unit a temporary post (FriendlyPost), held in memory here and swapped
// in for the unit's own tick by units.ts updateGuardColonist - the unit's real post / rally point (and the save) never
// change, nothing despawns or leaves the map, a unit posted on the walls / at a gate keeps its post, a task force is
// the player's, and the posts stay near home: a choke within FRIENDLY_CHOKE_TILES of
// the group's own posts and on the enemy's side of them; archers hunted only within FRIENDLY_REACH_TILES of those
// posts, by at most half the group (its fast riders). Tactics: pitched (today's guard behaviour), hold the choke,
// target the archers. Flank / pincer (colonists have no waypoint walk) and withdraw / rally (player morale's rout
// already pulls a broken regiment back to the Town Center) are not friendly tactics yet.
import { TICK_RATE, TILE_SIZE, TileType, isGateTile } from "@colony/shared/protocol";
import { isRearMob } from "../mobRoles.js";
import { isWithdrawingMob } from "../regimentState.js";
import { isWallTile } from "../buildingTiles.js";
import { colonists, commandedTargets, mobs, orderGroupOfUnit, routedUnits, state, tacticsEvents } from "../state.js";
import { inBounds, isNightNow, tileIndex, tileOfPixel, tileToPixelCenter } from "../tiles.js";

import { clanById } from "../clans.js";

import { colonistRole, unitStats } from "../units.js";
import type { Colonist, GroupTacticId, Mob } from "../types.js";
import { pickTactic } from "./picker.js";
import { pitched } from "./pitched.js";
import { holdChoke, findChoke, chokePosts } from "./holdChoke.js";
import { targetArchers } from "./targetArchers.js";
import { centroid, routeOpen } from "./routes.js";
import type { GroupTactic, TacticView } from "./types.js";

export const FRIENDLY_CHOKE_TILES = 8;
export const FRIENDLY_REACH_TILES = 12;
const FRIENDLY_MIN_GROUP = 3;
const RE_PLAN_TICKS = 20 * TICK_RATE;
const RE_PLAN_LOSSES = 0.3;

export interface FriendlyPost { x: number; y: number; realX: number; realY: number; group: string }
interface FriendlyPlan { id: GroupTacticId; since: number; startCount: number; reason: string; runners?: Set<string> }
interface FriendlyGroup { id: string; peak: number; plan?: FriendlyPlan }

// Memory only (never saved): the groups' plans and the temporary posts they gave.
const groups = new Map<string, FriendlyGroup>();
const posts = new Map<string, FriendlyPost>();

export function clearFriendlyTactics() {
  groups.clear();
  posts.clear();
}

export function isPlayerDirected(c: Colonist): boolean {
  return orderGroupOfUnit.has(c.id) || commandedTargets.has(c.id) || routedUnits.has(c.id) || !!c.follow || !!c.adventureOwner || inTaskForce(c) ||
    // A player-set defensive stance: the unit holds where the player put it.
    c.stance === "defensive";
}
// A unit the player put in a task force (assignTaskForce) is the player's to command. Its OWN clan's task forces
// (state.taskForces is the active clan's, whichever that is when this runs).
export function inTaskForce(c: Colonist): boolean {
  for (const ids of clanById(c.clan).taskForces.values()) if (ids.includes(c.id)) return true;
  return false;
}

// A unit posted on / beside the colony's walls or a gate (within WALL_POST_TILES) already holds a choke: it never
// leaves that post for a tactic (the town is not left open behind it).
const WALL_POST_TILES = 2;
export function postedAtWall(c: Colonist): boolean {
  for (let dy = -WALL_POST_TILES; dy <= WALL_POST_TILES; dy++) {
    for (let dx = -WALL_POST_TILES; dx <= WALL_POST_TILES; dx++) {
      const x = c.rallyTileX + dx, y = c.rallyTileY + dy;
      if (!inBounds(x, y)) continue;
      const t = state.tiles[tileIndex(x, y)] as TileType;
      if (isWallTile(t) || isGateTile(t)) return true;
    }
  }
  return false;
}
// A wall or gate on the straight way from the posts to a point (its last tile not counted): the point is outside
// the walls the group stands behind.
export function wallBetween(a: { x: number; y: number }, b: { x: number; y: number }): boolean {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  for (let s = TILE_SIZE; s < d - TILE_SIZE; s += TILE_SIZE / 4) {
    const t = tileOfPixel(a.x + ((b.x - a.x) * s) / d, a.y + ((b.y - a.y) * s) / d);
    const tile = state.tiles[tileIndex(t.x, t.y)] as TileType;
    if (isWallTile(tile) || isGateTile(tile)) return true;
  }
  return false;
}

// The temporary post a friendly tactic gave this unit, or undefined. A player order / a moved rally point drops it
// at once (the unit is then the player's again).
export function tacticPostOf(c: Colonist): FriendlyPost | undefined {
  const p = posts.get(c.id);
  if (!p) return undefined;
  if (isPlayerDirected(c) || c.rallyX !== p.realX || c.rallyY !== p.realY || c.hp <= 0) {
    posts.delete(c.id);
    return undefined;
  }
  return p;
}

// A new or dropped temporary post: the unit plans its way afresh (not along the old route).
function setPost(c: Colonist, group: string, at: { x: number; y: number }) {
  posts.set(c.id, { x: at.x, y: at.y, realX: c.rallyX, realY: c.rallyY, group });
  c.path = [];
}
function dropPost(c: Colonist) {
  if (posts.delete(c.id)) c.path = [];
}

function endPlan(g: FriendlyGroup) {
  g.plan = undefined;
  for (const [id, p] of posts) if (p.group === g.id) {
    posts.delete(id);
    const c = colonists.get(id);
    if (c) c.path = [];
  }
}

function event(group: string, type: string, detail?: string) {
  tacticsEvents.push({ tick: state.cycleTick, type, regiment: group, detail });
  if (tacticsEvents.length > 200) tacticsEvents.shift();
}

interface Ctx { members: Colonist[]; enemy: Mob[]; postAt: { x: number; y: number }; at: { x: number; y: number }; ex: number; ey: number }

// --- the friendly executors of the shared tactics (same legal / score as the enemy's) ---
const friendlyChoke = {
  id: "hold_choke" as const,
  legal: holdChoke.legal,
  score: holdChoke.score,
  resolve(ctx: Ctx) {
    // Around the group's own posts, on the enemy's side of them; a route there from where it stands.
    const c = findChoke(tileOfPixel(ctx.postAt.x, ctx.postAt.y), tileOfPixel(ctx.ex, ctx.ey), FRIENDLY_CHOKE_TILES, false, false, true);
    if (!c) return null;
    const p = tileToPixelCenter(c.tile);
    if (Math.hypot(p.x - ctx.ex, p.y - ctx.ey) >= Math.hypot(ctx.postAt.x - ctx.ex, ctx.postAt.y - ctx.ey)) return null;
    // Never out beyond the walls, and someone free to go (not all posted on the walls).
    if (wallBetween(ctx.postAt, p) || ctx.members.filter((m) => !postedAtWall(m)).length < FRIENDLY_MIN_GROUP) return null;
    return routeOpen(ctx.at, [p], ctx.enemy) ? c : null;
  },
  start(g: FriendlyGroup, ctx: Ctx, params: unknown) {
    const free = ctx.members.filter((c) => !postedAtWall(c));
    const at = chokePosts(params as Parameters<typeof chokePosts>[0], free.map((c) => ({ id: c.id, melee: unitStats(c).melee })), true);
    for (const c of ctx.members) {
      const p = at.get(c.id);
      // Every post on the unit's own side of any wall (none beyond a wall or gate from its real post).
      if (p && !wallBetween({ x: c.rallyX, y: c.rallyY }, p)) setPost(c, g.id, p);
    }
  },
  check: () => "running" as const,
};

const friendlyArchers = {
  id: "target_archers" as const,
  legal: targetArchers.legal,
  score: targetArchers.score,
  resolve(ctx: Ctx) {
    const targets = huntable(ctx);
    const riders = ctx.members.filter((c) => colonistRole(c) === "fast" && !postedAtWall(c));
    return targets.length > 0 && riders.length > 0 ? riders.slice(0, Math.max(1, Math.floor(ctx.members.length / 2))) : null;
  },
  start(g: FriendlyGroup, ctx: Ctx, params: unknown) {
    const riders = params as Colonist[];
    g.plan!.runners = new Set(riders.map((c) => c.id));
    assignRiders(g, ctx);
    event(g.id, "targetArchers", `${riders.length} (${riders.map((c) => c.kind).join(",")})`);
  },
  check(g: FriendlyGroup, ctx: Ctx): "running" | "done" {
    return assignRiders(g, ctx) > 0 ? "running" : "done";
  },
};

// Enemy archers / casters within reach of the group's own posts.
function huntable(ctx: Ctx): Mob[] {
  return ctx.enemy.filter((m) => isRearMob(m) && m.tactic !== "rout" && m.tactic !== "leave" && !isWithdrawingMob(m) &&
    Math.hypot(m.x - ctx.postAt.x, m.y - ctx.postAt.y) <= FRIENDLY_REACH_TILES * TILE_SIZE);
}

// Each rider still in the plan goes for the nearest huntable archer (its post follows it); none left: home.
function assignRiders(g: FriendlyGroup, ctx: Ctx): number {
  const targets = huntable(ctx);
  let n = 0;
  for (const c of ctx.members) {
    if (!g.plan?.runners?.has(c.id)) continue;
    if (targets.length === 0) {
      dropPost(c);
      continue;
    }
    // Never beyond a wall from its own post.
    const mine = targets.filter((m) => !wallBetween({ x: c.rallyX, y: c.rallyY }, m));
    if (mine.length === 0) {
      dropPost(c);
      continue;
    }
    // Only its post moves onto the archer: who it actually fights is the unit's own choice (pickGuardTarget rules).
    const cur = c.targetMobId ? mobs.get(c.targetMobId) : undefined;
    const t = cur && mine.includes(cur) ? cur : mine.reduce((b, m) => (Math.hypot(m.x - c.x, m.y - c.y) < Math.hypot(b.x - c.x, b.y - c.y) ? m : b));
    const real = posts.get(c.id);
    if (!real) c.path = [];
    posts.set(c.id, { x: t.x, y: t.y, realX: real?.realX ?? c.rallyX, realY: real?.realY ?? c.rallyY, group: g.id });
    n++;
  }
  return n;
}

const friendlyPitched = { id: "pitched" as const, legal: pitched.legal, score: pitched.score, resolve: undefined, start: () => {}, check: () => "running" as const };
const FRIENDLY_LIBRARY = [friendlyPitched, friendlyChoke, friendlyArchers];
const BY_ID = new Map<GroupTacticId, (typeof FRIENDLY_LIBRARY)[number]>(FRIENDLY_LIBRARY.map((t) => [t.id, t]));

// From updatePlayerMorale, once a second, for one clan's derived regiment: its fighting members, its morale, the
// enemy mobs near it. Plans on engagement start and on the triggers (30% lost since the pick, every RE_PLAN_TICKS).
export function planFriendlyGroup(id: string, all: Colonist[], morale: number, enemy: Mob[], ratio: number, routed: boolean) {
  let g = groups.get(id);
  const members = all.filter((c) => !isPlayerDirected(c));
  if (!g) {
    g = { id, peak: 0 };
    groups.set(id, g);
  }
  g.peak = Math.max(g.peak, members.length);
  const contact = enemy.length > 0 && !routed;
  if (!contact || members.length < FRIENDLY_MIN_GROUP) {
    if (g.plan) endPlan(g);
    return;
  }
  const postAt = centroid(members.map((c) => ({ x: c.rallyX, y: c.rallyY })));
  const at = centroid(members);
  const e = centroid(enemy);
  const ctx: Ctx = { members, enemy, postAt, at, ex: e.x, ey: e.y };
  if (g.plan && BY_ID.get(g.plan.id)!.check(g, ctx) === "done") {
    event(id, "tacticDone", g.plan.id);
    endPlan(g);
  }
  const cur = g.plan;
  if (cur && members.length > cur.startCount * (1 - RE_PLAN_LOSSES) && state.cycleTick - cur.since < RE_PLAN_TICKS) return;
  const v: TacticView = {
    size: members.length, peak: g.peak, losses: g.peak > 0 ? 1 - members.length / g.peak : 0, ratio, contact, morale, raid: false,
    // "normal": the easy-difficulty lean to pitched is for the enemy, not the player's own soldiers.
    night: isNightNow(), rallied: true, homeTiles: 0, difficulty: "normal",
    fast: members.filter((c) => colonistRole(c) === "fast").length, enemySoldiers: enemy.length, enemyRear: enemy.filter(isRearMob).length, heldChoke: false,
    // Step 3 fields (no friendly step 3 tactic yet).
    ranged: members.filter((c) => !unitStats(c).melee).length, gapTiles: Math.hypot(e.x - at.x, e.y - at.y) / TILE_SIZE, closing: 0,
    toDawn: Infinity, toDusk: Infinity, used: [],
  };
  const pick = pickTactic(v, FRIENDLY_LIBRARY as unknown as GroupTactic[], (t) => BY_ID.get(t.id)?.resolve?.(ctx));
  if (cur && cur.id === pick.id) {
    cur.since = state.cycleTick;
    cur.startCount = members.length;
    return;
  }
  if (g.plan) endPlan(g);
  g.plan = { id: pick.id, since: state.cycleTick, startCount: members.length, reason: pick.reason };
  BY_ID.get(pick.id)!.start(g, ctx, pick.params);
  event(id, "tactic", `${pick.id} (${pick.reason}; legal ${pick.legal.join(",")})`);
}

// Groups gone from the army (disbanded, dead) drop their plans.
export function pruneFriendlyGroups(seen: Set<string>) {
  for (const g of groups.values()) if (!seen.has(g.id)) {
    endPlan(g);
    groups.delete(g.id);
  }
  for (const [cid] of posts) if (!colonists.has(cid)) posts.delete(cid);
}

export function friendlyTacticsState() {
  return Array.from(groups.values()).map((g) => ({
    id: g.id, peak: g.peak, tactic: g.plan?.id ?? null,
    posts: Array.from(posts).filter(([, p]) => p.group === g.id).map(([cid, p]) => ({ id: cid, x: p.x, y: p.y, realX: p.realX, realY: p.realY })),
  }));
}
