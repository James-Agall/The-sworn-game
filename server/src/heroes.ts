import { newId } from "./repeatable.js";
import { itemCount, takeItem } from "./items.js";
import { canAfford, spend } from "./costs.js";
import { soldierGearTierCap, soldierLevelOf } from "./soldierLevels.js";
import { followersInsideForSave } from "./followers.js";
import { WEAPON_RULES, combatWeapon } from "@colony/shared/combatRules";
import {restoreCompanion} from "./companions.js";
import { PLAYER_GEAR_SLOTS, PLAYER_WEAPON_KINDS } from "@colony/shared/protocol";
import { sanitizeHeroAppearance, HERO_WEAPON_KINDS, heroVisualFromEquipment, cultureName, type ArmourCulture } from "@colony/shared/protocol";
// heroes.ts: Hero phases 1-4 support: equipment, hero profiles, items, relics, recruitable heroes, Blacksmith forging.
// Split out of index.ts (ROADMAP "Server module split"); behaviour unchanged.
import { gatesOpen, takeItemOfGrade, workerLevelAt } from "./progression.js";
import { BRONZE_ARMOUR_FORGE_BRONZE, BRONZE_WEAPON_FORGE_BRONZE, STEEL_FINE_TIER_BONUS } from "@colony/shared/industry";
import { type ItemId, PROGRESSION, smithLevelForGearTier } from "@colony/shared/progression";
import { sanitizeHeroLife } from "@colony/shared/herolife";
import {
  type ColonistKind, type EquipSlot, HungerMark, type Equipment, GEAR_SLOTS, PLAYER_MAX_HP, type HeroStats,
  type ItemStats, type GearItem, type HeroClass, SPELL_SLOT_COUNT, type HeroProfileSnapshot, type GameEventCategory,
  type GearSlot, type ItemSlotKind, HERO_CLASSES, type HeroSheetSnapshot, type BuildingInfo, HERO_CLASS_LABEL,
  TileType, TICK_RATE, type BodyGearPiece, type ForgeJob, armouryDepositOf,
} from "@colony/shared/protocol";
import { emptyWear } from "./spoilsData.js";
import { mobArmourCulture, mobKitTiers, rollLootTier, rollMobGear } from "./mobLoot.js";
import type { Colonist, Cost, ForgeQueueState, HeroProfile, Mob, MobGear, Player } from "./types.js";
import {
  ARMOUR_DAMAGE_TAKEN_MULT, BLACKSMITH_GEAR_TIER_OFFSET, EQUIPPED_KINDS, EQUIP_ARMOURED_KINDS,
  EQUIP_SLOT_LABEL, EQUIP_TIERS, EQUIP_TOAST_THROTTLE_TICKS, FORGE_ARMOUR_IRON, FORGE_AUTO_CHECK_TICKS,
  FORGE_AUTO_RESERVE, FORGE_AUTO_TARGET_DEFAULT, FORGE_AUTO_TARGET_MAX, FORGE_QUEUE_CAP, FORGE_TICKS,
  GEAR_PICKUP_INTERVAL_TICKS, GEAR_PICKUP_PRIORITY,
  FORGE_WEAPON_IRON, FORGE_WEAPON_WOOD, HERO_CLASS_STATS, HERO_INVENTORY_CAP, HERO_KEY_PREFIX, HERO_LEVEL_DAMAGE_PCT,
  HERO_LEVEL_MAX_HP, HERO_LEVEL_XP, HERO_MAX_LEVEL, HERO_MAX_TOTAL, HERO_MIN_DAMAGE_TAKEN_MULT, HERO_MIN_SPEED_MULT,
  HERO_NAMES, HERO_POPULATION_COST, HERO_RECRUIT_COST, HERO_RECRUIT_TICKS, HERO_RESPAWN_FEE_BASE,
  HERO_RESPAWN_FEE_PER_LEVEL, HERO_XP_BOSS, HERO_XP_MARKED_MULT, HERO_XP_PER_KILL, PLAIN_GEAR,
  PLAYER_ATTACK_COOLDOWN_TICKS, PLAYER_ATTACK_DAMAGE, RELIC_CATALOGUE, RELIC_ELITE_MOB_CHANCE, RELIC_HEARTH_CHANCE,
  MOB_ARMOUR_WEAR_PER_HIT, MOB_GEAR_MIN_CONDITION, MOB_WEAPON_WEAR_PER_STRIKE,
  RARE_GEAR, GEAR_SELL_SHARE, GEAR_VALUE_FLOOR, GEAR_VALUE_NEW, HERO_ARMOUR_WEAR_PER_HIT, HERO_WEAPON_WEAR_PER_STRIKE,
  REPAIR_BATCH, REPAIR_GOLD_PER_TIER, REPAIR_KIT_COST, REPAIR_KIT_RESTORE, REPAIR_KIT_TICKS, REPAIR_TICKS, REPAIR_WOOD,
  SOLDIER_ARMOUR_WEAR_PER_HIT, SOLDIER_WEAPON_WEAR_PER_STRIKE, WEAR_ARMOUR_FLOOR, WEAR_WEAPON_FLOOR, TEST_HOOKS, TOME_ELITE_CHANCE, TOME_HEARTH_CHANCE, UNARMED_MILITIA_DAMAGE_MULT, WEAPON_DAMAGE_MULT,
} from "./constants.js";
import {
  colonists, equipEvents, forgeAuto, forgeQueues, heroEvents, heroProfiles, heroRecruits, players, respawnQueue,
  state,
} from "./state.js";
import { getBuildingLevel, inBounds, ownerAt, resourceKey, tileIndex, tileOfPixel } from "./tiles.js";
import { tileIndicesOf } from "./chunks.js";
import { tradeExtras } from "./tradeExtras.js";
import { settlementBlocker, settlementKeyNear, spawnColonistForPost } from "./colonists.js";
import { keyToTile } from "./mobs.js";
import { formatCost, } from "./construction.js";
import {
  grantLevelSpells, grantTome, restoreSpellBook, spellBasePctFor, spellBookSnapshot, spellBuffDamageMult,
} from "./spells.js";

import { applyHeroStatEffects, heroStatsOf } from "./personStats.js";
import { personStatsView, sanitizeStats } from "@colony/shared/npcStats";
import { broadcastEvent, sendTo } from "./net.js";
import { clanIdAt, clanIdAtIndex, clanOf, enterClan, forEachClan, resetClan, withClan } from "./clans.js";
import { renownOf } from "./renown.js";

export function equipEvent(e: Omit<(typeof equipEvents)[number], "tick">) {
  if (!TEST_HOOKS) return;
  equipEvents.push({ ...e, tick: state.cycleTick });
  if (equipEvents.length > 300) equipEvents.splice(0, equipEvents.length - 300);
}

export function resetEquipment() {
  state.equipment.armour = new Array(EQUIP_TIERS).fill(0);
  state.equipment.weapon = new Array(EQUIP_TIERS).fill(0);
  forgeQueues.clear();
  forgeAuto.clear();
  state.lastUnequippedToastTick = -Infinity;
}

export function isEquippedKind(kind: ColonistKind): boolean {
  return EQUIPPED_KINDS.includes(kind);
}

// Takes the highest tier in stock of `slot` (0 when the stock is empty).
export function takeBestEquipment(slot: EquipSlot): number {
  for (let tier = EQUIP_TIERS; tier >= 1; tier--) {
    if (state.equipment[slot][tier - 1] > 0) {
      state.equipment[slot][tier - 1]--;
      return tier;
    }
  }
  return 0;
}

// ---- Q3b.2: condition in the stock ----
// state.equipment keeps counts; the active clan's spoils.wear lists the condition of the worn pieces among them (the
// rest are as new). A piece put in keeps its condition; a piece taken out is the best one of its tier (a new one
// first). A count lowered elsewhere without stockTakeCondition just drops the best worn conditions (trimmed here).
export function stockConditions(slot: EquipSlot, tier: number): number[] {
  const sp = state.clan.progress.spoils;
  const list = sp?.wear[slot][tier - 1];
  if (!list) return [];
  const n = Math.max(0, state.equipment[slot][tier - 1] ?? 0);
  if (list.length > n) list.sort((a, b) => a - b).length = n;
  return list;
}
export function stockAddPiece(slot: EquipSlot, tier: number, condition = 100) {
  if (tier < 1 || tier > EQUIP_TIERS) return;
  stockConditions(slot, tier);
  state.equipment[slot][tier - 1]++;
  if (condition >= 100) return;
  const sp = (state.clan.progress.spoils ??= { carry: [], wear: emptyWear(), next: 1 });
  sp.wear[slot][tier - 1].push(Math.max(1, Math.round(condition)));
}
// Right after a piece of `tier` left the stock (its count already lowered): that piece's condition.
export function stockTakeCondition(slot: EquipSlot, tier: number): number {
  const list = state.clan.progress.spoils?.wear[slot][tier - 1];
  const n = Math.max(0, state.equipment[slot][tier - 1] ?? 0);
  if (!list || list.length <= n) return 100;
  list.sort((a, b) => a - b);
  const taken = list.pop()!;
  list.length = Math.min(list.length, n);
  return taken;
}
const COND_KEY: Record<EquipSlot, "armourCond" | "weaponCond"> = { armour: "armourCond", weapon: "weaponCond" };
// A unit's piece condition (100 when as new or none), whole (Q3b.4: it wears in fractions in use).
export const pieceCondition = (c: Colonist, slot: EquipSlot) => Math.round(c[COND_KEY[slot]] ?? 100);
export function setPieceCondition(c: Colonist, slot: EquipSlot, condition: number) {
  if (condition >= 100) delete c[COND_KEY[slot]];
  else c[COND_KEY[slot]] = Math.max(1, Math.round(condition));
}

// Called by spawnColonistForPost for every EQUIPPED_KINDS unit (posts, upgrades, respawns, house extras).
export function equipNewUnit(c: Colonist) {
  c.armourTier = takeBestEquipment("armour");
  c.weaponTier = takeBestEquipment("weapon");
  for (const slot of ["armour", "weapon"] as EquipSlot[]) if (c[GEAR_TIER_KEY[slot]]) setPieceCondition(c, slot, stockTakeCondition(slot, c[GEAR_TIER_KEY[slot]]!));
  equipEvent({ type: "equip", id: c.id, detail: `${c.kind} armour ${c.armourTier} weapon ${c.weaponTier}` });
  if (c.armourTier > 0 && c.weaponTier > 0) return;
  equipEvent({ type: "unequipped", id: c.id, detail: `${c.armourTier === 0 ? "armour " : ""}${c.weaponTier === 0 ? "weapon" : ""}`.trim() });
  if (state.cycleTick - state.lastUnequippedToastTick < EQUIP_TOAST_THROTTLE_TICKS) return;
  state.lastUnequippedToastTick = state.cycleTick;
  const missing = c.armourTier === 0 && c.weaponTier === 0 ? "armour or weapons" : c.armourTier === 0 ? "armour" : "a forged weapon";
  const name = c.kind.replace(/[A-Z]/g, (ch) => " " + ch.toLowerCase());
  broadcastEvent("build", `A ${name} musters without ${missing} — the stock is empty (forge more at a Blacksmith)`);
}

// ---- Gear pickup (2026-10-30; GEAR_PICKUP_*) ----
// Already-mustered soldiers re-arm from the stock: every GEAR_PICKUP_INTERVAL_TICKS, per clan with anything
// in stock, its idle soldiers of GEAR_PICKUP_PRIORITY kinds (knight > cavalry > pikeman > spearman; militia,
// archers, engines and heroes don't wear stock gear) are walked slot by slot in that order, lower current
// tier first within a class; each takes the best tier in stock above its own (never a downgrade) and puts
// the piece it wore back in the stock. Idle = state "idle" with no target (at its post / rally point, not
// fighting or marching). Spawns still equip in equipNewUnit; both draw on the one stock, so nothing is
// counted twice. Cost: one pass over the colonists every 3 s, only while the stock is non-empty.
// Soldier levels (2026-12-11): a soldier takes nothing above its level's tier (soldierGearTierCap: level 1 bronze,
// 2 iron, 3+ steel), and basic militia join (last) once they reach level 2.
const GEAR_TIER_KEY: Record<EquipSlot, "armourTier" | "weaponTier"> = { armour: "armourTier", weapon: "weaponTier" };

function bestTierInStock(slot: EquipSlot, cap = EQUIP_TIERS): number {
  for (let tier = Math.min(cap, EQUIP_TIERS); tier >= 1; tier--) if (state.equipment[slot][tier - 1] > 0) return tier;
  return 0;
}

export function updateGearPickup() {
  if (state.testGearPickupOff || state.cycleTick % GEAR_PICKUP_INTERVAL_TICKS !== 0) return;
  forEachClan((clan) => {
    if (bestTierInStock("armour") === 0 && bestTierInStock("weapon") === 0) return;
    const idle: Colonist[] = [];
    for (const c of colonists.values()) {
      if ((c.clan ?? 0) !== clan.id || c.state !== "idle" || c.targetMobId !== null || c.hp <= 0 || c.levyOf || c.creativeSpawned) continue;
      // Soldier levels: a basic militiaman joins once he reaches level 2 (gear of his level, below).
      if (GEAR_PICKUP_PRIORITY.includes(c.kind) || (c.kind === "militia" && soldierLevelOf(c) >= 2)) idle.push(c);
    }
    if (idle.length === 0) return;
    const equipped = new Set<string>();
    for (const slot of ["armour", "weapon"] as EquipSlot[]) {
      const key = GEAR_TIER_KEY[slot];
      const rank = (k: ColonistKind) => (k === "militia" ? GEAR_PICKUP_PRIORITY.length : GEAR_PICKUP_PRIORITY.indexOf(k));
      idle.sort((a, b) => rank(a.kind) - rank(b.kind) || (a[key] ?? 0) - (b[key] ?? 0));
      for (const c of idle) {
        const cur = c[key] ?? 0;
        // Soldier levels: never above the soldier's level tier (TROOP_LEVEL_GEAR_TIER); the old piece goes back.
        const best = bestTierInStock(slot, soldierGearTierCap(c));
        if (best <= cur) continue;
        state.equipment[slot][best - 1]--;
        const cond = stockTakeCondition(slot, best);
        if (cur > 0) stockAddPiece(slot, cur, pieceCondition(c, slot));
        setPieceCondition(c, slot, cond);
        c[key] = best;
        if (slot === "weapon") c.unarmed = undefined;
        equipped.add(c.id);
        equipEvent({ type: "pickup", id: c.id, slot, tier: best, detail: `${c.kind} ${cur}->${best}` });
      }
    }
    if (equipped.size === 0) return;
    const n = equipped.size;
    broadcastEvent("build", `${n} soldier${n === 1 ? "" : "s"} equipped from the armoury stock`);
  });
}

// Q3b.4: a worn weapon hits softer (never below bare hands); a hero's weapon is its profile's (heroWeaponWearMult).
export function weaponDamageMult(c: Colonist): number {
  if (c.unarmed && !c.weaponTier) return UNARMED_MILITIA_DAMAGE_MULT;
  if (c.kind === "hero") {
    const prof = heroProfiles.get(heroKey(c.id));
    return prof ? heroWeaponWearMult(prof) : 1;
  }
  const full = WEAPON_DAMAGE_MULT[c.weaponTier ?? 0] ?? 1;
  return c.weaponCond === undefined || !c.weaponTier ? full : wornWeapon(full, c.weaponCond);
}

// Q3b.4: worn armour lets more of a blow through.
export function armourDamageTakenMult(c: Colonist): number {
  const full = ARMOUR_DAMAGE_TAKEN_MULT[c.armourTier ?? 0] ?? 1;
  return c.armourCond === undefined || !c.armourTier ? full : wornArmour(full, c.armourCond);
}

// `count` pieces (armour or weapon at random) of a weighted random tier, straight into the stock.
// Returns the toast text, e.g. "2 armour (T1, T3), 1 weapon (T2)".
export function grantTieredEquipment(count: number, source: string): string {
  const got: Record<EquipSlot, number[]> = { armour: [], weapon: [] };
  for (let i = 0; i < count; i++) {
    const slot: EquipSlot = Math.random() < 0.5 ? "armour" : "weapon";
    const tier = rollLootTier();
    state.equipment[slot][tier - 1]++;
    got[slot].push(tier);
    equipEvent({ type: "loot", slot, tier, detail: source });
  }
  return (["armour", "weapon"] as EquipSlot[])
    .filter((slot) => got[slot].length > 0)
    .map((slot) => `${got[slot].length} ${EQUIP_SLOT_LABEL[slot]} (${got[slot].sort().map((t) => `T${t}`).join(", ")})`)
    .join(", ");
}

// Q3b.1 corpse looting: what a mob wears, rolled once on first use so every spawn path is covered (Q3b.5 loot tables,
// mobLoot.ts rollMobGear: by kind, rank and region, seeded); null = it wears nothing (beasts, siege engines, deserters).
export function mobGearOf(mob: Mob): MobGear | null {
  if (mob.gear !== undefined) return mob.gear;
  return (mob.gear = rollMobGear(mob));
}

// From damageMob: a blow taken wears the mob's armour. Returns the blow's multiplier (Q3b.4): what its armour, worn
// (or a better piece looted, mobTakeBetterPiece), takes against what its kind's new kit takes.
export function wearMobArmour(mob: Mob): number {
  const g = mobGearOf(mob);
  if (!g?.armourTier) return 1;
  const mult = wornArmour(ARMOUR_DAMAGE_TAKEN_MULT[g.armourTier], g.armourCond) / (ARMOUR_DAMAGE_TAKEN_MULT[mobKitTiers(mob)[1]] ?? 1);
  g.armourCond = Math.max(MOB_GEAR_MIN_CONDITION, g.armourCond - MOB_ARMOUR_WEAR_PER_HIT);
  return mult;
}

// From the mob's strikes (mobs.ts, landed, blocked or parried alike): each wears its weapon. Returns the blow's
// multiplier (Q3b.4), as wearMobArmour.
export function wearMobWeapon(mob: Mob): number {
  const g = mobGearOf(mob);
  if (!g?.weaponTier) return 1;
  const mult = wornWeapon(WEAPON_DAMAGE_MULT[g.weaponTier], g.weaponCond) / (WEAPON_DAMAGE_MULT[mobKitTiers(mob)[0]] ?? 1);
  g.weaponCond = Math.max(MOB_GEAR_MIN_CONDITION, g.weaponCond - MOB_WEAPON_WEAR_PER_STRIKE);
  return mult;
}

// Q3b.4 (spoils.ts stripFallen): a band mob that strips loot swaps in a piece that serves it better than its own
// (wornWeapon / wornArmour); its old piece goes into the pile in its place. Returns the pieces after the swap.
export function mobTakeBetterPiece(mob: Mob, pieces: BodyGearPiece[]): BodyGearPiece[] {
  const g = mobGearOf(mob);
  if (!g) return pieces;
  const out = [...pieces];
  for (const slot of ["weapon", "armour"] as EquipSlot[]) {
    const w = slot === "weapon";
    const score = (tier: number, cond: number) => (!tier ? 0 : w ? wornWeapon(WEAPON_DAMAGE_MULT[tier], cond) : 1 - wornArmour(ARMOUR_DAMAGE_TAKEN_MULT[tier], cond));
    const tier = w ? g.weaponTier : g.armourTier, cond = w ? g.weaponCond : g.armourCond;
    let best = -1, bestScore = score(tier, cond) + 1e-9;
    out.forEach((p, i) => { if (p.slot === slot && !p.rare && score(p.tier, p.condition) > bestScore) { best = i; bestScore = score(p.tier, p.condition); } });
    if (best < 0) continue;
    const take = out[best], had = w ? g.weaponTaken : g.armourTaken;
    if (tier) out[best] = { slot, tier, condition: cond, ...(had ? { taken: had } : {}) };
    else out.splice(best, 1);
    if (w) Object.assign(g, { weaponTier: take.tier, weaponCond: take.condition, weaponTaken: take.taken });
    else Object.assign(g, { armourTier: take.tier, armourCond: take.condition, armourTaken: take.taken });
    if (!take.taken) delete g[w ? "weaponTaken" : "armourTaken"];
    equipEvent({ type: "mobSwap", id: mob.id, slot, tier: take.tier, detail: `${tier}->${take.tier} ${take.condition}%` });
  }
  return out;
}

// ---- Q3b.4 worn gear (WEAR_*, *_WEAR_*, GEAR_VALUE_*, REPAIR_*; constants.ts) ----
// The share of a piece's effect left at `cond`: 1 at 100, `floor` at MOB_GEAR_MIN_CONDITION, eased (light wear barely
// shows).
export function wearFactor(cond: number, floor: number): number {
  const t = (100 - Math.max(MOB_GEAR_MIN_CONDITION, Math.min(100, cond))) / (100 - MOB_GEAR_MIN_CONDITION);
  return 1 - (1 - floor) * t * t;
}
// A weapon of damage multiplier `full` when new, at `cond` (never below bare hands, 1).
export const wornWeapon = (full: number, cond: number) => (full <= 1 ? full : Math.max(1, full * wearFactor(cond, WEAR_WEAPON_FLOOR)));
// Armour that lets `full` of a blow through when new, at `cond`: its protection (1 - full) scales.
export const wornArmour = (full: number, cond: number) => 1 - (1 - full) * wearFactor(cond, WEAR_ARMOUR_FLOOR);

const HERO_ARMOUR_SLOTS: GearSlot[] = ["head", "chest", "legs", "offhand"];
// The hero's damage against the same gear as new (stats.damageMult counts its weapon new).
export function heroWeaponWearMult(prof: HeroProfile): number {
  const w = prof.equipment.weapon;
  if (!w || w.condition === undefined) return 1;
  const full = 1 + Math.max(0, w.stats.damagePct ?? 0) / 100;
  return wornWeapon(full, w.condition) / full;
}
// The hero's damage taken against the same armour as new (stats.damageTakenMult counts it new).
export function heroArmourWearMult(prof: HeroProfile): number {
  let full = 0, worn = 0, any = false;
  for (const slot of HERO_ARMOUR_SLOTS) {
    const it = prof.equipment[slot];
    const pct = it?.stats.damageTakenPct ?? 0;
    if (pct >= 0) continue;
    full += pct;
    if (it!.condition === undefined) worn += pct;
    else (any = true), (worn += pct * wearFactor(it!.condition, WEAR_ARMOUR_FLOOR));
  }
  if (!any) return 1;
  return Math.max(HERO_MIN_DAMAGE_TAKEN_MULT, 1 + worn / 100) / Math.max(HERO_MIN_DAMAGE_TAKEN_MULT, 1 + full / 100);
}
// One subtraction a blow; the profile is resent when the shown condition (5% steps) changes.
function wearItem(prof: HeroProfile, it: GearItem | null, by: number) {
  if (!it || it.slot === "trinket" || it.slot === "spell" || it.slot === "tome" || it.slot === "kit") return;
  const before = it.condition ?? 100;
  if (before <= MOB_GEAR_MIN_CONDITION) return;
  it.condition = Math.max(MOB_GEAR_MIN_CONDITION, before - by);
  if (Math.floor(it.condition / 5) !== Math.floor(before / 5)) prof.version = ++state.heroProfileVersionCounter;
}
// A blow taken (combat.ts damagePlayer / damageColonist): each armour piece the hero wears.
export function wearHeroArmour(prof: HeroProfile) {
  for (const slot of HERO_ARMOUR_SLOTS) wearItem(prof, prof.equipment[slot], HERO_ARMOUR_WEAR_PER_HIT);
}
// A blow struck that landed (worldPlayerStrike.ts, units.ts).
export function wearHeroWeapon(prof: HeroProfile) {
  wearItem(prof, prof.equipment.weapon, HERO_WEAPON_WEAR_PER_STRIKE);
}
// A soldier's pieces (Colonist armourCond / weaponCond; a hero's are its profile's).
export function wearUnitArmour(c: Colonist) {
  if (c.kind === "hero") {
    const prof = heroProfiles.get(heroKey(c.id));
    if (prof) wearHeroArmour(prof);
  } else if (c.armourTier) c.armourCond = Math.max(MOB_GEAR_MIN_CONDITION, (c.armourCond ?? 100) - SOLDIER_ARMOUR_WEAR_PER_HIT);
}
export function wearUnitWeapon(c: Colonist) {
  if (c.kind === "hero") {
    const prof = heroProfiles.get(heroKey(c.id));
    if (prof) wearHeroWeapon(prof);
  } else if (c.weaponTier) c.weaponCond = Math.max(MOB_GEAR_MIN_CONDITION, (c.weaponCond ?? 100) - SOLDIER_WEAPON_WEAR_PER_STRIKE);
}

// Gold value of a piece of stock `slot` / `tier` at `condition` (100 = new: what a new one costs).
export function gearValue(slot: EquipSlot, tier: number, condition = 100): number {
  const base = GEAR_VALUE_NEW[slot][Math.min(EQUIP_TIERS, Math.max(1, Math.round(tier))) - 1];
  const c = Math.max(MOB_GEAR_MIN_CONDITION, Math.min(100, condition));
  return Math.max(1, Math.round(base * (GEAR_VALUE_FLOOR + ((1 - GEAR_VALUE_FLOOR) * (c - MOB_GEAR_MIN_CONDITION)) / (100 - MOB_GEAR_MIN_CONDITION))));
}
// What a trader pays for it.
export const gearSellPrice = (slot: EquipSlot, tier: number, condition = 100) => Math.max(1, Math.round(gearValue(slot, tier, condition) * GEAR_SELL_SHARE));
// A pack item a trader buys: plain weapons and armour only (as the armoury takes them), at its stock tier.
export function packItemSale(item: GearItem): number | null {
  // Q3b.5: rare pieces are never sold (armouryDepositOf counts them special too).
  if (item.rareId) return null;
  const to = armouryDepositOf(item);
  if ("refuse" in to || to.boosted) return null;
  return gearSellPrice(to.stock, to.tier, item.condition ?? 100);
}

// Every worn piece of the active clan a smith can reach: the armoury stock, its soldiers and its heroes (players'
// equipment and pack, hero tabs). `fix` makes it as new.
interface WornRef { tier: number; cond: number; fix: () => void }
function itemStockTier(it: GearItem): number {
  return typeof it.tier === "number" ? Math.min(EQUIP_TIERS, it.tier + 1) : EQUIP_TIERS;
}
function wornPiecesOfClan(): WornRef[] {
  const out: WornRef[] = [];
  const clan = state.clan.id;
  for (const slot of ["armour", "weapon"] as EquipSlot[]) for (let tier = 1; tier <= EQUIP_TIERS; tier++) {
    const list = stockConditions(slot, tier);
    for (const cond of list) out.push({ tier, cond, fix: () => { const i = list.indexOf(cond); if (i >= 0) list.splice(i, 1); } });
  }
  for (const c of colonists.values()) {
    if ((c.clan ?? 0) !== clan || c.kind === "hero") continue;
    if (c.armourTier && c.armourCond !== undefined) out.push({ tier: c.armourTier, cond: c.armourCond, fix: () => { delete c.armourCond; } });
    if (c.weaponTier && c.weaponCond !== undefined) out.push({ tier: c.weaponTier, cond: c.weaponCond, fix: () => { delete c.weaponCond; } });
  }
  const profs = new Set<HeroProfile>();
  for (const p of players.values()) if ((p.clan ?? 0) === clan) profs.add(heroProfileOf(p));
  for (const c of colonists.values()) if (c.kind === "hero" && (c.clan ?? 0) === clan) { const pr = heroProfiles.get(heroKey(c.id)); if (pr) profs.add(pr); }
  for (const prof of profs) {
    const items = [...GEAR_SLOTS.map((s) => prof.equipment[s]), ...prof.inventory];
    for (const it of items) {
      if (!it || it.condition === undefined || it.condition >= 100) continue;
      out.push({ tier: itemStockTier(it), cond: it.condition, fix: () => { delete it.condition; recomputeHeroProfile(prof); } });
    }
  }
  return out.sort((a, b) => a.cond - b.cond);
}
const repairGold = (w: WornRef) => Math.max(1, Math.round((REPAIR_GOLD_PER_TIER * w.tier * (100 - w.cond)) / 100));
// The cost of the next repair job (the REPAIR_BATCH most worn pieces) and how many it mends.
function repairPlan(): { n: number; cost: Cost } {
  const list = wornPiecesOfClan().slice(0, REPAIR_BATCH);
  return { n: list.length, cost: list.length ? { gold: list.reduce((a, w) => a + repairGold(w), 0), wood: REPAIR_WOOD } : {} };
}
// A finished repair job: the `n` most worn pieces now (some may have changed since it was paid for) as new.
function finishRepair(n: number): number {
  const list = wornPiecesOfClan().slice(0, n);
  for (const w of list) w.fix();
  return list.length;
}
export function repairKitItem(): GearItem {
  return { id: newId(), slot: "kit", name: "Repair kit", tier: 1, stats: {}, kind: "kit" };
}

// A repair kit (pack, else the army's): each worn piece the target wears gets REPAIR_KIT_RESTORE back.
export function handleUseRepairKit(player: Player, itemId?: unknown, heroId?: unknown) {
  const pack = heroProfileOf(player);
  const prof = gearTarget(player, heroId);
  if (!prof) return refuseGear(player, "No such hero");
  const worn = GEAR_SLOTS.map((s) => prof.equipment[s]).filter((it): it is GearItem => !!it && it.condition !== undefined && it.condition < 100);
  if (!worn.length) return refuseGear(player, `Nothing ${prof === pack ? "you wear" : "that hero wears"} is worn`);
  const idx = pack.inventory.findIndex((i) => i.slot === "kit" && (typeof itemId !== "string" || i.id === itemId));
  if (idx >= 0) pack.inventory.splice(idx, 1);
  else {
    const army = withClan(clanOf(player), () => {
      const sp = state.clan.progress.spoils;
      if (!sp?.kits) return false;
      sp.kits--;
      return true;
    });
    if (!army) return refuseGear(player, "No repair kit in your pack or with the army (make one at a Blacksmith, or buy one from a trader)");
  }
  for (const it of worn) {
    const c = (it.condition ?? 100) + REPAIR_KIT_RESTORE;
    if (c >= 100) delete it.condition;
    else it.condition = c;
  }
  recomputeHeroProfile(prof);
  if (prof !== pack) recomputeHeroProfile(pack);
  heroEvent({ type: "repairKit", key: prof.key, detail: worn.map((i) => i.name).join(", ") });
  sendTo(player, { type: "event", category: "build", text: `A repair kit mends ${worn.map((i) => `${i.name} (${Math.round(i.condition ?? 100)}%)`).join(", ")}` });
}

// From damageMob on a kill: the pieces the mob wore, to lie on its body (its gravestone) until looted (Q3b.2).
// Replaces the old 35% bronze drop straight into the stock, so nothing is counted twice.
export function bodyGearFor(mob: Mob): BodyGearPiece[] | undefined {
  const g = mobGearOf(mob);
  if (!g) return undefined;
  const out: BodyGearPiece[] = [], culture = mobArmourCulture(mob);
  if (g.weaponTier) out.push({ slot: "weapon", tier: g.weaponTier, condition: g.weaponCond, ...(g.weaponTaken ? { taken: g.weaponTaken } : {}) });
  if (g.armourTier) out.push({ slot: "armour", tier: g.armourTier, condition: g.armourCond, ...(g.armourTaken ? { taken: g.armourTaken } : culture ? { culture } : {}) });
  // Q3b.5: a spare piece or a rare one it carried.
  for (const p of g.extra ?? []) out.push({ ...p, ...(p.slot === "armour" && !p.rare && !p.taken && culture ? { culture } : {}) });
  for (const p of out) equipEvent({ type: "drop", id: mob.id, slot: p.slot, tier: p.tier, detail: mob.kind });
  return out.length ? out : undefined;
}
export function heroEvent(e: Omit<(typeof heroEvents)[number], "tick">) {
  if (!TEST_HOOKS) return;
  heroEvents.push({ ...e, tick: state.cycleTick });
  if (heroEvents.length > 300) heroEvents.splice(0, heroEvents.length - 300);
}

export function emptyEquipment(): Equipment {
  return Object.fromEntries(GEAR_SLOTS.map((s) => [s, null])) as Equipment;
}

export function heroLevelFor(xp: number): number {
  let level = 1;
  while (level < HERO_MAX_LEVEL && xp >= HERO_LEVEL_XP[level]) level++;
  return level;
}

export function computeHeroStats(equipment: Equipment, level: number, baseHp = PLAYER_MAX_HP, spellBasePct = 0): HeroStats {
  const sum: Required<ItemStats> = { damagePct: 0, damageTakenPct: 0, maxHp: 0, moveSpeedPct: 0, attackSpeedPct: 0, spellPowerPct: 0 };
  for (const slot of GEAR_SLOTS) {
    const item = equipment[slot];
    if (!item) continue;
    for (const k of Object.keys(sum) as (keyof ItemStats)[]) sum[k] += item.stats[k] ?? 0;
  }
  const lv = level - 1;
  return {
    maxHp: baseHp + sum.maxHp + Math.round((baseHp * HERO_LEVEL_MAX_HP * lv) / 100),
    damageMult: (1 + sum.damagePct / 100) * (1 + (HERO_LEVEL_DAMAGE_PCT * lv) / 100),
    damageTakenMult: Math.max(HERO_MIN_DAMAGE_TAKEN_MULT, 1 + sum.damageTakenPct / 100),
    moveSpeedMult: Math.max(HERO_MIN_SPEED_MULT, 1 + sum.moveSpeedPct / 100),
    attackSpeedMult: Math.max(HERO_MIN_SPEED_MULT, 1 + sum.attackSpeedPct / 100),
    spellPowerMult: (1 + (sum.spellPowerPct + spellBasePct) / 100) * WEAPON_RULES[combatWeapon(equipment.weapon?.kind)].spellMult,
  };
}

export function newHeroProfile(
  key: string, equipment = emptyEquipment(), inventory: GearItem[] = [], xp = 0, hero?: { heroClass: HeroClass; heroName: string }
): HeroProfile {
  const level = heroLevelFor(xp);
  const baseHp = hero ? HERO_CLASS_STATS[hero.heroClass].maxHp : PLAYER_MAX_HP;
  return {
    key, equipment, inventory, xp, level, version: ++state.heroProfileVersionCounter,
    stats: computeHeroStats(equipment, level, baseHp, spellBasePctFor(hero?.heroClass)), ...(hero ?? {}),
    spells: [], spellSlots: Array(SPELL_SLOT_COUNT).fill(null), spellAuto: true, spellGrants: 0,
  };
}

export function heroProfileFor(key: string): HeroProfile {
  let prof = heroProfiles.get(key);
  if (!prof) {
    prof = newHeroProfile(key);
    heroProfiles.set(key, prof);
  }
  return prof;
}

export function heroProfileOf(player: Player): HeroProfile {
  const prof = heroProfileFor(player.profileKey);
  ensureStarterWeapon(prof);
  return prof;
}

// Every player can at least fight: a profile with no weapon at all (equipped or in the pack) gets a plain tier-1 sword,
// equipped, ONCE (the flag is saved, so dropping or selling it never grants another). Same item the armoury makes for
// tier 1 (PLAIN_GEAR). Heroes ("hero:<id>") are not players and equip from the player's gear.
export function starterSword(): GearItem {
  const def = PLAIN_GEAR.weapon;
  return { id: newId(), slot: def.slot, name: "Iron Sword", tier: 1, stats: def.stats(1), kind: "sword", icon: "icon-weaponT1" };
}
export function ensureStarterWeapon(prof: HeroProfile) {
  if (prof.starterWeapon || prof.key.startsWith(HERO_KEY_PREFIX)) return;
  prof.starterWeapon = true;
  if (prof.equipment.weapon || prof.inventory.some((i) => i.slot === "weapon")) return;
  prof.equipment.weapon = starterSword();
  recomputeHeroProfile(prof);
}

// After any change to a profile: re-derive its modifiers, mark it for resending, and clamp the HP of
// every player playing it to the new max (a max-HP gain doesn't heal).
export function recomputeHeroProfile(prof: HeroProfile) {
  prof.level = heroLevelFor(prof.xp);
  prof.stats = computeHeroStats(prof.equipment, prof.level, prof.heroClass ? HERO_CLASS_STATS[prof.heroClass].maxHp : PLAYER_MAX_HP, spellBasePctFor(prof.heroClass));
  // NPC stats: the hero's Strength (health, damage).
  applyHeroStatEffects(prof);
  prof.version = ++state.heroProfileVersionCounter;
  for (const p of players.values()) {
    if (p.profileKey === prof.key && !p.dead) p.hp = Math.min(p.hp, prof.stats.maxHp);
  }
  // Hero phase 3: the living hero's max HP follows (a gain doesn't heal, a loss clamps).
  if (prof.heroClass) {
    state.heroRosterVersion++;
    const c = colonists.get(prof.key.slice(HERO_KEY_PREFIX.length));
    if (c) {
      c.maxHp = prof.stats.maxHp;
      c.hp = Math.min(c.hp, c.maxHp);
    }
  }
}

export function playerMaxHp(p: Player): number {
  return heroProfileOf(p).stats.maxHp;
}

// Q3b.4: a worn weapon hits softer (heroWeaponWearMult).
export function playerDamage(p: Player): number {
  const prof = heroProfileOf(p);
  return PLAYER_ATTACK_DAMAGE * (prof.equipment.weapon?.kind === "axe" ? 1.25 : 1) * prof.stats.damageMult * heroWeaponWearMult(prof) * spellBuffDamageMult("p:" + p.id);
}

export function playerAttackCooldownTicks(p: Player): number {
  return Math.max(1, Math.round(PLAYER_ATTACK_COOLDOWN_TICKS * (heroProfileOf(p).equipment.weapon?.kind === "axe" ? 1.25 : 1) / heroProfileOf(p).stats.attackSpeedMult));
}

export function heroProfileSnapshot(prof: HeroProfile): HeroProfileSnapshot {
  const completed=Object.keys(prof.life?.flags??{}).filter(k=>k.startsWith('adv:')&&k.endsWith(':done')&&prof.life!.flags[k]).length;
  return {
    ...(completed?{title:completed>=6?'Friend of the roads':completed>=3?'Proven wayfarer':"Apprentice’s ally"}:{}),
    appearance: sanitizeHeroAppearance(prof.appearance),
    equipment: prof.equipment,
    inventory: prof.inventory,
    inventoryCap: HERO_INVENTORY_CAP,
    xp: prof.xp,
    level: prof.level,
    levelXp: HERO_LEVEL_XP[prof.level - 1],
    nextLevelXp: prof.level < HERO_MAX_LEVEL ? HERO_LEVEL_XP[prof.level] : null,
    stats: prof.stats,
    spells: spellBookSnapshot(prof),
    npcStats: personStatsView(heroStatsOf(prof)),
  };
}

export function sendHeroEvent(prof: HeroProfile, category: GameEventCategory, text: string) {
  for (const p of players.values()) if (p.profileKey === prof.key) sendTo(p, { type: "event", category, text });
}

// Which slot kinds a gear slot accepts.
export function gearSlotKind(slot: GearSlot): ItemSlotKind {
  if (slot === "trinket1" || slot === "trinket2") return "trinket";
  if (slot.startsWith("spell")) return "spell";
  return slot as ItemSlotKind;
}

export function ownsRelic(prof: HeroProfile, relicId: string): boolean {
  const has = (p: HeroProfile) => p.inventory.some((i) => i.relicId === relicId) || GEAR_SLOTS.some((s) => p.equipment[s]?.relicId === relicId);
  // Hero phase 3: a relic worn by one of the colony's heroes counts as owned (heroes equip from the shared pack).
  return has(prof) || Array.from(heroProfiles.values()).some((p) => !!p.heroClass && has(p));
}

// A random relic this profile doesn't own yet (or `relicId`, if given and unowned) into its inventory.
// Returns the item, or null (all owned / unknown id / inventory full).
export function grantRelic(prof: HeroProfile, source: string, relicId?: string): GearItem | null {
  const pool = RELIC_CATALOGUE.filter((r) => !ownsRelic(prof, r.relicId) && (relicId === undefined || r.relicId === relicId));
  if (pool.length === 0) return null;
  if (prof.inventory.length >= HERO_INVENTORY_CAP) {
    sendHeroEvent(prof, "build", "A relic was found, but your pack is full (40 items)");
    return null;
  }
  const r = pool[Math.floor(Math.random() * pool.length)];
  const item: GearItem = { id: newId(), slot: r.slot, name: r.name, tier: "relic", stats: { ...r.stats }, kind: r.kind, relicId: r.relicId, icon: r.icon };
  prof.inventory.push(item);
  recomputeHeroProfile(prof);
  heroEvent({ type: "relic", key: prof.key, detail: `${r.relicId} ${source}` });
  sendHeroEvent(prof, "milestone", `Relic found: ${item.name}`);
  return item;
}

// Who gets a kill's relic / XP: the player who struck the blow ("p:<id>"), else (soldiers, towers, test
// hooks) every connected player's profile (relics only; XP needs a player's own killing blow).
export function lootProfiles(attackerKey?: string): HeroProfile[] {
  if (attackerKey?.startsWith("p:")) {
    const p = players.get(attackerKey.slice(2));
    if (p) return [heroProfileOf(p)];
  }
  const keys = new Set(Array.from(players.values(), (p) => p.profileKey));
  return Array.from(keys, (k) => heroProfileFor(k));
}

// From damageMob on a kill: relics (bosses always, armoured / marked mobs RELIC_ELITE_MOB_CHANCE) and XP.
export function heroRewardsForKill(mob: Mob, attackerKey?: string) {
  if (attackerKey?.startsWith("p:")) {
    const p = players.get(attackerKey.slice(2));
    if (p) {
      const xp = mob.boss ? HERO_XP_BOSS[mob.boss] : HERO_XP_PER_KILL * (mob.mark !== HungerMark.None ? HERO_XP_MARKED_MULT : 1);
      const prof = heroProfileOf(p);
      const before = prof.level;
      prof.xp += xp;
      recomputeHeroProfile(prof);
      heroEvent({ type: "xp", key: prof.key, amount: xp, detail: mob.kind });
      if (prof.level > before) sendHeroEvent(prof, "milestone", `You reach level ${prof.level} (+${HERO_LEVEL_DAMAGE_PCT}% damage, +${HERO_LEVEL_MAX_HP} max HP)`);
      grantLevelSpells(prof, true);
    }
  }
  // Hero phase 3: a hero's killing blow (melee or its own arrow / bolt) earns that hero the XP; the relic
  // roll below still goes to the players' shared pack (lootProfiles: every connected player).
  if (attackerKey?.startsWith("c:")) {
    const hc = colonists.get(attackerKey.slice(2));
    if (hc?.kind === "hero") {
      const xp = mob.boss ? HERO_XP_BOSS[mob.boss] : HERO_XP_PER_KILL * (mob.mark !== HungerMark.None ? HERO_XP_MARKED_MULT : 1);
      const prof = heroProfileFor(heroKey(hc.id));
      const before = prof.level;
      prof.xp += xp;
      recomputeHeroProfile(prof);
      heroEvent({ type: "xp", key: prof.key, amount: xp, detail: mob.kind });
      if (prof.level > before) {
        broadcastEvent("milestone", `${hc.heroName ?? "A hero"} reaches level ${prof.level} (+${HERO_LEVEL_DAMAGE_PCT}% damage, +${HERO_LEVEL_MAX_HP}% max HP)`);
      }
      grantLevelSpells(prof, true);
    }
  }
  if (mob.isDeserter) return;
  // Hero phase 4: Spell Tomes (the Warlord always, a mini-boss elite TOME_ELITE_CHANCE).
  const tomeRoll = mob.boss === "warlord" ? 1 : mob.boss === "elite" ? (state.testTomeChance ?? TOME_ELITE_CHANCE) : 0;
  if (tomeRoll > 0 && Math.random() < tomeRoll) for (const prof of lootProfiles(attackerKey)) grantTome(prof, mob.boss ?? mob.kind);
  const roll = mob.boss ? 1 : mob.mark !== HungerMark.None || EQUIP_ARMOURED_KINDS.includes(mob.kind) ? (state.testRelicChance ?? RELIC_ELITE_MOB_CHANCE) : 0;
  if (roll <= 0 || Math.random() >= roll) return;
  for (const prof of lootProfiles(attackerKey)) grantRelic(prof, mob.boss ?? mob.kind);
}

export function heroRelicForHearth(attackerKey?: string) {
  if (Math.random() < (state.testTomeChance ?? TOME_HEARTH_CHANCE)) for (const prof of lootProfiles(attackerKey)) grantTome(prof, "hearth");
  if (Math.random() >= (state.testRelicChance ?? RELIC_HEARTH_CHANCE)) return;
  for (const prof of lootProfiles(attackerKey)) grantRelic(prof, "hearth");
}

export function refuseGear(player: Player, text: string) {
  heroEvent({ type: "refuse", key: player.profileKey, detail: text });
  sendTo(player, { type: "event", category: "build", text });
}

// Hero phase 3: the profile whose equipment an equip message targets: the player's own (no heroId), or the
// hero's ("hero:<id>"; any hero of the colony, alive or not). The pack is always the player's.
export function gearTarget(player: Player, heroId: unknown): HeroProfile | null {
  if (heroId === undefined || heroId === null || heroId === "") return heroProfileOf(player);
  if (typeof heroId !== "string") return null;
  const prof = heroProfiles.get(heroKey(heroId));
  return prof?.heroClass ? prof : null;
}

export function handleEquipItem(player: Player, itemId: unknown, slot: unknown, heroId?: unknown) {
  if (typeof itemId !== "string" || typeof slot !== "string" || !GEAR_SLOTS.includes(slot as GearSlot)) return;
  const pack = heroProfileOf(player);
  const prof = gearTarget(player, heroId);
  if (!prof) return refuseGear(player, "No such hero");
  const idx = pack.inventory.findIndex((i) => i.id === itemId);
  if (idx < 0) return refuseGear(player, "That item is not in your pack");
  const item = pack.inventory[idx];
  const gs = slot as GearSlot;
  if (gearSlotKind(gs) !== item.slot) return refuseGear(player, `${item.name} doesn't go in the ${gs} slot`);
  if (prof === pack) {
    if (!PLAYER_GEAR_SLOTS.includes(gs)) return refuseGear(player, "Your character equips head armour, body armour, boots, a weapon and a shield");
    if (gs === "weapon" && !PLAYER_WEAPON_KINDS.includes(item.kind as any)) return refuseGear(player, "Choose a sword, axe, spear or bow");
    if (gs === "offhand" && item.kind !== "shield") return refuseGear(player, "Only a shield fits your off-hand slot");
    if ((gs === "weapon" && item.kind === "bow" && prof.equipment.offhand) || (gs === "offhand" && prof.equipment.weapon?.kind === "bow"))
      return refuseGear(player, "A bow needs both hands: unequip your bow or shield first");
  }
  pack.inventory.splice(idx, 1);
  const old = prof.equipment[gs];
  if (old) pack.inventory.push(old);
  prof.equipment[gs] = item;
  recomputeHeroProfile(prof);
  if (prof !== pack) recomputeHeroProfile(pack);
  heroEvent({ type: "equip", key: prof.key, detail: `${gs} ${item.name}` });
}

export function handleUnequipItem(player: Player, slot: unknown, heroId?: unknown) {
  if (typeof slot !== "string" || !GEAR_SLOTS.includes(slot as GearSlot)) return;
  const pack = heroProfileOf(player);
  const prof = gearTarget(player, heroId);
  if (!prof) return refuseGear(player, "No such hero");
  const item = prof.equipment[slot as GearSlot];
  if (!item) return;
  if (pack.inventory.length >= HERO_INVENTORY_CAP) return refuseGear(player, "Your pack is full (40 items)");
  prof.equipment[slot as GearSlot] = null;
  pack.inventory.push(item);
  recomputeHeroProfile(prof);
  if (prof !== pack) recomputeHeroProfile(pack);
  heroEvent({ type: "unequip", key: prof.key, detail: `${slot} ${item.name}` });
}

// One plain tiered piece out of the colony stock into the player's pack (it no longer arms a soldier). Stock tier
// 2-4 becomes a pack item of tier 1-3 (bronze / iron / steel, PLAIN_GEAR); tier-1 wood / leather stays for soldiers.
export function handleTakeFromArmoury(player: Player, slot: unknown, tier: unknown, heroId?: unknown, weaponKind?: unknown, armourPart?: unknown) {
  if (slot !== "armour" && slot !== "weapon") return;
  if (typeof tier !== "number" || !Number.isInteger(tier) || tier < 1 || tier > EQUIP_TIERS) return;
  if (weaponKind !== undefined && !HERO_WEAPON_KINDS.includes(weaponKind as any)) return;
  if (armourPart !== undefined && !["head", "chest", "offhand"].includes(armourPart as string)) return;
  if (!heroId && slot === "weapon" && weaponKind !== undefined && !PLAYER_WEAPON_KINDS.includes(weaponKind as any)) return refuseGear(player, "Choose a sword, axe, spear or bow");
  if (heroId && !gearTarget(player, heroId)) return refuseGear(player, "No such hero");
  const prof = heroProfileOf(player);
  if (tier < 2) return refuseGear(player, `Tier-1 ${slot === "weapon" ? "wooden spears" : "leather armour"} stay in the armoury for the soldiers`);
  if (state.equipment[slot][tier - 1] <= 0) return refuseGear(player, `No tier-${tier} ${EQUIP_SLOT_LABEL[slot]} in the colony's stock`);
  if (prof.inventory.length >= HERO_INVENTORY_CAP) return refuseGear(player, "Your pack is full (40 items)");
  state.equipment[slot][tier - 1]--;
  const cond = stockTakeCondition(slot, tier);
  const def = PLAIN_GEAR[slot];
  const it = (tier - 1) as 1 | 2 | 3;
  const item: GearItem = { id: newId(), slot: def.slot, name: def.names[it - 1], tier: it, stats: def.stats(it), kind: def.kind, icon: `icon-${slot}T${it}`, ...(cond < 100 ? { condition: cond } : {}) };
  if (slot === "weapon" && typeof weaponKind === "string") {
    item.kind = weaponKind;
    item.name = `${["Iron", "Steel", "Tempered Steel"][it - 1]} ${weaponKind[0].toUpperCase() + weaponKind.slice(1)}`;
    item.icon = weaponKind === "sword" ? `icon-weaponT${it}` : weaponKind === "club" ? "icon-weaponT1" : `relic${weaponKind[0].toUpperCase()+weaponKind.slice(1)}`;
  }
  if (slot === "armour" && (armourPart === "head" || armourPart === "offhand")) {
    item.slot = armourPart;
    item.kind = armourPart === "head" ? "helm" : "shield";
    item.name = `${["Bronze", "Steel", "Tempered Steel"][it - 1]} ${armourPart === "head" ? "Helm" : "Shield"}`;
    item.stats = { damageTakenPct: Math.round((item.stats.damageTakenPct ?? 0) * .4) };
  }
  prof.inventory.push(item);
  recomputeHeroProfile(prof);
  heroEvent({ type: "take", key: prof.key, detail: `${slot} ${tier}` });
  // Hero phase 3: taken for a hero's tab - straight onto that hero when its socket is free.
  const hero = heroId ? gearTarget(player, heroId) : null;
  if (hero && hero !== prof && !hero.equipment[item.slot as GearSlot]) handleEquipItem(player, item.id, item.slot, heroId);
}

// Save / load: profiles as plain data; anything malformed is dropped (old saves: none).
export function serializeHeroProfiles() {
  return Array.from(heroProfiles.values(), (p) => ({
    companion:p.companion,
    appearance: sanitizeHeroAppearance(p.appearance),
    key: p.key, equipment: p.equipment, inventory: p.inventory, xp: p.xp,
    ...(p.starterWeapon ? { starterWeapon: true } : {}),
    ...(p.heroClass ? { heroClass: p.heroClass, heroName: p.heroName } : {}),
    // Hero phase 4 (old saves: none learned; restore then grants the level-ups already earned).
    spells: p.spells, spellSlots: p.spellSlots, spellAuto: p.spellAuto, spellGrants: p.spellGrants,
    // Solo hero (herolife.ts; old saves: none).
    ...(p.life ? { life: p.life } : {}),
    // NPC stats (personStats.ts; old saves: none, 5 / 5 / 5).
    ...(p.npcStats ? { npcStats: p.npcStats } : {}),
  }));
}

export function restoreHeroProfiles(saved: unknown) {
  heroProfiles.clear();
  if (!Array.isArray(saved)) return;
  const validItem = (i: unknown): i is GearItem =>
    !!i && typeof i === "object" && typeof (i as GearItem).id === "string" && typeof (i as GearItem).name === "string" &&
    typeof (i as GearItem).slot === "string" && typeof (i as GearItem).stats === "object";
  for (const raw of saved as Record<string, unknown>[]) {
    if (!raw || typeof raw.key !== "string") continue;
    const eq = emptyEquipment();
    const savedEq = (raw.equipment ?? {}) as Record<string, unknown>;
    for (const slot of GEAR_SLOTS) if (validItem(savedEq[slot])) eq[slot] = savedEq[slot] as GearItem;
    const inv = Array.isArray(raw.inventory) ? raw.inventory.filter(validItem).slice(0, HERO_INVENTORY_CAP) : [];
    const xp = typeof raw.xp === "number" && raw.xp >= 0 ? raw.xp : 0;
    const hero = HERO_CLASSES.includes(raw.heroClass as HeroClass)
      ? { heroClass: raw.heroClass as HeroClass, heroName: typeof raw.heroName === "string" ? raw.heroName : "Hero" }
      : undefined;
    const prof = newHeroProfile(raw.key, eq, hero ? [] : inv, xp, hero);
    prof.appearance = sanitizeHeroAppearance(raw.appearance);
    if (raw.starterWeapon === true) prof.starterWeapon = true;
    restoreSpellBook(prof, raw);
    const life = sanitizeHeroLife(raw.life);
    if (life) prof.life = life;
    restoreCompanion(raw.companion,prof);
    // NPC stats: the hero's own (missing on old saves: 5 / 5 / 5 when first needed).
    const npc = sanitizeStats(raw.npcStats);
    if (npc) (prof.npcStats = npc), recomputeHeroProfile(prof);
    heroProfiles.set(raw.key, prof);
  }
}

// Appended to this player's snapshot payload only when their profile changed since the last one sent.
export function withPlayerProfile(payload: string, player: Player): string {
  const prof = heroProfileOf(player), renown = renownOf(clanOf(player));
  if (player.profileSentVersion === prof.version && player.renownSent === renown) return payload;
  player.profileSentVersion = prof.version;
  player.renownSent = renown;
  return payload.slice(0, -1) + ',"profile":' + JSON.stringify({ ...heroProfileSnapshot(prof), clanRenown: renown }) + "}";
}

export function heroKey(id: string): string {
  return HERO_KEY_PREFIX + id;
}

export function heroBaseStats(cls: HeroClass) {
  return { ...HERO_CLASS_STATS[cls] };
}

export function heroTestEvent(e: { type: string; id: string; amount?: number; detail?: string }) {
  heroEvent({ type: e.type, key: heroKey(e.id), amount: e.amount, detail: e.detail });
}

// The hero's profile, created (or given its class, e.g. after a lost profile) on demand.
export function ensureHeroProfile(id: string, heroClass: HeroClass, heroName: string): HeroProfile {
  let prof = heroProfiles.get(heroKey(id));
  if (!prof) {
    prof = newHeroProfile(heroKey(id), emptyEquipment(), [], 0, { heroClass, heroName });
    heroProfiles.set(prof.key, prof);
  } else if (!prof.heroClass) {
    prof.heroClass = heroClass;
    prof.heroName = heroName;
    recomputeHeroProfile(prof);
  }
  return prof;
}

// Class base + the SAME HeroStats as the player (computeHeroStats: level and equipment).
export function heroCombatStats(c: Colonist) {
  const cls = c.heroClass ?? "champion";
  const base = HERO_CLASS_STATS[cls];
  const s = ensureHeroProfile(c.id, cls, c.heroName ?? "Hero").stats;
  return {
    maxHp: s.maxHp,
    damage: base.damage * s.damageMult,
    range: base.range,
    cooldown: Math.max(1, Math.round(base.cooldown / s.attackSpeedMult)),
    speed: base.speed * s.moveSpeedMult,
    melee: base.melee,
  };
}

export function heroRespawnFee(id: string): number {
  return HERO_RESPAWN_FEE_BASE + HERO_RESPAWN_FEE_PER_LEVEL * (heroProfiles.get(heroKey(id))?.level ?? 1);
}

// Every hero of the colony with where it belongs: alive (posted at its Keep), being recruited, or fallen
// (queued for a window).
export function heroRoster(): { id: string; name: string; heroClass: HeroClass; tx: number; ty: number; status: HeroSheetSnapshot["status"] }[] {
  const out: ReturnType<typeof heroRoster> = [];
  // Clans: the active clan's heroes only.
  const own = (tx: number, ty: number, clan?: number) => (clan ?? clanIdAt(tx, ty)) === state.clan.id;
  for (const c of colonists.values()) {
    if (c.kind === "hero" && (c.clan ?? 0) === state.clan.id) out.push({ id: c.id, name: c.heroName ?? "Hero", heroClass: c.heroClass ?? "champion", tx: c.postX, ty: c.postY, status: "alive" });
  }
  // Companions: heroes following theirs inside a building (off the map), and knocked-out ones (lying in a Church).
  for (const c of followersInsideForSave()) {
    if (c.kind === "hero" && (c.clan ?? 0) === state.clan.id) out.push({ id: c.id, name: c.heroName ?? "Hero", heroClass: c.heroClass ?? "champion", tx: c.postX, ty: c.postY, status: c.knockedOut ? "knockedOut" : "alive" });
  }
  for (const r of heroRecruits) if (own(r.tx, r.ty)) out.push({ id: r.id, name: r.name, heroClass: r.heroClass, tx: r.tx, ty: r.ty, status: "recruiting" });
  for (const q of respawnQueue) if (q.hero && own(q.tx, q.ty, q.clan)) out.push({ ...q.hero, tx: q.tx, ty: q.ty, status: "fallen" });
  return out;
}

export function pickHeroName(): string {
  const used = new Set(heroRoster().map((h) => h.name));
  const free = HERO_NAMES.filter((n) => !used.has(n));
  if (free.length > 0) return free[Math.floor(Math.random() * free.length)];
  for (let i = 2; ; i++) {
    const n = `${HERO_NAMES[Math.floor(Math.random() * HERO_NAMES.length)]} ${["", "", "II", "III", "IV", "V"][i] ?? i}`;
    if (!used.has(n)) return n;
  }
}

// Why the Keep at (tx, ty) can't recruit a `cls` now ("" = it can).
export function heroRecruitBlocker(tx: number, ty: number, cls: HeroClass): string {
  const level = getBuildingLevel(tx, ty);
  const roster = heroRoster();
  if (roster.filter((h) => h.tx === tx && h.ty === ty).length >= level) {
    return `Keep Lv ${level} holds ${level} hero${level === 1 ? "" : "es"}${level < 3 ? " (upgrade the Keep for more)" : ""}`;
  }
  if (roster.length >= HERO_MAX_TOTAL) return `At most ${HERO_MAX_TOTAL} heroes`;
  if (!canAfford(HERO_RECRUIT_COST[cls])) return "Not enough resources";
  // Heroes still being recruited for this settlement already hold their 2 population.
  const key = settlementKeyNear(tx, ty);
  const pending = heroRecruits.filter((r) => settlementKeyNear(r.tx, r.ty) === key).length;
  return settlementBlocker(tx, ty, HERO_POPULATION_COST * (1 + pending));
}

export function keepHeroInfo(tx: number, ty: number): NonNullable<BuildingInfo["heroes"]> {
  const here = heroRoster().filter((h) => h.tx === tx && h.ty === ty);
  return {
    count: here.length,
    cap: getBuildingLevel(tx, ty),
    options: HERO_CLASSES.map((heroClass) => {
      const reason = heroRecruitBlocker(tx, ty, heroClass);
      return { heroClass, label: HERO_CLASS_LABEL[heroClass], cost: formatCost(HERO_RECRUIT_COST[heroClass]), enabled: reason === "", reason };
    }),
    roster: here.map((h) => ({
      name: h.name,
      heroClass: h.heroClass,
      level: heroProfiles.get(heroKey(h.id))?.level ?? 1,
      status: h.status === "fallen" ? `fallen, back at dawn / dusk for ${heroRespawnFee(h.id)} gold` : h.status === "knockedOut" ? "knocked out: revive at a Church" : h.status,
    })),
  };
}

export function handleRecruitHero(player: Player, tx: number, ty: number, cls: unknown) {
  if (!inBounds(tx, ty) || state.tiles[tileIndex(tx, ty)] !== TileType.Keep) return;
  if (!HERO_CLASSES.includes(cls as HeroClass)) return;
  const heroClass = cls as HeroClass;
  const reason = heroRecruitBlocker(tx, ty, heroClass);
  if (reason) {
    heroEvent({ type: "recruitRefused", key: player.profileKey, detail: reason });
    sendTo(player, { type: "event", category: "build", text: `Can't recruit: ${reason}` });
    return;
  }
  spend(HERO_RECRUIT_COST[heroClass]);
  const id = newId();
  const name = pickHeroName();
  ensureHeroProfile(id, heroClass, name);
  heroRecruits.push({ id, name, heroClass, tx, ty, ticksLeft: state.instantBuild ? 1 : HERO_RECRUIT_TICKS });
  state.heroRosterVersion++;
  heroTestEvent({ type: "recruit", id, detail: heroClass });
  broadcastEvent("build", `${name} the ${HERO_CLASS_LABEL[heroClass]} answers the Keep's call (arrives in ${state.instantBuild ? 0 : HERO_RECRUIT_TICKS / TICK_RATE} s)`);
}

// Once per tick: a recruit's short muster runs down, then the hero walks out of the Keep.
export function updateHeroRecruits() {
  for (let i = heroRecruits.length - 1; i >= 0; i--) {
    const r = heroRecruits[i];
    if (--r.ticksLeft > 0) continue;
    heroRecruits.splice(i, 1);
    enterClan(clanIdAt(r.tx, r.ty));
    spawnHeroColonist(r.id, r.name, r.heroClass, r.tx, r.ty);
    broadcastEvent("milestone", `${r.name} the ${HERO_CLASS_LABEL[r.heroClass]} joins the colony`);
    resetClan();
  }
}

// The hero (new or back from death) beside its Keep, holding the spot it stepped out on.
export function spawnHeroColonist(id: string, name: string, heroClass: HeroClass, tx: number, ty: number): Colonist {
  const c = spawnColonistForPost(tx, ty, "hero", 1);
  colonists.delete(c.id);
  c.id = id;
  c.heroClass = heroClass;
  c.heroName = name;
  colonists.set(id, c);
  const prof = ensureHeroProfile(id, heroClass, name);
  c.maxHp = prof.stats.maxHp;
  c.hp = c.maxHp;
  const t = tileOfPixel(c.x, c.y);
  Object.assign(c, { rallyTileX: t.x, rallyTileY: t.y, rallyX: c.x, rallyY: c.y });
  state.heroRosterVersion++;
  heroTestEvent({ type: "spawn", id, detail: heroClass });
  return c;
}

export function heroSheetsSnapshot(): HeroSheetSnapshot[] {
  return heroRoster().map((h) => {
    const prof = ensureHeroProfile(h.id, h.heroClass, h.name);
    return { id: h.id, name: h.name, heroClass: h.heroClass, status: h.status, respawnFee: heroRespawnFee(h.id), profile: heroProfileSnapshot(prof) };
  });
}

// Appended to a player's snapshot payload only when the hero roster changed since the last one sent.
export function withPlayerHeroes(payload: string, player: Player): string {
  if (player.heroesSentVersion === state.heroRosterVersion) return payload;
  player.heroesSentVersion = state.heroRosterVersion;
  return payload.slice(0, -1) + ',"heroes":' + JSON.stringify(withClan(clanOf(player), heroSheetsSnapshot)) + "}";
}
// ---- Blacksmith forging: one item at a time per Blacksmith, FORGE_QUEUE_CAP queued (the first is in
// progress). Cost is paid when queued (no refund). Not saved: a load starts every forge empty.

// The gear tier the Blacksmith at (tx, ty) forges: its anvil level + 1 (level 1 bronze = tier 2 ... level 3 steel = 4).
export function blacksmithGearTier(tx: number, ty: number): number {
  return Math.min(EQUIP_TIERS, Math.max(1, getBuildingLevel(tx, ty)) + BLACKSMITH_GEAR_TIER_OFFSET);
}

// `tier`: the gear tier forged (2-4).
export function forgeCost(slot: EquipSlot, tier: number): Cost {
  const i = Math.min(Math.max(tier, 2), EQUIP_TIERS) - 1;
  if (slot === "weapon") return bronzeGearTier(tier) ? { wood: FORGE_WEAPON_WOOD } : { iron: FORGE_WEAPON_IRON[i], wood: FORGE_WEAPON_WOOD };
  const extra = tier - 2;
  if (extra <= 0) return bronzeGearTier(tier) ? {} : { iron: FORGE_ARMOUR_IRON[i] };
  return state.stock.tools >= extra ? { iron: FORGE_ARMOUR_IRON[i], tools: extra } : { iron: FORGE_ARMOUR_IRON[i], wood: extra };
}

// Tier-2 gear is bronze (2026-11-19): armour BRONZE_ARMOUR_FORGE_BRONZE and weapons BRONZE_WEAPON_FORGE_BRONZE bronze
// (smelted at the Bloomery) instead of iron, so a level-1 anvil forges all its gear with no iron; iron from tier 3. The
// old iron costs under COLONY_UNLOCK_ALL (the older suites).
function bronzeGearTier(tier: number): boolean {
  return tier <= 2 && !state.testUnlockAll;
}
// The clan items (from its stores) forging one `slot` piece of `tier` takes besides forgeCost.
export function forgeItems(slot: EquipSlot, tier: number): Partial<Record<ItemId, number>> {
  if (!bronzeGearTier(tier)) return {};
  return { bronze: slot === "armour" ? BRONZE_ARMOUR_FORGE_BRONZE : BRONZE_WEAPON_FORGE_BRONZE };
}
function canAffordForgeItems(slot: EquipSlot, tier: number): boolean {
  return state.creative || Object.entries(forgeItems(slot, tier)).every(([id, n]) => itemCount(id as ItemId) >= (n ?? 0));
}
function forgeCostText(slot: EquipSlot, tier: number): string {
  const items = Object.entries(forgeItems(slot, tier)).map(([id, n]) => `${n} ${PROGRESSION.items[id as ItemId].label.toLowerCase()}`);
  const cost = forgeCost(slot, tier);
  return [Object.keys(cost).length ? formatCost(cost) : "", ...items].filter(Boolean).join(", ");
}

export function blacksmithStaffed(tx: number, ty: number): boolean {
  for (const c of colonists.values()) if (c.postX === tx && c.postY === ty && c.kind === "artisan") return true;
  return false;
}

// Progression tree phase 2 (smith training): a level-1 smith makes tools only; bronze / iron gear needs a level-2 smith,
// steel a level-3 one ("" = the posted smith may forge this Blacksmith's tier).
function smithLevelBlocker(tx: number, ty: number): string {
  if (gatesOpen()) return "";
  const need = smithLevelForGearTier(blacksmithGearTier(tx, ty));
  return workerLevelAt(tx, ty) < need ? `Needs a level-${need} Smith (train one here: tools give XP)` : "";
}

// Why the Blacksmith at (tx, ty) can't queue `slot` now ("" = it can).
export function forgeQueueBlocker(tx: number, ty: number, slot: EquipSlot): string {
  if (!blacksmithStaffed(tx, ty)) return "No smith at work";
  const smithBlock = smithLevelBlocker(tx, ty);
  if (smithBlock) return smithBlock;
  if ((forgeQueues.get(resourceKey(tx, ty))?.queue.length ?? 0) >= FORGE_QUEUE_CAP) return `Queue full (${FORGE_QUEUE_CAP})`;
  if (!canAfford(forgeCost(slot, blacksmithGearTier(tx, ty)))) return "Not enough resources";
  if (!canAffordForgeItems(slot, blacksmithGearTier(tx, ty))) return "Not enough bronze (smelt it at a Bloomery)";
  return "";
}

// Q3b.4: a queued job's time (forging a piece, a repair job, a repair kit).
const jobTicks = (q: ForgeQueueState["queue"][number]) => (q.job === "repair" ? REPAIR_TICKS : q.job === "kit" ? REPAIR_KIT_TICKS : FORGE_TICKS[q.slot]);
// Why the Blacksmith can't queue a repair job / a kit now ("" = it can). Any posted smith repairs and makes kits.
function forgeJobBlocker(tx: number, ty: number, job: ForgeJob): string {
  if (!blacksmithStaffed(tx, ty)) return "No smith at work";
  if ((forgeQueues.get(resourceKey(tx, ty))?.queue.length ?? 0) >= FORGE_QUEUE_CAP) return `Queue full (${FORGE_QUEUE_CAP})`;
  if (job === "kit") return canAfford(REPAIR_KIT_COST) ? "" : "Not enough resources";
  const plan = repairPlan();
  if (!plan.n) return "Nothing worn to repair";
  return canAfford(plan.cost) ? "" : "Not enough resources";
}

export function blacksmithForgeInfo(tx: number, ty: number): NonNullable<BuildingInfo["forge"]> {
  const state = forgeQueues.get(resourceKey(tx, ty));
  const tier = blacksmithGearTier(tx, ty);
  const head = state?.queue[0];
  const plan = repairPlan();
  const jobOption = (job: ForgeJob, label: string, cost: Cost, ticks: number) => {
    const reason = forgeJobBlocker(tx, ty, job);
    return { slot: "weapon" as EquipSlot, job, label, cost: `${Object.keys(cost).length ? formatCost(cost) + ", " : ""}${ticks / TICK_RATE}s`, enabled: reason === "", reason };
  };
  return {
    tier,
    queue: state ? state.queue.map((q) => ({ ...q })) : [],
    progress: head ? 1 - state!.ticksLeft / jobTicks(head) : null,
    cap: FORGE_QUEUE_CAP,
    auto: (() => {
      const target = forgeAuto.get(resourceKey(tx, ty));
      return target === undefined
        ? { on: false, target: FORGE_AUTO_TARGET_DEFAULT, reserve: FORGE_AUTO_RESERVE, status: "Off" }
        : { on: true, target, reserve: FORGE_AUTO_RESERVE, status: autoForgePlan(tx, ty, target).status };
    })(),
    options: [...(["armour", "weapon"] as EquipSlot[]).map((slot) => {
      const reason = forgeQueueBlocker(tx, ty, slot);
      return {
        slot,
        label: `Forge ${forgeItems(slot, tier).bronze ? "Bronze " : ""}${slot === "armour" ? "Armour" : "Weapon"} T${tier}${tier < EQUIP_TIERS && fineSteelInStore() ? ` (T${Math.min(EQUIP_TIERS, tier + STEEL_FINE_TIER_BONUS)} with Fine steel)` : ""}`,
        cost: `${forgeCostText(slot, tier)}, ${FORGE_TICKS[slot] / TICK_RATE}s`,
        enabled: reason === "",
        reason,
      };
    }),
      // Q3b.4: repair (the clan's most worn pieces, cheaper than forging new) and a repair kit for the field.
      ...[
        jobOption("repair", plan.n ? `Repair ${plan.n} worn piece${plan.n === 1 ? "" : "s"}` : "Repair worn gear", plan.cost, REPAIR_TICKS),
        jobOption("kit", "Make a repair kit", REPAIR_KIT_COST, REPAIR_KIT_TICKS),
      ],
    ],
  };
}

export function handleQueueForge(tx: number, ty: number, slot: unknown, job?: unknown) {
  if (!inBounds(tx, ty) || state.tiles[tileIndex(tx, ty)] !== TileType.Blacksmith) return;
  // Q3b.4: a repair job (paid now for the most worn pieces) or a repair kit, in the same queue.
  if (job === "repair" || job === "kit") {
    if (forgeJobBlocker(tx, ty, job) !== "") return;
    const plan = job === "repair" ? repairPlan() : { n: 1, cost: REPAIR_KIT_COST };
    spend(plan.cost);
    pushForgeJob(tx, ty, { slot: "weapon", tier: 0, job, n: plan.n });
    return;
  }
  if (slot !== "armour" && slot !== "weapon") return;
  if (forgeQueueBlocker(tx, ty, slot) !== "") return;
  queueForgeItem(tx, ty, slot);
}

// The crafting window: every piece a Blacksmith forges, and the clan's forge that would take it (the shortest queue among
// those of its level).
function clanForges(): { x: number; y: number }[] {
  return tileIndicesOf(TileType.Blacksmith).filter((i) => clanIdAtIndex(i) === state.clan.id && ownerAt(i) === 0).map((i) => ({ x: i % state.WORLD_TILES_X, y: Math.floor(i / state.WORLD_TILES_X) }));
}
function forgeFor(slot: EquipSlot, tier: number): { at?: { x: number; y: number }; reason: string } {
  const all = clanForges();
  if (!all.length) return { reason: "Build a Blacksmith first" };
  const own = all.filter((t) => blacksmithGearTier(t.x, t.y) === tier);
  if (!own.length) return { reason: `Needs a level-${tier - BLACKSMITH_GEAR_TIER_OFFSET} Blacksmith` };
  const length = (t: { x: number; y: number }) => forgeQueues.get(resourceKey(t.x, t.y))?.queue.length ?? 0;
  const at = own.filter((t) => !forgeQueueBlocker(t.x, t.y, slot)).sort((a, b) => length(a) - length(b))[0];
  return at ? { at, reason: "" } : { reason: forgeQueueBlocker(own[0].x, own[0].y, slot) };
}
tradeExtras.forge = () => (["weapon", "armour"] as EquipSlot[]).flatMap((slot) => Array.from({ length: EQUIP_TIERS - 1 }, (_, i) => {
  const tier = i + 2;
  return { slot, tier, label: `${["Bronze", "Iron", "Steel"][i] ?? `Tier ${tier}`} ${slot === "weapon" ? "weapon" : "armour"}`, stock: { ...forgeCost(slot, tier) } as Record<string, number>, items: forgeItems(slot, tier),
    seconds: FORGE_TICKS[slot] / TICK_RATE, have: state.equipment[slot][tier - 1], queued: queuedForClan(slot, tier), reason: forgeFor(slot, tier).reason };
}));
export function handleForgeGear(slot: unknown, tier: unknown, n: unknown) {
  if ((slot !== "armour" && slot !== "weapon") || !Number.isInteger(tier) || !Number.isInteger(n)) return;
  for (let k = Math.min(FORGE_QUEUE_CAP, n as number); k > 0; k--) {
    const { at } = forgeFor(slot, tier as number);
    if (!at) return;
    queueForgeItem(at.x, at.y, slot);
  }
}

// Industry extras: the tier a piece of `tier` comes out at. Below the top tier with Fine (grade-3) steel in the active clan's
// stores, one Fine steel is used and the piece is STEEL_FINE_TIER_BONUS better. Off under COLONY_UNLOCK_ALL.
export function forgedTier(tier: number): number {
  if (state.testUnlockAll || tier >= EQUIP_TIERS || !takeItemOfGrade("steel", 3)) return tier;
  return Math.min(EQUIP_TIERS, tier + STEEL_FINE_TIER_BONUS);
}
function fineSteelInStore(): boolean {
  return !state.testUnlockAll && (state.progress.items.steel?.[2] ?? 0) > 0;
}

// Pays for and queues one `slot` item of the Blacksmith's tier (callers have checked forgeQueueBlocker); Fine steel
// in store makes it a tier better (forgedTier).
function queueForgeItem(tx: number, ty: number, slot: EquipSlot) {
  const base = blacksmithGearTier(tx, ty);
  spend(forgeCost(slot, base));
  if (!state.creative) for (const [id, n] of Object.entries(forgeItems(slot, base))) takeItem(id as ItemId, n ?? 0);
  pushForgeJob(tx, ty, { slot, tier: forgedTier(base) });
}
function pushForgeJob(tx: number, ty: number, q: ForgeQueueState["queue"][number]) {
  const key = resourceKey(tx, ty);
  let localState = forgeQueues.get(key);
  if (!localState) {
    localState = { queue: [], ticksLeft: 0 };
    forgeQueues.set(key, localState);
  }
  localState.queue.push(q);
  if (localState.queue.length === 1) localState.ticksLeft = state.instantBuild ? 1 : jobTicks(q);
}

// ---- Forge autocraft (2026-10-30; FORGE_AUTO_*, setForgeAuto) ----
export function handleSetForgeAuto(tx: number, ty: number, on: unknown, target: unknown) {
  if (!inBounds(tx, ty) || state.tiles[tileIndex(tx, ty)] !== TileType.Blacksmith || typeof on !== "boolean") return;
  const key = resourceKey(tx, ty);
  if (!on) {
    forgeAuto.delete(key);
    return;
  }
  let t = forgeAuto.get(key) ?? FORGE_AUTO_TARGET_DEFAULT;
  if (target !== undefined) {
    if (typeof target !== "number" || !Number.isInteger(target) || target < 1 || target > FORGE_AUTO_TARGET_MAX) return;
    t = target;
  }
  forgeAuto.set(key, t);
}

// Items of slot / tier the active clan's forges have queued (so two autocrafting smiths don't overshoot).
function queuedForClan(slot: EquipSlot, tier: number): number {
  let n = 0;
  for (const [key, q] of forgeQueues) {
    const tile = keyToTile(key);
    if (!tile || clanIdAt(tile.x, tile.y) !== state.clan.id) continue;
    for (const item of q.queue) if (!item.job && item.slot === slot && item.tier === tier) n++;
  }
  return n;
}

// True when paying `cost` leaves at least FORGE_AUTO_RESERVE iron and wood (and never goes negative).
function affordableAboveReserve(cost: Cost): boolean {
  return Object.entries(cost).every(([k, amount]) => {
    const floor = k === "iron" || k === "wood" ? FORGE_AUTO_RESERVE : 0;
    return state.stock[k as keyof typeof state.stock] - (amount ?? 0) >= floor;
  });
}

// What autocraft at the Blacksmith (tx, ty) would queue right now (in the active clan), and a status line.
export function autoForgePlan(tx: number, ty: number, target: number): { slot: EquipSlot | null; status: string } {
  if (!blacksmithStaffed(tx, ty)) return { slot: null, status: "No smith at work" };
  const smithBlock = smithLevelBlocker(tx, ty);
  if (smithBlock) return { slot: null, status: smithBlock };
  const queued = forgeQueues.get(resourceKey(tx, ty))?.queue.length ?? 0;
  if (queued > 0) return { slot: null, status: `Busy (queue ${queued})` };
  const tier = blacksmithGearTier(tx, ty);
  const have = (slot: EquipSlot) => state.equipment[slot][tier - 1] + queuedForClan(slot, tier);
  const short = (["armour", "weapon"] as EquipSlot[]).filter((slot) => have(slot) < target).sort((a, b) => have(a) - have(b));
  if (short.length === 0) return { slot: null, status: `Stock at target (${target} armour + ${target} weapons T${tier})` };
  for (const slot of short) if (affordableAboveReserve(forgeCost(slot, tier)) && canAffordForgeItems(slot, tier)) return { slot, status: `Forging to target ${target} (T${tier})` };
  return { slot: null, status: `Paused: iron / wood at the ${FORGE_AUTO_RESERVE} reserve${short.some((slot) => !canAffordForgeItems(slot, tier)) ? " or no bronze for tier-2 gear" : ""}` };
}

function updateForgeAuto() {
  for (const [key, target] of forgeAuto) {
    const tile = keyToTile(key);
    if (!tile || state.tiles[tileIndex(tile.x, tile.y)] !== TileType.Blacksmith) {
      forgeAuto.delete(key);
      continue;
    }
    enterClan(clanIdAt(tile.x, tile.y));
    const plan = autoForgePlan(tile.x, tile.y, target);
    if (plan.slot) {
      queueForgeItem(tile.x, tile.y, plan.slot);
      equipEvent({ type: "autoForge", slot: plan.slot, tier: blacksmithGearTier(tile.x, tile.y), detail: key });
    }
    resetClan();
  }
}

// Once per tick: each Blacksmith's first queued item counts down while a smith is posted there.
export function updateForges() {
  if (forgeAuto.size > 0 && state.cycleTick % FORGE_AUTO_CHECK_TICKS === 0) updateForgeAuto();
  for (const [key, localState] of forgeQueues) {
    const tile = keyToTile(key);
    if (!tile || state.tiles[tileIndex(tile.x, tile.y)] !== TileType.Blacksmith) {
      forgeQueues.delete(key);
      continue;
    }
    const head = localState.queue[0];
    if (!head || !blacksmithStaffed(tile.x, tile.y)) continue;
    if (--localState.ticksLeft > 0) continue;
    // Clans: the piece goes to the Blacksmith's clan.
    enterClan(clanIdAt(tile.x, tile.y));
    if (head.job === "repair") {
      const n = finishRepair(head.n ?? REPAIR_BATCH);
      equipEvent({ type: "repaired", amount: n, detail: key });
      broadcastEvent("build", n ? `The Blacksmith repaired ${n} worn piece${n === 1 ? "" : "s"} as good as new` : "The Blacksmith found nothing left to repair");
    } else if (head.job === "kit") {
      const sp = (state.clan.progress.spoils ??= { carry: [], wear: emptyWear(), next: 1 });
      sp.kits = (sp.kits ?? 0) + 1;
      equipEvent({ type: "kit", amount: sp.kits, detail: key });
      broadcastEvent("build", `The Blacksmith made a repair kit (${sp.kits} with the army)`);
    } else {
      state.equipment[head.slot][head.tier - 1]++;
      equipEvent({ type: "forged", slot: head.slot, tier: head.tier, detail: key });
      broadcastEvent("build", `The Blacksmith forged a tier-${head.tier} ${EQUIP_SLOT_LABEL[head.slot]}`);
    }
    localState.queue.shift();
    const next = localState.queue[0];
    if (next) localState.ticksLeft = state.instantBuild ? 1 : jobTicks(next);
    else forgeQueues.delete(key);
    resetClan();
  }
}

// Snapshot `forgeBusy`: tile indices of the Blacksmiths whose queue head is counting down (the client
// plays the forging animation there).
export function forgeBusyForSnapshot(): number[] {
  const out: number[] = [];
  for (const [key, state] of forgeQueues) {
    const tile = keyToTile(key);
    if (tile && state.queue.length > 0 && blacksmithStaffed(tile.x, tile.y)) out.push(tileIndex(tile.x, tile.y));
  }
  return out;
}

export function handleHeroAppearance(player: Player, raw: unknown) {
  if (!raw || typeof raw !== "object") return;

  const prof = heroProfileOf(player);
  prof.appearance = sanitizeHeroAppearance(raw);
  recomputeHeroProfile(prof);
}
export function playerVisual(player: Player) {
  const prof=heroProfileOf(player);
  return heroVisualFromEquipment(prof.equipment,prof.appearance);
}

export function grantStoryShield(player:Player,name:string){
 const prof=heroProfileOf(player);if(prof.inventory.length>=HERO_INVENTORY_CAP)return false;
 const item:GearItem={id:newId(),slot:'offhand',name,tier:1,kind:'shield',stats:{damageTakenPct:-6},icon:'icon-armourT1'};
 prof.inventory.push(item);recomputeHeroProfile(prof);return true;
}

// Finite equipment displayed in an actual rack; capacity is checked before the source is consumed.
export function grantFoundEquipment(player:Player,slot:'weapon'|'head'|'chest'|'offhand',tier:1|2|3,weaponKind?:string,culture?:ArmourCulture):GearItem|null{
 const prof=heroProfileOf(player);if(prof.inventory.length>=HERO_INVENTORY_CAP)return null;
 const base=PLAIN_GEAR[slot==='weapon'?'weapon':'armour'],kind=slot==='weapon'?(weaponKind??'sword'):slot==='head'?'helm':slot==='offhand'?'shield':'cuirass';
 const stats={...base.stats(tier)};if(slot==='head'||slot==='offhand')stats.damageTakenPct=Math.round((stats.damageTakenPct??0)*.4);
 const made=slot==='head'||slot==='chest'?culture:undefined,metal=['Iron','Steel','Tempered steel'][tier-1];
 const item:GearItem={id:newId(),slot,...(made?{culture:made}:{}),name:`${made?`${cultureName(made)} ${metal.toLowerCase()}`:metal} ${kind==='cuirass'?'body armour':kind==='helm'?'helmet':kind}`,tier,kind,stats,icon:slot==='weapon'?`icon-weaponT${tier}`:`icon-armourT${tier}`};
 prof.inventory.push(item);recomputeHeroProfile(prof);return item;
}
// Q3b.5: a rare piece (RARE_GEAR) from the party pack into the hero's pack, at its condition. Null if the pack is full
// or the id is unknown. Hero-only: shops, smiths and traders never make or take one (packItemSale).
export function grantRareItem(player: Player, rareId: string, condition = 100): GearItem | null {
  const r = RARE_GEAR.find((x) => x.rareId === rareId), prof = heroProfileOf(player);
  if (!r || prof.inventory.length >= HERO_INVENTORY_CAP) return null;
  const t = Math.max(1, Math.min(3, r.tier - 1)) as 1 | 2 | 3;
  const item: GearItem = {
    id: newId(), slot: r.heroSlot, name: r.name, tier: t, kind: r.kind, stats: { ...r.stats }, rareId: r.rareId, ...(r.culture ? { culture: r.culture } : {}),
    icon: r.slot === "weapon" ? `icon-weaponT${t}` : `icon-armourT${t}`, ...(condition < 100 ? { condition } : {}),
  };
  prof.inventory.push(item);
  recomputeHeroProfile(prof);
  return item;
}
export const rareName = (rareId: string | undefined) => RARE_GEAR.find((x) => x.rareId === rareId)?.name;
