// followers.ts: companions that follow the hero (COMPANIONS-2026-11-29.md). Up to FOLLOW_MAX of your fighters
// (Keep heroes, soldiers, bishops) follow a hero (Colonist.follow = the hero's profile key, saved with the colonist):
// a loose formation behind it at its pace (full speed only to catch up), stopping when it stops, fighting what
// threatens it (the guard AI with the rally on the follower's slot), placed beside it when hopelessly far. They go
// into buildings with it (taken off the world map like the adventure companion, companions.ts), stay beside it on
// the room grid, follow it through storeys and mine layers, strike the monsters of hostile interiors, retreat to the
// door when badly hurt, and come back out with it.
import { TICK_RATE, TILE_SIZE, type ColonistKind } from "@colony/shared/protocol";
import type { InteriorNpcSnapshot, InteriorNpcLive } from "@colony/shared/interiors";
import type { Colonist, Mob, Player } from "./types.js";
import { colonists, commandedTargets, mobs, orderGroupOfUnit, players, sites, state } from "./state.js";
import { advanceAlongPath, findAdjacentWalkable, findPath, isWalkableTile } from "./pathfinding.js";
import { inBounds } from "./tiles.js";
import { unitStats } from "./units.js";
import { leaveOrderGroup, isCommandable } from "./orders.js";
import { sendEvent } from "./construction.js";
import { damageColonist } from "./combat.js";
import { clearSight, companionInteriorAttack, mineRecAt } from "./mines.js";
import { companionRoomGrid } from "./interiors.js";
import { roomPath } from "./companions.js";

// ---- tuning ----
export const FOLLOW_MAX = 6;
export const FOLLOW_KINDS: ReadonlySet<ColonistKind> = new Set(["hero", "knight", "cavalry", "archer", "militia", "spearman", "pikeman", "bishop"]);
export const FOLLOW_CATCHUP_TILES = 3;
export const FOLLOW_SETTLE_SPEED = 60;
export const FOLLOW_CATCHUP_MULT = 1.25;
export const FOLLOW_CLOSE_RATE = 20;
export const FOLLOW_STOP_TILES = 0.35;
export const FOLLOW_TELEPORT_TILES = 40;
export const FOLLOW_DEFEND_TILES = 6;
export const FOLLOW_ENTER_TILES = 10;
export const FOLLOW_RETREAT_HP = 0.25;
export const FOLLOW_RETURN_HP = 0.5;
const ROW_BACK = 1.5, ROW_STEP = 1.1, COL_STEP = 1.1;

// ---- owners and their pace ----
const ownerOf = (c: Colonist): Player | undefined => {
  if (!c.follow) return undefined;
  for (const p of players.values()) if (p.profileKey === c.follow && !p.dead) return p;
  return undefined;
};
interface Pace { x: number; y: number; tick: number; speed: number; hx: number; hy: number }
const pace = new Map<string, Pace>();
// The hero's measured speed (px/s, smoothed) and heading (unit vector; kept while it stands still).
function paceOf(p: Player): Pace {
  let s = pace.get(p.id);
  if (!s) pace.set(p.id, (s = { x: p.x, y: p.y, tick: state.cycleTick, speed: 0, hx: 0, hy: 1 }));
  if (s.tick !== state.cycleTick) {
    const dt = Math.max(1, state.cycleTick - s.tick) / TICK_RATE;
    const dx = p.x - s.x, dy = p.y - s.y, d = Math.hypot(dx, dy);
    // A jump (teleport, entering a door) is not a speed.
    const v = d / dt > 1000 ? 0 : d / dt;
    s.speed = s.speed * 0.6 + v * 0.4;
    if (d > 0.5 && d < 64) (s.hx = dx / d), (s.hy = dy / d);
    s.x = p.x;
    s.y = p.y;
    s.tick = state.cycleTick;
  }
  return s;
}
// The snapshot's `follow`: the id of the online player this unit follows.
export function followOwnerId(c: Colonist): { follow?: string } {
  const p = ownerOf(c);
  return p ? { follow: p.id } : {};
}
export function followersOf(p: Player): Colonist[] {
  const out: Colonist[] = [];
  for (const c of colonists.values()) if (c.follow === p.profileKey && c.hp > 0) out.push(c);
  for (const a of inside.values()) if (a.c.follow === p.profileKey && a.c.hp > 0) out.push(a.c);
  return out.sort((a, b) => (a.id < b.id ? -1 : 1));
}
// The follower's slot behind the hero: rows of 3, turned to the hero's heading.
export function slotOf(p: Player, index: number): { x: number; y: number } {
  const s = paceOf(p);
  const row = Math.floor(index / 3), col = (index % 3) - 1;
  const back = (ROW_BACK + ROW_STEP * row) * TILE_SIZE, side = col * COL_STEP * TILE_SIZE;
  return { x: p.x - s.hx * back - s.hy * side, y: p.y - s.hy * back + s.hx * side };
}

// ---- turning it on / off ----
export function canFollow(c: Colonist, p: Player): boolean {
  return FOLLOW_KINDS.has(c.kind) && (c.clan ?? 0) === (p.clan ?? 0) && c.hp > 0 && isCommandable(c) && !c.adventureOwner && !c.callUp;
}
// `follow { unitIds, on }`: the selected units follow this hero (up to FOLLOW_MAX) or stop. Returns the toast text.
export function handleFollow(p: Player, unitIds: unknown, on: unknown): string {
  if (!Array.isArray(unitIds)) return "";
  const ids = unitIds.filter((x): x is string => typeof x === "string").slice(0, 64);
  let text: string;
  if (on === false) {
    let n = 0;
    for (const id of ids) {
      const c = colonists.get(id);
      if (!c || c.follow !== p.profileKey) continue;
      stopFollowing(c);
      n++;
    }
    text = n ? `${n} stop${n === 1 ? "s" : ""} following you` : "Nobody selected was following you";
  } else {
    const have = followersOf(p).length;
    let added = 0, full = 0, unable = 0;
    for (const id of ids) {
      const c = colonists.get(id);
      if (!c) continue;
      if (c.follow === p.profileKey) continue;
      if (!canFollow(c, p)) {
        unable++;
        continue;
      }
      if (have + added >= FOLLOW_MAX) {
        full++;
        continue;
      }
      leaveOrderGroup(c.id);
      commandedTargets.delete(c.id);
      c.follow = p.profileKey;
      delete c.followRest;
      c.squadId = null;
      c.path = [];
      added++;
    }
    const total = have + added;
    text = added ? `${added} now follow${added === 1 ? "s" : ""} you (${total} / ${FOLLOW_MAX})` : full ? `Your party is full (${FOLLOW_MAX} follow you)` : unable ? "Only your soldiers and heroes can follow you" : `Already following you (${total} / ${FOLLOW_MAX})`;
    if (added && full) text += `; ${full} left behind: the party is full`;
  }
  sendEvent(p, "build", text);
  return text;
}
export function stopFollowing(c: Colonist) {
  delete c.follow;
  delete c.followRest;
  c.rallyX = c.x;
  c.rallyY = c.y;
  c.rallyTileX = Math.floor(c.x / TILE_SIZE);
  c.rallyTileY = Math.floor(c.y / TILE_SIZE);
  c.path = [];
}

// ---- world side: a hook in colonists.ts updateColonist (before the kind AI) ----
const isHostile = (m: Mob) => !m.siteWorker && !m.creativeNeutral && !(m.siteId && sites.get(m.siteId)?.faction === "human");
const active = (m: Mob) => isHostile(m) && !m.passive && !(m.siteId && !m.guardianActive) && m.hp > 0;
// The hostile to fight for the hero now: one attacking it, else the nearest active one within FOLLOW_DEFEND_TILES.
function threatTo(p: Player): Mob | undefined {
  let best: Mob | undefined;
  let bestD = FOLLOW_DEFEND_TILES * TILE_SIZE;
  for (const m of mobs.values()) {
    if (!active(m)) continue;
    const d = Math.hypot(m.x - p.x, m.y - p.y);
    if (m.targetType === "player" && m.targetId === p.id && d <= FOLLOW_DEFEND_TILES * 2 * TILE_SIZE) return m;
    if (d < bestD) (best = m), (bestD = d);
  }
  return best;
}
// True when this tick's movement was handled here (the kind AI is skipped).
export function followStep(c: Colonist, dt: number): boolean {
  if (!c.follow) return false;
  // Any other order (a regiment order group) ends following.
  if (orderGroupOfUnit.has(c.id)) {
    stopFollowing(c);
    return false;
  }
  const p = ownerOf(c);
  if (!p) return false;
  if (c.followRest && c.hp >= c.maxHp * FOLLOW_RETURN_HP) delete c.followRest;
  const list = followersOf(p);
  const slot = slotOf(p, Math.max(0, list.indexOf(c)));
  // The guard AI leashes to the rally: keep it on the slot beside the hero.
  const st = { x: Math.floor(slot.x / TILE_SIZE), y: Math.floor(slot.y / TILE_SIZE) };
  const tile = inBounds(st.x, st.y) && isWalkableTile(st.x, st.y) ? st : { x: Math.floor(p.x / TILE_SIZE), y: Math.floor(p.y / TILE_SIZE) };
  c.rallyTileX = tile.x;
  c.rallyTileY = tile.y;
  c.rallyX = (tile.x + 0.5) * TILE_SIZE;
  c.rallyY = (tile.y + 0.5) * TILE_SIZE;
  c.postX = tile.x;
  c.postY = tile.y;
  // Defend the hero: fighting is the guard AI's (it returns to the slot after).
  if (p.interior) return false;
  const threat = threatTo(p);
  if (threat && !c.holdFire) {
    if (!c.targetMobId) {
      c.targetMobId = threat.id;
      // One attacking the hero is chased past the guard leash (as an ordered target).
      if (threat.targetType === "player" && threat.targetId === p.id) commandedTargets.set(c.id, threat.id);
    }
    return false;
  }
  if (c.targetMobId) return false;
  const stats = unitStats(c);
  const d = Math.hypot(slot.x - c.x, slot.y - c.y) / TILE_SIZE;
  // Hopelessly far (the hero rode off, or no path): placed beside the hero.
  if (d > FOLLOW_TELEPORT_TILES) {
    placeNear(c, p);
    return true;
  }
  if (d <= FOLLOW_STOP_TILES) {
    c.path = [];
    c.state = "idle";
    return true;
  }
  const s = paceOf(p);
  // The hero's pace, whatever the follower's own marching speed (a knight walks slower than a hero): near the slot
  // exactly the hero's measured speed (settling at FOLLOW_SETTLE_SPEED when it stops), further back up to
  // FOLLOW_CATCHUP_MULT x the hero's pace (or its own speed if faster) until it has caught up.
  // Near the slot a small gap closes gently (the hero's pace + FOLLOW_CLOSE_RATE per tile behind).
  const top = Math.max(stats.speed, s.speed * FOLLOW_CATCHUP_MULT, FOLLOW_SETTLE_SPEED);
  const speed = d > FOLLOW_CATCHUP_TILES ? top : Math.min(top, Math.max(FOLLOW_SETTLE_SPEED, s.speed + d * FOLLOW_CLOSE_RATE));
  const here = { x: Math.floor(c.x / TILE_SIZE), y: Math.floor(c.y / TILE_SIZE) };
  if ((here.x === tile.x && here.y === tile.y) || (tile === st && lineWalkable(c, slot))) {
    // On the slot's tile, or a clear straight line to it: steer onto the exact point.
    const step = Math.min(d * TILE_SIZE, speed * dt);
    const len = Math.hypot(slot.x - c.x, slot.y - c.y) || 1;
    c.x += ((slot.x - c.x) / len) * step;
    c.y += ((slot.y - c.y) / len) * step;
    c.path = [];
  } else {
    const last = c.path.at(-1);
    if (!last || Math.abs(last.x - tile.x) + Math.abs(last.y - tile.y) > 1 || c.repathCooldown <= 0) {
      const path = findPath(here, tile);
      c.repathCooldown = Math.floor(TICK_RATE / 2);
      if (!path) {
        if (d > 12) placeNear(c, p);
        else c.path = [];
        return true;
      }
      c.path = path;
    } else c.repathCooldown--;
    advanceAlongPath(c, dt, speed);
  }
  c.state = "returning";
  return true;
}
// Every half tile along the straight line from c to `to` is walkable.
function lineWalkable(c: { x: number; y: number }, to: { x: number; y: number }): boolean {
  const n = Math.ceil((Math.hypot(to.x - c.x, to.y - c.y) / TILE_SIZE) * 2);
  for (let i = 1; i <= n; i++) {
    const x = Math.floor((c.x + ((to.x - c.x) * i) / n) / TILE_SIZE), y = Math.floor((c.y + ((to.y - c.y) * i) / n) / TILE_SIZE);
    if (!inBounds(x, y) || !isWalkableTile(x, y)) return false;
  }
  return true;
}
// A walkable tile beside (behind) the hero.
function placeNear(c: Colonist, p: Player) {
  const t = findAdjacentWalkable(Math.floor(p.x / TILE_SIZE), Math.floor(p.y / TILE_SIZE));
  if (!t) return;
  c.x = (t.x + 0.5) * TILE_SIZE;
  c.y = (t.y + 0.5) * TILE_SIZE;
  c.path = [];
}

// ---- interiors ----
interface Inside {
  c: Colonist;
  key: string;
  variant: number;
  storey: number;
  x: number;
  y: number;
  path: { x: number; y: number }[];
  repath: number;
  act: "idle" | "walk" | "work";
}
// Followers inside a building with their hero (off the world map), by colonist id.
const inside = new Map<string, Inside>();
export const followerInside = (id: string) => inside.get(id);
const insideKey = (p: Player) => `${p.interior!.key}:${p.interior!.variant}:${p.interior!.storey}`;
const hostileRoom = (p: Player) => !!p.interior && !!mineRecAt(p.interior.tx, p.interior.ty);

function goIn(c: Colonist, p: Player, i: number) {
  const I = p.interior!;
  leaveOrderGroup(c.id);
  colonists.delete(c.id);
  c.path = [];
  c.targetMobId = null;
  // The world body waits at the door (the hero's world position).
  c.x = p.x;
  c.y = p.y;
  inside.set(c.id, { c, key: I.key, variant: I.variant, storey: I.storey, ...besideHero(p, i), path: [], repath: 0, act: "idle" });
}
function besideHero(p: Player, i: number) {
  const I = p.interior!;
  const off = [[-1, 0], [1, 0], [0, 1], [-1, 1], [1, 1], [0, -1]][i % 6];
  const grid = companionRoomGrid(p);
  const x = I.x / TILE_SIZE - 0.5 + off[0], y = I.y / TILE_SIZE - 0.5 + off[1];
  if (grid && x >= 0 && y >= 0 && x < grid.map.w && y < grid.map.h && !grid.solid[Math.round(y) * grid.map.w + Math.round(x)]) return { x, y };
  return { x: I.x / TILE_SIZE - 0.5, y: I.y / TILE_SIZE - 0.5 };
}
// Back on the world map beside the hero (or where its body waited).
function comeOut(a: Inside, p: Player | undefined) {
  inside.delete(a.c.id);
  const c = a.c;
  if (c.hp <= 0) return;
  const from = p && !p.interior ? p : c;
  const t = isWalkableTile(Math.floor(from.x / TILE_SIZE), Math.floor(from.y / TILE_SIZE)) && !(from === p)
    ? { x: Math.floor(from.x / TILE_SIZE), y: Math.floor(from.y / TILE_SIZE) }
    : findAdjacentWalkable(Math.floor(from.x / TILE_SIZE), Math.floor(from.y / TILE_SIZE));
  if (t) {
    c.x = (t.x + 0.5) * TILE_SIZE;
    c.y = (t.y + 0.5) * TILE_SIZE;
  }
  c.path = [];
  c.targetMobId = null;
  colonists.set(c.id, c);
}
// Once a tick (sim.ts, beside stepCompanions): followers go in / come out with their hero; inside they keep beside
// it, fight, and retreat when badly hurt.
export function stepFollowersInside() {
  for (const a of [...inside.values()]) {
    const p = ownerOf(a.c);
    if (a.c.hp <= 0) {
      inside.delete(a.c.id);
      continue;
    }
    if (!p || !p.interior || !a.c.follow) comeOut(a, p);
  }
  for (const p of players.values()) {
    if (p.dead || !p.interior) continue;
    const list = followersOf(p);
    if (!list.length) continue;
    const I = p.interior;
    list.forEach((c, i) => {
      const a = inside.get(c.id);
      if (!a) {
        if (c.followRest || Math.hypot(c.x - p.x, c.y - p.y) > FOLLOW_ENTER_TILES * TILE_SIZE) return;
        goIn(c, p, i);
        return;
      }
      // Up / down the stairs or to another mine layer: along with the hero.
      if (`${a.key}:${a.variant}:${a.storey}` !== insideKey(p)) Object.assign(a, { key: I.key, variant: I.variant, storey: I.storey, path: [], ...besideHero(p, i) });
      stepInside(a, p);
    });
  }
}
function stepInside(a: Inside, p: Player) {
  const c = a.c, I = p.interior!;
  const grid = companionRoomGrid(p);
  a.act = "idle";
  const goal = { x: I.x / TILE_SIZE - 0.5, y: I.y / TILE_SIZE - 0.5 };
  if (!grid) {
    a.x = goal.x;
    a.y = goal.y;
    return;
  }
  // Badly hurt in a hostile place: out to the door, not back in until mended.
  if (hostileRoom(p) && c.hp <= c.maxHp * FOLLOW_RETREAT_HP) {
    c.followRest = true;
    comeOut(a, undefined);
    sendEvent(p, "build", `${nameOf(c)} is badly hurt and falls back outside`);
    return;
  }
  const d = Math.hypot(a.x - goal.x, a.y - goal.y);
  if (d > 1.5) {
    if (state.cycleTick >= a.repath || !a.path.length) {
      a.path = roomPath(grid, a, goal);
      a.repath = state.cycleTick + 10;
    }
    const next = a.path[0];
    if (next) {
      const dx = next.x - a.x, dy = next.y - a.y, dist = Math.hypot(dx, dy), step = Math.min(dist, 0.15);
      const x = a.x + (dx / Math.max(0.001, dist)) * step, y = a.y + (dy / Math.max(0.001, dist)) * step;
      if (clearSight(grid, a, { x, y })) {
        a.x = x;
        a.y = y;
        a.act = "walk";
        if (dist < 0.18) a.path.shift();
      } else a.path = [];
    }
  }
  if (c.attackCooldownTicks > 0) c.attackCooldownTicks--;
  if (!hostileRoom(p) || c.holdFire || c.attackCooldownTicks > 0) return;
  const stats = unitStats(c);
  const ranged = !stats.melee;
  const dmg = Math.max(4, Math.min(15, stats.damage * 0.5));
  if (companionInteriorAttack(p, a.x, a.y, ranged ? 5 : 1.5, dmg)) {
    c.attackCooldownTicks = ranged ? 30 : 24;
    a.act = "work";
  }
}
const nameOf = (c: Colonist) => c.heroName ?? c.person?.name ?? c.kind;

// interiors.ts view: the followers in the hero's room (as NPCs).
export function followerSnapshots(p: Player): InteriorNpcSnapshot[] {
  if (!p.interior) return [];
  const key = insideKey(p);
  const out: InteriorNpcSnapshot[] = [];
  for (const a of inside.values()) {
    if (`${a.key}:${a.variant}:${a.storey}` !== key) continue;
    out.push({ id: "ally:" + a.c.id, name: nameOf(a.c), roleLabel: a.c.follow === p.profileKey ? "Follows you" : "Follower", x: a.x, y: a.y, color: 0xd9cfac, kind: a.c.kind === "hero" ? "knight" : a.c.kind, act: "resident" });
  }
  return out;
}
export function followerLive(p: Player): InteriorNpcLive[] {
  return followerSnapshots(p).map((n) => {
    const a = inside.get(n.id.slice(5))!;
    return { id: n.id, x: n.x, y: n.y, face: "d", pose: a.act === "work" ? "work" : a.act === "walk" ? "walk" : "idle" };
  });
}
// mines.ts monster targets: a player proxy per follower inside with its hero (the companion's mechanism).
export function followerTargets(ps: Player[]): Player[] {
  const out: Player[] = [];
  for (const p of ps) {
    if (!p.interior) continue;
    const key = insideKey(p);
    for (const a of inside.values()) {
      if (a.c.follow !== p.profileKey || `${a.key}:${a.variant}:${a.storey}` !== key) continue;
      out.push({ ...p, id: "ally:" + a.c.id, adventureAllyId: a.c.id, hp: a.c.hp, interior: { ...p.interior, x: (a.x + 0.5) * TILE_SIZE, y: (a.y + 0.5) * TILE_SIZE } });
    }
  }
  return out;
}
// mines.ts: a blow on a follower proxy. True when it was one.
export function hurtFollowerProxy(p: Player, amount: number): boolean {
  const a = p.adventureAllyId ? inside.get(p.adventureAllyId) : undefined;
  if (!a) return false;
  damageColonist(a.c, amount);
  p.hp = a.c.hp;
  p.dead = a.c.hp <= 0;
  if (a.c.hp <= 0) inside.delete(a.c.id);
  return true;
}
// saves.ts: followers inside are saved with the colonists (at the door).
export function followersInsideForSave(): Colonist[] {
  return [...inside.values()].map((a) => a.c);
}
export function resetFollowers() {
  inside.clear();
  pace.clear();
}
