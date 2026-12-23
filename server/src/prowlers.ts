// prowlers.ts: difficulty scaling (DIFFICULTY-2026-11-29.md): world enemies from day 0.
//   Prowlers: packs of wolves / wandering bandits living in a ring round each clan's Town Centers (round the hero
//     when it has none). They wander slowly while calm, attack a hero / soldier / follower that comes within
//     PROWL_AGGRO_TILES (or hits them), chase on the "ruin" guardian leash (mobs.ts leashStep), heal and settle when
//     calm, and wander on. A pack that is gone respawns out of sight. Count and size grow with the clan's threat.
//   Road ambushes: a hero on a road far from the clan's Town Centers may be jumped by awake bandits.
//   Q3.10: soldiers scare them off: the clan's soldiers near its towns cut its pack count (a calm pack over the count,
//     out of sight of every player, moves on), soldiers near a hero cut the ambush chance (shared/src/threat.ts).
// Members are ordinary site guardians (siteId = the pack id "prowl:...", siteKind "ruin", `prowl` = the pack kind),
// so saves, parking (abstract.ts), the leash, waking on a hit and the kill rewards all work as for any guardian.
import { endTiding } from "./tidings.js";
import { newId } from "./repeatable.js";
import { TICK_RATE, TILE_SIZE, TileType, isRoadTile, type MobKind } from "@colony/shared/protocol";
import { ARMY_NEAR_HERO_TILES, ambushChance, ambushSizeRange, captainCount, prowlPackSizeRange, prowlPackTarget } from "@colony/shared/threat";
import { isGuardOrMilitiaKind } from "./unitKinds.js";
import type { Mob, ProwlKind, TileCoord } from "./types.js";
import { DIFFICULTY_TUNING, GAME_DAY_TICKS, TEST_HOOKS } from "./constants.js";
import { colonists, mobs, parkedMobs, players, state } from "./state.js";
import { clanTownCenters, forEachClan } from "./clans.js";
import { inBounds, tileIndex, tileOfPixel, tileToPixelCenter } from "./tiles.js";
import { isWalkableTile } from "./pathfinding.js";
import { isInSiteGrounds } from "./sites.js";
import { activateGuardianSite, walkMobTo } from "./mobs.js";
import { createRaidMob } from "./raids.js";

import { broadcastEvent } from "./net.js";
import { applyThreatToMob, armyStrengthNear, homeArmyStrength, threatInfo } from "./threat.js";

// Where packs live: this many tiles (Euclidean) from the nearest Town Center of their clan (Q2.7: was 18-45).
export const PROWL_RING_MIN_TILES = 21;
export const PROWL_RING_MAX_TILES = 45;
// Never spawn within this many tiles of a player (Q2.7: was 16).
export const PROWL_SPAWN_MIN_PLAYER_TILES = 20;
// A calm pack wakes when a hero / soldier / follower comes this close to a member.
export const PROWL_AGGRO_TILES = 7;
// Calm packs wander at this share of their speed and pick a new goal on arrival or after PROWL_GOAL_TICKS.
export const PROWL_WANDER_PACE = 0.4;
export const PROWL_GOAL_TICKS = 60 * TICK_RATE;
// One missing pack is respawned per clan every PROWL_SPAWN_CHECK_TICKS.
export const PROWL_SPAWN_CHECK_TICKS = 10 * TICK_RATE;
// Q2.7: after a pack of a clan is cleared (all members dead), that clan gets no new pack for this long, so the hero has
// time to build, gather and explore between fights.
export const PROWL_RESPAWN_COOLDOWN_TICKS = 120 * TICK_RATE;
// Share of packs that are wolves (the rest wandering bandits).
export const PROWL_WOLF_SHARE = 0.55;
// Packs stranded far from every centre and every player are removed (their clan moved / lost its Town Centers).
export const PROWL_STRAY_TILES = PROWL_RING_MAX_TILES + 30;
// Road ambushes: checked every AMBUSH_CHECK_TICKS per hero on a road at least AMBUSH_MIN_TC_TILES from the clan's
// Town Centers; then AMBUSH_COOLDOWN_TICKS for that hero. The bandits appear AMBUSH_DIST_MIN..MAX tiles away, awake.
export const AMBUSH_CHECK_TICKS = 5 * TICK_RATE;
export const AMBUSH_MIN_TC_TILES = 20;
export const AMBUSH_COOLDOWN_TICKS = Math.round(1.5 * GAME_DAY_TICKS);
export const AMBUSH_DIST_MIN = 7;
export const AMBUSH_DIST_MAX = 10;
// Calm ambushers with no hero within this many tiles leave (despawn).
export const AMBUSH_LEAVE_TILES = 25;

export interface ProwlPack {
  id: string;
  clan: number;
  kind: ProwlKind;
  // Wander goal (tile) and when it is re-picked.
  gx: number;
  gy: number;
  goalTick: number;
  announced: boolean;
}
const packs = new Map<string, ProwlPack>();
// Ambush cooldown per hero profile key: the cycleTick the next ambush may come.
const ambushReady = new Map<string, number>();
// Respawn cooldown per clan id: the cycleTick the next pack may spawn (set when one is cleared).
const respawnReady = new Map<number, number>();

const rand = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1));
const spawningOn = () => !state.creative && (!TEST_HOOKS || state.testProwlersEnabled);

function centresOfActiveClan(): TileCoord[] {
  const tcs = clanTownCenters();
  if (tcs.length > 0) return tcs.map((t) => ({ x: t.x, y: t.y }));
  const out: TileCoord[] = [];
  for (const p of players.values()) if (!p.dead && (p.clan ?? 0) === state.clan.id) out.push(tileOfPixel(p.x, p.y));
  return out;
}

function nearestDist(t: TileCoord, list: TileCoord[]): number {
  let d = Infinity;
  for (const c of list) d = Math.min(d, Math.hypot(c.x - t.x, c.y - t.y));
  return d;
}

function playerTiles(): TileCoord[] {
  const out: TileCoord[] = [];
  for (const p of players.values()) if (!p.dead) out.push(tileOfPixel(p.x, p.y));
  return out;
}

function freeGround(x: number, y: number): boolean {
  return inBounds(x, y) && isWalkableTile(x, y) && !isInSiteGrounds(x, y);
}

// A random tile of the ring round `centres` (null when none fits in 40 tries).
function ringTile(centres: TileCoord[], awayFrom: TileCoord[]): TileCoord | null {
  if (centres.length === 0) return null;
  for (let attempt = 0; attempt < 40; attempt++) {
    const c = centres[Math.floor(Math.random() * centres.length)];
    const a = Math.random() * Math.PI * 2;
    const r = PROWL_RING_MIN_TILES + Math.random() * (PROWL_RING_MAX_TILES - PROWL_RING_MIN_TILES);
    const t = { x: Math.round(c.x + Math.cos(a) * r), y: Math.round(c.y + Math.sin(a) * r) };
    if (!freeGround(t.x, t.y) || nearestDist(t, centres) < PROWL_RING_MIN_TILES) continue;
    if (nearestDist(t, awayFrom) < PROWL_SPAWN_MIN_PLAYER_TILES) continue;
    return t;
  }
  return null;
}

// `n` free tiles round `at` (breadth-first), stacking on the found ones when short.
function clusterTiles(at: TileCoord, n: number): TileCoord[] {
  const out: TileCoord[] = [];
  const seen = new Set<number>([tileIndex(at.x, at.y)]);
  const queue = [at];
  for (let head = 0; head < queue.length && out.length < n && head < 200; head++) {
    const t = queue[head];
    if (freeGround(t.x, t.y)) out.push(t);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const p = { x: t.x + dx, y: t.y + dy };
      if (!inBounds(p.x, p.y) || seen.has(tileIndex(p.x, p.y))) continue;
      seen.add(tileIndex(p.x, p.y));
      queue.push(p);
    }
  }
  const pool = out.length > 0 ? out.slice() : [at];
  for (let i = 0; out.length < n; i++) out.push(pool[i % pool.length]);
  return out;
}

function packKinds(kind: ProwlKind, size: number, level: number): MobKind[] {
  if (kind === "wolves") return Array.from({ length: size }, () => "wolf" as MobKind);
  const kinds: MobKind[] = Array.from({ length: size }, () => (Math.random() < 5 / 8 ? "banditClubman" : "banditArcher") as MobKind);
  // From threat level 2 bandit packs bring an elite.
  if (level >= 2 && kinds.length > 0) kinds[0] = "banditElite";
  return kinds;
}

// Spawns a pack of the active clan at `at`. `awake` (ambush): attacking at once.
export function spawnProwlPack(kind: ProwlKind, at: TileCoord, size: number, awake = false): ProwlPack {
  const threat = threatInfo();
  const pack: ProwlPack = { id: `prowl:${newId()}`, clan: state.clan.id, kind, gx: at.x, gy: at.y, goalTick: state.cycleTick, announced: awake };
  packs.set(pack.id, pack);
  let captains = captainCount(size, threat.level);
  const kinds = packKinds(kind, size, threat.level);
  const tiles = clusterTiles(at, kinds.length);
  kinds.forEach((k, i) => {
    const m = createRaidMob(k, tiles[i], "");
    applyThreatToMob(m, threat.excess, captains-- > 0);
    const p = tileToPixelCenter(tiles[i]);
    Object.assign(m, {
      groupId: null, passive: false, siteId: pack.id, siteKind: "ruin", guardianActive: awake, prowl: kind, postX: p.x, postY: p.y,
    } satisfies Partial<Mob>);
  });
  return pack;
}

function packSize(range: [number, number]): number {
  return Math.max(1, Math.round(rand(range[0], range[1]) * DIFFICULTY_TUNING[state.difficulty].spawnCount));
}

// Living members per pack id; with `parked` also the parked ones (alive, just out of sight).
function membersByPack(parked: boolean): Map<string, { live: Mob[]; parked: number }> {
  const out = new Map<string, { live: Mob[]; parked: number }>();
  for (const id of packs.keys()) out.set(id, { live: [], parked: 0 });
  for (const m of mobs.values()) if (m.prowl && m.siteId && m.hp > 0) out.get(m.siteId)?.live.push(m);
  if (parked) for (const m of parkedMobs.values()) {
    const rec = m.siteId ? out.get(m.siteId) : undefined;
    if (rec) rec.parked++;
  }
  return out;
}

function wakeNear(pack: ProwlPack, live: Mob[]) {
  if (live.length === 0 || live.every((m) => m.guardianActive)) return;
  const r = PROWL_AGGRO_TILES * TILE_SIZE;
  const near = (x: number, y: number) => live.some((m) => Math.abs(m.x - x) <= r && Math.abs(m.y - y) <= r && Math.hypot(m.x - x, m.y - y) <= r);
  let hit = false;
  for (const p of players.values()) if (!p.dead && !p.interior && !state.testPlayersIgnored && near(p.x, p.y)) hit = true;
  if (!hit) for (const c of colonists.values()) if (c.hp > 0 && (isGuardOrMilitiaKind(c.kind) || c.follow) && near(c.x, c.y)) { hit = true; break; }
  if (!hit) return;
  activateGuardianSite(pack.id);
  if (!pack.announced) {
    pack.announced = true;
    forEachClan((clan) => {
      if (clan.id === pack.clan) broadcastEvent("raid", pack.kind === "wolves" ? "A wolf pack closes in" : "Bandits on the prowl attack");
    });
  }
}

function despawn(pack: ProwlPack, live: Mob[]) {
  // It left on its own: said at once, so the village news at dawn does not take it for hunted down.
  endTiding(pack.clan, `wolves:${pack.id}`, "The pack has moved on.", true);
  for (const m of live) mobs.delete(m.id);
  for (const [id, m] of Array.from(parkedMobs)) if (m.siteId === pack.id) parkedMobs.delete(id);
  packs.delete(pack.id);
}

// The next wander goal: a short hop (PROWL_HOP_MIN..MAX tiles) that stays in the ring, so a pack drifts round the
// settlement instead of cutting through it; anywhere in the ring when no hop fits (or with no centres, round itself).
export const PROWL_HOP_MIN = 6;
export const PROWL_HOP_MAX = 14;
function nextGoal(from: TileCoord, centres: TileCoord[]): TileCoord | null {
  if (centres.length === 0) return ringTile([from], []);
  for (let attempt = 0; attempt < 30; attempt++) {
    const a = Math.random() * Math.PI * 2;
    const r = PROWL_HOP_MIN + Math.random() * (PROWL_HOP_MAX - PROWL_HOP_MIN);
    const t = { x: Math.round(from.x + Math.cos(a) * r), y: Math.round(from.y + Math.sin(a) * r) };
    const d = nearestDist(t, centres);
    if (d >= PROWL_RING_MIN_TILES && d <= PROWL_RING_MAX_TILES && freeGround(t.x, t.y)) return t;
  }
  return ringTile(centres, []);
}

// Calm members walk with the pack: the first one to the goal, the rest after it; posts follow them.
function wander(pack: ProwlPack, live: Mob[], centres: TileCoord[], dt: number) {
  const calm = live.filter((m) => !m.guardianActive);
  if (calm.length === 0) return;
  const leader = calm[0];
  const goal = tileToPixelCenter({ x: pack.gx, y: pack.gy });
  if (Math.hypot(goal.x - leader.x, goal.y - leader.y) <= TILE_SIZE * 1.5 || state.cycleTick >= pack.goalTick + PROWL_GOAL_TICKS) {
    const next = nextGoal(tileOfPixel(leader.x, leader.y), centres);
    if (next) {
      pack.gx = next.x;
      pack.gy = next.y;
    }
    pack.goalTick = state.cycleTick;
  }
  walkMobTo(leader, goal.x, goal.y, leader.speed * PROWL_WANDER_PACE, dt);
  for (const m of calm) {
    if (m !== leader && Math.hypot(m.x - leader.x, m.y - leader.y) > TILE_SIZE * 2) walkMobTo(m, leader.x, leader.y, m.speed * PROWL_WANDER_PACE * 1.3, dt);
    m.postX = m.x;
    m.postY = m.y;
  }
}

function tryAmbushes() {
  for (const p of players.values()) {
    if (p.dead || p.interior) continue;
    if (state.cycleTick < (ambushReady.get(p.profileKey) ?? 0)) continue;
    const t = tileOfPixel(p.x, p.y);
    if (!inBounds(t.x, t.y) || !isRoadTile(state.tiles[tileIndex(t.x, t.y)] as TileType)) continue;
    forEachClan((clan) => {
      if (clan.id !== (p.clan ?? 0)) return;
      const tcs = clanTownCenters();
      if (tcs.length > 0 && nearestDist(t, tcs) < AMBUSH_MIN_TC_TILES) return;
      const threat = threatInfo();
      if (Math.random() >= ambushChance(threat.level, armyStrengthNear([t], ARMY_NEAR_HERO_TILES))) return;
      for (let attempt = 0; attempt < 30; attempt++) {
        const a = Math.random() * Math.PI * 2;
        const r = AMBUSH_DIST_MIN + Math.random() * (AMBUSH_DIST_MAX - AMBUSH_DIST_MIN);
        const at = { x: Math.round(t.x + Math.cos(a) * r), y: Math.round(t.y + Math.sin(a) * r) };
        if (!freeGround(at.x, at.y)) continue;
        spawnProwlPack("ambush", at, packSize(ambushSizeRange(threat.excess)), true);
        ambushReady.set(p.profileKey, state.cycleTick + AMBUSH_COOLDOWN_TICKS);
        broadcastEvent("raid", "Ambush! Bandits spring from cover on the road");
        return;
      }
    });
  }
}

// sim.ts, every tick.
export function updateProwlers(dt: number) {
  const second = state.cycleTick % TICK_RATE === 0;
  if (packs.size === 0 && !spawningOn()) return;
  const members = membersByPack(second);
  const centresByClan = new Map<number, TileCoord[]>();
  forEachClan((clan) => centresByClan.set(clan.id, centresOfActiveClan()));
  const heroes = second ? playerTiles() : [];
  for (const pack of Array.from(packs.values())) {
    const rec = members.get(pack.id)!;
    if (second && rec.live.length === 0 && rec.parked === 0) {
      packs.delete(pack.id);
      if (pack.kind !== "ambush") respawnReady.set(pack.clan, state.cycleTick + PROWL_RESPAWN_COOLDOWN_TICKS);
      continue;
    }
    const centres = centresByClan.get(pack.clan) ?? [];
    if (second) {
      const lead = rec.live[0];
      if (lead) {
        const t = tileOfPixel(lead.x, lead.y);
        const calm = rec.live.every((m) => !m.guardianActive);
        const heroDist = nearestDist(t, heroes);
        if (pack.kind === "ambush" && calm && heroDist > AMBUSH_LEAVE_TILES) {
          despawn(pack, rec.live);
          continue;
        }
        if (pack.kind !== "ambush" && calm && nearestDist(t, centres) > PROWL_STRAY_TILES && heroDist > PROWL_STRAY_TILES) {
          despawn(pack, rec.live);
          continue;
        }
      }
      wakeNear(pack, rec.live);
    }
    if (pack.kind !== "ambush") wander(pack, rec.live, centres, dt);
  }
  if (!spawningOn()) return;
  if (state.cycleTick % PROWL_SPAWN_CHECK_TICKS === 0) {
    const away = playerTiles();
    forEachClan((clan) => {
      const centres = centresByClan.get(clan.id) ?? [];
      if (centres.length === 0) return;
      const own = Array.from(packs.values()).filter((p) => p.clan === clan.id && p.kind !== "ambush");
      const threat = threatInfo();
      const target = prowlPackTarget(threat.level, homeArmyStrength());
      // Q3.10: more packs than the soldiers at home allow: one calm pack out of every player's sight moves on.
      if (own.length > target) {
        for (const p of own) {
          const live = members.get(p.id)?.live ?? [];
          if (live.some((m) => m.guardianActive)) continue;
          if (live.some((m) => nearestDist(tileOfPixel(m.x, m.y), away) < PROWL_SPAWN_MIN_PLAYER_TILES)) continue;
          despawn(p, live);
          break;
        }
        return;
      }
      if (state.cycleTick < (respawnReady.get(clan.id) ?? 0) || own.length >= target) return;
      const at = ringTile(centres, away);
      if (!at) return;
      const kind: ProwlKind = Math.random() < PROWL_WOLF_SHARE ? "wolves" : "bandits";
      spawnProwlPack(kind, at, packSize(prowlPackSizeRange(threat.excess)));
    });
  }
  if (state.cycleTick % AMBUSH_CHECK_TICKS === 0) tryAmbushes();
}

// Where the living members of each pack of `kind` are, in tiles (parked ones, out of sight, included).
export function packPlaces(kind: ProwlKind): Map<string, { x: number; y: number }[]> {
  const out = new Map<string, { x: number; y: number }[]>();
  for (const m of [...mobs.values(), ...parkedMobs.values()]) {
    if (!m.siteId || m.hp <= 0 || packs.get(m.siteId)?.kind !== kind) continue;
    const at = { x: m.x / TILE_SIZE, y: m.y / TILE_SIZE }, list = out.get(m.siteId);
    if (list) list.push(at); else out.set(m.siteId, [at]);
  }
  return out;
}

export function prowlPacks(): ProwlPack[] {
  return Array.from(packs.values());
}

// ---- Saves (optional `prowlers`: older saves have none; the spawner fills the ring in) ----
export function prowlersForSave() {
  return { packs: Array.from(packs.values(), (p) => ({ ...p })), ambushReady: Array.from(ambushReady), respawnReady: Array.from(respawnReady) };
}

// After the mobs (members are saved as ordinary mobs). undefined = a new world / an older save.
export function restoreProwlers(saved: ReturnType<typeof prowlersForSave> | undefined) {
  packs.clear();
  ambushReady.clear();
  respawnReady.clear();
  for (const p of saved?.packs ?? []) packs.set(p.id, { ...p });
  for (const [k, v] of saved?.ambushReady ?? []) ambushReady.set(k, v);
  for (const [k, v] of saved?.respawnReady ?? []) respawnReady.set(k, v);
  // Members whose pack record is missing (a save cut between the two) go.
  for (const map of [mobs, parkedMobs]) for (const [id, m] of Array.from(map)) if (m.prowl && (!m.siteId || !packs.has(m.siteId))) map.delete(id);
}
