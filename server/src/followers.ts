// followers.ts: companions that follow the hero (COMPANIONS-2026-11-29.md). Up to FOLLOW_MAX of your fighters
// (Keep heroes, soldiers, bishops) follow a hero (Colonist.follow = the hero's profile key, saved with the colonist):
// a loose formation behind it at its pace (full speed only to catch up), stopping when it stops, fighting what
// threatens it (the guard AI with the rally on the follower's slot), placed beside it when hopelessly far. They go
// into buildings with it (taken off the world map like the adventure companion, companions.ts), stay beside it on
// the room grid, follow it through storeys and mine layers, strike the monsters of hostile interiors, retreat to the
// door when badly hurt, and come back out with it.
// Section 2: followers are never killed. At 0 HP (world or interior) they are knocked out: out of the party and off
// the map, carried to the nearest own Church (or held "awaiting a Church"), revived there by the hero for
// FOLLOW_REVIVE_GOLD, then recovering at reduced stats for FOLLOW_RECOVER_DAYS (shared/src/party.ts).
import { TICK_RATE, TILE_SIZE, TileType, type ColonistKind } from "@colony/shared/protocol";
import { FOLLOW_RECOVER_DAYS, FOLLOW_REVIVE_GOLD, FOLLOW_REVIVE_HP_MULT, FOLLOW_REVIVE_RANGE_TILES, type PartySnapshot } from "@colony/shared/party";
import type { InteriorNpcSnapshot, InteriorNpcLive } from "@colony/shared/interiors";
import type { Colonist, Mob, Player } from "./types.js";
import { colonists, commandedTargets, mobs, orderGroupOfUnit, players, sites, state } from "./state.js";
import { advanceAlongPath, findAdjacentWalkable, findPath, isWalkableTile } from "./pathfinding.js";
import { anchorOfTile, inBounds, ownerAt, placedFootprint, tileIndex } from "./tiles.js";
import { tileIndicesOf } from "./chunks.js";
import { clanIdAt, clanOf, withClan } from "./clans.js";
import { GAME_DAY_TICKS } from "./constants.js";
import { unitStats } from "./units.js";
import { leaveOrderGroup, isCommandable } from "./orders.js";
import { sendEvent } from "./construction.js";
import { damageColonist } from "./combat.js";
import { clearSight, companionInteriorAttack, mineRecAt } from "./mines.js";
import { companionRoomGrid, refreshInteriorView } from "./interiors.js";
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
  dirtyRooms.add(a.key);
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
        dirtyRooms.add(I.key);
        return;
      }
      // Up / down the stairs or to another mine layer: along with the hero.
      if (`${a.key}:${a.variant}:${a.storey}` !== insideKey(p)) {
        Object.assign(a, { key: I.key, variant: I.variant, storey: I.storey, path: [], ...besideHero(p, i) });
        dirtyRooms.add(I.key);
      }
      stepInside(a, p);
    });
  }
  if (state.cycleTick % TICK_RATE === 0) stepKnockedOut();
  // A follower came in, moved with the hero to another storey / layer, left or was knocked out: the room's view
  // (its NPC list) goes out again at once.
  for (const key of dirtyRooms) refreshInteriorView(key);
  dirtyRooms.clear();
}
const dirtyRooms = new Set<string>();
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
  const stats = unitStats(c); // its damage carries the recovering multiplier (units.ts)
  const ranged = !stats.melee;
  const dmg = Math.max(4, Math.min(15, stats.damage * 0.5));
  if (companionInteriorAttack(p, a.x, a.y, ranged ? 5 : 1.5, dmg)) {
    c.attackCooldownTicks = ranged ? 30 : 24;
    a.act = "work";
  }
}
const nameOf = (c: Colonist) => c.heroName ?? c.person?.name ?? `Your ${c.kind}`;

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
// saves.ts: followers inside (their world body at the door) and knocked-out ones (`knockedOut` set) are saved with
// the colonists.
export function followersInsideForSave(): Colonist[] {
  return [...inside.values()].map((a) => a.c).concat([...downed.values()]);
}
// saves.ts, after the colonists are restored: knocked-out followers back into their list (off the map). Saves from
// before section 2 have none.
export function restoreFollowers() {
  resetFollowers();
  for (const c of [...colonists.values()]) {
    if (!c.knockedOut) continue;
    if (typeof c.knockedOut.owner !== "string") {
      delete c.knockedOut;
      continue;
    }
    colonists.delete(c.id);
    c.hp = 0;
    delete c.follow;
    downed.set(c.id, c);
  }
}
export function resetFollowers() {
  inside.clear();
  pace.clear();
  downed.clear();
  dirtyRooms.clear();
}

// ---- knocked out, never killed (section 2) ----
// Knocked-out followers (off the map, hp 0, `knockedOut` set), by colonist id.
const downed = new Map<string, Colonist>();
export const knockedOutFollowers = (): Colonist[] => [...downed.values()];
const tellOwner = (key: string, text: string) => {
  for (const p of players.values()) if (p.profileKey === key) sendEvent(p, "build", text);
};
const isOwnChurch = (clan: number, x: number, y: number) =>
  inBounds(x, y) && state.tiles[tileIndex(x, y)] === TileType.ChurchPost && ownerAt(tileIndex(x, y)) === 0 && clanIdAt(x, y) === clan;
// The clan's own Churches (anchors; not a town's).
function ownChurches(clan: number): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (const i of tileIndicesOf(TileType.ChurchPost)) {
    const x = i % state.WORLD_TILES_X, y = Math.floor(i / state.WORLD_TILES_X);
    if (isOwnChurch(clan, x, y)) out.push(anchorOfTile(x, y));
  }
  return out;
}
function nearestChurch(clan: number, px: number, py: number): { x: number; y: number } | null {
  let best: { x: number; y: number } | null = null, bestD = Infinity;
  for (const ch of ownChurches(clan)) {
    const d = Math.hypot(ch.x + 0.5 - px / TILE_SIZE, ch.y + 0.5 - py / TILE_SIZE);
    if (d < bestD) (best = { x: ch.x, y: ch.y }), (bestD = d);
  }
  return best;
}
// The own Church the hero stands in, or beside (within FOLLOW_REVIVE_RANGE_TILES of its footprint), else null.
export function churchOfHero(p: Player): { x: number; y: number } | null {
  const clan = p.clan ?? 0;
  if (p.interior) {
    const a = anchorOfTile(p.interior.tx, p.interior.ty);
    return isOwnChurch(clan, a.x, a.y) ? a : null;
  }
  const hx = p.x / TILE_SIZE, hy = p.y / TILE_SIZE;
  for (const ch of ownChurches(clan)) {
    const fp = placedFootprint(ch.x, ch.y);
    const dx = Math.max(ch.x - hx, 0, hx - (ch.x + fp.w)), dy = Math.max(ch.y - hy, 0, hy - (ch.y + fp.h));
    if (Math.hypot(dx, dy) <= FOLLOW_REVIVE_RANGE_TILES) return ch;
  }
  return null;
}
const churchText = (ch: { x: number; y: number } | null) => (ch ? `the Church at (${ch.x}, ${ch.y})` : "no Church yet");
// combat.ts damageColonist, at 0 HP: a party follower is knocked out instead of killed (no grave, no vacancy, no
// hero fee). True when it was one.
export function followerKnockedOut(c: Colonist): boolean {
  if (!c.follow) return false;
  const owner = c.follow;
  const a = inside.get(c.id);
  if (a) {
    inside.delete(c.id);
    dirtyRooms.add(a.key);
  }
  colonists.delete(c.id);
  leaveOrderGroup(c.id);
  commandedTargets.delete(c.id);
  c.hp = 0;
  delete c.follow;
  delete c.followRest;
  c.path = [];
  c.targetMobId = null;
  c.state = "idle";
  const church = nearestChurch(c.clan ?? 0, c.x, c.y);
  c.knockedOut = { owner, church };
  downed.set(c.id, c);
  if (c.kind === "hero") state.heroRosterVersion++;
  tellOwner(owner, church
    ? `${nameOf(c)} is knocked out and carried to ${churchText(church)}: revive them there (${FOLLOW_REVIVE_GOLD} gold)`
    : `${nameOf(c)} is knocked out, awaiting a Church: build one to revive them`);
  return true;
}
// Once a second: those waiting are carried to a new Church; a lost Church's patients to the next one (or waiting).
// Recovering followers: back to full strength at `until`; a max HP rewritten meanwhile (level up, upgrade) is the new
// base.
function stepKnockedOut() {
  for (const c of downed.values()) {
    const k = c.knockedOut!;
    if (k.church && isOwnChurch(c.clan ?? 0, k.church.x, k.church.y)) continue;
    const next = nearestChurch(c.clan ?? 0, c.x, c.y);
    if (!next && !k.church) continue;
    k.church = next;
    tellOwner(k.owner, next ? `${nameOf(c)} is carried to ${churchText(next)}` : `${nameOf(c)}'s Church is gone: they await a new Church`);
  }
  for (const c of [...colonists.values(), ...[...inside.values()].map((a) => a.c)]) {
    const r = c.recover;
    if (!r) continue;
    if (state.cycleTick >= r.until) {
      if (c.maxHp === r.cap) c.maxHp = r.base;
      delete c.recover;
      if (c.follow) tellOwner(c.follow, `${nameOf(c)} has recovered: back to full strength`);
    } else if (c.maxHp !== r.cap) {
      r.base = c.maxHp;
      r.cap = Math.max(1, Math.round(r.base * FOLLOW_REVIVE_HP_MULT));
      c.maxHp = r.cap;
      c.hp = Math.min(c.hp, c.maxHp);
    }
  }
}
// Reduced stats for FOLLOW_RECOVER_DAYS (max HP now; damage in units.ts unitStats). Also the expedition companion's
// forge recovery (companions.ts).
export function startRecovery(c: Colonist) {
  const base = c.recover?.base ?? c.maxHp;
  const cap = Math.max(1, Math.round(base * FOLLOW_REVIVE_HP_MULT));
  c.maxHp = cap;
  c.hp = cap;
  c.recover = { until: state.cycleTick + FOLLOW_RECOVER_DAYS * GAME_DAY_TICKS, base, cap };
}
// Game days of reduced stats left (snapshot `recover`).
export const recoverDaysLeft = (c: Colonist): number | undefined =>
  c.recover ? Math.max(0, Math.ceil(((c.recover.until - state.cycleTick) / GAME_DAY_TICKS) * 10) / 10) : undefined;
// Why the hero cannot revive `c` now ("" = it can).
function reviveBlock(p: Player, c: Colonist): string {
  if (p.dead) return "You are dead";
  if (!ownChurches(p.clan ?? 0).length) return "No Church: build one to revive them";
  if (!churchOfHero(p)) return `Go to a Church to revive them (they lie at ${churchText(c.knockedOut?.church ?? null)})`;
  if (withClan(clanOf(p), () => state.stock.gold) < FOLLOW_REVIVE_GOLD) return `Not enough gold (${FOLLOW_REVIVE_GOLD})`;
  return "";
}
// `reviveFollower { id }`: at an own Church the hero revives a knocked-out follower of its own for FOLLOW_REVIVE_GOLD
// clan gold. It stands up beside the hero (outside: at the door, and goes in with the hero) and rejoins the party
// if there is room. Returns the toast text.
export function handleReviveFollower(p: Player, id: unknown): string {
  const c = typeof id === "string" ? downed.get(id) : undefined;
  let text: string;
  if (!c || c.knockedOut?.owner !== p.profileKey) text = "Nobody of yours by that name lies knocked out";
  else {
    const block = reviveBlock(p, c);
    if (block) text = `${nameOf(c)}: ${block}`;
    else {
      withClan(clanOf(p), () => (state.stock.gold -= FOLLOW_REVIVE_GOLD));
      downed.delete(c.id);
      delete c.knockedOut;
      startRecovery(c);
      const t = findAdjacentWalkable(Math.floor(p.x / TILE_SIZE), Math.floor(p.y / TILE_SIZE));
      if (t) {
        c.x = (t.x + 0.5) * TILE_SIZE;
        c.y = (t.y + 0.5) * TILE_SIZE;
      }
      c.path = [];
      c.targetMobId = null;
      c.attackCooldownTicks = 0;
      c.state = "idle";
      colonists.set(c.id, c);
      if (c.kind === "hero") state.heroRosterVersion++;
      const room = followersOf(p).length < FOLLOW_MAX && canFollow(c, p);
      if (room) c.follow = p.profileKey;
      else stopFollowing(c);
      text = `${nameOf(c)} is revived (${FOLLOW_REVIVE_GOLD} gold) and recovering for ${FOLLOW_RECOVER_DAYS} days at ${Math.round(FOLLOW_REVIVE_HP_MULT * 100)}% strength${room ? "" : "; your party is full, so they stay here"}`;
    }
  }
  sendEvent(p, "build", text);
  return text;
}
// PlayerSnapshot.party: this hero's knocked-out followers (missing when none).
export function partySnapshot(p: Player): { party?: PartySnapshot } {
  const down = [...downed.values()].filter((c) => c.knockedOut!.owner === p.profileKey);
  if (!down.length) return {};
  return { party: { down: down.map((c) => ({ id: c.id, name: nameOf(c), kind: c.kind, church: c.knockedOut!.church })), atChurch: !!churchOfHero(p) } };
}
// construction.ts Church panel: this hero's knocked-out followers to revive.
export function churchReviveInfo(p: Player | undefined): { id: string; name: string; gold: number; enabled: boolean; reason: string }[] {
  if (!p) return [];
  return [...downed.values()].filter((c) => c.knockedOut!.owner === p.profileKey).map((c) => {
    const reason = reviveBlock(p, c);
    return { id: c.id, name: nameOf(c), gold: FOLLOW_REVIVE_GOLD, enabled: !reason, reason };
  });
}
