// Difficulty scaling (DIFFICULTY-2026-11-29.md): the player's POWER (heroes, army, defences, wealth) and the world's
// THREAT, which follows power with a lag. Q3.10 (James, Dec 20: big armies scare bandits off): the army (soldiers and
// party followers) is shown but no longer counts toward the total the threat follows, which is FAME (the heroes: level,
// gear, HP) + WEALTH (stock, gold, buildings) + defences. Soldiers near a town / a hero instead scare the bandits off:
// fewer prowler packs, smaller raids, fewer road ambushes (armyScare below). EVERY weight and curve lives here (pure functions); the server gathers the
// inputs and keeps the state (server/src/threat.ts), the client shows the snapshot, the sims call these directly.

// ---- Power: what counts, and how much ----
export const POWER_HERO_BASE = 4;
export const POWER_HERO_PER_LEVEL = 3;
export const POWER_HERO_PER_GEAR_TIER = 1.5;
// A relic counts as this tier.
export const POWER_RELIC_TIER = 4;
export const POWER_HERO_HP_BASE = 100;
export const POWER_HERO_HP_PER_POINT = 20;
export const POWER_PER_FOLLOWER = 1;
export const POWER_ARMY_BY_KIND: Record<string, number> = {
  militia: 1, spearman: 1.5, archer: 1.5, pikeman: 2, knight: 2.5, cavalry: 3, bishop: 1, batteringRam: 2, catapult: 2,
};
export const POWER_ARMY_DEFAULT = 1;
export const POWER_PER_TOWER_TILE = 2;
export const POWER_PER_GATE_TILE = 0.5;
export const POWER_PER_WALL_TILE = 0.1;
export const POWER_WALLS_CAP = 20;
export const POWER_STOCK_PER_POINT = 250;
export const POWER_GOLD_PER_POINT = 100;
export const POWER_BUILDING_TILES_PER_POINT = 10;
// Wealth is the lightest component: capped.
export const POWER_WEALTH_CAP = 25;

// ---- Threat: the lag ----
// Exponential approach to power: time constants in game days (rising slowly, falling fast).
export const THREAT_RISE_TAU_DAYS = 1.5;
export const THREAT_FALL_TAU_DAYS = 0.35;
// The threat spawns use never exceeds current power by more than this.
export const THREAT_OVERSHOOT_MAX = 5;
// Power of a fresh start (a level-1 hero with the starter sword and the starting stock is ~8): excess counts above it.
export const THREAT_BASE_POWER = 10;

// ---- Threat levels (by excess) ----
export interface ThreatLevelDef { min: number; label: string; line: string }
export const THREAT_LEVELS: readonly ThreatLevelDef[] = [
  { min: 0, label: "Quiet", line: "The wilds are quiet" },
  { min: 12, label: "Watchful", line: "Eyes watch your walls" },
  { min: 30, label: "Bold", line: "Bandits grow bolder" },
  { min: 60, label: "Emboldened", line: "Warbands gather against you" },
  { min: 100, label: "Dread", line: "The dark host takes notice" },
];

// ---- What scales with it ----
export const RAID_THREAT_SIZE_PER_EXCESS = 0.008;
export const RAID_THREAT_SIZE_MAX = 2;
export const MOB_THREAT_HP_PER_EXCESS = 0.004;
export const MOB_THREAT_HP_MAX = 1.5;
export const MOB_THREAT_DAMAGE_PER_EXCESS = 0.0025;
export const MOB_THREAT_DAMAGE_MAX = 1.3;
// Raid kinds (and Hunger marks) unlock this many days earlier per threat level.
export const THREAT_UNLOCK_DAYS_PER_LEVEL = 2;
// Captains: share of each raid group of CAPTAIN_MIN_GROUP+ by threat level (at least one from level 2).
export const CAPTAIN_SHARE_BY_LEVEL = [0, 0, 0.08, 0.12, 0.16];
export const CAPTAIN_MIN_GROUP = 3;
export const CAPTAIN_HP_MULT = 1.6;
export const CAPTAIN_DAMAGE_MULT = 1.3;
export const CAPTAIN_SCALE_MULT = 1.15;
// Tougher early mobs: the tier-1 kinds wherever they spawn hostile (raids, warbands, camp raids, prowlers, ambushes).
export const EARLY_TOUGH_KINDS: readonly string[] = ["goblin", "wolf", "goblinCrossbow", "banditClubman", "banditArcher"];
export const EARLY_TOUGH_HP_MULT = 1.3;
export const EARLY_TOUGH_DAMAGE_MULT = 1.2;
// Warbands: +1 member per WARBAND_THREAT_EXCESS_PER_MOB excess (their cap rises by as much, to +WARBAND_THREAT_EXTRA_MAX).
export const WARBAND_THREAT_EXCESS_PER_MOB = 15;
export const WARBAND_THREAT_EXTRA_MAX = 4;
// Q3.10: soldiers' fighting strength (POWER_ARMY_BY_KIND weights) within ARMY_NEAR_TOWN_TILES of the clan's Town
// Centers (the prowler ring's outer edge) / ARMY_NEAR_HERO_TILES of a hero scares bandits off: above ARMY_SCARE_FREE
// strength, packs / raids / ambushes are x 1 / (1 + (strength - free) / half). Raids never shrink below RAID_SCARE_MIN.
export const ARMY_NEAR_TOWN_TILES = 45;
export const ARMY_NEAR_HERO_TILES = 15;
export const ARMY_SCARE_FREE = 10;
export const PROWL_SCARE_HALF = 30;
export const RAID_SCARE_HALF = 60;
export const RAID_SCARE_MIN = 0.25;
export const AMBUSH_SCARE_HALF = 20;
// Prowlers (roaming packs round the clan): count and size.
export const PROWL_PACKS_BASE = 2;
export const PROWL_PACKS_PER_LEVEL = 1;
export const PROWL_PACKS_MAX = 6;
export const PROWL_PACK_SIZE_MIN = 2;
export const PROWL_PACK_SIZE_MAX_BASE = 3;
export const PROWL_PACK_EXCESS_PER_MOB = 20;
export const PROWL_PACK_SIZE_CAP = 6;
// Road ambushes: chance per check, size.
export const AMBUSH_CHANCE_BASE = 0.04;
export const AMBUSH_CHANCE_PER_LEVEL = 0.01;
export const AMBUSH_SIZE_MIN = 2;
export const AMBUSH_SIZE_MAX_BASE = 3;
export const AMBUSH_EXCESS_PER_MOB = 25;
export const AMBUSH_SIZE_CAP = 6;

export interface ThreatHeroInput {
  level: number;
  // Tiers of every equipped gear item (relic = "relic").
  gearTiers: (number | "relic")[];
  maxHp: number;
}
export interface ThreatInputs {
  heroes: ThreatHeroInput[];
  followers: number;
  // Soldier kind -> count (heroes are in `heroes`).
  soldiers: Record<string, number>;
  towerTiles: number;
  gateTiles: number;
  wallTiles: number;
  // Every stock resource but gold, summed.
  stock: number;
  gold: number;
  buildingTiles: number;
}
export interface PowerBreakdown {
  hero: number;
  heroes: number;
  army: number;
  defences: number;
  wealth: number;
  total: number;
}
export interface ThreatSnapshot {
  level: number;
  label: string;
  line: string;
  // Rounded: current power, the threat that follows it, and the parts of power.
  power: number;
  threat: number;
  parts: Omit<PowerBreakdown, "total">;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function heroPower(h: ThreatHeroInput): number {
  const tiers = h.gearTiers.reduce<number>((a, t) => a + (t === "relic" ? POWER_RELIC_TIER : t), 0);
  return POWER_HERO_BASE + POWER_HERO_PER_LEVEL * Math.max(0, h.level - 1) + POWER_HERO_PER_GEAR_TIER * tiers
    + Math.max(0, h.maxHp - POWER_HERO_HP_BASE) / POWER_HERO_HP_PER_POINT;
}

// The five components. "hero" is the strongest hero alone; "heroes" every other hero; "army" the soldiers plus the
// party followers. Q3.10: the total (what the threat follows) leaves the army out.
export function powerBreakdown(i: ThreatInputs): PowerBreakdown {
  const each = i.heroes.map(heroPower).sort((a, b) => b - a);
  const hero = each[0] ?? 0;
  const heroes = each.slice(1).reduce((a, v) => a + v, 0);
  let army = POWER_PER_FOLLOWER * i.followers;
  for (const [kind, n] of Object.entries(i.soldiers)) army += (POWER_ARMY_BY_KIND[kind] ?? POWER_ARMY_DEFAULT) * n;
  const defences = POWER_PER_TOWER_TILE * i.towerTiles + POWER_PER_GATE_TILE * i.gateTiles + Math.min(POWER_WALLS_CAP, POWER_PER_WALL_TILE * i.wallTiles);
  const wealth = Math.min(POWER_WEALTH_CAP, i.stock / POWER_STOCK_PER_POINT + i.gold / POWER_GOLD_PER_POINT + i.buildingTiles / POWER_BUILDING_TILES_PER_POINT);
  return { hero, heroes, army, defences, wealth, total: hero + heroes + defences + wealth };
}

// One smoothing step of `dtDays` game days: slow rise, fast fall.
export function stepThreat(threat: number, power: number, dtDays: number): number {
  const tau = power >= threat ? THREAT_RISE_TAU_DAYS : THREAT_FALL_TAU_DAYS;
  return threat + (power - threat) * (1 - Math.exp(-Math.max(0, dtDays) / tau));
}

// The threat the world acts on: never more than THREAT_OVERSHOOT_MAX over current power.
export function effectiveThreat(threat: number, power: number): number {
  return Math.min(threat, power + THREAT_OVERSHOOT_MAX);
}

export function threatExcess(threat: number): number {
  return Math.max(0, threat - THREAT_BASE_POWER);
}

export function threatLevelOf(excess: number): number {
  let level = 0;
  for (let i = 0; i < THREAT_LEVELS.length; i++) if (excess >= THREAT_LEVELS[i].min) level = i;
  return level;
}

export function raidThreatSizeMult(excess: number): number {
  return Math.min(RAID_THREAT_SIZE_MAX, 1 + RAID_THREAT_SIZE_PER_EXCESS * excess);
}
export function mobThreatHpMult(excess: number): number {
  return Math.min(MOB_THREAT_HP_MAX, 1 + MOB_THREAT_HP_PER_EXCESS * excess);
}
export function mobThreatDamageMult(excess: number): number {
  return Math.min(MOB_THREAT_DAMAGE_MAX, 1 + MOB_THREAT_DAMAGE_PER_EXCESS * excess);
}
export function threatUnlockShiftDays(level: number): number {
  return THREAT_UNLOCK_DAYS_PER_LEVEL * level;
}
// Captains in a group of `size` at threat `level`.
export function captainCount(size: number, level: number): number {
  const share = CAPTAIN_SHARE_BY_LEVEL[Math.min(level, CAPTAIN_SHARE_BY_LEVEL.length - 1)] ?? 0;
  if (share <= 0 || size < CAPTAIN_MIN_GROUP) return 0;
  return Math.max(1, Math.floor(size * share));
}
export function warbandThreatExtra(excess: number): number {
  return Math.min(WARBAND_THREAT_EXTRA_MAX, Math.floor(excess / WARBAND_THREAT_EXCESS_PER_MOB));
}
// Days a warband's next spawn comes sooner.
export function warbandThreatSoonerDays(level: number): number {
  return Math.floor(level / 2);
}
// Q3.10: x this for `strength` of soldiers near (1 up to ARMY_SCARE_FREE).
export function armyScare(strength: number, half: number): number {
  return 1 / (1 + Math.max(0, strength - ARMY_SCARE_FREE) / half);
}
export function raidArmyScareMult(nearStrength: number): number {
  return Math.max(RAID_SCARE_MIN, armyScare(nearStrength, RAID_SCARE_HALF));
}
// Packs round a clan's towns, with `nearStrength` of its soldiers near them.
export function prowlPackTarget(level: number, nearStrength = 0): number {
  return Math.round(Math.min(PROWL_PACKS_MAX, PROWL_PACKS_BASE + PROWL_PACKS_PER_LEVEL * level) * armyScare(nearStrength, PROWL_SCARE_HALF));
}
// Pack size range [min, max] at `excess`.
export function prowlPackSizeRange(excess: number): [number, number] {
  const extra = Math.floor(excess / PROWL_PACK_EXCESS_PER_MOB);
  return [Math.min(PROWL_PACK_SIZE_CAP, PROWL_PACK_SIZE_MIN + extra), Math.min(PROWL_PACK_SIZE_CAP, PROWL_PACK_SIZE_MAX_BASE + extra)];
}
// `nearStrength`: soldiers within ARMY_NEAR_HERO_TILES of the hero.
export function ambushChance(level: number, nearStrength = 0): number {
  return (AMBUSH_CHANCE_BASE + AMBUSH_CHANCE_PER_LEVEL * level) * armyScare(nearStrength, AMBUSH_SCARE_HALF);
}
export function ambushSizeRange(excess: number): [number, number] {
  const extra = Math.floor(excess / AMBUSH_EXCESS_PER_MOB);
  return [Math.min(AMBUSH_SIZE_CAP, AMBUSH_SIZE_MIN + extra), Math.min(AMBUSH_SIZE_CAP, AMBUSH_SIZE_MAX_BASE + extra)];
}
export function isEarlyToughKind(kind: string): boolean {
  return EARLY_TOUGH_KINDS.includes(kind);
}

export function threatSnapshotOf(threat: number, b: PowerBreakdown): ThreatSnapshot {
  const level = threatLevelOf(threatExcess(effectiveThreat(threat, b.total)));
  const def = THREAT_LEVELS[level];
  return {
    level, label: def.label, line: def.line, power: round1(b.total), threat: round1(threat),
    parts: { hero: round1(b.hero), heroes: round1(b.heroes), army: round1(b.army), defences: round1(b.defences), wealth: round1(b.wealth) },
  };
}

// The HUD tooltip: why the world is as dangerous as it is.
export function threatReasonText(s: ThreatSnapshot): string {
  const p = s.parts;
  const parts = [
    `hero ${p.hero}`, `other heroes ${p.heroes}`, `defences ${p.defences}`, `wealth ${p.wealth}`,
  ].join(", ");
  const trend = s.threat + 0.5 < s.power ? "rising to meet your strength" : s.threat > s.power + 0.5 ? "falling after your losses" : "matched to your strength";
  return `${s.line}. Your power ${s.power} (${parts}); the world's threat ${s.threat}, ${trend}. Higher threat: bigger and tougher raids, captains, earlier monsters, more prowlers and road ambushes. Your army (${p.army}) does not raise it: soldiers near your towns and heroes scare bandits off.`;
}
