import {conversationHeld} from './conversationHold.js';
import {partyEvent} from './partyLife.js';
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
import type { InteriorFacing, InteriorNpcSnapshot, InteriorNpcLive } from "@colony/shared/interiors";
import { leaveRoad, roadUnits, unitOnRoad } from "./onRoad.js";
import type { Colonist, Mob, OrderGroup, Player } from "./types.js";
import { colonists, commandedTargets, followFights, heroProfiles, mobs, orderGroupOfUnit, players, sites, state } from "./state.js";
import { advanceAlongPath, findAdjacentWalkable, findPath, isWalkableTile } from "./pathfinding.js";
import { anchorOfTile, inBounds, ownerAt, placedFootprint, tileIndex } from "./tiles.js";
import { tileIndicesOf } from "./chunks.js";
import { clanIdAt, clanOf, withClan } from "./clans.js";
import { ARMY_MARCH_BEHIND_TILES, ARMY_MARCH_JUMP_TILES, GAME_DAY_TICKS, GUARD_ALERT_RANGE_TILES, ORDER_UPDATE_TICKS } from "./constants.js";
import { dropGuardTarget, findNearestInjured, guardLeashTiles, unitStats } from "./units.js";
import { mobBodyRadius } from "./unitKinds.js";
import { siteIdNeutral } from "./siteLookup.js";
import { COMPANY_MAX, centroidOf, groupMembers, leaveOrderGroup, isCommandable, startGroupOrder } from "./orders.js";
import { isRoutedUnit } from "./tactics.js";
import { sendEvent } from "./construction.js";
import { damageColonist, meleeAttackerCap, targetHasRoom } from "./combat.js";
import { clearSight, companionInteriorAttack, mineRecAt } from "./mines.js";
import { companionRoomGrid, refreshInteriorView } from "./interiors.js";
import { roomPath } from "./companions.js";

// ---- tuning ----
// Q4.2: 6 -> 20 (the rest of the army marches behind as regiments: stepArmyMarch).
export const FOLLOW_MAX = 20;
export const FOLLOW_KINDS: ReadonlySet<ColonistKind> = new Set(["hero", "knight", "cavalry", "archer", "militia", "spearman", "pikeman", "bishop"]);
export const FOLLOW_CATCHUP_TILES = 3;
export const FOLLOW_SETTLE_SPEED = 60;
export const FOLLOW_CATCHUP_MULT = 1.25;
export const FOLLOW_CLOSE_RATE = 20;
export const FOLLOW_STOP_TILES = 0.35;
export const FOLLOW_TELEPORT_TILES = 40;
export const FOLLOW_DEFEND_TILES = 6;
export const FOLLOW_ENTER_TILES = 10;
// Q4.3: at most this many units in a building, cave or mine with their hero (the adventure companion is one of them).
// The rest wait at the entrance: a follower without room by its post at the door, the regiments where they march.
export const INDOOR_PARTY_MAX = 20;
// A hero this far off has left the fight: the follower breaks off and runs after it until this near.
export const FOLLOW_BREAK_TILES = 10;
export const FOLLOW_REJOIN_TILES = 4;
// Choosing an enemy: one on the hero counts as this much nearer, one a companion already has as this much further.
export const FOLLOW_HERO_FIRST_TILES = 4;
export const FOLLOW_SPREAD_TILES = 2;
export const FOLLOW_FALL_BACK_TILES = 3;
export const FOLLOW_RETREAT_HP = 0.25;
export const FOLLOW_RETURN_HP = 0.5;
const ROW_BACK = 1.5, ROW_STEP = 1.1, COL_STEP = 1.1;

// ---- owners and their pace ----
const ownerOf = (c: Colonist): Player | undefined => {
  if (!c.follow&&!c.adventureOwner) return undefined;
  for (const p of players.values()) if (p.profileKey === (c.follow??c.adventureOwner) && !p.dead) return p;
  return undefined;
};
interface Pace { x: number; y: number; tick: number; speed: number; hx: number; hy: number; trail:{x:number;y:number}[] }
let pace = new WeakMap<Player, Pace>();
// The hero's measured speed (px/s, smoothed) and heading (unit vector; kept while it stands still).
function paceOf(p: Player): Pace {
  let s = pace.get(p);
  if (!s) pace.set(p, (s = { x: p.x, y: p.y, tick: state.cycleTick, speed: 0, hx: 0, hy: 1,trail:[{x:p.x,y:p.y}] }));
  if (s.tick !== state.cycleTick) {
    const dt = Math.max(1, state.cycleTick - s.tick) / TICK_RATE;
    const dx = p.x - s.x, dy = p.y - s.y, d = Math.hypot(dx, dy);
    // A jump (teleport, entering a door) is not a speed.
    const v = d / dt > 1000 ? 0 : d / dt;
    s.speed = s.speed * 0.6 + v * 0.4;
    if (d > 0.5 && d < 64) (s.hx = dx / d), (s.hy = dy / d);
    if(d>64)s.trail=[{x:p.x,y:p.y}];else if(Math.hypot(p.x-s.trail.at(-1)!.x,p.y-s.trail.at(-1)!.y)>=12){s.trail.push({x:p.x,y:p.y});if(s.trail.length>128)s.trail.shift();}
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
let followersVersion=0;
const followerCache=new WeakMap<Player,{tick:number;version:number;size:number;world:Uint8Array;members:Colonist[]}>();
export function followersOf(p: Player): Colonist[] {
 const cached=followerCache.get(p),size=colonists.size+inside.size;
 if(cached&&cached.tick===state.cycleTick&&cached.version===followersVersion&&cached.size===size&&cached.world===state.tiles&&cached.members.every(c=>c.follow===p.profileKey&&c.hp>0))return cached.members;

  const out: Colonist[] = [];
  for (const c of colonists.values()) if (c.follow === p.profileKey && c.hp > 0) out.push(c);
  for (const a of inside.values()) if (a.c.follow === p.profileKey && a.c.hp > 0) out.push(a.c);
  out.sort((a,b)=>a.id<b.id?-1:1);followerCache.set(p,{tick:state.cycleTick,version:followersVersion,size,world:state.tiles,members:out});return out;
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
  followersVersion++;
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
      delete c.marchWith;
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
  followersVersion++;
  delete c.follow;
  delete c.followRest;
  delete c.partyOrder;
  c.holdFire=false;
  c.rallyX = c.x;
  c.rallyY = c.y;
  c.rallyTileX = Math.floor(c.x / TILE_SIZE);
  c.rallyTileY = Math.floor(c.y / TILE_SIZE);
  c.path = [];
}

// ---- world side: a hook in colonists.ts updateColonist (before the kind AI) ----
// A human town is left alone until it is hostile to you (siteLookup.ts).
const isHostile = (m: Mob) => !m.siteWorker && !m.creativeNeutral && !(m.siteId && siteIdNeutral(m.siteId));
const active = (m: Mob) => isHostile(m) && !m.passive && !(m.siteId && !m.guardianActive) && m.hp > 0 && m.tactic !== "rout" && m.tactic !== "leave";
// The hostiles to fight for the hero now: the ones attacking it or its party, and any within FOLLOW_DEFEND_TILES.
// Looked up once a tick per hero.
const threatCache = new WeakMap<Player, { tick: number; list: Mob[]; wide: Mob[]; party: Colonist[] }>();
function threatsTo(p: Player): Mob[] {
  return lookAround(p).list;
}
// `wide`: every hostile short of breaking off, for followers on the Aggressive stance (F3: a charge).
function lookAround(p: Player): { list: Mob[]; wide: Mob[]; party: Colonist[] } {
  const had = threatCache.get(p);
  if (had && had.tick === state.cycleTick) return had;
  const near = FOLLOW_DEFEND_TILES * TILE_SIZE, members = [...followersOf(p)], list: Mob[] = [], wide: Mob[] = [];
  // The hired companion of the adventures is one of them.
  for (const c of colonists.values()) if (c.adventureOwner === p.profileKey && !members.includes(c)) members.push(c);
  const party = new Set(members.map((c) => c.id));
  for (const m of mobs.values()) {
    const d = Math.hypot(m.x - p.x, m.y - p.y);
    // None so far off that going for it would mean breaking off at once.
    if (d > (FOLLOW_BREAK_TILES - 0.5) * TILE_SIZE || !active(m)) continue;
    if (d < near || (m.targetType === "player" && m.targetId === p.id) || (m.targetType === "colonist" && !!m.targetId && party.has(m.targetId))) list.push(m);
    wide.push(m);
  }
  const seen = { tick: state.cycleTick, list, wide, party: members };
  threatCache.set(p, seen);
  return seen;
}
// Q2.1 (James, follow-up): Hold and Neutral followers hold the hero's ground. An archer / caster further than the slot
// leash + reach from both the follower's slot and the hero is not run after (Neutral does not step back from it either);
// one that comes that close is fought. Aggressive goes for any. One already taken on is let go a tile further out.
const leftToShoot = (c: Colonist, m: Mob, p: Player, extra = 0) => {
  if (m.melee || c.stance === "aggressive") return false;
  const ground = guardLeashTiles(c) * TILE_SIZE + unitStats(c).range + extra;
  return Math.hypot(m.x - c.rallyX, m.y - c.rallyY) > ground && Math.hypot(m.x - p.x, m.y - p.y) > ground;
};
// This follower's share of them: the nearest to it that has room for another attacker, those on the hero first.
function threatFor(c: Colonist, p: Player): Mob | undefined {
  const melee = unitStats(c).melee;
  let best: Mob | undefined, bestD = Infinity;
  const tired = outOfReach.get(c);
  for (const m of c.stance === "aggressive" ? lookAround(p).wide : threatsTo(p)) {
    if (leftToShoot(c, m, p)) continue;
    if (tired && tired.id === m.id && state.cycleTick < tired.until && state.cycleTick >= tired.until - FOLLOW_SKIP_TICKS) continue;
    const cap = meleeAttackerCap(mobBodyRadius(m));
    let d = Math.hypot(m.x - c.x, m.y - c.y) / TILE_SIZE;
    if (m.targetType === "player" && m.targetId === p.id) d -= FOLLOW_HERO_FIRST_TILES;
    // Already chosen by others of the party (they may still be walking to it), or ringed: the next one.
    if (melee) {
      const others = lookAround(p).party.filter((o) => o !== c && o.targetMobId === m.id).length;
      d += others * FOLLOW_SPREAD_TILES + (others >= cap || !targetHasRoom(c.id, `m:${m.id}`, cap) ? 100 : 0);
    }
    if (d < bestD) (best = m), (bestD = d);
  }
  return best;
}
// Not fighting for now: running back to a hero who has left the fight, or too badly hurt to go on.
const breakingOff = new WeakSet<Colonist>();
const fallenBack = new WeakSet<Colonist>();
function letGo(c: Colonist) {
  if (!c.targetMobId) return;
  dropGuardTarget(c);
  c.repathCooldown = 0;
}
// No way to an enemy or a patient (a wall, a moat): no nearer for FOLLOW_STUCK_TICKS, it is left alone for a while.
const FOLLOW_STUCK_TICKS = 2 * TICK_RATE, FOLLOW_SKIP_TICKS = 6 * TICK_RATE;
const outOfReach = new WeakMap<Colonist, { id: string; until: number }>();
const going = new WeakMap<Colonist, { id: string; x: number; y: number; tick: number }>();
function stuckOn(c: Colonist, id: string, busy: boolean): boolean {
  const g = going.get(c);
  if (busy || !g || g.id !== id || state.cycleTick < g.tick || Math.hypot(c.x - g.x, c.y - g.y) > TILE_SIZE / 2) {
    going.set(c, { id, x: c.x, y: c.y, tick: state.cycleTick });
    return false;
  }
  if (state.cycleTick - g.tick < FOLLOW_STUCK_TICKS) return false;
  outOfReach.set(c, { id, until: state.cycleTick + FOLLOW_SKIP_TICKS });
  going.delete(c);
  return true;
}
// True when this tick's movement was handled here (the kind AI is skipped).
export function followStep(c: Colonist, dt: number): boolean {
  // (On a boat it keeps to the deck.)
  if ((!c.follow&&!c.adventureOwner)||c.aboard) return false;
  // Any other order (a regiment order group) ends following.
  if (!c.adventureOwner&&orderGroupOfUnit.has(c.id)) {
    stopFollowing(c);
    return false;
  }
  const p = ownerOf(c);
  if (!p) return false;
  if (c.followRest && c.hp >= c.maxHp * FOLLOW_RETURN_HP) delete c.followRest;
  const list = followersOf(p);
  // The adventure companion takes the slot after the last follower (6 while FOLLOW_MAX was 6).
  const index=c.adventureOwner?list.length:Math.max(0,list.indexOf(c));
  let slot=slotOf(p,index);
  if(c.partyOrder==='hold'){c.path=[];return false;}
  if(!lineWalkable(c,slot)){const trail=paceOf(p).trail;let distance=(1.5+index*.8)*TILE_SIZE;for(let i=trail.length-1;i>0;i--){distance-=Math.hypot(trail[i].x-trail[i-1].x,trail[i].y-trail[i-1].y);if(distance<=0){slot=trail[i-1];break;}}}

  // The guard AI leashes to the rally: keep it on the slot beside the hero.
  let st = { x: Math.floor(slot.x / TILE_SIZE), y: Math.floor(slot.y / TILE_SIZE) };
  let tile = inBounds(st.x, st.y) && isWalkableTile(st.x, st.y) ? st : { x: Math.floor(p.x / TILE_SIZE), y: Math.floor(p.y / TILE_SIZE) };
  c.rallyTileX = tile.x;
  c.rallyTileY = tile.y;
  c.rallyX = (tile.x + 0.5) * TILE_SIZE;
  c.rallyY = (tile.y + 0.5) * TILE_SIZE;
  c.postX = tile.x;
  c.postY = tile.y;
  // Defend the hero: fighting is the guard AI's (it returns to the slot after).
  // The hero indoors: the others stay with the guard AI near their post; a melee follower on Retreat withdraws to its
  // slot instead (the branch below drops any target, and nothing else here picks one).
  if (p.interior && (c.partyOrder !== "retreat" || c.kind === "bishop")) return false;
  const away = Math.hypot(p.x - c.x, p.y - c.y) / TILE_SIZE;
  if (away > FOLLOW_BREAK_TILES) breakingOff.add(c);
  else if (away < FOLLOW_REJOIN_TILES) breakingOff.delete(c);
  if (c.hp <= c.maxHp * FOLLOW_RETREAT_HP) {
    if (!fallenBack.has(c) && threatsTo(p).length) {
      fallenBack.add(c);
      sendEvent(p, "build", `${nameOf(c)} is badly hurt and falls back`);
    }
  } else if (c.hp >= c.maxHp * FOLLOW_RETURN_HP) fallenBack.delete(c);
  const out = breakingOff.has(c) || fallenBack.has(c);
  if (c.kind === "bishop") {
    // A healer never fights: it tends whoever is hurt near the hero (updateBishopColonist), else keeps its place.
    letGo(c);
    const skip = outOfReach.get(c), resting = skip?.id === "patient" && state.cycleTick < skip.until && state.cycleTick >= skip.until - FOLLOW_SKIP_TICKS;
    if (!breakingOff.has(c) && !resting && findNearestInjured(c.x, c.y, GUARD_ALERT_RANGE_TILES, c.id) && !stuckOn(c, "patient", c.state === "healing")) return false;
    c.healTargetId = null;
    c.healTargetType = null;
  } else if (out) {
    letGo(c);
    // Badly hurt: on the far side of the hero from the nearest enemy.
    const foe = fallenBack.has(c) ? threatsTo(p).reduce<Mob | undefined>((a, m) => (!a || Math.hypot(m.x - p.x, m.y - p.y) < Math.hypot(a.x - p.x, a.y - p.y) ? m : a), undefined) : undefined;
    if (foe) {
      const len = Math.hypot(p.x - foe.x, p.y - foe.y) || 1;
      const back = { x: p.x + ((p.x - foe.x) / len) * FOLLOW_FALL_BACK_TILES * TILE_SIZE, y: p.y + ((p.y - foe.y) / len) * FOLLOW_FALL_BACK_TILES * TILE_SIZE };
      const bt = { x: Math.floor(back.x / TILE_SIZE), y: Math.floor(back.y / TILE_SIZE) };
      if (inBounds(bt.x, bt.y) && isWalkableTile(bt.x, bt.y)) (slot = back), (tile = st = bt);
    }
  // Retreat (partyLife.ts, companions.ts) is holdFire as well: then the swords stay down too.
  } else if (c.partyOrder === "retreat" || (c.holdFire && !unitStats(c).melee)) {
    if (c.targetMobId) {
      if (!p.interior) return false;
      letGo(c);
    }
  } else {
    let at = c.targetMobId ? mobs.get(c.targetMobId) : undefined;
    if (at && stuckOn(c, at.id, c.state === "attacking")) letGo(c), (at = undefined);
    // Gone, or running from the fight: the next one.
    if (!at || !active(at) || leftToShoot(c, at, p, TILE_SIZE)) {
      const threat = threatFor(c, p);
      if (threat) {
        c.targetMobId = threat.id;
        c.path = [];
      } else if (c.targetMobId) letGo(c);
    } else if (state.cycleTick % TICK_RATE === 0 && unitStats(c).melee) {
      // Waiting behind a full ring: one with room instead.
      const cur = at, cap = meleeAttackerCap(mobBodyRadius(cur));
      const next = targetHasRoom(c.id, `m:${cur.id}`, cap) ? undefined : threatFor(c, p);
      if (next && next !== cur && targetHasRoom(c.id, `m:${next.id}`, meleeAttackerCap(mobBodyRadius(next)))) {
        letGo(c);
        c.targetMobId = next.id;
      }
    }
    if (c.targetMobId) {
      // Said anew every tick: the slot leash of the guard AI would let it go again otherwise.
      followFights.set(c, { mobId: c.targetMobId, tick: state.cycleTick });
      return false;
    }
  }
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

// ---- Q4.2: the rest of the army marches with the hero ----
// Units with `marchWith` (a hero's profile key) march behind it as regiments: an order group (companies of at most
// COMPANY_MAX) on the follow order at the hero, which orders.ts updateFollowOrder forms ARMY_MARCH_BEHIND_TILES back
// (past the followers) at the hero's pace: one formation march per company (battle.ts: one route for the block, no
// path per unit). An army order (hold, attack, charge, siege) takes a regiment off the march until it is done (hold:
// until Follow me); a move order takes it out of the army (orders.ts issueRegimentOrder). The hero indoors: they wait
// at the door (its world position; Q4.3). The hero offline or dead: they stay where they are.
export function marchersOf(p: Player): Colonist[] {
  const out: Colonist[] = [];
  for (const c of colonists.values()) if (c.marchWith === p.profileKey && !c.follow && !c.aboard && c.hp > 0) out.push(c);
  return out;
}
// A soldier joining this hero (hired in a town, townRecruit.ts): into the party while there is room (not indoors),
// else into the army's march.
export function joinHeroArmy(c: Colonist, p: Player): "follow" | "march" {
  if (!p.interior && canFollow(c, p) && followersOf(p).length < FOLLOW_MAX) {
    followersVersion++;
    c.follow = p.profileKey;
    delete c.marchWith;
    return "follow";
  }
  c.marchWith = p.profileKey;
  return "march";
}
// Once every ORDER_UPDATE_TICKS (sim.ts, after updateOrderGroups): marchers with no order (new, loaded, their order
// done) join the march; a block hopelessly far behind is brought up.
export function stepArmyMarch() {
  if (state.cycleTick % ORDER_UPDATE_TICKS !== 0) return;
  let by: Map<string, Colonist[]> | undefined;
  for (const c of colonists.values()) {
    if (!c.marchWith) continue;
    if (c.follow) {
      delete c.marchWith;
      continue;
    }
    // A commanded attack of its own (tactical mode) first; then back into the march.
    const t = commandedTargets.get(c.id);
    if (t && (mobs.get(t)?.hp ?? 0) > 0) continue;
    if (t) commandedTargets.delete(c.id);
    if (c.hp <= 0 || !isCommandable(c) || isRoutedUnit(c.id)) continue;
    by ??= new Map();
    const list = by.get(c.marchWith);
    if (list) list.push(c);
    else by.set(c.marchWith, [c]);
  }
  if (!by) return;
  for (const p of players.values()) {
    const list = by.get(p.profileKey);
    if (!list || p.dead) continue;
    const target = `p:${p.id}`;
    const free: Colonist[] = [], marching = new Set<OrderGroup>();
    for (const c of list) {
      const g = orderGroupOfUnit.get(c.id);
      if (!g || (!g.current && !g.queue.length)) free.push(c);
      else if (g.current?.kind === "follow" && g.current.targetId === target) marching.add(g);
    }
    if (free.length) {
      // Joined with the blocks already marching and formed afresh (the march re-forms each few tiles anyway).
      const all = [...free];
      for (const g of marching) all.push(...groupMembers(g));
      all.sort((a, b) => (a.id < b.id ? -1 : 1));
      const n = Math.ceil(all.length / COMPANY_MAX);
      for (let i = 0; i < n; i++) startGroupOrder(all.slice(Math.floor((i * all.length) / n), Math.floor(((i + 1) * all.length) / n)), { kind: "follow", targetId: target });
      continue;
    }
    for (const g of marching) {
      const members = groupMembers(g);
      if (!members.length || members.some((c) => c.targetMobId)) continue;
      const c0 = centroidOf(members);
      if (Math.hypot(c0.x - p.x, c0.y - p.y) > ARMY_MARCH_JUMP_TILES * TILE_SIZE) bringUp(g, members, p);
    }
  }
}
// The whole block, as it stands, moved up to its spot behind the hero (each on a walkable tile); it re-forms next update.
function bringUp(g: OrderGroup, members: Colonist[], p: Player) {
  const s = paceOf(p), c0 = centroidOf(members);
  const ox = p.x - s.hx * ARMY_MARCH_BEHIND_TILES * TILE_SIZE - c0.x, oy = p.y - s.hy * ARMY_MARCH_BEHIND_TILES * TILE_SIZE - c0.y;
  for (const c of members) {
    const x = c.x + ox, y = c.y + oy, tx = Math.floor(x / TILE_SIZE), ty = Math.floor(y / TILE_SIZE);
    const t = inBounds(tx, ty) && isWalkableTile(tx, ty) ? { x: tx, y: ty } : findAdjacentWalkable(inBounds(tx, ty) ? tx : Math.floor(p.x / TILE_SIZE), inBounds(tx, ty) ? ty : Math.floor(p.y / TILE_SIZE));
    if (!t) continue;
    c.x = t.x === tx && t.y === ty ? x : (t.x + 0.5) * TILE_SIZE;
    c.y = t.x === tx && t.y === ty ? y : (t.y + 0.5) * TILE_SIZE;
    c.path = [];
  }
  g.march = undefined;
  g.followAt = null;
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
  act: "idle" | "walk" | "work" | "sit";
  face?: InteriorFacing;
  // On its way (it starts once it is well behind, and then goes all the way).
  moving?: boolean;
  // How long the hero has stood still, in ticks, and the place by a bench or table it took meanwhile.
  calm?: number;
  seat?: { x: number; y: number };
}
type RoomGrid = NonNullable<ReturnType<typeof companionRoomGrid>>;
export type RoomWalker = Pick<Inside, "x" | "y" | "path" | "repath" | "act" | "face" | "moving">;
// A little faster than the hero indoors (3.5 tiles a second), so nobody trails behind.
const ROOM_STEP_TILES = 4.2 / TICK_RATE;
const ROOM_FOLLOW_SLACK_TILES = 0.9;
// Followers inside a building with their hero (off the world map), by colonist id.
const inside = new Map<string, Inside>();
export const followerInside = (id: string) => inside.get(id);
const insideKey = (p: Player) => `${p.interior!.key}:${p.interior!.variant}:${p.interior!.storey}`;
const hostileRoom = (p: Player) => !!p.interior && !!mineRecAt(p.interior.tx, p.interior.ty);

function goIn(c: Colonist, p: Player) {
  const I = p.interior!;
  leaveOrderGroup(c.id);
  colonists.delete(c.id);
  c.path = [];
  c.targetMobId = null;
  c.state="idle";
  // The world body waits at the door (the hero's world position).
  c.x = p.x;
  c.y = p.y;
  inside.set(c.id, { c, key: I.key, variant: I.variant, storey: I.storey, ...partyRoomPlace(p, c.id), path: [], repath: 0, act: "idle" });
}
// Places around the hero in a room, nearest first: the eight tiles beside it, then rings two and three tiles out.
const ROOM_SLOTS: [number, number][] = [[-1, 0], [0, 1], [-1, 1], [0, -1], [-1, -1], [1, -1], [1, 1], [1, 0]];
for (let r = 2; r <= 3; r++) {
  const ring: [number, number][] = [];
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (Math.max(Math.abs(x), Math.abs(y)) === r) ring.push([x, y]);
  ROOM_SLOTS.push(...ring.sort((a, b) => Math.hypot(...a) - Math.hypot(...b)));
}
interface RoomPlaces { tick: number; at: string; room: string; free: Map<number, { x: number; y: number }>; by: Map<string, number> }
let roomPlaces = new WeakMap<Player, RoomPlaces>();
// This one's place beside the hero in a room. It keeps the place it has while that is free, else takes a free one
// close to the hero: places counted off afresh each step made the whole party change places at every wall.
export function partyRoomPlace(p: Player, id: string, from?: { x: number; y: number }) {
  const I = p.interior!, room = insideKey(p), hx = I.x / TILE_SIZE - 0.5, hy = I.y / TILE_SIZE - 0.5, at = `${hx},${hy}`;
  let s = roomPlaces.get(p);
  if (!s || s.room !== room) roomPlaces.set(p, (s = { tick: -1, at: "", room, free: new Map(), by: new Map() }));
  if (s.tick !== state.cycleTick || s.at !== at) {
    const grid = companionRoomGrid(p);
    s.tick = state.cycleTick; s.at = at; s.free.clear();
    if (grid) ROOM_SLOTS.forEach(([dx, dy], n) => {
      const x = hx + dx, y = hy + dy;
      if (x >= 0 && y >= 0 && x < grid.map.w && y < grid.map.h && !grid.solid[Math.round(y) * grid.map.w + Math.round(x)] && clearSight(grid, { x: hx, y: hy }, { x, y })) s!.free.set(n, { x, y });
    });
    // The places of those who left the room.
    const companion = heroProfiles.get(p.profileKey)?.companion?.actor.id;
    for (const k of s.by.keys()) if (k !== companion && !inside.has(k)) s.by.delete(k);
  }
  const mine = s.by.get(id);
  const ring = (n: number) => Math.max(Math.abs(ROOM_SLOTS[n][0]), Math.abs(ROOM_SLOTS[n][1]));
  const taken = new Set(s.by.values());
  // Kept on the walk; once the hero stands, one further out moves up to a free place nearer to it.
  if (mine !== undefined && s.free.has(mine) && (p.input.dx || p.input.dy || ![...s.free.keys()].some((n) => ring(n) < ring(mine) && !taken.has(n)))) return { ...s.free.get(mine)! };
  let best: number | undefined, bestD = Infinity;
  for (const [n, q] of s.free) {
    if (taken.has(n)) continue;
    // The ring nearest to the hero first, and there the place nearest to this one.
    const d = from ? ring(n) * 100 + Math.hypot(q.x - from.x, q.y - from.y) : n;
    if (d < bestD) { best = n; bestD = d; }
  }
  if (best !== undefined) { s.by.set(id, best); return { ...s.free.get(best)! }; }
  // A small room: they double up.
  const all = [...s.free.values()];
  s.by.delete(id);
  return all.length ? { ...all[[...id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 0) % all.length] } : { x: hx, y: hy };
}
// One tick's walk towards `goal`, to within `stop` tiles; one standing still sets off only when more than `slack` away.
// Straight there when nothing is in the way, else tile by tile. Sets act and face.
export function walkInRoom(a: RoomWalker, grid: RoomGrid, goal: { x: number; y: number }, stop: number, slack: number) {
  const d = Math.hypot(a.x - goal.x, a.y - goal.y);
  a.moving = d > (a.moving ? stop : Math.max(stop, slack));
  if (!a.moving) { a.path = []; return; }
  if (clearSight(grid, a, goal)) a.path = [goal];
  else if (state.cycleTick >= a.repath || !a.path.length) {
    a.path = roomPath(grid, a, goal);
    a.repath = state.cycleTick + 10;
  }
  let left = Math.min(ROOM_STEP_TILES, Math.max(0, d - stop));
  while (left > 0.001 && a.path.length) {
    const next = a.path[0], dx = next.x - a.x, dy = next.y - a.y, dist = Math.hypot(dx, dy);
    if (dist < 0.001) { a.path.shift(); continue; }
    const step = Math.min(dist, left), x = a.x + (dx / dist) * step, y = a.y + (dy / dist) * step;
    if (!clearSight(grid, a, { x, y })) { a.path = []; break; }
    a.x = x; a.y = y; a.act = "walk";
    a.face = Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? "l" : "r") : dy < 0 ? "u" : "d";
    left -= step;
    if (step === dist) a.path.shift();
  }
}
// A free spot beside a bench, chair, table, shelf or campfire by the hero, or none.
function seatNear(a: Inside, p: Player, grid: RoomGrid, index: number): { x: number; y: number } | undefined {
  const { map, solid } = grid, I = p.interior!, hero = { x: I.x / TILE_SIZE - 0.5, y: I.y / TILE_SIZE - 0.5 };
  const props = map.props.filter((q) => /^(bench|chair|campfire|table|shelf)$/.test(q.prop) && Math.hypot(q.x - a.x, q.y - a.y) < 3);
  const prop = props[index % Math.max(1, props.length)];
  if (!prop) return undefined;
  const [ox, oy] = [[-1, 0], [1, 0], [0, 1], [-1, 1], [1, 1], [0, -1]][index % 6], q = { x: prop.x + ox, y: prop.y + oy };
  if (q.x <= 0 || q.y <= 0 || q.x >= map.w - 1 || q.y >= map.h - 1 || solid[q.y * map.w + q.x]) return undefined;
  if (Math.hypot(q.x - map.exit.x, q.y - map.exit.y) <= 1.5 || Math.hypot(q.x - hero.x, q.y - hero.y) > 1.4 || !clearSight(grid, hero, q)) return undefined;
  if (map.props.some((o) => Math.hypot(o.x - q.x, o.y - q.y) < 0.8)) return undefined;
  for (const o of inside.values()) if (o !== a && o.key === a.key && o.storey === a.storey && o.variant === a.variant && Math.hypot((o.seat ?? o).x - q.x, (o.seat ?? o).y - q.y) < 0.6) return undefined;
  return q;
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
    const companion = heroProfiles.get(p.profileKey)?.companion;
    let room = INDOOR_PARTY_MAX - (companion && companion.injuredUntil === undefined ? 1 : 0);
    for (const c of list) if (inside.has(c.id)) room--;
    list.forEach((c) => {
      const a = inside.get(c.id);
      if (!a) {
        if (room <= 0 || c.followRest || Math.hypot(c.x - p.x, c.y - p.y) > FOLLOW_ENTER_TILES * TILE_SIZE) return;
        room--;
        goIn(c, p);
        dirtyRooms.add(I.key);
        return;
      }
      // Up / down the stairs or to another mine layer: along with the hero.
      if (`${a.key}:${a.variant}:${a.storey}` !== insideKey(p)) {
        Object.assign(a, { key: I.key, variant: I.variant, storey: I.storey, path: [], seat: undefined, moving: false, ...partyRoomPlace(p, c.id) });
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
  if(conversationHeld(c)){a.act='idle';return;}
  const grid = companionRoomGrid(p);
  a.act = "idle";
  const index = Math.max(0, followersOf(p).findIndex((q) => q.id === c.id));
  // In a hostile room the first eight press round the hero, the others keep places of their own behind them.
  const press = hostileRoom(p) && index < 8;
  const still = !p.input.dx && !p.input.dy;
  if (!still || hostileRoom(p)) { a.seat = undefined; a.calm = 0; }
  // The hero stands about in a peaceful room: after a second it looks for a seat near it, once, and keeps it.
  else if ((a.calm = (a.calm ?? 0) + 1) === TICK_RATE && grid) a.seat = seatNear(a, p, grid, index);
  const goal = press ? { x: I.x / TILE_SIZE - 0.5, y: I.y / TILE_SIZE - 0.5 } : a.seat ?? partyRoomPlace(p, c.id, a);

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
  if (c.partyOrder !== "hold") walkInRoom(a, grid, goal, press ? 1.5 : 0.1, press || a.seat ? 0 : ROOM_FOLLOW_SLACK_TILES);
  if (a.seat && a.act === "idle" && Math.hypot(a.x - a.seat.x, a.y - a.seat.y) < 0.2) a.act = "sit";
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
    out.push({ id: "ally:" + a.c.id, name: nameOf(a.c), roleLabel: a.c.follow === p.profileKey ? "Follows you" : "Follower", x: a.x, y: a.y, color: 0xd9cfac, kind: a.c.kind, act: "resident", ...(a.c.armourTier ? { armourTier: a.c.armourTier } : {}), ...(a.c.kind === "hero" ? { heroClass: a.c.heroClass ?? "champion" } : {}) });
  }
  return out;
}
export function followerLive(p: Player): InteriorNpcLive[] {
  return followerSnapshots(p).map((n) => {
    const a = inside.get(n.id.slice(5))!;
    return { id: n.id, x: n.x, y: n.y, face: a.face ?? "d", pose: a.act === "work" ? "work" : a.act === "walk" ? "walk" : a.act === "sit" ? "sit" : "idle" };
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
// Test hook: take a follower indoors (or bring them back out).
export function followerIndoors(id: string, away: boolean) {
  const c = colonists.get(id);
  if (away && c) {
    inside.set(id, { c, key: "test", variant: 0, storey: 0, x: 0, y: 0, path: [], repath: 0, act: "idle" } as unknown as Inside);
    colonists.delete(id);
  } else if (!away && inside.has(id)) {
    colonists.set(id, inside.get(id)!.c);
    inside.delete(id);
  }
}
// Anyone in service wherever they are: on the map, in a room with the hero, or knocked out.
export function followerAnywhere(id: string): { c: Colonist; downed: boolean } | undefined {
  const c = colonists.get(id) ?? inside.get(id)?.c ?? unitOnRoad(id);
  if (c) return { c, downed: false };
  const hurt = downed.get(id);
  return hurt ? { c: hurt, downed: true } : undefined;
}
// Someone leaving your service goes from wherever they are: the map, a room, or the knocked-out list.
export function removeFollower(id: string) {
  const a = inside.get(id);
  if (a) dirtyRooms.add(a.key);
  inside.delete(id);
  downed.delete(id);
  colonists.delete(id);
  leaveRoad(id);
  followersVersion++;
}

// saves.ts: followers inside (their world body at the door) and knocked-out ones (`knockedOut` set) are saved with
// the colonists. Q4b.2: so are the soldiers of a host on the road (onRoad.ts).
export function followersInsideForSave(): Colonist[] {
  return [...inside.values()].map((a) => a.c).concat([...downed.values()], roadUnits());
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
  roomPlaces = new WeakMap();
  pace = new WeakMap<Player,Pace>();
  followersVersion++;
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
      partyEvent(p,'recovery',c.id);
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
