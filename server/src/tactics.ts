// tactics.ts: Monster tactics (regiments, flanking, cover, morale, routs) and player regiment morale.
// Split out of index.ts (ROADMAP "Server module split"); behaviour unchanged.
import { shortageMorale } from "./armyUpkeep.js";
import { isSoldierKind } from "./unitKinds.js";
import { isWallTile } from "./buildingTiles.js";
import { isRearMob, mobRole } from "./mobRoles.js";
import { regimentKey, isMoraleAnchor, tacticsEvent } from "./regimentState.js";
import { isGuardOrMilitiaKind, isDormantGuardian, isSiegeKind } from "./unitKinds.js";
import { barracksMoraleMult } from "./structures.js";
import { heroStatValues, regimentNerveMult } from "./personStats.js";
import { TICK_RATE, TILE_SIZE, TileType, isGateTile } from "@colony/shared/protocol";
import type {
  Colonist, EnemyUnit, Mob, MobTargetType, OrderGroup, PlayerMoraleState, RegimentState, TileCoord,
} from "./types.js";
import {
  BUILDING_HP_BIG, COVER_BREACH_HP_FRACTION, COVER_ENCLOSURE_TILES, COVER_REENGAGE_RATIO, FLANK_ARC_TILES,
  FLANK_BEHIND_TILES, FLANK_CONTACT_TILES, FLANK_DETACH_FRACTION, FLANK_ENGAGE_TILES, FLANK_MAX_TICKS,
  FLANK_MIN_FRONT_FOR_DETACH, FLANK_WAYPOINT_REACH_PX, MOB_ATTACK_COOLDOWN_TICKS, MOB_REPATH_TICKS,
  MORALE_ANCHOR_RESIST, MORALE_CASUALTY, MORALE_FRONT_LOST_PER_SEC, MORALE_LEADER_WEIGHT, MORALE_MAX,
  MORALE_OUTFLANKED_PER_SEC, MORALE_OUTNUMBERED_PER_SEC, MORALE_RALLY, MORALE_RALLY_QUIET_TICKS,
  MORALE_RECOVER_PER_SEC, MORALE_ROLE_WEIGHT, MORALE_ROUT, MORALE_WINNING_RATIO, PLAYER_MORALE_ANCHOR_RESIST,
  PLAYER_MORALE_ANCHOR_TILES, PLAYER_MORALE_CASUALTY, PLAYER_MORALE_FRONT_LOST_PER_SEC, PLAYER_MORALE_GRACE_TICKS,
  PLAYER_MORALE_MIN_UNITS, PLAYER_MORALE_NEW_FIGHT_TICKS, PLAYER_MORALE_OUTFLANKED_PER_SEC,
  PLAYER_MORALE_OUTNUMBERED_PER_SEC, PLAYER_MORALE_RALLY, PLAYER_MORALE_RECOVER_PER_SEC, PLAYER_MORALE_RESIST_FLOOR,
  PLAYER_MORALE_ROUT, PLAYER_MORALE_SCAN_TILES, PLAYER_MORALE_TC_RECOVER_MULT, PLAYER_MORALE_TC_RESIST,
  PLAYER_MORALE_TC_TILES, PLAYER_MORALE_TOAST_COOLDOWN_TICKS, PLAYER_MORALE_TOWER_RESIST, PLAYER_MORALE_TOWER_TILES,
  PLAYER_MORALE_WALL_RESIST, PLAYER_MORALE_WALL_TILES, PLAYER_MORALE_WAVER, PLAYER_MORALE_WAVERING_DAMAGE,
  PLAYER_MORALE_WINNING_PER_SEC, PLAYER_ROUT_MAX_TICKS, MORALE_FLANK_HIT, MORALE_REAR_HIT, MORALE_HIT_REF_SIZE,
  PLAYER_MORALE_BASE_FLOOR, ROUT_FLEE_TILES, ROUT_TC_MAX_TILES, PLAYER_ROUT_MIN_TICKS, PLAYER_ROUT_QUIET_TICKS,
  RAID_CRUSHED_FRACTION, RAID_LEAVE_MAX_TICKS, RAID_MORALE_ANCHOR_RESIST, RAID_MORALE_CASUALTY,
  RAID_MORALE_FRONT_LOST_PER_SEC, RAID_MORALE_GRACE_TICKS, RAID_MORALE_OUTFLANKED_PER_SEC,
  RAID_MORALE_OUTNUMBERED_PER_SEC, RAID_MORALE_ROUT, ROUT_SPEED_FACTOR, ROUT_TOAST_COOLDOWN_TICKS, SITE_KIND_WALLED,
  TACTICS_EVAL_TICKS, TACTICS_OUTNUMBERED_RATIO, TACTICS_SCAN_TILES, TACTICS_SPREAD_CAP_TILES,
} from "./constants.js";
import {
  battleRegiments, clans, colonists, mobs, mobsWithoutRoute, moraleRegimentOfUnit, orderGroupOfUnit, orderGroups, playerMorale, players,
  raidGroups, regiments, routedUnits, state, walledSites,
} from "./state.js";
import { inBounds, resourceKey, tileIndex, tileOfPixel, tileToPixelCenter } from "./tiles.js";
import { advanceAlongPath, findPath, isWalkableTile } from "./pathfinding.js";
import { tileDistance } from "./worldgen.js";
import { nearestTownCenter } from "./colonists.js";
import { forEachClan, moraleKey } from "./clans.js";
import {
  armyRegimentsNow, colonistRole, dropGuardTarget, isRearColonist, 
  nearestMeleeSoldier, unitStats,
} from "./units.js";
import {
  livingTowersNear, releaseSlot, structureHp, towerCooldownTicks, towerStatsForLevel,
} from "./combat.js";

import { raidGroupMembers, releaseRaidMob, sideRaids, stepRaidMobToward } from "./raids.js";
import { playerDamage } from "./heroes.js";
import { centroidOf, formGroupAt, leaveOrderGroup, rallyUnit, startArmyOrder } from "./orders.js";
import { broadcastEvent } from "./net.js";
import type * as GroupTactics from "./groupTactics/index.js";
import { centroid, lineFrame, routeOpen, walkableAt } from "./groupTactics/routes.js";
import { clearFriendlyTactics, planFriendlyGroup, pruneFriendlyGroups } from "./groupTactics/friendly.js";
import { resetTells } from "./groupTactics/modelPick.js";

// The tactics library (groupTactics/) is built on this file, so it says it is here instead of being imported.
type Library = Pick<typeof GroupTactics, "endPlan" | "planGroupTactic" | "stepGroupTactic">;
let library: Library | null = null;
export function setGroupTactics(l: Library) {
  library = l;
}
function groupTactics(): Library {
  if (!library) throw new Error("tactics: groupTactics/index.ts is not loaded");
  return library;
}

// Q4.12: a blow on a formed regiment's flank / rear (battle.ts blowMultOn*, by attack angle against its facing) shakes
// it: MORALE_FLANK_HIT / MORALE_REAR_HIT, less for a big regiment (MORALE_HIT_REF_SIZE / its peak), taken with the
// rest of its losses at its next evaluation (so its resistances and grace apply as to any drain).
const hitShock = (rear: boolean, peak: number) => ((rear ? MORALE_REAR_HIT : MORALE_FLANK_HIT) * MORALE_HIT_REF_SIZE) / Math.max(MORALE_HIT_REF_SIZE, peak);
export function noteFlankHitOnMob(m: Mob, rear: boolean) {
  const key = regimentKey(m);
  const reg = key ? regiments.get(key) : undefined;
  if (reg && !reg.routed) reg.pendingLoss += hitShock(rear, reg.peak);
}
export function noteFlankHitOnColonist(c: Colonist, rear: boolean) {
  const reg = playerMorale.get(moraleRegimentOfUnit.get(c.id) ?? "");
  if (reg && reg.active && !reg.routed) reg.pendingLoss += hitShock(rear, reg.peak);
}

export function noteRegimentCasualty(m: Mob) {
  const key = regimentKey(m);
  const reg = key ? regiments.get(key) : undefined;
  if (!reg) return;
  const weight = isMoraleAnchor(m) ? MORALE_LEADER_WEIGHT : m.kind === "catapult" ? MORALE_ROLE_WEIGHT.ranged : MORALE_ROLE_WEIGHT[mobRole(m)];
  reg.pendingLoss += ((reg.raid ? RAID_MORALE_CASUALTY : MORALE_CASUALTY) * weight) / Math.max(3, reg.peak);
}

// The player's forces within radiusPx of (cx, cy): summed HP and damage per mob attack interval.
export function playerForceNear(cx: number, cy: number, radiusPx: number): { hp: number; dmg: number; units: EnemyUnit[] } {
  let hp = 0;
  let dmg = 0;
  const units: EnemyUnit[] = [];
  for (const c of colonists.values()) {
    if (!isGuardOrMilitiaKind(c.kind) || c.hp <= 0) continue;
    if (Math.abs(c.x - cx) > radiusPx || Math.abs(c.y - cy) > radiusPx || Math.hypot(c.x - cx, c.y - cy) > radiusPx) continue;
    const stats = unitStats(c);
    hp += c.hp;
    dmg += (stats.damage * MOB_ATTACK_COOLDOWN_TICKS) / Math.max(1, stats.cooldown);
    units.push({ type: "colonist", id: c.id, x: c.x, y: c.y, rear: isRearColonist(c) });
  }
  if (!state.testPlayersIgnored) {
    for (const p of players.values()) {
      if (p.dead || p.interior || Math.hypot(p.x - cx, p.y - cy) > radiusPx) continue;
      hp += p.hp;
      dmg += playerDamage(p);
      units.push({ type: "player", id: p.id, x: p.x, y: p.y, rear: false });
    }
  }
  const t = tileOfPixel(cx, cy);
  for (const tw of livingTowersNear(t.x, t.y, radiusPx / TILE_SIZE, 0)) {
    hp += structureHp(tw.x, tw.y)?.hp ?? BUILDING_HP_BIG;
    dmg += (towerStatsForLevel(tw.level).damage * MOB_ATTACK_COOLDOWN_TICKS) / towerCooldownTicks(tw.level);
  }
  return { hp, dmg, units };
}

// The walkable tiles (mob's view: closed gates solid) reachable from `start` without passing
// COVER_ENCLOSURE_TILES from it, if they are closed off and at least one wall / gate closes them;
// barriers are the wall / gate tiles bordering them. null: open ground, or a gap / open gate (a breach).
export function walledEnclosure(start: TileCoord): { tiles: TileCoord[]; barriers: TileCoord[] } | null {
  if (!isWalkableTile(start.x, start.y)) return null;
  const seen = new Set<number>([tileIndex(start.x, start.y)]);
  const barrierSeen = new Set<number>();
  const tilesOut: TileCoord[] = [start];
  const barriers: TileCoord[] = [];
  for (let i = 0; i < tilesOut.length; i++) {
    const t = tilesOut[i];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = { x: t.x + dx, y: t.y + dy };
      if (!inBounds(n.x, n.y)) continue;
      const idx = tileIndex(n.x, n.y);
      if (seen.has(idx) || barrierSeen.has(idx)) continue;
      if (isWalkableTile(n.x, n.y)) {
        if (Math.max(Math.abs(n.x - start.x), Math.abs(n.y - start.y)) > COVER_ENCLOSURE_TILES) return null;
        seen.add(idx);
        tilesOut.push(n);
      } else {
        barrierSeen.add(idx);
        const tt = state.tiles[idx] as TileType;
        if (isWallTile(tt) || isGateTile(tt)) barriers.push(n);
      }
    }
  }
  return barriers.length > 0 ? { tiles: tilesOut, barriers } : null;
}

export function enclosureBreached(e: { barriers: TileCoord[] }): boolean {
  return e.barriers.some((b) => {
    const s = structureHp(b.x, b.y);
    return !!s && s.hp < s.max * COVER_BREACH_HP_FRACTION;
  });
}

// Where the regiment shelters: from its walled site's home, else (mobs already inside walls) from the
// member nearest its centroid. Only regiments that own walls (walledSites / SITE_KIND_WALLED) or stand
// inside a walled enclosure get one.
export function regimentShelter(reg: RegimentState, members: Mob[], cx: number, cy: number) {
  const site = members.find((m) => m.siteId)?.siteKind ?? null;
  if (walledSites.has(reg.id) || (site && SITE_KIND_WALLED[site])) {
    const e = walledEnclosure(tileOfPixel(reg.homeX, reg.homeY));
    if (e) return e;
  }
  const near = members.reduce((b, m) => (Math.hypot(m.x - cx, m.y - cy) < Math.hypot(b.x - cx, b.y - cy) ? m : b));
  return walledEnclosure(tileOfPixel(near.x, near.y));
}

// Posts inside the shelter: ranged / casters on the wall-side tiles nearest the enemy (fire over the
// wall), melee on the tiles nearest a gate (or the enemy, with no gate) to hold the way in.
export function assignShelterPosts(reg: RegimentState, members: Mob[], e: { tiles: TileCoord[]; barriers: TileCoord[] }, ex: number, ey: number) {
  reg.posts.clear();
  const used = new Set<string>();
  const barrierKeys = new Set(e.barriers.map((b) => resourceKey(b.x, b.y)));
  const gatesIn = e.barriers.filter((b) => isGateTile(state.tiles[tileIndex(b.x, b.y)]));
  const enemyTile = { x: ex / TILE_SIZE, y: ey / TILE_SIZE };
  const byWall = e.tiles
    .filter((t) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => barrierKeys.has(resourceKey(t.x + dx, t.y + dy))))
    .sort((a, b) => tileDistance(a, enemyTile) - tileDistance(b, enemyTile));
  const toward = gatesIn.length > 0 ? gatesIn : [{ x: Math.floor(enemyTile.x), y: Math.floor(enemyTile.y) }];
  const byGate = e.tiles
    .slice()
    .sort((a, b) => Math.min(...toward.map((g) => tileDistance(a, g))) - Math.min(...toward.map((g) => tileDistance(b, g))));
  for (const m of members) {
    const list = m.melee ? byGate : byWall.length > 0 ? byWall : byGate;
    const post = list.find((t) => !used.has(resourceKey(t.x, t.y)));
    if (!post) continue;
    used.add(resourceKey(post.x, post.y));
    reg.posts.set(m.id, post);
  }
}

// A point on the map edge straight away from (ax, ay) as seen from the mob (the nearest edge when
// they coincide); a walkable tile near it when there is one.
export function fleeEdgePoint(m: Mob, ax: number, ay: number): { x: number; y: number } {
  const t = tileOfPixel(m.x, m.y);
  let vx = m.x - ax;
  let vy = m.y - ay;
  if (Math.hypot(vx, vy) < 1) {
    const dW = t.x;
    const dE = state.WORLD_TILES_X - 1 - t.x;
    const dN = t.y;
    const dS = state.WORLD_TILES_Y - 1 - t.y;
    const min = Math.min(dW, dE, dN, dS);
    vx = min === dW ? -1 : min === dE ? 1 : 0;
    vy = vx !== 0 ? 0 : min === dN ? -1 : 1;
  }
  const maxX = state.WORLD_TILES_X - 1;
  const maxY = state.WORLD_TILES_Y - 1;
  const tx = vx > 0 ? (maxX - t.x) / vx : vx < 0 ? -t.x / vx : Infinity;
  const ty = vy > 0 ? (maxY - t.y) / vy : vy < 0 ? -t.y / vy : Infinity;
  const k = Math.min(tx, ty);
  const e = {
    x: Math.min(maxX, Math.max(0, Math.round(t.x + vx * k))),
    y: Math.min(maxY, Math.max(0, Math.round(t.y + vy * k))),
  };
  const alongX = tx > ty; // hit the north / south edge: search along x
  for (let d = 0; d <= 10; d++) {
    for (const s of [d, -d]) {
      const x = alongX ? Math.min(maxX, Math.max(0, e.x + s)) : e.x;
      const y = alongX ? e.y : Math.min(maxY, Math.max(0, e.y + s));
      if (isWalkableTile(x, y)) return tileToPixelCenter({ x, y });
    }
  }
  return tileToPixelCenter(e);
}

export function despawnMob(m: Mob) {
  // A Blood Night captain leaving the map takes its banner with it (the raid no longer has one).
  if (m.raidClan !== undefined) for (const c of clans) if (c.progress.bloodRaid?.banner === m.id) delete c.progress.bloodRaid.banner;
  mobs.delete(m.id);
  releaseSlot(m.id);
  mobsWithoutRoute.delete(m.id);
}

export function clearMobTarget(m: Mob) {
  m.targetType = null;
  m.targetId = null;
  m.path = [];
  releaseSlot(m.id);
}

// Battle engine phase 5 (docs PLAN-large-battles.md §3, morale): a regiment that breaks shakes the allied
// regiments within MORALE_CASCADE_TILES of it (ROUT_CASCADE_MORALE; they can break in turn); a fallen leader
// (a regiment's morale anchor, or a hero) shakes its own regiment and its neighbours (LEADER_LOST_MORALE).
const MORALE_CASCADE_TILES = 10;
const ROUT_CASCADE_MORALE = 15;
const PLAYER_ROUT_CASCADE_MORALE = 10;
const LEADER_LOST_MORALE = 20;
function shakeMobRegiments(fromId: string, amount: number, self: boolean) {
  if (state.testMoraleFrozen) return;
  const at = battleRegiments.get("n:" + fromId);
  const from = regiments.get(fromId);
  if (!at || !from) return;
  for (const reg of regiments.values()) {
    if (reg.routed || (reg.id === fromId && !self)) continue;
    // Allies: raid / horde regiments among themselves (a site's garrison is one regiment).
    if (reg.id !== fromId && !(reg.raid && from.raid)) continue;
    const b = battleRegiments.get("n:" + reg.id);
    if (!b || Math.hypot(b.anchorX - at.anchorX, b.anchorY - at.anchorY) > MORALE_CASCADE_TILES * TILE_SIZE) continue;
    reg.morale = Math.max(0, reg.morale - amount);
    if (reg.id !== fromId) tacticsEvent(reg.id, "shaken", `${fromId} ${amount}`);
  }
}
function shakePlayerRegiments(x: number, y: number, amount: number, except: string | null) {
  if (state.testMoraleFrozen) return;
  const sums = new Map<string, { x: number; y: number; n: number }>();
  for (const [id, regId] of moraleRegimentOfUnit) {
    if (regId === except) continue;
    const c = colonists.get(id);
    if (!c) continue;
    const s = sums.get(regId) ?? { x: 0, y: 0, n: 0 };
    s.x += c.x;
    s.y += c.y;
    s.n++;
    sums.set(regId, s);
  }
  for (const [regId, s] of sums) {
    const reg = playerMorale.get(regId);
    if (!reg || !reg.active || reg.routed || Math.hypot(s.x / s.n - x, s.y / s.n - y) > MORALE_CASCADE_TILES * TILE_SIZE) continue;
    reg.morale = Math.max(0, reg.morale - amount);
    tacticsEvent(regId, "shaken", `${except ?? "leader"} ${amount}`);
  }
}

export function startRout(reg: RegimentState, members: Mob[], ex: number, ey: number, toast = true) {
  reg.routed = true;
  reg.sheltering = false;
  reg.flankIds = [];
  reg.plan = undefined;
  tacticsEvent(reg.id, "rout", `morale ${reg.morale.toFixed(0)}`);
  shakeMobRegiments(reg.id, ROUT_CASCADE_MORALE, false);
  // A raid group still (partly) in formation breaks up at once; the raid's bookkeeping drops it.
  const group = raidGroups.get(reg.id);
  if (group) {
    for (const m of raidGroupMembers(group)) releaseRaidMob(m);
    raidGroups.delete(group.id);
  }
  // A group off on a side target is never re-formed into a march (updateSideRaids).
  sideRaids.delete(reg.id);
  for (const m of members) {
    if (isMoraleAnchor(m)) continue;
    clearMobTarget(m);
    m.tactic = reg.raid ? "leave" : "rout";
    m.flanker = false;
    if (reg.raid) {
      const edge = fleeEdgePoint(m, ex, ey);
      m.fleeX = edge.x;
      m.fleeY = edge.y;
      m.leaveUntilTick = state.cycleTick + RAID_LEAVE_MAX_TICKS;
    }
  }
  if (toast && reg.raid && state.cycleTick - state.lastRoutToastTick >= ROUT_TOAST_COOLDOWN_TICKS) {
    state.lastRoutToastTick = state.cycleTick;
    broadcastEvent("raid", "The raiders break and flee!");
  }
}

// Flank group: the regiment's fast units (or a detachment of its front line's wing) go round the end of
// an enemy line that is wider than the fight, to its archers (else the line's end unit). flankRoute finds the
// group and its arc (null: no line, no open side, a blocked route or nobody to send); engagedOnly is the signal
// to go: the front is trading blows and the line is wider than the fight (without it, at a plan's pick, only
// whether a flank is possible at all). Battle tactics: only a group running the "flank" tactic flanks (tryFlank
// from groupTactics/flank.ts once a second), so there is one flanking system.
export interface FlankRoute { side: number; flankers: Mob[]; waypoints: { x: number; y: number }[]; target: EnemyUnit }
// Set by flankRoute when a bounded route search failed (the caller backs off FLANK_FAIL_BACKOFF_TICKS).
let flankRouteFailed = false;
const FLANK_FAIL_BACKOFF_TICKS = 5 * TICK_RATE;

export function flankRouteCached(reg: RegimentState, members: Mob[], units: EnemyUnit[], cx: number, cy: number, engagedOnly: boolean): FlankRoute | null {
  if (state.cycleTick < (reg.flankFailUntil ?? -Infinity)) return null;
  flankRouteFailed = false;
  const r = flankRoute(members, units, cx, cy, engagedOnly);
  if (!r && flankRouteFailed) reg.flankFailUntil = state.cycleTick + FLANK_FAIL_BACKOFF_TICKS;
  return r;
}

export function flankRoute(members: Mob[], units: EnemyUnit[], cx: number, cy: number, engagedOnly: boolean): FlankRoute | null {
  const soldiers = units.filter((u) => u.type === "colonist");
  if (soldiers.length < 2) return null;
  // A mob that already flanked once stays in the fight it was delivered to.
  const free = members.filter((m) => m.groupId === null && !m.tactic && !m.flanker);
  const engaged = free.filter((m) => {
    if (isRearMob(m) || m.targetType !== "colonist" || !m.targetId) return false;
    const c = colonists.get(m.targetId);
    return !!c && Math.hypot(c.x - m.x, c.y - m.y) <= m.range + FLANK_CONTACT_TILES * TILE_SIZE;
  });
  // Someone has to hold the front while the flank goes round (a pure wolf pack doesn't flank).
  if ((engagedOnly && engaged.length === 0) || !members.some((m) => !isRearMob(m) && mobRole(m) !== "fast")) return null;
  const { ex, ey, dl, dx, dy, lx, ly, lo, hi, back, lat, dep } = lineFrame(soldiers, cx, cy);
  // The fight's width: the front-rank members already trading blows (none yet: 0).
  const inMelee = engaged.filter((m) => {
    const c = colonists.get(m.targetId!);
    return mobRole(m) !== "fast" && !!c && Math.hypot(c.x - m.x, c.y - m.y) <= m.range + TILE_SIZE * 0.5;
  });
  const elo = inMelee.length > 0 ? Math.min(...inMelee.map(lat)) : 0;
  const ehi = inMelee.length > 0 ? Math.max(...inMelee.map(lat)) : 0;
  // The line must be a line, and wider than the fight; a regiment already past it is surrounding it.
  if (hi - lo < 2 * TILE_SIZE || hi - lo <= ehi - elo) return null;
  if (members.some((m) => dep(m) > TILE_SIZE)) return null;
  const fast = free.filter((m) => mobRole(m) === "fast" && !isMoraleAnchor(m));
  // Siege engines never go round a flank.
  const front = free.filter((m) => !isRearMob(m) && mobRole(m) !== "fast" && mobRole(m) !== "siege" && !isMoraleAnchor(m));
  const prefer = fast.length > 0 ? Math.sign(fast.reduce((s, m) => s + lat(m), 0)) || 1 : 1;
  for (const s of [prefer, -prefer]) {
    const end = s > 0 ? hi : lo;
    const out = end + s * FLANK_ARC_TILES * TILE_SIZE;
    // Out to the side on its own side of the line first, then level with the line, then behind it.
    const ahead = Math.min(dl, 4 * TILE_SIZE);
    const w0 = { x: ex + lx * out - dx * ahead, y: ey + ly * out - dy * ahead };
    const w1 = { x: ex + lx * out, y: ey + ly * out };
    const along = end + s * FLANK_ARC_TILES * TILE_SIZE * 0.5;
    const behind = back + FLANK_BEHIND_TILES * TILE_SIZE;
    const w2 = { x: ex + lx * along + dx * behind, y: ey + ly * along + dy * behind };
    // Open flank: the arc's points and the ground between them are walkable and on the map.
    const probes = [w0, w1, w2, { x: (w1.x + w2.x) / 2, y: (w1.y + w2.y) / 2 }, { x: ex + lx * (end + s * TILE_SIZE * 3), y: ey + ly * (end + s * TILE_SIZE * 3) }];
    if (!probes.every(walkableAt)) continue;
    let flankers = fast;
    if (flankers.length === 0) {
      if (front.length < FLANK_MIN_FRONT_FOR_DETACH) return null;
      const n = Math.max(1, Math.round(front.length * FLANK_DETACH_FRACTION));
      flankers = front.slice().sort((a, b) => s * lat(b) - s * lat(a)).slice(0, n);
    }
    // ...and a walkable way round (bounded search, clear of the enemy line).
    if (!routeOpen(centroid(flankers), [w0, w1, w2], soldiers)) {
      flankRouteFailed = true;
      continue;
    }
    const rear = soldiers.filter((u) => u.rear);
    const pool = rear.length > 0 ? rear : soldiers;
    const target = rear.length > 0
      ? pool.reduce((b, u) => (Math.hypot(u.x - w2.x, u.y - w2.y) < Math.hypot(b.x - w2.x, b.y - w2.y) ? u : b))
      : pool.reduce((b, u) => (s * lat(u) > s * lat(b) ? u : b));
    return { side: s, flankers, waypoints: [w0, w1, w2], target };
  }
  return null;
}

// Sends mobs along waypoints to strike a soldier (the per-mob "flank" tactic in mobTactic); also the pincer's wings
// and the run at the archers.
export function sendFlankers(reg: RegimentState, flankers: Mob[], waypoints: { x: number; y: number }[], targetId: string, event: string, detail: string) {
  for (const m of flankers) {
    clearMobTarget(m);
    m.tactic = "flank";
    m.flankWaypoints = waypoints.slice();
    m.flankTargetId = targetId;
    m.flankUntilTick = state.cycleTick + FLANK_MAX_TICKS;
    m.repathCooldown = 0;
    reg.flankIds.push(m.id);
  }
  tacticsEvent(reg.id, event, `${flankers.length} (${flankers.map((m) => m.kind).join(",")}) ${detail}`);
}

export function tryFlank(reg: RegimentState, members: Mob[], units: EnemyUnit[], cx: number, cy: number) {
  reg.flankIds = reg.flankIds.filter((id) => mobs.get(id)?.tactic === "flank");
  if (reg.flankIds.length > 0) return;
  const r = flankRouteCached(reg, members, units, cx, cy, true);
  if (r) sendFlankers(reg, r.flankers, r.waypoints, r.target.id, "flank", `side ${r.side}`);
}

// Whether a last stand is open to it: its own site's garrison, near home, two fifths of it lost, not made one yet.
export const LAST_STAND_LOSSES = 0.4, LAST_STAND_MORALE = 60, LAST_STAND_HOME_TILES = 5;
function standsAtHome(reg: RegimentState, members: Mob[], cx: number, cy: number): boolean {
  return !reg.raid && !reg.usedOnce?.includes("last_stand") && members.some((m) => m.siteId) && members.filter((m) => !isMoraleAnchor(m)).length >= 2
    && members.length <= reg.peak * (1 - LAST_STAND_LOSSES) && reg.ratio < 0.8 && Math.hypot(cx - reg.homeX, cy - reg.homeY) <= LAST_STAND_HOME_TILES * TILE_SIZE;
}

export function evaluateRegiment(reg: RegimentState, members: Mob[]) {
  let cx = 0;
  let cy = 0;
  for (const m of members) {
    cx += m.x / members.length;
    cy += m.y / members.length;
  }
  reg.peak = Math.max(reg.peak, members.length);
  const spread = Math.min(TACTICS_SPREAD_CAP_TILES * TILE_SIZE, Math.max(...members.map((m) => Math.hypot(m.x - cx, m.y - cy))));
  const enemy = playerForceNear(cx, cy, TACTICS_SCAN_TILES * TILE_SIZE + spread);
  const hp = members.reduce((s, m) => s + Math.max(0, m.hp), 0);
  const dmg = members.reduce((s, m) => s + m.damage, 0);
  // Lanchester-style strength (summed HP x summed damage), so numbers count as they do in a melee.
  const enemyPower = enemy.hp * enemy.dmg;
  const contact = enemyPower > 0;
  reg.ratio = contact ? (hp * dmg) / enemyPower : Infinity;
  let ex = cx;
  let ey = cy;
  if (enemy.units.length > 0) {
    ex = enemy.units.reduce((s, u) => s + u.x, 0) / enemy.units.length;
    ey = enemy.units.reduce((s, u) => s + u.y, 0) / enemy.units.length;
  }

  // Morale.
  const anchored = members.some(isMoraleAnchor);
  if (anchored) reg.hadAnchor = true;
  else if (reg.hadAnchor && !reg.leaderLost) {
    reg.leaderLost = true;
    tacticsEvent(reg.id, "leaderLost");
    shakeMobRegiments(reg.id, LEADER_LOST_MORALE, true);
  }
  if (contact && reg.firstContactTick === -Infinity) reg.firstContactTick = state.cycleTick;
  if (!state.testMoraleFrozen) {
    let delta = 0;
    if (contact) {
      reg.lastContactTick = state.cycleTick;
      delta -= reg.pendingLoss;
      if (members.some((m) => !isRearMob(m))) reg.hadFront = true;
      else if (reg.hadFront) delta -= reg.raid ? RAID_MORALE_FRONT_LOST_PER_SEC : MORALE_FRONT_LOST_PER_SEC;
      // Outflanked: an enemy within 4 tiles of a member on the far side of the regiment.
      const dl = Math.hypot(ex - cx, ey - cy) || 1;
      const outflanked = enemy.units.some(
        (u) => ((u.x - cx) * (ex - cx) + (u.y - cy) * (ey - cy)) / dl < -TILE_SIZE &&
          members.some((m) => Math.hypot(m.x - u.x, m.y - u.y) <= 4 * TILE_SIZE)
      );
      if (outflanked) {
        delta -= reg.raid ? RAID_MORALE_OUTFLANKED_PER_SEC : MORALE_OUTFLANKED_PER_SEC;
        reg.outflankedTick = state.cycleTick;
      }
      if (reg.ratio < TACTICS_OUTNUMBERED_RATIO && !reg.sheltering) {
        delta -= (reg.raid ? RAID_MORALE_OUTNUMBERED_PER_SEC : MORALE_OUTNUMBERED_PER_SEC) * (1 - reg.ratio / TACTICS_OUTNUMBERED_RATIO);
      } else if (reg.ratio > MORALE_WINNING_RATIO) delta += MORALE_RECOVER_PER_SEC;
      if (delta < 0 && anchored) delta *= reg.raid ? RAID_MORALE_ANCHOR_RESIST : MORALE_ANCHOR_RESIST;
      // A raid's first seconds of contact cost no morale.
      if (reg.raid && state.cycleTick - reg.firstContactTick < RAID_MORALE_GRACE_TICKS) delta = Math.max(0, delta);
    } else {
      delta += MORALE_RECOVER_PER_SEC;
    }
    reg.morale = Math.max(0, Math.min(MORALE_MAX, reg.morale + delta));
  }
  reg.pendingLoss = 0;

  // Wall cover: shelter while clearly outnumbered and the walls hold; out again when the odds flip
  // or the walls are breached.
  if (reg.sheltering) {
    const e = regimentShelter(reg, members, cx, cy);
    if (!e || enclosureBreached(e) || reg.ratio > COVER_REENGAGE_RATIO) {
      reg.sheltering = false;
      reg.posts.clear();
      tacticsEvent(reg.id, "coverEnd", !e || enclosureBreached(e) ? "breach" : "odds");
    } else assignShelterPosts(reg, members, e, ex, ey);
  } else if (!reg.routed && contact && reg.ratio < TACTICS_OUTNUMBERED_RATIO) {
    const e = regimentShelter(reg, members, cx, cy);
    if (e && !enclosureBreached(e)) {
      reg.sheltering = true;
      for (const m of members) if (m.tactic === "flank") m.tactic = null;
      reg.flankIds = [];
      assignShelterPosts(reg, members, e, ex, ey);
      tacticsEvent(reg.id, "cover", `${e.tiles.length} tiles`);
    }
  }

  // Rout / rally.
  // A raid breaks on morale only below its lower line, or once crushed (few left / its anchor dead).
  const crushed = reg.raid && contact && !state.testMoraleFrozen && (members.length <= RAID_CRUSHED_FRACTION * reg.peak || (reg.hadAnchor && !anchored));
  // Q7.7: a garrison about to break in its own camp makes its last stand there first (groupTactics/garrison.ts), once.
  if (!reg.routed && !reg.sheltering && contact && reg.morale < MORALE_ROUT && standsAtHome(reg, members, cx, cy)) {
    reg.morale = LAST_STAND_MORALE;
    groupTactics().endPlan(reg, members);
  }
  if (!reg.routed && !reg.sheltering && (reg.morale < (reg.raid ? RAID_MORALE_ROUT : MORALE_ROUT) || crushed)) startRout(reg, members, ex, ey);
  else if (reg.routed && !reg.raid && reg.morale > MORALE_RALLY && state.cycleTick - reg.lastContactTick >= MORALE_RALLY_QUIET_TICKS) {
    reg.routed = false;
    tacticsEvent(reg.id, "rally", `morale ${reg.morale.toFixed(0)}`);
  }
  for (const m of members) {
    if (!reg.routed && m.tactic === "rout") m.tactic = null;
    else if (reg.routed && !reg.raid && !m.tactic && !isMoraleAnchor(m) && m.groupId === null) {
      clearMobTarget(m);
      m.tactic = "rout";
    }
  }

  // Battle tactics (groupTactics/): a routed / sheltering group runs none. Pitched (and no plan: a small group) is
  // today's fight, which flanks whenever it can; the "flank" tactic is that, picked on purpose.
  if (reg.routed || reg.sheltering) groupTactics().endPlan(reg, members);
  else {
    // The route / choke checks are the mobs': the colony's gates are shut to them (hostileMover).
    const prevMover = state.hostileMover;
    state.hostileMover = true;
    try {
      groupTactics().planGroupTactic(reg, members, { cx, cy, ex, ey, units: enemy.units }, contact);
      if (contact && (!reg.plan || reg.plan.id === "pitched" || reg.plan.id === "flank")) tryFlank(reg, members, enemy.units, cx, cy);
    } finally {
      state.hostileMover = prevMover;
    }
  }
}

export function updateRegiments() {
  if (state.cycleTick % TACTICS_EVAL_TICKS !== 0) return;
  const byReg = new Map<string, Mob[]>();
  const seen = new Set<string>();
  for (const m of mobs.values()) {
    const key = regimentKey(m);
    if (!key) continue;
    seen.add(key);
    let reg = regiments.get(key);
    if (!reg) {
      reg = {
        id: key, morale: MORALE_MAX, peak: 0, routed: false, raid: !m.siteId && !(state.creative && m.raidClan === undefined), homeX: m.x, homeY: m.y,
        lastContactTick: -Infinity, firstContactTick: -Infinity, hadAnchor: false, pendingLoss: 0, hadFront: false, sheltering: false, posts: new Map(), flankIds: [], ratio: Infinity,
      };
      regiments.set(key, reg);
    }
    if (isDormantGuardian(m) || m.passive || (m.isDeserter && !m.deserterActive)) continue;
    const list = byReg.get(key);
    if (list) list.push(m);
    else byReg.set(key, [m]);
  }
  for (const id of regiments.keys()) if (!seen.has(id)) regiments.delete(id);
  for (const [id, members] of byReg) evaluateRegiment(regiments.get(id)!, members);
}
// ---- Player regiment morale (strategy mode phase 6; docs PLAN-strategy-mode.md Phase 6). The mob model
// above, tuned gentler: the player's derived regiments (armyRegimentsNow ids) of PLAYER_MORALE_MIN_UNITS+
// fighting units (no heroes, no siege engines) lose morale in contact for casualties, being outnumbered
// (the colony's whole force near them counts, towers included), being outflanked (an enemy behind them, or
// a flank group running at a member) and losing their front rank, and get it back out of contact (faster
// near a Town Center) or while clearly winning. Drains are scaled down by anchors: a hero, a player or a
// knight near the centroid, a tower, walls and the Town Center. Below PLAYER_MORALE_WAVER the regiment is
// Wavering (warning toast, PLAYER_MORALE_WAVERING_DAMAGE); below PLAYER_MORALE_ROUT it routs: its units
// are put on a retreat to the nearest Town Center (phase 3 retreat: fights only when cornered) at rout
// speed and refuse orders until it rallies (PLAYER_MORALE_RALLY after PLAYER_ROUT_QUIET_TICKS quiet and
// PLAYER_ROUT_MIN_TICKS fleeing, or at the latest after PLAYER_ROUT_MAX_TICKS). Evaluated once a second.

export function isRoutedUnit(id: string): boolean {
  return routedUnits.has(id);
}

export function clearPlayerMorale() {
  clearFriendlyTactics();
  resetTells();
  playerMorale.clear();
  moraleRegimentOfUnit.clear();
  routedUnits.clear();
}

// Units whose morale counts: fighting soldiers, not heroes (solo, anchors) or siege engines.
export function moraleUnit(c: Colonist): boolean {
  return c.hp > 0 && isGuardOrMilitiaKind(c.kind) && c.kind !== "hero" && !isSiegeKind(c.kind);
}

export function notePlayerCasualty(c: Colonist) {
  if (c.kind === "hero") shakePlayerRegiments(c.x, c.y, LEADER_LOST_MORALE, null);
  const reg = playerMorale.get(moraleRegimentOfUnit.get(c.id) ?? "");
  if (!reg || !isGuardOrMilitiaKind(c.kind) || c.kind === "hero" || isSiegeKind(c.kind)) return;
  const role = colonistRole(c) ?? "frontline";
  reg.pendingLoss += (PLAYER_MORALE_CASUALTY * MORALE_ROLE_WEIGHT[role]) / Math.max(3, reg.peak);
}

export function moraleDamageMult(c: Colonist): number {
  const reg = playerMorale.get(moraleRegimentOfUnit.get(c.id) ?? "");
  return reg && reg.active && !reg.routed && reg.morale < PLAYER_MORALE_WAVER ? PLAYER_MORALE_WAVERING_DAMAGE : 1;
}

// Awake hostile mobs (not routing / leaving) within radiusPx: summed hp and damage per attack interval.
export function mobForceNear(cx: number, cy: number, radiusPx: number): { hp: number; dmg: number; units: Mob[] } {
  let hp = 0;
  let dmg = 0;
  const units: Mob[] = [];
  for (const m of mobs.values()) {
    if (Math.abs(m.x - cx) > radiusPx || Math.abs(m.y - cy) > radiusPx) continue;
    if (m.hp <= 0 || m.passive || isDormantGuardian(m) || m.tactic === "rout" || m.tactic === "leave" || (m.isDeserter && !m.deserterActive)) continue;
    if (Math.hypot(m.x - cx, m.y - cy) > radiusPx) continue;
    hp += m.hp;
    dmg += m.damage;
    units.push(m);
  }
  return { hp, dmg, units };
}

// The product of the drain multipliers that apply at (cx, cy) for this regiment.
export function playerMoraleResist(members: Colonist[], cx: number, cy: number): number {
  let k = 1;
  const anchorPx = PLAYER_MORALE_ANCHOR_TILES * TILE_SIZE;
  let anchored = members.some((c) => c.kind === "knight");
  let heroSpi = -Infinity; // NPC stats: a hero near the regiment leads it with its Spirit
  if (!state.testPlayersIgnored) {
    for (const p of players.values()) {
      if (p.dead || Math.hypot(p.x - cx, p.y - cy) > anchorPx) continue;
      anchored = true;
      heroSpi = Math.max(heroSpi, heroStatValues(p).spi);
    }
  }
  if (!anchored) {
    for (const c of colonists.values()) {
      if ((c.kind === "hero" || c.kind === "knight") && c.hp > 0 && Math.abs(c.x - cx) <= anchorPx && Math.abs(c.y - cy) <= anchorPx && Math.hypot(c.x - cx, c.y - cy) <= anchorPx) {
        anchored = true;
        break;
      }
    }
  }
  if (anchored) k *= PLAYER_MORALE_ANCHOR_RESIST;
  // Modular building phase 2: a good barracks steadies the clan's soldiers.
  k *= barracksMoraleMult(members[0]?.clan ?? 0);
  const t = tileOfPixel(cx, cy);
  if (livingTowersNear(t.x, t.y, PLAYER_MORALE_TOWER_TILES, 0).length > 0) k *= PLAYER_MORALE_TOWER_RESIST;
  let walls = false;
  for (let dy = -PLAYER_MORALE_WALL_TILES; dy <= PLAYER_MORALE_WALL_TILES && !walls; dy++) {
    for (let dx = -PLAYER_MORALE_WALL_TILES; dx <= PLAYER_MORALE_WALL_TILES; dx++) {
      if (!inBounds(t.x + dx, t.y + dy)) continue;
      const tt = state.tiles[tileIndex(t.x + dx, t.y + dy)] as TileType;
      if (isWallTile(tt) || isGateTile(tt)) {
        walls = true;
        break;
      }
    }
  }
  if (walls) k *= PLAYER_MORALE_WALL_RESIST;
  if (nearTownCenter(cx, cy)) k *= PLAYER_MORALE_TC_RESIST;
  // NPC stats: the members' Spirit (nerve) and the best one's (who leads them); 1 when all are 5.
  k *= regimentNerveMult(members, heroSpi);
  return Math.max(PLAYER_MORALE_RESIST_FLOOR, k);
}

export function nearTownCenter(x: number, y: number): boolean {
  const tc = nearestTownCenter(x, y);
  if (!tc) return false;
  const p = tileToPixelCenter(tc);
  return Math.hypot(p.x - x, p.y - y) <= PLAYER_MORALE_TC_TILES * TILE_SIZE;
}

export function moraleToast(reg: PlayerMoraleState, text: string, force = false) {
  if (!force && state.cycleTick - reg.lastWarnTick < PLAYER_MORALE_TOAST_COOLDOWN_TICKS) return;
  reg.lastWarnTick = state.cycleTick;
  broadcastEvent("morale", text);
}

// The regiment breaks: every member retreats as one order group, away from `threat` (the enemy's centre): to the
// nearest Town Center unless that lies past the enemy or more than ROUT_TC_MAX_TILES off, else ROUT_FLEE_TILES straight
// away from the enemy (the retreat order: it fights only when cornered).
export function startPlayerRout(reg: PlayerMoraleState, members: Colonist[], threat?: { x: number; y: number }) {
  reg.routed = true;
  reg.routedTick = state.cycleTick;
  tacticsEvent(reg.id, "playerRout", `morale ${reg.morale.toFixed(0)}`);
  moraleToast(reg, `${reg.name} is routing!`, true);
  const c0 = centroidOf(members);
  shakePlayerRegiments(c0.x, c0.y, PLAYER_ROUT_CASCADE_MORALE, reg.id);
  // Phase 5: the slots the regiment held (one order group with exactly these members), to re-form into.
  const prev = orderGroupOfUnit.get(members[0]?.id ?? "");
  const rallyTable = prev && prev.unitIds.size === members.length && members.every((c) => orderGroupOfUnit.get(c.id) === prev) ? prev.slotTable : undefined;
  for (const c of members) {
    routedUnits.set(c.id, { reg: reg.id, hadGroup: orderGroupOfUnit.has(c.id), rallyX: c.rallyX, rallyY: c.rallyY });
    leaveOrderGroup(c.id);
    dropGuardTarget(c);
  }
  const g: OrderGroup = {
    id: `g${state.nextOrderGroupId++}`, unitIds: new Set(members.map((c) => c.id)), current: null, queue: [],
    destX: 0, destY: 0, startedTick: state.cycleTick, engaged: false, clearSince: -1, followAt: null,
  };
  orderGroups.set(g.id, g);
  for (const c of members) orderGroupOfUnit.set(c.id, g);
  g.rallyTable = rallyTable;
  startArmyOrder(g, { kind: "retreat", ...routFleePoint(c0, threat) });
}
function routFleePoint(c0: { x: number; y: number }, threat?: { x: number; y: number }): { x?: number; y?: number } {
  if (!threat) return {};
  const ax = c0.x - threat.x, ay = c0.y - threat.y;
  const d = Math.hypot(ax, ay);
  if (d < 1) return {};
  const tc = nearestTownCenter(c0.x, c0.y);
  if (tc) {
    const p = tileToPixelCenter(tc);
    const far = Math.hypot(p.x - c0.x, p.y - c0.y) > ROUT_TC_MAX_TILES * TILE_SIZE;
    if (!far && (p.x - c0.x) * ax + (p.y - c0.y) * ay >= 0) return {};
  }
  // Straight away from the enemy; shorter if that ground is blocked.
  for (const k of [1, 0.6, 0.3]) {
    const x = c0.x + (ax / d) * ROUT_FLEE_TILES * TILE_SIZE * k, y = c0.y + (ay / d) * ROUT_FLEE_TILES * TILE_SIZE * k;
    if (walkableAt({ x, y })) return { x, y };
  }
  return {};
}

export function releaseRoutedUnit(id: string, r: { hadGroup: boolean; rallyX: number; rallyY: number }) {
  routedUnits.delete(id);
  if (r.hadGroup) return;
  leaveOrderGroup(id);
  const c = colonists.get(id);
  if (c) rallyUnit(c, r.rallyX, r.rallyY, null);
}

// Q4.12: the morale the active clan's soldiers stand at out of a fight, from its happiness (PLAYER_MORALE_BASE_FLOOR).
export function playerMoraleBase(): number {
  const h = Math.max(0, Math.min(100, state.colonyHappiness ?? 100));
  return MORALE_MAX * (PLAYER_MORALE_BASE_FLOOR + (1 - PLAYER_MORALE_BASE_FLOOR) * (h / 100));
}
// A gain never lifts morale past `base` (or where it already is); out of a fight morale above it settles back down.
function nextPlayerMorale(morale: number, delta: number, base: number, contact: boolean): number {
  if (delta > 0) return Math.min(Math.max(base, morale), morale + delta);
  if (!contact && morale > base) return Math.max(base, morale - PLAYER_MORALE_RECOVER_PER_SEC);
  return Math.max(0, Math.min(MORALE_MAX, morale + delta));
}

export function evaluatePlayerRegiment(reg: PlayerMoraleState, members: Colonist[], base = MORALE_MAX) {
  const c0 = centroidOf(members);
  let spread = 0;
  for (const c of members) spread = Math.max(spread, Math.hypot(c.x - c0.x, c.y - c0.y));
  spread = Math.min(TACTICS_SPREAD_CAP_TILES * TILE_SIZE, spread);
  const radius = PLAYER_MORALE_SCAN_TILES * TILE_SIZE + spread;
  const enemy = mobForceNear(c0.x, c0.y, radius);
  const enemyPower = enemy.hp * enemy.dmg;
  const contact = enemyPower > 0;
  reg.outflanked = false;
  let delta = 0;
  if (contact) {
    if (state.cycleTick - reg.lastContactTick > PLAYER_MORALE_NEW_FIGHT_TICKS) reg.fightStartTick = state.cycleTick;
    reg.lastContactTick = state.cycleTick;
    if (!reg.routed) {
      const friend = playerForceNear(c0.x, c0.y, radius);
      const ratio = (friend.hp * friend.dmg) / enemyPower;
      reg.ratio = ratio;
      if (members.some((c) => !isRearColonist(c))) reg.hadFront = true;
      else if (reg.hadFront) delta -= PLAYER_MORALE_FRONT_LOST_PER_SEC;
      // Outflanked: an enemy beyond the regiment's far side (from the enemy centroid) within 4 tiles of a
      // member, or a flank group running at one of its members.
      const ex = enemy.units.reduce((s, m) => s + m.x, 0) / enemy.units.length;
      const ey = enemy.units.reduce((s, m) => s + m.y, 0) / enemy.units.length;
      const dl = Math.hypot(ex - c0.x, ey - c0.y) || 1;
      const ids = new Set(members.map((c) => c.id));
      reg.outflanked = enemy.units.some(
        (m) => (m.tactic === "flank" && !!m.flankTargetId && ids.has(m.flankTargetId)) ||
          (((m.x - c0.x) * (ex - c0.x) + (m.y - c0.y) * (ey - c0.y)) / dl < -TILE_SIZE &&
            members.some((c) => Math.abs(c.x - m.x) <= 4 * TILE_SIZE && Math.abs(c.y - m.y) <= 4 * TILE_SIZE && Math.hypot(c.x - m.x, c.y - m.y) <= 4 * TILE_SIZE))
      );
      if (reg.outflanked) delta -= PLAYER_MORALE_OUTFLANKED_PER_SEC;
      if (ratio < TACTICS_OUTNUMBERED_RATIO) delta -= PLAYER_MORALE_OUTNUMBERED_PER_SEC * (1 - ratio / TACTICS_OUTNUMBERED_RATIO);
      else if (ratio > MORALE_WINNING_RATIO) delta += PLAYER_MORALE_WINNING_PER_SEC;
      if (state.cycleTick - reg.fightStartTick < PLAYER_MORALE_GRACE_TICKS) delta = Math.max(0, delta);
      delta -= reg.pendingLoss;
      if (delta < 0) delta *= playerMoraleResist(members, c0.x, c0.y);
    }
  } else {
    delta += PLAYER_MORALE_RECOVER_PER_SEC * (nearTownCenter(c0.x, c0.y) ? PLAYER_MORALE_TC_RECOVER_MULT : 1);
  }
  reg.pendingLoss = 0;
  if (!state.testMoraleFrozen) reg.morale = nextPlayerMorale(reg.morale, delta, base, contact);

  if (!reg.routed) {
    if (reg.morale < PLAYER_MORALE_ROUT && contact && members.length >= PLAYER_MORALE_MIN_UNITS) {
      let ex = 0, ey = 0;
      for (const m of enemy.units) (ex += m.x / enemy.units.length), (ey += m.y / enemy.units.length);
      startPlayerRout(reg, members, enemy.units.length > 0 ? { x: ex, y: ey } : undefined);
    } else if (reg.morale < PLAYER_MORALE_WAVER && delta < 0) {
      moraleToast(reg, `${reg.name} is wavering`);
    }
    return;
  }
  const fled = state.cycleTick - reg.routedTick;
  const quiet = state.cycleTick - reg.lastContactTick >= PLAYER_ROUT_QUIET_TICKS;
  if ((reg.morale >= PLAYER_MORALE_RALLY && quiet && fled >= PLAYER_ROUT_MIN_TICKS) || fled >= PLAYER_ROUT_MAX_TICKS) {
    reg.routed = false;
    reg.morale = Math.max(reg.morale, PLAYER_MORALE_RALLY);
    reg.hadFront = false;
    tacticsEvent(reg.id, "playerRally", `morale ${reg.morale.toFixed(0)}`);
    moraleToast(reg, `${reg.name} rallies`, true);
    for (const [id, r] of routedUnits) if (r.reg === reg.id) releaseRoutedUnit(id, r);
    // Phase 5: the rout group (still together, its retreat done) re-forms where it stands, in its old slots.
    const g = orderGroupOfUnit.get(members[0]?.id ?? "");
    if (g && g.rallyTable && (!g.current || g.current.kind === "retreat") && !g.march) {
      const table = g.rallyTable;
      g.rallyTable = undefined;
      const ms = members.filter((c) => orderGroupOfUnit.get(c.id) === g);
      if (ms.length >= 2) {
        g.slotTable = table;
        const at = centroidOf(ms);
        formGroupAt(g, ms, at.x, at.y, g.facing, table.width);
        tacticsEvent(reg.id, "playerReform", `${ms.length}`);
      }
    }
  }
}

// Battle tactics step 5: the regiment's un-ordered members run a friendly tactic (groupTactics/friendly.ts), judged
// on the colony's whole force near them against the mobs near them (as morale counts it).
function friendlyTactics(id: string, members: Colonist[], reg: PlayerMoraleState) {
  const c0 = centroidOf(members);
  let spread = 0;
  for (const c of members) spread = Math.max(spread, Math.hypot(c.x - c0.x, c.y - c0.y));
  const radius = PLAYER_MORALE_SCAN_TILES * TILE_SIZE + Math.min(TACTICS_SPREAD_CAP_TILES * TILE_SIZE, spread);
  const enemy = mobForceNear(c0.x, c0.y, radius);
  let ratio = Infinity;
  if (enemy.units.length > 0) {
    const friend = playerForceNear(c0.x, c0.y, radius);
    ratio = (friend.hp * friend.dmg) / Math.max(1e-9, enemy.hp * enemy.dmg);
  }
  planFriendlyGroup(id, members, reg.morale, enemy.units, ratio, reg.routed);
}

export function updatePlayerMorale() {
  if (state.cycleTick % TACTICS_EVAL_TICKS !== 0) return;
  moraleRegimentOfUnit.clear();
  const seen = new Set<string>();
  // Clans: every clan's regiments, keyed per clan (moraleKey).
  const all: ReturnType<typeof armyRegimentsNow> = [];
  const bases = new Map<string, number>();
  forEachClan(() => {
    const base = playerMoraleBase();
    for (const r of armyRegimentsNow()) {
      const e = state.clan.id === 0 ? r : { ...r, id: moraleKey(r.id) };
      all.push(e);
      // Q4b.6: hunger and shortages weigh on it.
      const short = shortageMorale(r.unitIds.flatMap((id) => colonists.get(id) ?? []).filter((c) => isSoldierKind(c.kind)));
      bases.set(e.id, Math.max(0, base - short));
    }
  });
  for (const r of all) {
    if (r.cls === "hero" || r.cls === "rams" || r.cls === "catapults") continue;
    const members: Colonist[] = [];
    for (const id of r.unitIds) {
      const c = colonists.get(id);
      if (c && moraleUnit(c)) members.push(c);
    }
    if (members.length === 0) continue;
    seen.add(r.id);
    let reg = playerMorale.get(r.id);
    if (!reg) {
      reg = {
        id: r.id, name: r.name, morale: bases.get(r.id) ?? MORALE_MAX, peak: 0, active: false, routed: false, routedTick: -Infinity,
        lastContactTick: -Infinity, fightStartTick: -Infinity, pendingLoss: 0, hadFront: false, outflanked: false, lastWarnTick: -Infinity, ratio: Infinity,
      };
      playerMorale.set(r.id, reg);
    }
    reg.name = r.name;
    for (const c of members) moraleRegimentOfUnit.set(c.id, r.id);
    reg.active = members.length >= PLAYER_MORALE_MIN_UNITS || reg.routed;
    friendlyTactics(r.id, members, reg);
    if (!reg.active) {
      // Too small to break: morale only recovers.
      reg.pendingLoss = 0;
      reg.outflanked = false;
      reg.morale = nextPlayerMorale(reg.morale, PLAYER_MORALE_RECOVER_PER_SEC, bases.get(r.id) ?? MORALE_MAX, false);
      continue;
    }
    reg.peak = Math.max(reg.peak, members.length);
    evaluatePlayerRegiment(reg, members, bases.get(r.id) ?? MORALE_MAX);
  }
  for (const id of playerMorale.keys()) if (!seen.has(id)) playerMorale.delete(id);
  pruneFriendlyGroups(seen);
  // Routed units whose regiment is gone / rallied (or who are dead) are released.
  for (const [id, r] of routedUnits) {
    const c = colonists.get(id);
    if (!c) routedUnits.delete(id);
    else if (!playerMorale.get(r.reg)?.routed) releaseRoutedUnit(id, r);
  }
}

// Fleeing (rout / leave): straight away (or sliding along one axis round an obstacle) with no path search; only a mob
// blocked both ways searches a path, at most FLEE_PATHS_PER_TICK a tick (the rest wait a tick), so a regiment of
// 125 breaking at once does not run 125 map-edge searches in one tick (a 0.9-3.4 s spike, battle engine phase 3).
const FLEE_PATHS_PER_TICK = 4;
let fleePathTick = -1;
let fleePaths = 0;
export function fleeStep(mob: Mob, gx: number, gy: number, speed: number, dt: number): boolean {
  if (mob.path.length === 0) {
    if (stepRaidMobToward(mob, gx, gy, speed, dt)) return true;
    const dx = gx - mob.x, dy = gy - mob.y;
    if (Math.abs(dx) > 1 && stepRaidMobToward(mob, mob.x + Math.sign(dx) * TILE_SIZE, mob.y, speed, dt)) return true;
    if (Math.abs(dy) > 1 && stepRaidMobToward(mob, mob.x, mob.y + Math.sign(dy) * TILE_SIZE, speed, dt)) return true;
    if (mob.repathCooldown <= 0) {
      if (fleePathTick !== state.cycleTick) {
        fleePathTick = state.cycleTick;
        fleePaths = 0;
      }
      if (fleePaths >= FLEE_PATHS_PER_TICK) return true;
      fleePaths++;
    }
  }
  return walkMobTo(mob, gx, gy, speed, dt);
}

// Walks `mob` to (gx, gy) along a path (repathed every MOB_REPATH_TICKS); false when no route exists.
export function walkMobTo(mob: Mob, gx: number, gy: number, speed: number, dt: number): boolean {
  if (mob.path.length === 0) {
    if (mob.repathCooldown > 0) {
      mob.repathCooldown--;
      return true;
    }
    mob.repathCooldown = MOB_REPATH_TICKS;
    const route = findPath(tileOfPixel(mob.x, mob.y), tileOfPixel(gx, gy));
    if (!route) return false;
    mob.path = route;
    if (route.length === 0) stepRaidMobToward(mob, gx, gy, speed, dt);
  }
  advanceAlongPath(mob, dt, speed);
  return true;
}

export function nearestPlayerUnitWithin(mob: Mob, radiusPx: number): { type: MobTargetType; id: string } | null {
  let best: { type: MobTargetType; id: string } | null = null;
  let bestD = radiusPx;
  for (const c of colonists.values()) {
    if (!isGuardOrMilitiaKind(c.kind)) continue;
    const d = Math.hypot(c.x - mob.x, c.y - mob.y);
    if (d <= bestD) {
      bestD = d;
      best = { type: "colonist", id: c.id };
    }
  }
  if (!state.testPlayersIgnored) {
    for (const p of players.values()) {
      const d = Math.hypot(p.x - mob.x, p.y - mob.y);
      if (!p.dead && !p.interior && d <= bestD) {
        bestD = d;
        best = { type: "player", id: p.id };
      }
    }
  }
  return best;
}

// Per-mob tactics step, from updateMob. "handled": it moved the mob this tick; "hold": sheltering, a
// unit target in reach is set (updateMob fights it but never moves); null: ordinary behaviour.
export function mobTactic(mob: Mob, dt: number): "handled" | "hold" | null {
  const key = regimentKey(mob);
  const reg = key ? regiments.get(key) : undefined;
  if (mob.tactic === "leave") {
    const t = tileOfPixel(mob.x, mob.y);
    const onEdge = t.x <= 0 || t.y <= 0 || t.x >= state.WORLD_TILES_X - 1 || t.y >= state.WORLD_TILES_Y - 1;
    const gx = mob.fleeX ?? mob.x;
    const gy = mob.fleeY ?? mob.y;
    if (onEdge || state.cycleTick >= (mob.leaveUntilTick ?? 0) || Math.hypot(gx - mob.x, gy - mob.y) < TILE_SIZE * 0.75) {
      despawnMob(mob);
      if (key) tacticsEvent(key, "despawn", mob.kind);
      return "handled";
    }
    if (!fleeStep(mob, gx, gy, mob.speed * ROUT_SPEED_FACTOR, dt)) {
      const threat = nearestMeleeSoldier(mob.x, mob.y, TILE_SIZE * 1.2);
      if (threat) return null;
      stepRaidMobToward(mob, gx, gy, mob.speed * ROUT_SPEED_FACTOR, dt);
    }
    return "handled";
  }
  if (mob.tactic === "rout") {
    if (!reg || !reg.routed) {
      mob.tactic = null;
      return null;
    }
    const threat = nearestMeleeSoldier(mob.x, mob.y, TILE_SIZE * 1.2);
    const home = Math.hypot(reg.homeX - mob.x, reg.homeY - mob.y) <= TILE_SIZE * 1.5;
    // Cornered (an attacker on it and nowhere left to run): it fights back.
    if (home) return threat ? null : "handled";
    if (!fleeStep(mob, reg.homeX, reg.homeY, mob.speed * ROUT_SPEED_FACTOR, dt)) {
      if (threat) return null;
      mob.tactic = null;
    }
    return "handled";
  }
  if (mob.tactic === "flank") {
    const target = mob.flankTargetId ? colonists.get(mob.flankTargetId) : undefined;
    const wps = mob.flankWaypoints ?? [];
    if (!target || state.cycleTick > (mob.flankUntilTick ?? 0) || (reg && (reg.routed || reg.sheltering))) {
      mob.tactic = null;
      return null;
    }
    if (wps.length === 0 || (wps.length < 3 && Math.hypot(target.x - mob.x, target.y - mob.y) <= FLANK_ENGAGE_TILES * TILE_SIZE)) {
      mob.tactic = null;
      mob.flanker = true;
      mob.targetType = "colonist";
      mob.targetId = target.id;
      mob.path = [];
      mob.repathCooldown = 0;
      return null;
    }
    const wp = wps[0];
    if (Math.hypot(wp.x - mob.x, wp.y - mob.y) <= FLANK_WAYPOINT_REACH_PX) {
      wps.shift();
      mob.path = [];
      mob.repathCooldown = 0;
      return "handled";
    }
    if (!walkMobTo(mob, wp.x, wp.y, mob.speed, dt)) {
      wps.shift();
      mob.repathCooldown = 0;
    }
    return "handled";
  }
  if (reg?.plan) {
    const step = groupTactics().stepGroupTactic(reg, mob, dt);
    if (step) return step;
  }
  if (reg?.sheltering) {
    const post = reg.posts.get(mob.id);
    const foe = nearestPlayerUnitWithin(mob, mob.range + (mob.melee ? TILE_SIZE * 0.5 : 0));
    if (foe) {
      if (mob.targetId !== foe.id) {
        clearMobTarget(mob);
        mob.targetType = foe.type;
        mob.targetId = foe.id;
      }
      return "hold";
    }
    if (mob.targetType) clearMobTarget(mob);
    if (post) {
      const p = tileToPixelCenter(post);
      if (Math.hypot(p.x - mob.x, p.y - mob.y) > TILE_SIZE * 0.4 && !walkMobTo(mob, p.x, p.y, mob.speed, dt)) {
        stepRaidMobToward(mob, p.x, p.y, mob.speed, dt);
      }
    }
    return "handled";
  }
  return null;
}
