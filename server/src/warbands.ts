// warbands.ts: Forts phase G (PLAN-forts-diplomacy-moats.md §7, §10 G, decision 4): wandering warbands of bandits or
// greenskins spawn at the map edge now and then (capped by map size), walk one route (findPath segments) to a
// free spot far from every clan, and found a tier-1 camp there (the fort stamper, the warband as its garrison).
// Far from every player / colonist a warband has no bodies: its position just advances along the route
// (speed x elapsed time); near one it materialises as real mobs that walk the route in a loose pack, and turns to
// fight (dissolves into ordinary hostile mobs) when hit or closed in on. Founded camps grow (sites.ts
// catchUpCampGrowth) and raid from tier 3 (spawnCampRaids, on the normal raid schedule).
import { newId } from "./repeatable.js";
import { TILE_SIZE, type MobKind } from "@colony/shared/protocol";
import { isSiegeKind } from "./unitKinds.js";
import type { Mob, RaidEdge, RaidFactionId, RaidGroup, SiteState, SiteTemplateId, TileCoord } from "./types.js";
import {
  CAMP_RAID_MIN_TIER, CAMP_RAID_RANGE_TILES, CAMP_RAID_SIZE_CAP, CAMP_RESETTLE_COOLDOWN_DAYS, GAME_DAY_TICKS,
  MOB_KIND_CONFIG, MOB_REPATH_TICKS, RAID_FACTIONS, SITE_APRON_TILES, SITE_FORT_MIN_WORLD_TILES, SITE_FORT_SPACING_TILES,
  TEST_HOOKS, WARBAND_AWAKE_TILES, WARBAND_CLAN_CLEARANCE_TILES, WARBAND_COUNT_AT_512, WARBAND_COUNT_EXP,
  WARBAND_ENGAGE_TILES, WARBAND_FIRST_DAY, WARBAND_PACE, WARBAND_SEGMENT_TILES, WARBAND_SETTLE_ATTEMPTS,
  WARBAND_SETTLE_MAX_TC_TILES, WARBAND_SETTLE_MIN_TC_TILES, WARBAND_SIGHT_TILES, WARBAND_SIZE_BASE,
  WARBAND_SIZE_DAYS_PER_MOB, WARBAND_SIZE_MAX, WARBAND_SLEEP_TILES, WARBAND_SPAWN_DAYS,
  OWN_UNPAID_DAYS_BEFORE_LEAVING, UNFED_DAYS_BEFORE_LEAVING,
} from "./constants.js";
import { troopRation, troopWage } from "./armyUpkeep.js";
import { SITE_TEMPLATES } from "./siteTemplates.js";
import { colonists, hearths, mobs, parkedMobs, players, raidGroups, sites, state } from "./state.js";
import { TOWN_BAND_CAMP_WALLS, TOWN_BAND_CHANCE, TOWN_BAND_MAX, TOWN_BAND_MIN, TOWN_BAND_RANGE_TILES, isAggressive } from "./townPersonality.js";
import { inBounds, tileIndex, tileOfPixel, tileToPixelCenter, dayTicksFor } from "./tiles.js";
import { advanceAlongPath, findAdjacentWalkable, findPath, isWalkableTile } from "./pathfinding.js";
import {
  createRaidMob, isEarlyRaidDay, isRaidKindUnlocked, pickRaidFactionKind, pickWeightedRaidKind, raidAnchorWithinPathBudget,
  raidDepartureTick, randomRaidAnchor, stepRaidMobToward,
} from "./raids.js";
import { catchUpCampGrowth, isInSiteGrounds, rebuildSiteGrounds, siteFitProblem, stampSiteTemplate, templateSize } from "./sites.js";
import { stampSiteSearch } from "./creative.js";
import { spawnGuardian } from "./worldgen.js";
import { addAbstractRaid, dropParkedMob, dropParkedSiteMobs, hashId, worldRng } from "./abstract.js";
import { ChunkState, chunkStateAtPixel, isColdAtPixel, streamingOn } from "./chunks.js";
import { walkMobTo } from "./mobs.js";

import { broadcastEvent } from "./net.js";
import { chronicle } from "./chronicle.js";
import { applyThreatToMob, homeArmyStrength, threatInfo, worldThreatInfo } from "./threat.js";
import { captainCount, raidArmyScareMult, raidThreatSizeMult, threatUnlockShiftDays, warbandThreatExtra, warbandThreatSoonerDays } from "@colony/shared/threat";

// Q3.8: "town" = soldiers an aggressive town sent out against a camp (fromSite); they never found a camp.
export type WarbandFaction = "bandit" | "orc" | "town";
export interface Warband {
  id: string;
  faction: WarbandFaction;
  template: SiteTemplateId;
  // Members while abstract (kind -> count); while materialised the living mobs are the truth.
  roster: Partial<Record<MobKind, number>>;
  memberIds: string[];
  route: TileCoord[];
  // Progress along `route` (route index, fractional while abstract).
  idx: number;
  // Camp top-left it heads for; `resettle` = a razed founded camp it re-settles instead.
  x0: number;
  y0: number;
  resettle?: string;
  sighted: boolean;
  materialised: boolean;
  retries: number;
  spawnedTick: number;
  wokeTick: number;
  // Leader path bookkeeping (the route slice the leader walks) and the unstick watch (transient).
  pathBase?: number;
  pathLen?: number;
  lastIdx?: number;
  stuckSecs?: number;
  // Q3.8 town bands: the town they came from, the camp they march on, and whether they are on the way home.
  fromSite?: string;
  target?: string;
  homeward?: boolean;
}

const FACTIONS: Record<WarbandFaction, { template: SiteTemplateId; raid: RaidFactionId; label: string }> = {
  bandit: { template: "thornwick", raid: "banditBand", label: "bandit" },
  orc: { template: "grakkar", raid: "greenskinWarband", label: "greenskin" },
  town: { template: "hearthmoor", raid: "banditBand", label: "town" },
};

export const warbands = new Map<string, Warband>();
let nextSpawnDay = 0;

const gameDay = () => Math.floor(state.cycleTick / GAME_DAY_TICKS);
const sumRoster = (r: Partial<Record<MobKind, number>>) => Object.values(r).reduce((a, v) => a + (v ?? 0), 0);
const dTc = (x: number, y: number) =>
  state.townCenters.length === 0 ? Infinity : Math.min(...state.townCenters.map((tc) => Math.hypot(tc.x - x, tc.y - y)));

export function warbandCap(size = state.WORLD_TILES_X): number {
  if (size < SITE_FORT_MIN_WORLD_TILES) return 0;
  return Math.max(1, Math.round(WARBAND_COUNT_AT_512 * Math.pow(size / 512, WARBAND_COUNT_EXP)));
}

// Standing camps a warband founded (they count against the cap with the warbands on the move).
export function campCount(): number {
  let n = 0;
  for (const s of sites.values()) if (s.founded && !s.cleared && !s.captured) n++;
  return n;
}

function members(w: Warband): Mob[] {
  const out: Mob[] = [];
  for (const id of w.memberIds) {
    const m = mobs.get(id);
    if (m) out.push(m);
  }
  return out;
}

function liveRoster(w: Warband): Partial<Record<MobKind, number>> {
  if (!w.materialised) return { ...w.roster };
  const r: Partial<Record<MobKind, number>> = {};
  for (const m of members(w)) r[m.kind] = (r[m.kind] ?? 0) + 1;
  return r;
}

// Q4b.3 (world map): its size now, and what it is called.
export const warbandSize = (w: Warband) => (w.materialised ? members(w).length : sumRoster(w.roster));
export const warbandName = (w: Warband) => (w.fromSite ? `Soldiers of ${sites.get(w.fromSite)?.name ?? "a town"}` : `${w.faction === "orc" ? "Greenskin" : "Bandit"} warband`);

// Tile the warband stands on: its leader's while it has bodies, else its place on the route.
export function warbandTile(w: Warband): TileCoord {
  const leader = w.materialised ? mobs.get(w.memberIds[0] ?? "") : undefined;
  if (leader) return tileOfPixel(leader.x, leader.y);
  return w.route[Math.max(0, Math.min(w.route.length - 1, Math.floor(w.idx)))] ?? { x: 0, y: 0 };
}

// A camp spot for template `t`: a razed founded camp past its cooldown (first), else
// rejection sampling: centre WARBAND_SETTLE_MIN..MAX tiles from the nearest Town Center (the max only for the first
// half of the attempts; a second pass allows WARBAND_CLAN_CLEARANCE_TILES), SITE_FORT_SPACING_TILES from every
// site's keep and every other warband's target, clearable natural ground (siteFitProblem clearable).
function pickCampSpot(id: SiteTemplateId): { x0: number; y0: number; resettle?: string } | null {
  const t = SITE_TEMPLATES[id];
  const { w, h } = templateSize(t);
  const now = state.cycleTick;
  const claimed = new Set(Array.from(warbands.values(), (b) => b.resettle).filter(Boolean));
  const old = Array.from(sites.values()).filter((s) => s.founded && s.cleared && !s.captured && s.template === id && !claimed.has(s.id)
    && now - (s.clearedTick ?? now) >= CAMP_RESETTLE_COOLDOWN_DAYS * GAME_DAY_TICKS);
  if (old.length > 0) {
    const s = old[Math.floor(Math.random() * old.length)];
    return { x0: s.x0, y0: s.y0, resettle: s.id };
  }
  const targets = Array.from(warbands.values(), (b) => ({ x: b.x0 + (w >> 1), y: b.y0 + (h >> 1) }));
  for (const min of [WARBAND_SETTLE_MIN_TC_TILES, WARBAND_CLAN_CLEARANCE_TILES]) {
    for (let attempt = 0; attempt < WARBAND_SETTLE_ATTEMPTS; attempt++) {
      const x0 = 1 + Math.floor(Math.random() * (state.WORLD_TILES_X - w - 2));
      const y0 = 1 + Math.floor(Math.random() * (state.WORLD_TILES_Y - h - 2));
      const cx = x0 + (w >> 1);
      const cy = y0 + (h >> 1);
      const d = dTc(cx, cy);
      if (d < min || (d > WARBAND_SETTLE_MAX_TC_TILES && attempt < WARBAND_SETTLE_ATTEMPTS / 2)) continue;
      if (Array.from(sites.values()).some((s) => Math.hypot(s.keepX - cx, s.keepY - cy) < SITE_FORT_SPACING_TILES)) continue;
      if (targets.some((p) => Math.hypot(p.x - cx, p.y - cy) < SITE_FORT_SPACING_TILES)) continue;
      if (siteFitProblem(t, x0, y0, true) !== null) continue;
      return { x0, y0 };
    }
  }
  return null;
}

// A walkable tile 2 in from the map edge nearest (cx, cy), at least WARBAND_CLAN_CLEARANCE_TILES from every Town
// Center (other edges next, then random edge tiles).
function edgeSpawnPoint(cx: number, cy: number): TileCoord | null {
  const W = state.WORLD_TILES_X;
  const H = state.WORLD_TILES_Y;
  const ok = (p: TileCoord) => inBounds(p.x, p.y) && isWalkableTile(p.x, p.y) && dTc(p.x, p.y) >= WARBAND_CLAN_CLEARANCE_TILES;
  const clampX = (x: number) => Math.max(2, Math.min(W - 3, x));
  const clampY = (y: number) => Math.max(2, Math.min(H - 3, y));
  const edges = [
    { d: cx, at: (k: number) => ({ x: 2, y: clampY(cy + k) }) },
    { d: W - 1 - cx, at: (k: number) => ({ x: W - 3, y: clampY(cy + k) }) },
    { d: cy, at: (k: number) => ({ x: clampX(cx + k), y: 2 }) },
    { d: H - 1 - cy, at: (k: number) => ({ x: clampX(cx + k), y: H - 3 }) },
  ].sort((a, b) => a.d - b.d);
  for (const e of edges) {
    for (let k = 0; k <= 60; k += 2) {
      for (const p of [e.at(k), e.at(-k)]) if (ok(p)) return p;
    }
  }
  for (let n = 0; n < 60; n++) {
    const e = edges[n % 4];
    const p = e.at(Math.floor((Math.random() - 0.5) * Math.max(W, H)));
    if (ok(p)) return p;
  }
  return null;
}

// 4-connected straight tiles from a (exclusive) to b (inclusive): the fallback where a segment finds no path.
function lineTiles(a: TileCoord, b: TileCoord): TileCoord[] {
  const out: TileCoord[] = [];
  let { x, y } = a;
  while (x !== b.x || y !== b.y) {
    if (Math.abs(b.x - x) >= Math.abs(b.y - y)) x += Math.sign(b.x - x);
    else y += Math.sign(b.y - y);
    out.push({ x, y });
  }
  return out;
}

// One route per warband: findPath between straight-line waypoints WARBAND_SEGMENT_TILES apart (each well inside
// the path budget), a straight line where a segment finds none.
function buildRoute(start: TileCoord, goal: TileCoord): TileCoord[] {
  const route: TileCoord[] = [start];
  const n = Math.max(1, Math.ceil(Math.hypot(goal.x - start.x, goal.y - start.y) / WARBAND_SEGMENT_TILES));
  let cur = start;
  for (let i = 1; i <= n; i++) {
    let wp = i === n ? goal : { x: Math.round(start.x + ((goal.x - start.x) * i) / n), y: Math.round(start.y + ((goal.y - start.y) * i) / n) };
    if (!isWalkableTile(wp.x, wp.y)) wp = findAdjacentWalkable(wp.x, wp.y) ?? wp;
    const seg = findPath(cur, wp);
    route.push(...(seg && seg.length > 0 ? seg : lineTiles(cur, wp)));
    cur = route[route.length - 1];
  }
  return route;
}

function campGoal(w: Warband): TileCoord {
  const { w: tw, h: th } = templateSize(SITE_TEMPLATES[w.template]);
  const c = { x: w.x0 + (tw >> 1), y: w.y0 + (th >> 1) };
  return isWalkableTile(c.x, c.y) ? c : findAdjacentWalkable(c.x, c.y) ?? c;
}

// Spawns a warband (test hook spawnWarband, creative, the dawn timer). `x0, y0`: its camp's top-left (default: a
// picked spot); `at`: its spawn tile (default: the map edge nearest the camp). A reason string when it cannot.
export function spawnWarband(opts: { faction?: WarbandFaction; x0?: number; y0?: number; at?: TileCoord; size?: number } = {}): Warband | string {
  const day = gameDay();
  const faction: WarbandFaction = opts.faction ?? (day >= 4 && Math.random() < 0.4 ? "orc" : "bandit");
  const template = FACTIONS[faction].template;
  const spot = opts.x0 !== undefined && opts.y0 !== undefined ? { x0: Math.floor(opts.x0), y0: Math.floor(opts.y0) } : pickCampSpot(template);
  if (!spot) return "no free camp spot";
  const { w: tw, h: th } = templateSize(SITE_TEMPLATES[template]);
  const start = opts.at ?? edgeSpawnPoint(spot.x0 + (tw >> 1), spot.y0 + (th >> 1));
  if (!start) return "no spawn tile at the map edge";
  // Difficulty scaling: + 1 member per WARBAND_THREAT_EXCESS_PER_MOB of the highest clan threat (the cap rises with it).
  const extra = warbandThreatExtra(worldThreatInfo().excess);
  const size = Math.max(1, Math.floor(opts.size ?? Math.min(WARBAND_SIZE_MAX + extra, WARBAND_SIZE_BASE + extra + Math.floor(day / WARBAND_SIZE_DAYS_PER_MOB))));
  const pool = RAID_FACTIONS[FACTIONS[faction].raid].filter((e) => e.core && isRaidKindUnlocked(e.kind, day));
  const roster: Partial<Record<MobKind, number>> = {};
  for (let i = 0; i < size; i++) {
    const kind = pool.length > 0 ? pickWeightedRaidKind(pool) : RAID_FACTIONS[FACTIONS[faction].raid][0].kind;
    roster[kind] = (roster[kind] ?? 0) + 1;
  }
  const w: Warband = {
    id: `warband:${newId()}`, faction, template, roster, memberIds: [], route: [], idx: 0, ...spot,
    sighted: false, materialised: false, retries: 0, spawnedTick: state.cycleTick, wokeTick: state.cycleTick,
  };
  w.route = buildRoute(start, campGoal(w));
  warbands.set(w.id, w);
  return w;
}

// Bodies: the roster as raid-style mobs (no group) around the warband's tile.
function materialise(w: Warband) {
  const at = warbandTile(w);
  const tiles: TileCoord[] = [];
  const seen = new Set<number>([tileIndex(at.x, at.y)]);
  const queue = [at];
  const n = sumRoster(w.roster);
  for (let head = 0; head < queue.length && tiles.length < n && head < 400; head++) {
    const t = queue[head];
    if (isWalkableTile(t.x, t.y)) tiles.push(t);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const p = { x: t.x + dx, y: t.y + dy };
      if (!inBounds(p.x, p.y) || seen.has(tileIndex(p.x, p.y))) continue;
      seen.add(tileIndex(p.x, p.y));
      queue.push(p);
    }
  }
  let k = 0;
  // Difficulty scaling: tougher bodies (and captains) by the highest clan threat.
  const threat = worldThreatInfo();
  let captains = captainCount(n, threat.level);
  for (const [kind, count] of Object.entries(w.roster) as [MobKind, number][]) {
    for (let i = 0; i < count; i++) {
      const tile = tiles[k++ % Math.max(1, tiles.length)] ?? at;
      // Q3.8: a town band's bodies are its town's soldiers (dormant guardians of that town), not raiders.
      const m = w.fromSite ? spawnGuardian(kind, tile, w.fromSite, "fort") : createRaidMob(kind, tile, "");
      if (!w.fromSite) applyThreatToMob(m, threat.excess, captains-- > 0);
      m.groupId = null;
      m.passive = false;
      m.warbandId = w.id;
      w.memberIds.push(m.id);
    }
  }
  w.materialised = true;
  w.wokeTick = state.cycleTick;
  w.pathBase = undefined;
  w.stuckSecs = 0;
}

function dematerialise(w: Warband) {
  w.roster = liveRoster(w);
  for (const id of w.memberIds) mobs.delete(id);
  w.memberIds = [];
  w.materialised = false;
}

// Hit or closed in on: the members become ordinary hostile mobs (updateMob) and the warband is gone.
function engage(w: Warband) {
  for (const m of members(w)) {
    m.band ??= `w:${w.id}`; // Q3b.3: the loot the band took stays with its members (bandLoot.ts)
    m.warbandId = undefined;
    m.path = [];
    m.targetType = null;
    m.targetId = null;
    m.repathCooldown = Math.floor(Math.random() * MOB_REPATH_TICKS);
  }
  warbands.delete(w.id);
  broadcastEvent("raid", `The ${FACTIONS[w.faction].label} warband turns to fight!`);
}

// Q4b.3: a host has met it on the world map: it takes shape where it is and fights.
export function warbandStands(w: Warband) {
  if (!w.materialised) materialise(w);
  for (const m of members(w)) m.fieldBattle = true;
  engage(w);
}

function disband(w: Warband) {
  for (const id of w.memberIds) mobs.delete(id);
  warbands.delete(w.id);
}

// The camp site of a razed founded camp goes (its leftover mobs, hearth, grounds) before a warband re-settles it.
function removeSite(s: SiteState) {
  for (const m of Array.from(mobs.values())) if (m.siteId === s.id) mobs.delete(m.id);
  dropParkedSiteMobs(s.id);
  hearths.delete(s.id);
  sites.delete(s.id);
  state.ownerVersion++;
  state.relationsVersion++;
  rebuildSiteGrounds();
}

// Arrived: stamp the camp (tier 1, the warband as its garrison) at the target (re-checked, 12 tiles of search),
// else re-target (3 tries) or disband.
function settle(w: Warband) {
  const roster = liveRoster(w);
  if (sumRoster(roster) === 0) return disband(w);
  const t = SITE_TEMPLATES[w.template];
  let site: SiteState | null = null;
  const old = w.resettle ? sites.get(w.resettle) : undefined;
  if (old && old.cleared && !old.captured) {
    removeSite(old);
    site = stampSiteTemplate(t.id, old.x0, old.y0, { tier: 1, broadcast: true, garrison: roster });
  } else {
    site = stampSiteSearch(t.id, w.x0, w.y0, 12, { tier: 1, garrison: roster }).site;
  }
  if (!site) {
    const spot = ++w.retries <= 3 ? pickCampSpot(w.template) : null;
    if (!spot) return disband(w);
    Object.assign(w, { x0: spot.x0, y0: spot.y0, resettle: spot.resettle, idx: 0, pathBase: undefined });
    w.route = buildRoute(warbandTile(w), campGoal(w));
    const leader = mobs.get(w.memberIds[0] ?? "");
    if (leader) leader.path = [];
    return;
  }
  for (const id of w.memberIds) mobs.delete(id);
  warbands.delete(w.id);
  site.founded = true;
  site.growthTick = site.lastSimTick = state.cycleTick;
  const seen = w.sighted || state.explored[tileIndex(site.keepX, site.keepY)];
  if (seen) broadcastEvent("raid", `A warband has settled at ${site.name}`);
  chronicle("camp", seen ? `A ${FACTIONS[w.faction].label} warband settled at ${site.name}` : `Rumour: a ${FACTIONS[w.faction].label} warband has made camp somewhere in the wilds`, seen ? { x: site.keepX, y: site.keepY } : undefined);
}

function compass(from: TileCoord, to: TileCoord): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const ns = dy < -Math.abs(dx) / 2 ? "north" : dy > Math.abs(dx) / 2 ? "south" : "";
  const ew = dx > Math.abs(dy) / 2 ? "east" : dx < -Math.abs(dy) / 2 ? "west" : "";
  return ns && ew ? `${ns}-${ew}` : ns || ew || "nearby";
}

// sim.ts every tick (inside withHostileMover): materialised warbands walk: the leader follows the route at the
// slowest member's pace x WARBAND_PACE, the rest keep loose slots round it (straight steps, a short path when
// blocked). Members are skipped by updateMob.
export function stepWarbandMobs(dt: number) {
  for (const w of warbands.values()) {
    if (!w.materialised) continue;
    const ms = members(w);
    const leader = ms[0];
    if (!leader) continue;
    const pace = Math.min(...ms.map((m) => m.speed)) * WARBAND_PACE;
    if (leader.path.length === 0 && Math.floor(w.idx) < w.route.length - 1) {
      w.pathBase = Math.floor(w.idx) + 1;
      leader.path = w.route.slice(w.pathBase, w.pathBase + 48);
      w.pathLen = leader.path.length;
    }
    const planned = leader.path;
    advanceAlongPath(leader, dt, pace);
    // Dropped (the next tile could not be stepped on), not walked: none of its tiles count, the next tick re-plans
    // from the last one reached. Counting them skipped the warband ~47 tiles down its route (Q1.9).
    if (leader.path !== planned) w.pathBase = w.pathLen = undefined;
    if (w.pathBase !== undefined && w.pathLen !== undefined) w.idx = Math.max(w.idx, w.pathBase + (w.pathLen - leader.path.length) - 1);
    for (let i = 1; i < ms.length; i++) {
      const m = ms[i];
      const speed = Math.min(m.speed, pace * 1.4);
      if (m.path.length > 0) {
        advanceAlongPath(m, dt, speed);
        continue;
      }
      if (m.repathCooldown > 0) m.repathCooldown--;
      const a = i * 2.4;
      const r = (1 + Math.floor((i - 1) / 6)) * 1.3 * TILE_SIZE;
      const sx = leader.x + Math.cos(a) * r;
      const sy = leader.y + Math.sin(a) * r;
      if (Math.hypot(m.x - leader.x, m.y - leader.y) > 6 * TILE_SIZE || (!stepRaidMobToward(m, sx, sy, speed, dt) && !stepRaidMobToward(m, leader.x, leader.y, speed, dt))) {
        walkMobTo(m, leader.x, leader.y, speed, dt);
      }
    }
  }
}

// sim.ts once a second: abstract advance (no bodies far from everyone), materialise / dematerialise by the
// nearest player / colonist, sighting toast, engage, unstick, settle on arrival.
export function updateWarbands() {
  if (warbands.size === 0) return;
  const anchors: TileCoord[] = [];
  for (const p of players.values()) if (!p.dead) anchors.push({ x: p.x / TILE_SIZE, y: p.y / TILE_SIZE });
  for (const c of colonists.values()) if (c.hp > 0) anchors.push({ x: c.x / TILE_SIZE, y: c.y / TILE_SIZE });
  const tc = state.townCenters[0];
  const streaming = streamingOn();
  for (const w of Array.from(warbands.values())) {
    if (w.materialised) {
      w.memberIds = w.memberIds.filter((id) => mobs.has(id));
      if (w.memberIds.length === 0) {
        warbands.delete(w.id);
        continue;
      }
    }
    let pos = warbandTile(w);
    const near = () => anchors.reduce((d, a) => Math.min(d, Math.max(Math.abs(a.x - pos.x - 0.5), Math.abs(a.y - pos.y - 0.5))), Infinity);
    if (!w.materialised) {
      const speed = Math.min(...(Object.keys(w.roster) as MobKind[]).map((k) => MOB_KIND_CONFIG[k].speed));
      w.idx = Math.min(w.route.length - 1, w.idx + (speed * WARBAND_PACE) / TILE_SIZE);
      pos = warbandTile(w);
      // World streaming phase 3: with streaming on, bodies exactly while its chunk is ACTIVE (abstract when COLD).
      if (streaming ? chunkStateAtPixel((pos.x + 0.5) * TILE_SIZE, (pos.y + 0.5) * TILE_SIZE) === ChunkState.Active : near() <= WARBAND_AWAKE_TILES) materialise(w);
    } else {
      const d = near();
      if (streaming ? isColdAtPixel((pos.x + 0.5) * TILE_SIZE, (pos.y + 0.5) * TILE_SIZE) : d > WARBAND_SLEEP_TILES) dematerialise(w);
      else if (w.fromSite ? members(w).some((m) => m.lastDamagedTick > w.wokeTick) : d <= WARBAND_ENGAGE_TILES || members(w).some((m) => m.lastDamagedTick > w.wokeTick)) {
        if (w.fromSite) releaseTownBand(w);
        else engage(w);
        continue;
      } else {
        // Stuck (a closed gate, a knot of bodies) for 15 s: hop the leader 3 route tiles on.
        w.stuckSecs = Math.floor(w.idx) === w.lastIdx ? (w.stuckSecs ?? 0) + 1 : 0;
        w.lastIdx = Math.floor(w.idx);
        const leader = mobs.get(w.memberIds[0]);
        if (leader && (w.stuckSecs ?? 0) >= 15 && w.idx < w.route.length - 1) {
          w.idx = Math.min(w.route.length - 1, Math.floor(w.idx) + 3);
          const p = tileToPixelCenter(w.route[Math.floor(w.idx)]);
          Object.assign(leader, { x: p.x, y: p.y, path: [] });
          w.pathBase = undefined;
          w.stuckSecs = 0;
        }
      }
    }
    if (!w.sighted && near() <= WARBAND_SIGHT_TILES) {
      w.sighted = true;
      const from = w.fromSite ? sites.get(w.fromSite) : undefined;
      broadcastEvent("raid", from ? `Soldiers of ${from.name} are on the march${tc ? ` to the ${compass(tc, pos)}` : ""}` : `A ${FACTIONS[w.faction].label} warband is on the move${tc ? ` to the ${compass(tc, pos)}` : ""}`);
    }
    if (w.idx >= w.route.length - 1) {
      if (w.fromSite) townBandArrived(w);
      else settle(w);
    }
  }
}

// Dawn (sim.ts): once the spawn day has come and the cap allows, one warband. Off in scripted tests
// (COLONY_TEST_HOOKS) unless setWarbands turned it on.
export function warbandsDawn() {
  if (TEST_HOOKS && !state.testWarbandsEnabled) return;
  const day = gameDay();
  if (day < Math.max(WARBAND_FIRST_DAY, nextSpawnDay)) return;
  if (wildWarbands() + campCount() >= warbandCap()) {
    nextSpawnDay = day + 1;
    return;
  }
  spawnWarband();
  // Difficulty scaling: at a high threat the next warband comes sooner (never sooner than the next dawn).
  nextSpawnDay = day + Math.max(1, WARBAND_SPAWN_DAYS - warbandThreatSoonerDays(worldThreatInfo().level)) + (Math.random() < 0.5 ? 0 : 1);
}

// Raid spawn time (sim.ts, per clan, with spawnRaid): every standing founded camp catches up its growth; a tier
// CAMP_RAID_MIN_TIER camp raids every 2nd night (tier 4 every night) the nearest Town Center within
// CAMP_RAID_RANGE_TILES when that is the active clan's: 3 x tier + day / 4 mobs of its faction, mustered outside
// its walls on the Town Center's side (else at the colony's raid box edge), released through the raid groups.
export function spawnCampRaids(dayIndex: number): RaidGroup[] {
  const out: RaidGroup[] = [];
  if (isEarlyRaidDay(dayIndex)) return out; // not among a clan's first nights
  for (const s of sites.values()) {
    if (!s.founded || s.cleared || s.captured) continue;
    catchUpCampGrowth(s);
    if (s.tier < CAMP_RAID_MIN_TIER || (s.tier < 4 && (dayIndex + s.num) % 2 !== 0)) continue;
    let tc: TileCoord | undefined;
    let best = Infinity;
    for (const t of state.townCenters) {
      const d = Math.hypot(t.x - s.keepX, t.y - s.keepY);
      if (d < best) [best, tc] = [d, t];
    }
    const own = state.townCenters.find((t) => t === tc);
    if (!tc || !own || best > CAMP_RAID_RANGE_TILES || (own.clan ?? 0) !== state.clan.id) continue;
    const faction = FACTIONS[s.faction as WarbandFaction] ?? FACTIONS.bandit;
    // Difficulty scaling: the camp raid (and its cap) grows with the clan's raid size multiplier; higher kinds earlier.
    const threat = threatInfo();
    const mult = raidThreatSizeMult(threat.excess);
    // Q3.10: soldiers at home scare part of it off.
    const size = Math.max(1, Math.round(Math.min(CAMP_RAID_SIZE_CAP * mult, (3 * s.tier + Math.floor(dayIndex / 4)) * mult) * raidArmyScareMult(homeArmyStrength())));
    const kindDay = dayIndex + threatUnlockShiftDays(threat.level);
    const kinds = Array.from({ length: size }, () => pickRaidFactionKind(faction.raid, kindDay, {}));
    const sent = launchRaid(s, tc, kinds, faction.raid, dayIndex, s.sighted ? `Raiders muster at ${s.name}` : undefined);
    if (sent && sent !== "afar") out.push(sent);
  }
  return out;
}

// `kinds` muster on the side of `s` toward the Town Center `tc` of the active clan, to reach it round the nightfall of
// day `dayIndex` (camp raids above; Q4.10 a town at war, treaties.ts). `text` unset: only the direction is told. null:
// no place to muster; "afar": they march by numbers until they come near.
export function launchRaid(s: SiteState, tc: TileCoord, kinds: MobKind[], raid: RaidFactionId, dayIndex: number, text?: string): RaidGroup | "afar" | null {
  const nightfall = dayIndex * GAME_DAY_TICKS + dayTicksFor(dayIndex); // gap closure G4: seasonal daylight
  const far = Math.hypot(tc.x - s.keepX, tc.y - s.keepY), dx = (tc.x - s.keepX) / far, dy = (tc.y - s.keepY) / far;
  let anchor: TileCoord | null = null;
  for (let r = (Math.max(s.x1 - s.x0, s.y1 - s.y0) >> 1) + SITE_APRON_TILES; r < far && !anchor; r++) {
    const p = { x: Math.round(s.keepX + dx * r), y: Math.round(s.keepY + dy * r) };
    if (inBounds(p.x, p.y) && isWalkableTile(p.x, p.y) && !isInSiteGrounds(p.x, p.y)) anchor = p;
  }
  if (!anchor || !raidAnchorWithinPathBudget(anchor)) anchor = randomRaidAnchor()?.tile ?? anchor;
  if (!anchor) return null;
  const edge = compass(tc, anchor).split("-")[0], told = text ?? `Raiders muster to the ${compass(tc, anchor)}`;
  // World streaming phase 3: mustering outside the ACTIVE chunks, the raid is an abstract record that marches by
  // ETA and materialises (musterRaidGroup) when it reaches an ACTIVE chunk (abstract.ts).
  if (streamingOn() && chunkStateAtPixel((anchor.x + 0.5) * TILE_SIZE, (anchor.y + 0.5) * TILE_SIZE) !== ChunkState.Active) {
    addAbstractRaid({ faction: raid, kinds, x: anchor.x, y: anchor.y, tx: tc.x, ty: tc.y, edge, nightfall, clan: state.clan.id });
    broadcastEvent("raid", told);
    return "afar";
  }
  const group = musterRaidGroup(anchor, kinds, raid, edge, nightfall);
  if (!state.testHoldRaidAggro) group.aggroTick = raidDepartureTick(anchor, group, nightfall);
  broadcastEvent("raid", told);
  return group;
}

// A camp raid's group on the ground: `kinds` round `anchor` (flood fill outside site grounds), passive until aggroTick.
export function musterRaidGroup(anchor: TileCoord, kinds: MobKind[], faction: RaidFactionId, edge: string, aggroTick: number): RaidGroup {
  const group: RaidGroup = {
    id: newId(), faction, isHorde: false,
    edge: (["north", "south", "east", "west"].includes(edge) ? edge : "north") as RaidEdge,
    memberIds: [], homes: new Map(), aggroTick, state: "passive", leaderId: null, offsets: new Map(), repathCooldown: 0,
  };
  const seen = new Set<number>([tileIndex(anchor.x, anchor.y)]);
  const queue = [anchor];
  const tiles: TileCoord[] = [];
  for (let head = 0; head < queue.length && tiles.length < kinds.length && head < 600; head++) {
    const t = queue[head];
    tiles.push(t);
    for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const p = { x: t.x + ox, y: t.y + oy };
      if (!isWalkableTile(p.x, p.y) || isInSiteGrounds(p.x, p.y) || seen.has(tileIndex(p.x, p.y))) continue;
      seen.add(tileIndex(p.x, p.y));
      queue.push(p);
    }
  }
  // Difficulty scaling: the (active) clan's threat toughens the camp raid and gives it captains.
  const threat = threatInfo();
  let captains = captainCount(kinds.length, threat.level);
  for (let i = 0; i < kinds.length; i++) {
    const tile = tiles[i % tiles.length];
    const m = createRaidMob(kinds[i], tile, group.id);
    const captain = captains > 0 && !isSiegeKind(m.kind);
    if (captain) captains--;
    applyThreatToMob(m, threat.excess, captain);
    group.memberIds.push(m.id);
    group.homes.set(m.id, tile);
  }
  raidGroups.set(group.id, group);
  return group;
}

// ---- Q3.8: town bands (townPersonality.ts) ----
// At dawn an aggressive town out of sight (COLD) with soldiers to spare beyond its own garrison (the places it bought)
// may send them, up to TOWN_BAND_MAX, as a warband against the nearest standing camp within TOWN_BAND_RANGE_TILES.
// One band per town, at most warbandCap() town bands at once (off in scripted tests unless setWarbands, like the rest). On arrival they fight it by numbers if the camp is out
// of sight too (else they turn back), carry off a share of its stores and march home, where they rejoin the garrison.
export const townBandStats = { sent: 0, won: 0, lost: 0, home: 0, sentBy: {} as Record<string, number> };
const wildWarbands = () => { let n = 0; for (const w of warbands.values()) if (!w.fromSite) n++; return n; };
const livingOf = (s: SiteState) => s.garrison.filter((id) => mobs.has(id) || parkedMobs.has(id));
const isCampSite = (s: SiteState | undefined): s is SiteState => !!s && (s.faction === "bandit" || s.faction === "orc") && !s.cleared && !s.captured;
const coldKeep = (s: SiteState) => !streamingOn() || isColdAtPixel((s.keepX + 0.5) * TILE_SIZE, (s.keepY + 0.5) * TILE_SIZE);
const homeTile = (s: SiteState) => tileOfPixel(s.homeX, s.homeY);

export function townWarbandsDawn() {
  if (TEST_HOOKS && !state.testWarbandsEnabled) return;
  const day = gameDay();
  let bands = warbands.size - wildWarbands();
  const out = new Set(Array.from(warbands.values(), (w) => w.fromSite));
  for (const t of sites.values()) {
    if (bands >= warbandCap()) return;
    if (!isAggressive(t) || t.faction !== "human" || t.cleared || t.captured || t.threat || out.has(t.id) || !coldKeep(t)) continue;
    const living = livingOf(t);
    const spare = living.length - (t.garrisonMax - (t.troopsRaised ?? 0));
    if (spare < TOWN_BAND_MIN) continue;
    const rng = worldRng(hashId(t.id), day, 5);
    if (rng() >= TOWN_BAND_CHANCE) continue;
    let camp: SiteState | undefined;
    let best = TOWN_BAND_RANGE_TILES;
    for (const c of sites.values()) {
      const d = Math.hypot(c.keepX - t.keepX, c.keepY - t.keepY);
      if (isCampSite(c) && d <= best) [camp, best] = [c, d];
    }
    if (!camp) continue;
    const roster: Partial<Record<MobKind, number>> = {};
    for (const id of living.slice(-Math.min(spare, TOWN_BAND_MAX))) {
      const m = mobs.get(id) ?? parkedMobs.get(id)!;
      roster[m.kind] = (roster[m.kind] ?? 0) + 1;
      if (parkedMobs.has(id)) dropParkedMob(id);
      else mobs.delete(id);
      t.garrison = t.garrison.filter((g) => g !== id);
    }
    const goal = findAdjacentWalkable(camp.keepX, camp.keepY + 1) ?? { x: camp.keepX, y: camp.keepY + 1 };
    const w: Warband = {
      id: `warband:${newId()}`, faction: "town", template: t.template, roster, memberIds: [], route: [], idx: 0, x0: camp.x0, y0: camp.y0,
      sighted: false, materialised: false, retries: 0, spawnedTick: state.cycleTick, wokeTick: state.cycleTick, fromSite: t.id, target: camp.id,
    };
    w.route = buildRoute(homeTile(t), goal);
    warbands.set(w.id, w);
    out.add(t.id);
    bands++;
    townBandStats.sent++;
    townBandStats.sentBy[t.id] = (townBandStats.sentBy[t.id] ?? 0) + 1;
    chronicle("raid", `${t.sighted ? t.name : "A distant town"} sends ${sumRoster(roster)} soldiers against ${camp.sighted ? camp.name : "a camp"}`, { x: t.keepX, y: t.keepY });
  }
}

// n members of the band fall (abstract: off the roster; materialised: their bodies go).
function townBandLoses(w: Warband, n: number) {
  for (; n > 0; n--) {
    if (w.materialised) {
      const id = w.memberIds.pop();
      if (!id) return;
      mobs.delete(id);
      continue;
    }
    const k = (Object.keys(w.roster) as MobKind[]).find((x) => (w.roster[x] ?? 0) > 0);
    if (!k) return;
    w.roster[k] = (w.roster[k] ?? 0) - 1;
  }
}

function townBandArrived(w: Warband) {
  const home = sites.get(w.fromSite!);
  if (!home || home.cleared || home.captured || sumRoster(liveRoster(w)) === 0) return disband(w);
  if (w.homeward) return rejoinTown(w, home);
  const camp = sites.get(w.target ?? "");
  if (isCampSite(camp) && coldKeep(camp)) {
    const rng = worldRng(hashId(w.id), gameDay(), 6);
    const atk = sumRoster(liveRoster(w));
    const campLiving = livingOf(camp);
    const def = campLiving.length * (1 + 0.25 * (camp.tier - 1)) + TOWN_BAND_CAMP_WALLS;
    const won = rng() < atk / (atk + def);
    if (won) {
      for (const id of campLiving.filter((x) => parkedMobs.has(x)).slice(0, 1 + Math.floor(rng() * 3))) {
        dropParkedMob(id);
        camp.garrison = camp.garrison.filter((g) => g !== id);
      }
      let took = 0;
      for (const k of Object.keys(camp.stock) as (keyof SiteState["stock"])[]) {
        const n = Math.floor((camp.stock[k] ?? 0) * 0.25);
        if (n <= 0) continue;
        camp.stock[k] = (camp.stock[k] ?? 0) - n;
        home.stock[k] = (home.stock[k] ?? 0) + n;
        took += n;
      }
      townBandLoses(w, Math.floor(rng() * 2));
      townBandStats.won++;
      chronicle("raid", `Soldiers of ${home.sighted ? home.name : "a distant town"} struck ${camp.sighted ? camp.name : "a camp"}${took > 0 ? ` and carry home ${took} goods` : ""}`, { x: camp.keepX, y: camp.keepY });
    } else {
      townBandLoses(w, 1 + Math.floor(rng() * 2));
      townBandStats.lost++;
      chronicle("raid", `Soldiers of ${home.sighted ? home.name : "a distant town"} were beaten back from ${camp.sighted ? camp.name : "a camp"}`, { x: camp.keepX, y: camp.keepY });
    }
  }
  if (sumRoster(liveRoster(w)) === 0) return disband(w);
  w.homeward = true;
  w.route = buildRoute(warbandTile(w), homeTile(home));
  w.idx = 0;
  w.pathBase = undefined;
  const leader = mobs.get(w.memberIds[0] ?? "");
  if (leader) leader.path = [];
}

// Home: the band's soldiers take their posts again (bodies kept when it has them, else spawned dormant).
function rejoinTown(w: Warband, home: SiteState) {
  if (w.materialised) {
    for (const m of members(w)) {
      m.band ??= `w:${w.id}`; // Q3b.3: the loot the band took stays with its members (bandLoot.ts)
      m.warbandId = undefined;
      m.path = [];
      home.garrison.push(m.id);
    }
  } else {
    let k = home.garrison.length;
    for (const [kind, n] of Object.entries(w.roster) as [MobKind, number][]) {
      for (let i = 0; i < n; i++) {
        const post = home.posts[k++ % Math.max(1, home.posts.length)];
        const tile = post === undefined ? homeTile(home) : { x: post % state.WORLD_TILES_X, y: Math.floor(post / state.WORLD_TILES_X) };
        home.garrison.push(spawnGuardian(kind, tile, home.id, "fort").id);
      }
    }
  }
  warbands.delete(w.id);
  townBandStats.home++;
}

// Hit on the march: the band breaks up into its town's soldiers (they answer like any guard, then go home).
function releaseTownBand(w: Warband) {
  const home = sites.get(w.fromSite!);
  for (const m of members(w)) {
    m.band ??= `w:${w.id}`; // Q3b.3: the loot the band took stays with its members (bandLoot.ts)
    m.warbandId = undefined;
    m.path = [];
    if (home) home.garrison.push(m.id);
  }
  warbands.delete(w.id);
}

// ---- Q3.11: NPC towns pay upkeep ----
// At dawn (diplomacy.ts settlementsDawn, after the town's output, before an aggressive town buys) every standing town
// feeds and pays its soldiers by the player's rates (armyUpkeep.ts troopRation / troopWage; a town's soldiers are its
// own, not mercenaries; no quartermaster): its garrison and its band on the march, by numbers whether a player is near
// or not. Food from its grain, fruit, then meat; wages from its purse; in order (the band, then the garrison by post)
// while they last. Short of food UNFED_DAYS_BEFORE_LEAVING dawns running, or of gold OWN_UNPAID_DAYS_BEFORE_LEAVING,
// those it could not keep leave: the newest of the garrison first (resting ones; one in a fight goes at a later dawn),
// then the band's. Their places stay; an aggressive town buys again only once it can keep one more (the return).
const TOWN_TROOP: Partial<Record<MobKind, string>> = { townGuard: "spearman", townArcher: "archer", townKnight: "knight" };
const townTroop = (k: MobKind) => TOWN_TROOP[k] ?? "militia";
const TOWN_FOODS = ["grain", "fruit", "meat"] as const;
export const townUpkeepStats = new Map<string, { day: number; soldiers: number; fed: number; paid: number; left: number }>();
export function townUpkeep(s: SiteState): boolean {
  const band = [...warbands.values()].find((w) => w.fromSite === s.id);
  s.garrison = livingOf(s);
  const kinds: MobKind[] = [];
  if (band) for (const [k, n] of Object.entries(liveRoster(band)) as [MobKind, number][]) for (let i = 0; i < n; i++) kinds.push(k);
  for (const id of s.garrison) kinds.push((mobs.get(id) ?? parkedMobs.get(id))!.kind);
  const n = kinds.length;
  let food = TOWN_FOODS.reduce((a, g) => a + Math.max(0, s.stock[g] ?? 0), 0), gold = Math.max(0, s.stock.gold ?? 0);
  let fed = 0, paid = 0;
  kinds.forEach((k, i) => {
    const r = troopRation(townTroop(k)), w = troopWage(townTroop(k), false);
    if (fed === i && food + 1e-9 >= r) { food -= r; fed++; }
    if (paid === i && gold + 1e-9 >= w) { gold -= w; paid++; }
  });
  // Take what they ate from the stores in order; whatever is left of the purse.
  let eat = TOWN_FOODS.reduce((a, g) => a + Math.max(0, s.stock[g] ?? 0), 0) - food;
  for (const g of TOWN_FOODS) {
    const take = Math.min(eat, Math.max(0, s.stock[g] ?? 0));
    s.stock[g] = Math.round(((s.stock[g] ?? 0) - take) * 10) / 10;
    eat -= take;
  }
  s.stock.gold = Math.round(gold * 10) / 10;
  s.unfedDays = fed < n ? (s.unfedDays ?? 0) + 1 : 0;
  s.unpaidDays = paid < n ? (s.unpaidDays ?? 0) + 1 : 0;
  const noFood = s.unfedDays >= UNFED_DAYS_BEFORE_LEAVING ? n - fed : 0, noPay = s.unpaidDays >= OWN_UNPAID_DAYS_BEFORE_LEAVING ? n - paid : 0;
  let leave = Math.max(noFood, noPay);
  let left = 0;
  for (let i = s.garrison.length - 1; i >= 0 && leave > 0; i--) {
    const id = s.garrison[i];
    if (mobs.get(id)?.guardianActive) continue;
    if (parkedMobs.has(id)) dropParkedMob(id);
    else mobs.delete(id);
    s.garrison.splice(i, 1);
    leave--;
    left++;
  }
  if (band && leave > 0) {
    const before = sumRoster(liveRoster(band));
    townBandLoses(band, leave);
    left += before - sumRoster(liveRoster(band));
    if (sumRoster(liveRoster(band)) === 0) disband(band);
  }
  const kept = n - left;
  if (kept <= fed) delete s.unfedDays;
  if (kept <= paid) delete s.unpaidDays;
  townUpkeepStats.set(s.id, { day: gameDay(), soldiers: n, fed, paid, left });
  if (left > 0) chronicle("raid", `${left} soldier${left === 1 ? "" : "s"} of ${s.sighted ? s.name : "a distant town"} left: ${noFood >= noPay ? "no food" : "no pay"}`, { x: s.keepX, y: s.keepY });
  // It can keep one more: everyone kept today, and the stores hold tomorrow's food and pay for one more besides.
  const one = "spearman";
  return kept <= fed && kept <= paid && food + 1e-9 >= (kept + 1) * troopRation(one) && gold + 1e-9 >= (kept + 1) * troopWage(one, false);
}

// ---- Saves (optional `warbands`; old saves have none) and the debug view ----
export function warbandsForSave() {
  return {
    nextSpawnDay,
    list: Array.from(warbands.values(), (w) => ({
      id: w.id, faction: w.faction, template: w.template, roster: liveRoster(w), idx: Math.floor(w.idx),
      route: w.route.flatMap((t) => [t.x, t.y]), x0: w.x0, y0: w.y0, resettle: w.resettle, sighted: w.sighted,
      retries: w.retries, spawnedTick: w.spawnedTick,
      ...(w.fromSite ? { fromSite: w.fromSite, target: w.target, homeward: !!w.homeward } : {}),
    })),
  };
}

// After the mobs: saved bodies of warband members go (each warband comes back abstract and re-materialises
// within a second if someone is near). undefined = a new world / an old save.
export function restoreWarbands(saved: ReturnType<typeof warbandsForSave> | undefined) {
  warbands.clear();
  nextSpawnDay = saved?.nextSpawnDay ?? 0;
  for (const m of Array.from(mobs.values())) if (m.warbandId) mobs.delete(m.id);
  for (const s of saved?.list ?? []) {
    const route: TileCoord[] = [];
    for (let i = 0; i + 1 < s.route.length; i += 2) route.push({ x: s.route[i], y: s.route[i + 1] });
    if (route.length === 0 || (!s.fromSite && !(s.template in SITE_TEMPLATES)) || (s.fromSite && !sites.has(s.fromSite))) continue;
    warbands.set(s.id, {
      id: s.id, faction: s.faction, template: s.template, roster: { ...s.roster }, memberIds: [], route, idx: s.idx,
      x0: s.x0, y0: s.y0, resettle: s.resettle, sighted: s.sighted, materialised: false, retries: s.retries,
      spawnedTick: s.spawnedTick, wokeTick: state.cycleTick,
      ...(s.fromSite ? { fromSite: s.fromSite, target: s.target, homeward: s.homeward } : {}),
    });
  }
}

export function warbandsDebug() {
  return {
    townBands: townBandStats,
    cap: warbandCap(), camps: campCount(), nextSpawnDay,
    warbands: Array.from(warbands.values(), (w) => ({
      id: w.id, faction: w.faction, template: w.template, roster: liveRoster(w), idx: w.idx, routeLen: w.route.length,
      tile: warbandTile(w), materialised: w.materialised, members: w.memberIds.length, x0: w.x0, y0: w.y0,
      resettle: w.resettle ?? null, sighted: w.sighted, fromSite: w.fromSite ?? null,
    })),
  };
}
