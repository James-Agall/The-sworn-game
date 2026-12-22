import { isFortPart, fortAnchor } from "@colony/shared/fortifications";
// tiles.ts: Tile helpers: indices, bounds, biomes, roads, building levels, the owner map, day/night.
// Split out of index.ts (ROADMAP "Server module split"); behaviour unchanged.
import { TileType, TILE_SIZE, Biome } from "@colony/shared/protocol";
import { seasonDayTicks } from "@colony/shared/calendar";
import { waterDepthAt, type WaterDepth } from "@colony/shared/water";
import { worldWater } from "./worldWater.js";
import type { TileCoord } from "./types.js";
import {
  DAY_TICKS, FARM_PRODUCE_BY_TILE, GAME_DAY_TICKS, HILLS_MINING_BONUS, LEVEL_BONUS_PER_STEP, PLAINS_FARMING_BONUS,
} from "./constants.js";
import { buildingLevel, colonists, constructionSites, ownerSiteIds, players, state, structureBreach, tileOwner } from "./state.js";
import {
  FOOTPRINT_BY_TILE, footprintAnchorOf, placedFootprintAt, type Footprint,
} from "@colony/shared/buildings";

export function ownerAt(index: number): number {
  return tileOwner.size === 0 ? 0 : (tileOwner.get(index) ?? 0);
}

// The site number of a siteId (registered on first use), 0 for null.
// Asked for every mob near every gate, so the list is indexed (rebuilt when it was cleared or refilled by a load).
const siteNums = new Map<string, number>();
let siteNumsCount = 0;
let siteNumsLast: string | undefined;
export function siteNumber(siteId: string | null | undefined, register = false): number {
  if (!siteId) return 0;
  if (siteNumsCount !== ownerSiteIds.length || siteNumsLast !== ownerSiteIds[siteNumsCount - 1]) {
    siteNums.clear();
    ownerSiteIds.forEach((id, i) => { if (!siteNums.has(id)) siteNums.set(id, i + 1); });
    siteNumsCount = ownerSiteIds.length;
    siteNumsLast = ownerSiteIds[siteNumsCount - 1];
  }
  const known = siteNums.get(siteId);
  if (known) return known;
  if (!register) return 0;
  ownerSiteIds.push(siteId);
  return ownerSiteIds.length;
}

export function clearOwners() {
  tileOwner.clear();
  ownerSiteIds.length = 0;
  siteNumsCount = -1;
  structureBreach.clear();
  state.ownerVersion++;
  state.buildingTargetsDirty = true;
}

export function setOwner(index: number, owner: number) {
  if (owner > 0) tileOwner.set(index, owner);
  else if (!tileOwner.delete(index)) return;
  state.ownerVersion++;
  state.buildingTargetsDirty = true;
}

// v1: every NPC site is hostile to the colony (relations come in phase D).
export function isHostileOwner(owner: number): boolean {
  return owner > 0;
}

export function tileIndex(tx: number, ty: number): number {
  return ty * state.WORLD_TILES_X + tx;
}

export function inBounds(tx: number, ty: number): boolean {
  return tx >= 0 && ty >= 0 && tx < state.WORLD_TILES_X && ty < state.WORLD_TILES_Y;
}

export function tileAtPixel(px: number, py: number): TileType {
  const tx = Math.floor(px / TILE_SIZE);
  const ty = Math.floor(py / TILE_SIZE);
  if (!inBounds(tx, ty)) return TileType.Wall;
  return state.tiles[tileIndex(tx, ty)] as TileType;
}

export function tileToPixelCenter(tile: TileCoord): { x: number; y: number } {
  return {
    x: tile.x * TILE_SIZE + TILE_SIZE / 2,
    y: tile.y * TILE_SIZE + TILE_SIZE / 2,
  };
}

export function tileOfPixel(px: number, py: number): TileCoord {
  return { x: Math.floor(px / TILE_SIZE), y: Math.floor(py / TILE_SIZE) };
}

export function biomeAt(tx: number, ty: number): Biome {
  if (!inBounds(tx, ty)) return Biome.Plains;
  return state.biomes[tileIndex(tx, ty)] as Biome;
}

// Production-timer multiplier for a building, from the biome of its own tile: mines on Hills and
// farms (Farm Plot / Pasture / Orchard / Sheep / Hemp) on Plains run 20% shorter cycles.
export function biomeProductionFactor(tx: number, ty: number): number {
  const tile = state.tiles[tileIndex(tx, ty)] as TileType;
  const biome = biomeAt(tx, ty);
  if ((tile === TileType.IronMinePost || tile === TileType.RockMinePost) && biome === Biome.Hills) {
    return 1 - HILLS_MINING_BONUS;
  }
  if ((tile === TileType.FarmPlot || tile === TileType.CottonFarm || FARM_PRODUCE_BY_TILE[tile] !== undefined) && biome === Biome.Plains) {
    return 1 - PLAINS_FARMING_BONUS;
  }
  return 1;
}

export function tileOccupiedByEntity(tx: number, ty: number): boolean {
  for (const p of players.values()) {
    // Stardew phase 5c: a hero inside a building does not stand on its door.
    if (p.interior) continue;
    const t = tileOfPixel(p.x, p.y);
    if (t.x === tx && t.y === ty) return true;
  }
  for (const c of colonists.values()) {
    const t = tileOfPixel(c.x, c.y);
    if (t.x === tx && t.y === ty) return true;
  }
  return false;
}
export function resourceKey(tx: number, ty: number): string {
  return `${tx},${ty}`;
}
// Gap closure G4: daylight varies by season (shared SEASON_DAYLIGHT_MULT); the cycle (GAME_DAY_TICKS) is fixed.
// dayIndex = floor(cycleTick / GAME_DAY_TICKS) (the calendar day minus the calendar offset). Seasons off (the older
// test suites, COLONY_NO_SEASONS): always DAY_TICKS / NIGHT_TICKS.
export function dayTicksFor(dayIndex: number): number {
  return state.seasonsOff ? DAY_TICKS : seasonDayTicks(DAY_TICKS, GAME_DAY_TICKS, dayIndex + state.calendarOffset);
}
export function nightTicksFor(dayIndex: number): number {
  return GAME_DAY_TICKS - dayTicksFor(dayIndex);
}
export function dayIndexAt(tick: number): number {
  return Math.floor(tick / GAME_DAY_TICKS);
}
// Daylight ticks of the day `tick` falls in (default: now).
export function dayTicksAt(tick = state.cycleTick): number {
  return dayTicksFor(dayIndexAt(tick));
}
export function isNightNow(): boolean {
  return state.cycleTick % GAME_DAY_TICKS >= dayTicksAt();
}

export function levelBonus(level: number, step = LEVEL_BONUS_PER_STEP): number {
  return (Math.min(Math.max(level, 1), 3) - 1) * step;
}

export function getBuildingLevel(tx: number, ty: number): number {
  return buildingLevel.get(resourceKey(tx, ty)) ?? 1;
}
export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

// ---- Multi-tile footprints (shared FOOTPRINT_BY_TILE; ROADMAP "Hemp, pastures, gear pickup, forge autocraft") ----
// The tile at (x, y), -1 off the map.
export function tileAtOrNone(x: number, y: number): number {
  return inBounds(x, y) ? state.tiles[tileIndex(x, y)] : -1;
}
// Q3.0f: land, shallow (wadeable) or deep water at a tile (shared/src/water.ts waterDepthAt).
export function waterDepth(x: number, y: number): WaterDepth {
  return waterDepthAt(tileAtOrNone, x, y, worldWater);
}

// Footprint of the building type at (x, y) (for a construction site: of its target), null when 1x1-only.
export function footprintSizeAt(x: number, y: number): Footprint | null {
  if (!inBounds(x, y)) return null;
  const t = state.tiles[tileIndex(x, y)] as TileType;
  const target = t === TileType.ConstructionSite ? constructionSites.get(resourceKey(x, y))?.target : t;
  return target === undefined ? null : (FOOTPRINT_BY_TILE[target] ?? null);
}

// The footprint the building anchored at (x, y) covers now (1x1 for ordinary and legacy buildings).
export function placedFootprint(x: number, y: number): Footprint {
  return placedFootprintAt(tileAtOrNone, footprintSizeAt, x, y);
}

// A BuildingPart's anchor; any other tile (or an orphan part) is its own.
export function anchorOfTile(x: number, y: number): TileCoord {
  if(inBounds(x,y)&&isFortPart(state.tiles[tileIndex(x,y)]))return fortAnchor((a,b)=>inBounds(a,b)?state.tiles[tileIndex(a,b)]:-1,x,y);
  if (tileAtOrNone(x, y) !== TileType.BuildingPart) return { x, y };
  return footprintAnchorOf(tileAtOrNone, footprintSizeAt, x, y) ?? { x, y };
}

// Closest point on the occupied footprint, used for melee and splash hit tests.
export function footprintHitPoint(tx:number,ty:number,px:number,py:number){
 const a=anchorOfTile(tx,ty),fp=placedFootprint(a.x,a.y);
 if(fp.w===1&&fp.h===1)return{x:(a.x+.5)*TILE_SIZE,y:(a.y+.5)*TILE_SIZE};
 return{x:Math.max(a.x*TILE_SIZE,Math.min((a.x+fp.w)*TILE_SIZE,px)),y:Math.max(a.y*TILE_SIZE,Math.min((a.y+fp.h)*TILE_SIZE,py))};
}

// Where world-gen puts the starting Town Center (the map's dead center; world-gen keeps it clear).
// Since Town Centers became placeable, gameplay reads the `townCenters` list instead.
export const TOWN_CENTER_TILE: TileCoord = {
  x: Math.floor(state.WORLD_TILES_X / 2),
  y: Math.floor(state.WORLD_TILES_Y / 2),
};
