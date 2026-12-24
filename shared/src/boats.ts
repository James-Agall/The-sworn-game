// Q4c boats and ships: the kinds, and the shores their yards stand on. The Dock builds the small boats on any river, lake
// or sea shore; the Shipyard builds the big ones on the coast. How they are made is in progression.ts (recipes).
import { TileType } from "./protocol.js";

export type BoatKind = "rowboat" | "fishingBoat" | "riverBarge" | "seaShip";
export const BOAT_KINDS: readonly BoatKind[] = ["rowboat", "fishingBoat", "riverBarge", "seaShip"];
// price: to buy in a port (gold); hire: a day with its crew.
export interface BoatDef { label: string; plural: string; hp: number; price: number; hire: number }
export const BOATS: Record<BoatKind, BoatDef> = {
  rowboat: { label: "Rowboat", plural: "Rowboats", hp: 60, price: 40, hire: 6 },
  fishingBoat: { label: "Fishing boat", plural: "Fishing boats", hp: 100, price: 90, hire: 12 },
  riverBarge: { label: "River barge", plural: "River barges", hp: 220, price: 260, hire: 30 },
  seaShip: { label: "Sea ship", plural: "Sea ships", hp: 400, price: 700, hire: 75 },
};
export const BOAT_HIRE_DAYS = 3;
// Q4c.2 the Boats tab of the Towns window: what a port offers, and the clan's boats.
export interface BoatOffer { kind: BoatKind; price: number; hire: number; days: number; noBuy?: string; noHire?: string }
export interface BoatRow { id: string; kind: BoatKind; x: number; y: number; near: string; hp: number; maxHp: number; hired?: { from: string; days: number } }
export const isBoatKind = (id: string): id is BoatKind => (BOAT_KINDS as readonly string[]).includes(id);

// Water must lie right beside the yard (the shore), and water deep enough for a hull within this many tiles.
export const BOAT_YARD_TILES: readonly TileType[] = [TileType.Dock, TileType.Shipyard];
export const YARD_DEEP_RADIUS_TILES = 3;
export const isBoatYard = (t: number) => (BOAT_YARD_TILES as readonly number[]).includes(t);
// Which waters a hull floats on: a big river's channel, a lake or the sea. A stream or a pond is too small.
export const isBoatWater = (t: number) => t === TileType.DeepWater || t === TileType.LakeWater || t === TileType.SeaWater;
