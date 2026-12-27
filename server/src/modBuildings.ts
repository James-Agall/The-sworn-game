// modBuildings.ts (Q7.12): which buildings on the ground are a mod's (shared/src/mods.ts). The tile is the plain building's, so
// everything that knows Taverns knows a mod's Tavern; the clan's progress keeps the place and the mod's id beside it, and
// from that come its name, faster work and happiness. Without the mod it is the plain building.
import { TileType, type BuildingInfo } from "@colony/shared/protocol";
import { miniGamesAt } from "@colony/shared/minigames";
import { type ModBuilding, modBuildings, modBuildingTile } from "@colony/shared/mods";
import type { Player } from "./types.js";
import { constructionSites, state } from "./state.js";
import { anchorOfTile, inBounds, resourceKey, tileIndex } from "./tiles.js";
import { clanById, clanIdAt, withClan } from "./clans.js";

export const MOD_HAPPINESS_MAX = 10;
const byId = (id: string | undefined) => (id === undefined ? undefined : modBuildings().find((b) => b.id === id));
// It still stands (or is being built, or was made bigger) there.
function stands(b: ModBuilding, x: number, y: number): boolean {
  const base = modBuildingTile(b), t = state.tiles[tileIndex(x, y)] as TileType;
  return t === base || (base === TileType.House && t === TileType.BigHouse) || (t === TileType.ConstructionSite && constructionSites.get(resourceKey(x, y))?.target === base);
}
export function modBuildingAt(tx: number, ty: number): ModBuilding | undefined {
  if (!modBuildings().length || !inBounds(tx, ty)) return undefined;
  const a = anchorOfTile(tx, ty), b = byId(clanById(clanIdAt(a.x, a.y)).progress.modBuildings?.[resourceKey(a.x, a.y)]);
  return b && stands(b, a.x, a.y) ? b : undefined;
}
export const modWorkMult = (tx: number, ty: number): number => modBuildingAt(tx, ty)?.work ?? 1;
// The mini games at a building (Phase 7b): none at a mod's own.
export const miniGamesOn = (tx: number, ty: number) => (inBounds(tx, ty) && !modBuildingAt(tx, ty) ? miniGamesAt(state.tiles[tileIndex(tx, ty)] as TileType) : []);
// colonists.ts colonyHappinessParts, in the clan's context: finished ones only.
export function modHappiness(): number {
  let sum = 0;
  for (const [key, id] of Object.entries(state.progress.modBuildings ?? {})) {
    const b = byId(id), [x, y] = key.split(",").map(Number);
    if (b?.happiness && inBounds(x, y) && state.tiles[tileIndex(x, y)] !== TileType.ConstructionSite && stands(b, x, y)) sum += b.happiness;
  }
  return Math.min(MOD_HAPPINESS_MAX, sum);
}
export function withModInfo(info: BuildingInfo | null, tx: number, ty: number): BuildingInfo | null {
  const b = info && modBuildingAt(tx, ty);
  if (!info || !b) return info;
  const gifts = [b.about, ...(b.work && b.work !== 1 ? [`Work here goes x${b.work}`] : []), ...(b.happiness ? [`+${b.happiness} happiness for the town`] : [])];
  return { ...info, mod: true, name: info.construction != null ? `Construction: ${b.name}` : b.name, bonuses: [...gifts, ...info.bonuses] };
}

// index.ts setTile: `place` is the plain order (construction.ts); `id` the mod's building it was given for, if any.
export function placeWithMod(player: Player, tx: number, ty: number, tile: TileType, id: unknown, place: () => void, refuse: (text: string) => void) {
  if (!Number.isInteger(tx) || !Number.isInteger(ty) || !inBounds(tx, ty)) return place();
  withClan(clanById(player.clan ?? 0), () => {
    const progress = state.progress, key = resourceKey(tx, ty);
    const b = typeof id === "string" ? byId(id) : undefined;
    if (id !== undefined && (!b || modBuildingTile(b) !== tile)) return refuse("That building's mod is not on");
    const was = state.tiles[tileIndex(tx, ty)];
    const extra = Object.entries(b?.extraCost ?? {}) as [keyof typeof state.stock, number][];
    const fresh = was !== tile && was !== TileType.BuildingPart && was !== TileType.ConstructionSite;
    if (b && !fresh) return refuse("Something stands there already");
    if (b && !state.creative) {
      const short = extra.filter(([k, n]) => (state.stock[k] ?? 0) < n);
      if (short.length) return refuse(`${b.name} needs ${extra.map(([k, n]) => `${n} ${k}`).join(", ")} more than a plain one`);
      for (const [k, n] of extra) state.stock[k] -= n; // (first, so that the plain price is asked of what is left)
    }
    place();
    const now = state.tiles[tileIndex(tx, ty)];
    const placed = fresh && now !== was && (now === tile || (now === TileType.ConstructionSite && constructionSites.get(key)?.target === tile));
    if (b && placed) (progress.modBuildings ??= {})[key] = b.id;
    else if (b && !state.creative) for (const [k, n] of extra) state.stock[k] += n;
    // Another building here now, or none: the mod's is gone.
    if (!b && progress.modBuildings?.[key] && (placed || now === TileType.Empty)) delete progress.modBuildings[key];
  });
}
// For saves, both ways: places with their ids (a mod that is away keeps its places).
export function sanitizeModBuildings(v: unknown): Record<string, string> | undefined {
  if (!v || typeof v !== "object") return undefined;
  const good = Object.entries(v as Record<string, unknown>).filter((e): e is [string, string] => /^\d+,\d+$/.test(e[0]) && typeof e[1] === "string" && e[1].length <= 48).slice(0, 2000);
  return good.length ? Object.fromEntries(good) : undefined;
}
