// unitKinds.ts: what someone is, told from their own record: the questions every module asks. Imports no game module
// but tiles.ts, so anything may import it (scripts/import-loops.mjs).
import { TileType, mobSizeScale, type ColonistKind, type SiegeKind } from "@colony/shared/protocol";
import type { Colonist, Mob } from "./types.js";
import { MOB_BODY_RADIUS, MOB_BODY_RADIUS_MAX } from "./constants.js";
import { state } from "./state.js";
import { tileIndex } from "./tiles.js";

export function isSiegeKind(kind: string): kind is SiegeKind {
  return kind === "batteringRam" || kind === "catapult";
}

export function isMilitiaLineKind(kind: ColonistKind): boolean {
  return kind === "militia" || kind === "spearman" || kind === "pikeman";
}

export function isGuardOrMilitiaKind(kind: ColonistKind) {
  return kind === "knight" || kind === "archer" || kind === "cavalry" || kind === "hero" || isSiegeKind(kind) || isMilitiaLineKind(kind);
}

// Soldiers that can desert (siege engines and heroes can't; heroes count population via populationCostOf).
export function isSoldierKind(kind: ColonistKind): boolean {
  return isGuardOrMilitiaKind(kind) && !isSiegeKind(kind) && kind !== "hero";
}

export function isWardPriest(c: Colonist): boolean {
  return c.id === state.wardPriestId;
}

// Saint Wren's Abbey's resident clergy: colonists only so the existing bishop code can drive them.
// They aren't the colony's (no population, food, happiness, commands); identified by their post,
// since AbbeyHall is only ever placed by world-gen.
export function isAbbeyClergy(c: Colonist): boolean {
  return state.tiles[tileIndex(c.postX, c.postY)] === TileType.AbbeyHall;
}

export function isDormantGuardian(mob: Mob): boolean {
  return mob.siteId !== null && !mob.guardianActive;
}

export function mobBodyRadius(m: Mob): number {
  return Math.min(MOB_BODY_RADIUS_MAX, (MOB_BODY_RADIUS[m.kind] ?? 8) * mobSizeScale(m));
}

// How much further a melee soldier reaches a grown mob from (its hit area): the extra body radius.
export function mobHitBonus(m: Mob): number {
  return Math.max(0, mobBodyRadius(m) - (MOB_BODY_RADIUS[m.kind] ?? 8));
}
