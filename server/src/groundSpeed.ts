// groundSpeed.ts: how fast the ground and the weather let anyone walk.
import { Biome, TILE_SIZE, TileType, isRoadTile, isWaterTile } from "@colony/shared/protocol";
import { decks } from "./decks.js";
import { wadeSpeedMult, waterFlowAt } from "@colony/shared/water";
import { SNOW_ROADS_CLEAR, SNOW_SPEED_MULT } from "@colony/shared/calendar";
import { COLD_SPEED_MULT } from "@colony/shared/winter";
import { COBBLE_SPEED_BONUS, ROAD_SPEED_BONUS, SWAMP_SPEED_PENALTY } from "./constants.js";
import { biomeAt, tileAtPixel, tileOfPixel } from "./tiles.js";
import { state } from "./state.js";
import { worldWater } from "./worldWater.js";

// Whether a tile is under a roof. structures.ts keeps the rooms, and needs most of the game for it: it says so here.
let isRoofed = (_tx: number, _ty: number): boolean => { throw new Error("groundSpeed: structures.ts is not loaded"); };
export function setRoofTest(test: typeof isRoofed) {
  isRoofed = test;
}

// Movement multiplier for any entity (player, colonist, mob), from the biome of the tile it is
// standing on right now (not where it is heading).
// Gap closure G4: snowing right now (seasons on; set every tick by calendar.ts updateCalendar).
export let snowSlow = false;

export function setSnowSlow(on: boolean) {
  snowSlow = on;
}

// Q3.0f: in water (only shallow water can be stood in) the wading speed takes the ground's place, by the heading
// (hx, hy) against the current; no heading, the still-water speed.
export function biomeSpeedMultiplier(px: number, py: number, hx = 0, hy = 0): number {
  if (isWaterTile(tileAtPixel(px, py))) return decks.size && decks.has(Math.floor(py / TILE_SIZE) * state.WORLD_TILES_X + Math.floor(px / TILE_SIZE)) ? 1 : wadeSpeedMult(worldWater ? waterFlowAt(worldWater, px / TILE_SIZE, py / TILE_SIZE) : [0, 0], hx, hy);
  const t = tileOfPixel(px, py);
  const biome = biomeAt(t.x, t.y) === Biome.Swamp ? 1 - SWAMP_SPEED_PENALTY : 1;
  // Snow slows everyone outdoors (roads are cleared; roofed rooms are indoors).
  if (snowSlow && !(SNOW_ROADS_CLEAR && isRoadTile(tileAtPixel(px, py))) && !isRoofed(t.x, t.y)) return biome * SNOW_SPEED_MULT;
  return biome;
}

export const isPaved = (tile: TileType) => tile === TileType.CobbleRoad || tile === TileType.StoneBridge;
export function roadSpeedMultiplier(px: number, py: number): number {
  const tile = tileAtPixel(px, py);
  return isPaved(tile) ? 1 + COBBLE_SPEED_BONUS : isRoadTile(tile) ? 1 + ROAD_SPEED_BONUS : 1;
}

// Colonist ids / player ids out in the cold without warm clothes right now.
export const exposed = new Set<string>();

// Move-speed factor of a colonist (pathfinding.ts advanceAlongPath).
export function coldSpeedMult(id: string): number {
  return exposed.has(id) ? COLD_SPEED_MULT : 1;
}
