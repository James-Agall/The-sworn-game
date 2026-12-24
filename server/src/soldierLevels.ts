// Soldier levels (2026-12-11; constants SOLDIER_* in constants.ts). A soldier comes out of training at its building's
// troop level (1-3), earns XP by fighting (hits and kills) and, more slowly, by drilling at its own unit building
// (only up to SOLDIER_DRILL_MAX_LEVEL), up to SOLDIER_MAX_LEVEL. Its level caps the armoury gear it may take (gear
// pickup, heroes.ts); levels from SOLDIER_BONUS_FROM_LEVEL on add damage (unitStats) and a chance to block an enemy's
// blow (mobs.ts). The building's troop level (castleLevel: the unit kind, base HP / damage) is untouched: it is the
// floor of the soldier level, so existing soldiers start at their troop level and an upgraded camp raises them.
import { miniEffect } from "./minigames/save.js";
import { TILE_SIZE } from "@colony/shared/protocol";
import { isSoldierKind } from "./unitKinds.js";
import {
  SOLDIER_BLOCK_PER_LEVEL, SOLDIER_BONUS_FROM_LEVEL, SOLDIER_DAMAGE_PER_LEVEL, SOLDIER_DRILL_INTERVAL_TICKS, SOLDIER_DRILL_MAX_LEVEL,
  SOLDIER_DRILL_RANGE_TILES, SOLDIER_DRILL_XP, SOLDIER_MAX_LEVEL, SOLDIER_XP_LEVELS, SOLDIER_XP_PER_HIT, SOLDIER_XP_PER_KILL,
  TROOP_LEVEL_GEAR_TIER,
} from "./constants.js";
import { colonists, state } from "./state.js";
import type { Colonist } from "./types.js";
import { unitBuildingSlots } from "./units.js";
import { clanById, withClan } from "./clans.js";
import { broadcastEvent } from "./net.js";

export function soldierLevelForXp(xp: number): number {
  let lv = 1;
  while (lv < SOLDIER_MAX_LEVEL && xp >= SOLDIER_XP_LEVELS[lv]) lv++;
  return lv;
}

// The troop level of the soldier's post (1-3): the level it trained at, and its lowest level.
function troopLevelFloor(c: Colonist): number {
  return Math.min(Math.max(c.castleLevel || 1, 1), SOLDIER_DRILL_MAX_LEVEL);
}

export function soldierLevelOf(c: Colonist): number {
  const floor = troopLevelFloor(c);
  return c.soldierXp === undefined ? floor : Math.max(floor, soldierLevelForXp(c.soldierXp));
}

// Levels past SOLDIER_BONUS_FROM_LEVEL - 1 (0 below it). Only XP reaches them, so the floor needs no look.
function bonusLevels(c: Colonist): number {
  const xp = c.soldierXp;
  if (xp === undefined || xp < SOLDIER_XP_LEVELS[SOLDIER_BONUS_FROM_LEVEL - 1]) return 0;
  return soldierLevelForXp(xp) - SOLDIER_BONUS_FROM_LEVEL + 1;
}

export function soldierDamageMult(c: Colonist): number {
  return 1 + SOLDIER_DAMAGE_PER_LEVEL * bonusLevels(c);
}

export function soldierBlockChance(c: Colonist): number {
  return isSoldierKind(c.kind) ? SOLDIER_BLOCK_PER_LEVEL * bonusLevels(c) : 0;
}

// The best gear tier this soldier may take from the armoury (gear pickup).
export function soldierGearTierCap(c: Colonist): number {
  return TROOP_LEVEL_GEAR_TIER[Math.min(soldierLevelOf(c), TROOP_LEVEL_GEAR_TIER.length) - 1];
}

// Snapshot fields: the level, and the percent of the way to the next one (left out at the top level).
export function soldierSnapshot(c: Colonist): { soldierLevel: number; soldierXpPct?: number } {
  const lv = soldierLevelOf(c);
  if (lv >= SOLDIER_MAX_LEVEL) return { soldierLevel: lv };
  const lo = SOLDIER_XP_LEVELS[lv - 1];
  const pct = Math.floor((100 * Math.max(0, (c.soldierXp ?? lo) - lo)) / (SOLDIER_XP_LEVELS[lv] - lo));
  return { soldierLevel: lv, soldierXpPct: Math.min(99, pct) };
}

// Start XP at `level` (training finished there).
export function setSoldierLevel(c: Colonist, level: number) {
  c.soldierXp = SOLDIER_XP_LEVELS[Math.min(Math.max(level, 1), SOLDIER_MAX_LEVEL) - 1];
}

// Adds XP (never below the troop level's start, never above `cap`); returns the new level if it went up, else 0.
function gainSoldierXp(c: Colonist, amount: number, cap = Infinity): number {
  const before = soldierLevelOf(c);
  const start = Math.max(c.soldierXp ?? 0, SOLDIER_XP_LEVELS[troopLevelFloor(c) - 1]);
  c.soldierXp = Math.max(start, Math.min(cap, start + amount));
  const after = soldierLevelOf(c);
  return after > before ? after : 0;
}

// Phase 7b: soldiers who trained with the hero: XP for each of the active clan that `who` picks; returns how many.
export function trainSoldiers(who: (c: Colonist) => boolean, xp: number): number {
  let n = 0;
  for (const c of colonists.values()) {
    if (!isSoldierKind(c.kind) || c.levyOf || c.hp <= 0 || (c.clan ?? 0) !== state.clan.id || !who(c)) continue;
    gainSoldierXp(c, xp);
    n++;
  }
  return n;
}
// Q7b.12: a horseman mustered while the hero's drill is fresh starts with more XP.
export function drillStart(c: Colonist) {
  const xp = c.kind === "cavalry" ? withClan(clanById(c.clan ?? 0), () => miniEffect("cavalryDrill")) : 0;
  if (xp > 0) gainSoldierXp(c, xp);
}

const kindLabel = (c: Colonist) => c.kind.replace(/[A-Z]/g, (ch) => " " + ch.toLowerCase());

// damageMob: a blow by "c:<id>" landed (and killed). Fighting has no level cap but SOLDIER_MAX_LEVEL.
export function noteSoldierHit(attackerKey: string | undefined, killed: boolean) {
  if (!attackerKey?.startsWith("c:")) return;
  const c = colonists.get(attackerKey.slice(2));
  if (!c || c.levyOf || !isSoldierKind(c.kind)) return;
  const up = gainSoldierXp(c, SOLDIER_XP_PER_HIT + (killed ? SOLDIER_XP_PER_KILL : 0));
  if (!up || c.creativeSpawned) return;
  const name = c.person?.name ?? `A ${kindLabel(c)}`;
  withClan(clanById(c.clan ?? 0), () => broadcastEvent("build", `${name} (${kindLabel(c)}) reached level ${up} in battle`));
}

// Every SOLDIER_DRILL_INTERVAL_TICKS: soldiers without XP (old saves, fresh spawns) start at their troop level, and
// soldiers idle at their own unit building drill (up to SOLDIER_DRILL_MAX_LEVEL). One toast per clan per pass.
export function updateSoldierDrill() {
  if (state.cycleTick % SOLDIER_DRILL_INTERVAL_TICKS !== 0) return;
  const drillCap = SOLDIER_XP_LEVELS[SOLDIER_DRILL_MAX_LEVEL - 1];
  const range = SOLDIER_DRILL_RANGE_TILES * TILE_SIZE;
  const ups = new Map<number, number>();
  for (const c of colonists.values()) {
    if (!isSoldierKind(c.kind) || c.levyOf) continue;
    const floorXp = SOLDIER_XP_LEVELS[troopLevelFloor(c) - 1];
    if (c.soldierXp === undefined) { c.soldierXp = floorXp; drillStart(c); }
    else if (c.soldierXp < floorXp) c.soldierXp = floorXp;
    if (c.soldierXp >= drillCap || c.hp <= 0 || c.state !== "idle" || c.targetMobId !== null) continue;
    if (c.watch || c.follow || c.callUp || c.training || c.creativeDummy || c.ghost) continue;
    const px = (c.postX + 0.5) * TILE_SIZE, py = (c.postY + 0.5) * TILE_SIZE;
    if (Math.abs(c.x - px) > range || Math.abs(c.y - py) > range || !unitBuildingSlots(c.postX, c.postY)) continue;
    if (gainSoldierXp(c, SOLDIER_DRILL_XP, drillCap) && !c.creativeSpawned) ups.set(c.clan ?? 0, (ups.get(c.clan ?? 0) ?? 0) + 1);
  }
  for (const [clan, n] of ups) {
    withClan(clanById(clan), () => broadcastEvent("build", `${n} soldier${n === 1 ? "" : "s"} reached a new level by drilling at camp`));
  }
}
