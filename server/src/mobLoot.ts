// mobLoot.ts: Q3b.5 loot tables (QUEUE-2026-12-19.md Phase 3b). What a mob wears and carries, rolled once when its gear
// is made (heroes.ts mobGearOf), seeded by the world seed and the mob's id so the same world gives the same loot:
// - each worn piece: its kind's kit tier (MOB_LOOT_TABLE) plus an offset rolled on MOB_LOOT_SHIFT_WEIGHTS by the mob's
//   loot rank (captain, Hunger mark, stronghold garrison, boss), nudged by its region (the nearest town's personality);
// - a spare piece at the kind's `spare` chance (more on a boss);
// - a rare piece (RARE_GEAR) at RARE_DROP_CHANCE_BY_TIER of its best worn tier, plus a boss's bonus.
// The spare and the rare lie on its body with the rest (MobGear.extra). A leaf module: data, state and the world seed.
import { ARMOUR_CULTURES, EQUIP_TIERS, HungerMark, TILE_SIZE, armourCultureOf, type ArmourCulture, type BodyGearPiece, type EquipSlot } from "@colony/shared/protocol";
import {
  MOB_ARMOUR_LOCAL_CHANCE, EQUIP_DROP_TIER, EQUIP_LOOT_TIER_WEIGHTS, MOB_GEAR_MIN_CONDITION, MOB_GEAR_START_CONDITION, MOB_GEAR_START_SPREAD, MOB_LOOT_REGION_BIAS,
  MOB_LOOT_SHIFT_WEIGHTS, MOB_LOOT_SPARE_BOSS, MOB_LOOT_SPARE_CONDITION_CUT, MOB_LOOT_TABLE, RARE_DROP_BOSS_BONUS, RARE_DROP_CHANCE_BY_TIER, RARE_GEAR,
} from "./constants.js";
import { sites } from "./state.js";
import { currentWorldSeed } from "./worldbase.js";
import type { Mob, MobGear, SiteState } from "./types.js";

// A tier 1..weights.length (index tier - 1), weighted (camp / boss loot: EQUIP_LOOT_TIER_WEIGHTS).
export function rollLootTier(weights: readonly number[] = EQUIP_LOOT_TIER_WEIGHTS, rand: () => number = Math.random): number {
  let r = rand();
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r < 0) return i + 1;
  }
  return weights === EQUIP_LOOT_TIER_WEIGHTS ? EQUIP_DROP_TIER : weights.length;
}

// A mob's own random stream: the world seed and its id.
function mobRand(mob: Mob, stream = "loot"): () => number {
  let a = 2166136261;
  const key = `${currentWorldSeed() ?? 0}:${mob.id}:${stream}`;
  for (let i = 0; i < key.length; i++) a = Math.imul(a ^ key.charCodeAt(i), 16777619);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The tiers a mob's kind wears as new kit ([weapon, armour], 0 = none): its stats are made for these.
export function mobKitTiers(mob: Mob): [number, number] {
  const row = mob.isDeserter ? undefined : MOB_LOOT_TABLE[mob.kind];
  if (!row) return [0, 0];
  const up = mob.boss || mob.mark !== HungerMark.None ? 1 : 0;
  const tier = (t: number) => (t > 0 ? Math.min(EQUIP_TIERS, t + up) : 0);
  return [tier(row.kit[0]), tier(row.kit[1])];
}

// How much better than its kit a mob wears on average (MOB_LOOT_SHIFT_WEIGHTS row; the Hunger mark is in the kit).
export function mobLootRank(mob: Mob): number {
  let r = mob.captain ? 1 : 0;
  if (mob.siteKind === "fort" || mob.siteKind === "castleRuin") r++;
  if (mob.boss) r += mob.boss === "warlord" ? 2 : 1;
  return Math.min(MOB_LOOT_SHIFT_WEIGHTS.length - 1, r);
}

function nearestTown(x: number, y: number) {
  let best: SiteState | null = null, bestD = Infinity;
  for (const s of sites.values()) {
    if (s.faction !== "human") continue;
    const d = Math.hypot(((s.x0 + s.x1) / 2) * TILE_SIZE - x, ((s.y0 + s.y1) / 2) * TILE_SIZE - y);
    if (d < bestD) { best = s; bestD = d; }
  }
  return best;
}
// Who made the armour on a mob's body: mostly the nearest town, else any town culture (stolen elsewhere). None in a
// world without towns.
export function mobArmourCulture(mob: Mob): ArmourCulture | undefined {
  const rand = mobRand(mob, "maker"), local = armourCultureOf(nearestTown(mob.x, mob.y)?.template);
  if (!local || rand() < MOB_ARMOUR_LOCAL_CHANCE) return local;
  return ARMOUR_CULTURES[Math.floor(rand() * ARMOUR_CULTURES.length)];
}

// The region's lean (REGIONS-PLAN.md: a cell belongs to its nearest town): the nearest human town's personality.
export function regionLeanAt(x: number, y: number): EquipSlot | null {
  const best = nearestTown(x, y);
  return best?.personality === "aggressive" ? "weapon" : best?.personality === "passive" ? "armour" : null;
}

function shiftWeights(rank: number, lean: boolean): number[] {
  const w = [...MOB_LOOT_SHIFT_WEIGHTS[rank]];
  if (lean) {
    const move = Math.min(MOB_LOOT_REGION_BIAS, w[1]);
    w[1] -= move;
    w[2] += move;
  }
  return w;
}

// The gear a mob is made with (null: it wears nothing: beasts, siege engines, deserters).
export function rollMobGear(mob: Mob): MobGear | null {
  const row = mob.isDeserter ? undefined : MOB_LOOT_TABLE[mob.kind];
  if (!row) return null;
  const rand = mobRand(mob), rank = mobLootRank(mob), lean = regionLeanAt(mob.x, mob.y);
  const cond = () => MOB_GEAR_START_CONDITION + Math.round(rand() * MOB_GEAR_START_SPREAD);
  const roll = (slot: EquipSlot, base: number) => (base > 0 ? Math.max(1, Math.min(EQUIP_TIERS, base + rollLootTier(shiftWeights(rank, lean === slot), rand) - 2)) : 0);
  const kit = mobKitTiers(mob);
  const weaponTier = roll("weapon", kit[0]), armourTier = roll("armour", kit[1]);
  const g: MobGear = { weaponTier, armourTier, weaponCond: cond(), armourCond: cond() };
  const extra: BodyGearPiece[] = [];
  if (rand() < row.spare + (mob.boss ? MOB_LOOT_SPARE_BOSS : 0)) {
    const slot: EquipSlot = kit[1] > 0 && rand() < 0.5 ? "armour" : "weapon";
    const tier = roll(slot, kit[slot === "weapon" ? 0 : 1]);
    extra.push({ slot, tier, condition: Math.max(MOB_GEAR_MIN_CONDITION, cond() - MOB_LOOT_SPARE_CONDITION_CUT) });
  }
  const best = Math.max(weaponTier, armourTier);
  if (rand() < RARE_DROP_CHANCE_BY_TIER[best - 1] + (mob.boss ? RARE_DROP_BOSS_BONUS[mob.boss] : 0)) {
    // One of the rares nearest its best tier (2..4).
    const want = Math.max(2, Math.min(EQUIP_TIERS, best));
    const near = Math.min(...RARE_GEAR.map((r) => Math.abs(r.tier - want)));
    const pool = RARE_GEAR.filter((r) => Math.abs(r.tier - want) === near);
    const r = pool[Math.floor(rand() * pool.length)];
    extra.push({ slot: r.slot, tier: r.tier, condition: cond(), rare: r.rareId });
  }
  if (extra.length) g.extra = extra;
  return g;
}
