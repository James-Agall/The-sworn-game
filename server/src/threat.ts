// threat.ts: difficulty scaling (DIFFICULTY-2026-11-29.md). Gathers each clan's POWER inputs (heroes, followers,
// army, defences, wealth), keeps the smoothed THREAT per clan (saved), and applies it to freshly spawned hostiles.
// Every weight and curve is in shared/src/threat.ts.
import { TILE_SIZE, TileType, isGateTile, type GearSlot } from "@colony/shared/protocol";
import {
  ARMY_NEAR_TOWN_TILES, POWER_ARMY_BY_KIND, POWER_ARMY_DEFAULT, CAPTAIN_DAMAGE_MULT, CAPTAIN_HP_MULT, CAPTAIN_SCALE_MULT, EARLY_TOUGH_DAMAGE_MULT, EARLY_TOUGH_HP_MULT,
  effectiveThreat, isEarlyToughKind, mobThreatDamageMult, mobThreatHpMult, powerBreakdown, stepThreat, threatExcess,
  threatLevelOf, threatSnapshotOf, type PowerBreakdown, type ThreatHeroInput, type ThreatInputs, type ThreatSnapshot,
} from "@colony/shared/threat";
import { isWallTile } from "./buildingTiles.js";
import { isGuardOrMilitiaKind } from "./unitKinds.js";
import type { Colonist, HeroProfile, Mob, TileCoord } from "./types.js";
import { EARLY_RAIDER_STRENGTH, GAME_DAY_TICKS, HERO_KEY_PREFIX } from "./constants.js";
import { type Clan, clans, colonists, heroProfiles, players, state } from "./state.js";
import { clanIdAtIndex, clanTownCenters, forEachClan, inClan } from "./clans.js";
import { tileIndicesOfAny, tileTypesWhere } from "./chunks.js";
import { ownerAt } from "./tiles.js";


import { buildingTargetCandidates } from "./mobs.js";
import { heroProfileOf } from "./heroes.js";
import { followersInsideForSave } from "./followers.js";

// Updated once a second (game time: paused worlds don't move it).
export const THREAT_UPDATE_TICKS = 20;

interface ClanThreat {
  threat: number;
  breakdown: PowerBreakdown;
  // The clan's player heroes as last seen online (kept while nobody of the clan is connected).
  playerHeroes: ThreatHeroInput[];
}
const byClan = new Map<number, ClanThreat>();

const GEAR: GearSlot[] = ["head", "chest", "legs", "weapon", "offhand", "trinket1", "trinket2"];
function heroInput(prof: HeroProfile): ThreatHeroInput {
  const gearTiers: ThreatHeroInput["gearTiers"] = [];
  for (const slot of GEAR) {
    const item = prof.equipment[slot];
    if (item) gearTiers.push(item.tier);
  }
  return { level: prof.level, gearTiers, maxHp: prof.stats.maxHp };
}

let towerTypes: TileType[] | null = null;
let gateTypes: TileType[] | null = null;
let wallTypes: TileType[] | null = null;
function countOwnTiles(types: TileType[], clanId: number): number {
  let n = 0;
  for (const i of tileIndicesOfAny(types)) if (ownerAt(i) === 0 && clanIdAtIndex(i) === clanId) n++;
  return n;
}

// The active clan's power inputs right now (call inside withClan / forEachClan).
export function gatherThreatInputs(prevPlayerHeroes: ThreatHeroInput[] = []): ThreatInputs {
  const clanId = state.clan.id;
  const online = Array.from(players.values()).filter((p) => (p.clan ?? 0) === clanId);
  const heroes: ThreatHeroInput[] = online.length > 0 ? online.map((p) => heroInput(heroProfileOf(p))) : prevPlayerHeroes.slice();
  const soldiers: Record<string, number> = {};
  let followers = 0;
  const units: Colonist[] = [...colonists.values(), ...followersInsideForSave()];
  for (const c of units) {
    if (!inClan(c) || c.hp <= 0 || c.knockedOut) continue;
    if (c.follow) followers++;
    if (c.kind === "hero") {
      const prof = heroProfiles.get(HERO_KEY_PREFIX + c.id);
      if (prof) heroes.push(heroInput(prof));
      continue;
    }
    if (isGuardOrMilitiaKind(c.kind) || c.kind === "bishop") soldiers[c.kind] = (soldiers[c.kind] ?? 0) + 1;
  }
  towerTypes ??= [TileType.ArcherTower, TileType.Tower];
  gateTypes ??= tileTypesWhere((t) => isGateTile(t));
  wallTypes ??= tileTypesWhere((t) => isWallTile(t));
  let stock = 0;
  for (const [k, v] of Object.entries(state.stock)) if (k !== "gold") stock += Math.max(0, v ?? 0);
  let buildingTiles = 0;
  for (const t of buildingTargetCandidates()) if (clanIdAtIndex(t.y * state.WORLD_TILES_X + t.x) === clanId) buildingTiles++;
  return {
    heroes, followers, soldiers,
    towerTiles: countOwnTiles(towerTypes, clanId),
    gateTiles: countOwnTiles(gateTypes, clanId),
    wallTiles: countOwnTiles(wallTypes, clanId),
    stock, gold: Math.max(0, state.stock.gold ?? 0), buildingTiles,
  };
}

// Q3.10: the fighting strength (POWER_ARMY_BY_KIND weights) of the active clan's standing soldiers within `tiles` of
// any of `at` (call inside withClan / forEachClan). It scares bandits off (shared/src/threat.ts armyScare).
export function armyStrengthNear(at: TileCoord[], tiles: number): number {
  if (at.length === 0) return 0;
  const r = tiles * TILE_SIZE;
  let n = 0;
  for (const c of colonists.values()) {
    if (!inClan(c) || c.hp <= 0 || c.knockedOut || !(isGuardOrMilitiaKind(c.kind) || c.kind === "bishop")) continue;
    if (!at.some((t) => Math.hypot((t.x + 0.5) * TILE_SIZE - c.x, (t.y + 0.5) * TILE_SIZE - c.y) <= r)) continue;
    n += POWER_ARMY_BY_KIND[c.kind] ?? POWER_ARMY_DEFAULT;
  }
  return n;
}
// Soldiers at home: within ARMY_NEAR_TOWN_TILES of the active clan's Town Centers (the prowler ring).
export function homeArmyStrength(): number {
  return armyStrengthNear(clanTownCenters(), ARMY_NEAR_TOWN_TILES);
}

function refresh(clan: Clan, dtDays: number): ClanThreat {
  const prev = byClan.get(clan.id);
  const inputs = gatherThreatInputs(prev?.playerHeroes);
  // gatherThreatInputs lists the player heroes first (the online ones, else the remembered ones).
  let online = 0;
  for (const p of players.values()) if ((p.clan ?? 0) === clan.id) online++;
  const playerHeroes = online > 0 ? inputs.heroes.slice(0, online) : prev?.playerHeroes ?? [];
  const breakdown = powerBreakdown(inputs);
  // A new world / an older save: threat starts at the current power.
  const threat = prev ? stepThreat(prev.threat, breakdown.total, dtDays) : breakdown.total;
  const rec = { threat, breakdown, playerHeroes };
  byClan.set(clan.id, rec);
  return rec;
}

// sim.ts, every tick: once per THREAT_UPDATE_TICKS every clan's power is re-read and its threat stepped.
export function updateThreat() {
  if (state.cycleTick % THREAT_UPDATE_TICKS !== 0) return;
  forEachClan((clan) => refresh(clan, THREAT_UPDATE_TICKS / GAME_DAY_TICKS));
}

function recordOf(clanId: number): ClanThreat {
  const rec = byClan.get(clanId);
  if (rec) return rec;
  const clan = clans[clanId] ?? clans[0];
  if (clan === state.clan) return refresh(clan, 0);
  let out: ClanThreat | undefined;
  forEachClan((c) => {
    if (c === clan) out = refresh(c, 0);
  });
  return out ?? refresh(state.clan, 0);
}

export interface ThreatInfo { threat: number; power: number; excess: number; level: number }
// The threat the world acts on for a clan (default: the active one).
export function threatInfo(clanId = state.clan.id): ThreatInfo {
  const rec = recordOf(clanId);
  const threat = effectiveThreat(rec.threat, rec.breakdown.total);
  const excess = threatExcess(threat);
  return { threat, power: rec.breakdown.total, excess, level: threatLevelOf(excess) };
}

// Q3.10: a clan's whole army (soldiers + party followers, anywhere), as last read: rival towns answer it (diplomacy.ts).
export function clanArmyStrength(clanId: number): number {
  return recordOf(clanId).breakdown.army;
}

// The highest threat of any clan (world-wide spawns: warbands).
export function worldThreatInfo(): ThreatInfo {
  let best: ThreatInfo | null = null;
  for (const clan of clans) {
    const t = threatInfo(clan.id);
    if (!best || t.threat > best.threat) best = t;
  }
  return best ?? threatInfo(0);
}

export function threatSnapshot(clanId = state.clan.id): ThreatSnapshot {
  const rec = recordOf(clanId);
  return threatSnapshotOf(rec.threat, rec.breakdown);
}

// A freshly spawned hostile (raid, warband, camp raid, prowler, ambush): tier-1 kinds are tougher, then the threat's
// HP / damage multipliers, then (captain) the captain's. Full HP afterwards.
// `early`: one of a clan's first raids (EARLY_RAID_NIGHTS): without the early-kind bonus, and weaker (EARLY_RAIDER_STRENGTH).
export function applyThreatToMob(mob: Mob, excess: number, captain = false, early = false) {
  let hp = mobThreatHpMult(excess) * (early ? EARLY_RAIDER_STRENGTH : 1);
  let dmg = mobThreatDamageMult(excess) * (early ? EARLY_RAIDER_STRENGTH : 1);
  if (!early && isEarlyToughKind(mob.kind)) {
    hp *= EARLY_TOUGH_HP_MULT;
    dmg *= EARLY_TOUGH_DAMAGE_MULT;
  }
  if (captain) {
    hp *= CAPTAIN_HP_MULT;
    dmg *= CAPTAIN_DAMAGE_MULT;
    mob.captain = true;
    mob.scale = Math.round((mob.scale ?? 1) * CAPTAIN_SCALE_MULT * 100) / 100;
  }
  mob.maxHp = Math.max(1, Math.round(mob.maxHp * hp));
  mob.hp = mob.maxHp;
  mob.damage = Math.max(1, Math.round(mob.damage * dmg * 10) / 10);
}

// ---- Saves (optional `threat`; older saves start at their current power) ----
export function threatForSave(): { clans: { id: number; threat: number }[] } {
  return { clans: Array.from(byClan, ([id, r]) => ({ id, threat: Math.round(r.threat * 1000) / 1000 })) };
}

export function restoreThreat(saved: ReturnType<typeof threatForSave> | undefined) {
  byClan.clear();
  for (const c of saved?.clans ?? []) {
    if (!Number.isFinite(c.threat)) continue;
    byClan.set(c.id, { threat: c.threat, breakdown: { hero: 0, heroes: 0, army: 0, defences: 0, wealth: 0, total: c.threat }, playerHeroes: [] });
  }
  // Re-read power now (the saved threat is kept; only the breakdown is refreshed).
  for (const id of Array.from(byClan.keys())) {
    const clan = clans[id];
    if (!clan) {
      byClan.delete(id);
      continue;
    }
    forEachClan((c) => {
      if (c === clan) refresh(c, 0);
    });
  }
}

// Tests / sims: set a clan's threat directly.
export function setThreatForTest(clanId: number, threat: number) {
  const rec = recordOf(clanId);
  rec.threat = threat;
}
