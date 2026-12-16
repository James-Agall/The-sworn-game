// buildingTiles.ts: which tiles are walls, and which a blow can damage.
import { TileType, isSolidTile } from "@colony/shared/protocol";
import { FORT_BUILDABLE, FORT_GATES } from "@colony/shared/fortifications";
import { BREAKABLE_TILES, FORAGE_TILES } from "./constants.js";
import { state } from "./state.js";

// Modular building phase 1: windows are wall pieces (solid, breached like walls, never a mob's target).
export function isWallTile(t: TileType): boolean {
  return t === TileType.Rampart || t === TileType.Wall || t === TileType.StoneWall || t === TileType.WoodWindow || t === TileType.StoneWindow;
}

export function isDamageableBuilding(t: TileType): boolean {
  if (!state.damageableLut) {
    state.damageableLut = new Uint8Array(256);
    for (const b of BREAKABLE_TILES) {
      if (b !== TileType.ConstructionSite && isSolidTile(b) && !FORAGE_TILES.includes(b)) state.damageableLut[b] = 1;
    }
    // Gates aren't solid tiles (their passability is gate state) but take damage like a wall.
    state.damageableLut[TileType.Gate] = 1;
    state.damageableLut[TileType.Drawbridge] = 1;
    for(const t of [...FORT_BUILDABLE,...FORT_GATES])state.damageableLut[t]=1;
    // Modular building phase 1: room doors are gates.
    state.damageableLut[TileType.WoodDoor] = 1;
    state.damageableLut[TileType.StoneDoor] = 1;
    // Animal paddocks: a fence gate (fences are solid BREAKABLE_TILES already).
    state.damageableLut[TileType.FenceGate] = 1;
  }
  return state.damageableLut[t] === 1;
}
