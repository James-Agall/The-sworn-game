// Q4c boats and ships: the kinds, and the shores their yards stand on. The Dock builds the small boats on any river, lake
// or sea shore; the Shipyard builds the big ones on the coast. How they are made is in progression.ts (recipes).
import { TileType } from "./protocol.js";

export type BoatKind = "rowboat" | "fishingBoat" | "riverBarge" | "seaShip";
export const BOAT_KINDS: readonly BoatKind[] = ["rowboat", "fishingBoat", "riverBarge", "seaShip"];
// price: to buy in a port (gold); hire: a day with its crew.
export interface BoatDef { label: string; plural: string; hp: number; price: number; hire: number;
  // Q4c.3 speed: tiles a second on still water; rapids: the chance of striking a rock per tile of white water (0: a hull too big
  // for rapids); hold: goods it carries; seats: people it carries (Q4c.4);
  // crew: the hands it needs besides (Q4c.8).
  speed: number; rapids: number; hold: number; seats: number; crew: number }
export const BOATS: Record<BoatKind, BoatDef> = {
  rowboat: { label: "Rowboat", plural: "Rowboats", hp: 60, price: 40, hire: 6, speed: 4.2, rapids: 0.05, hold: 30, seats: 4, crew: 1 },
  fishingBoat: { label: "Fishing boat", plural: "Fishing boats", hp: 100, price: 90, hire: 12, speed: 4, rapids: 0.05, hold: 60, seats: 6, crew: 2 },
  riverBarge: { label: "River barge", plural: "River barges", hp: 220, price: 260, hire: 30, speed: 4, rapids: 0.08, hold: 400, seats: 24, crew: 4 },
  seaShip: { label: "Sea ship", plural: "Sea ships", hp: 400, price: 700, hire: 75, speed: 6, rapids: 0, hold: 800, seats: 60, crew: 10 },
};
export const BOAT_HIRE_DAYS = 3;
// Q4c.8 one boat of the clan in the party screen: its crew (0: laid up), what they cost a day, dawns gone without, fish brought in.
export interface BoatFleetRow { id: string; kind: BoatKind; crew: number; food: number; wages: number; hired?: true; unpaid?: number; unfed?: number; fish?: number }
// Q4c.2 the Boats tab of the Towns window: what a port offers, and the clan's boats.
export interface BoatOffer { kind: BoatKind; price: number; hire: number; days: number; noBuy?: string; noHire?: string }
export interface BoatRow { id: string; kind: BoatKind; x: number; y: number; near: string; hp: number; maxHp: number; hired?: { from: string; days: number };
  // What it is doing ("Moored", "Bound for Ashwick"), and why it cannot be sent now.
  state: string; blocked?: string; laidUp?: true; ferry?: true; trade?: "out" | "sell" | "back"; cargo?: string }
// Q4c.4 besides the harbours, a boat may be sent straight over the water, or run as a ferry there.
export const FAR_BANK = "the far bank";
export const isBoatKind = (id: string): id is BoatKind => (BOAT_KINDS as readonly string[]).includes(id);

// Water must lie right beside the yard (the shore), and water deep enough for a hull within this many tiles.
export const BOAT_YARD_TILES: readonly TileType[] = [TileType.Dock, TileType.Shipyard];
export const YARD_DEEP_RADIUS_TILES = 3;
export const isBoatYard = (t: number) => (BOAT_YARD_TILES as readonly number[]).includes(t);
// The current helps a boat along and holds it back: x the speed by the heading (hx, hy) against the flow. White water is
// fast going down, and a hard pull going up.
export const CURRENT_HELP = 0.4, RAPIDS_DOWN = 1.2, RAPIDS_UP = 0.75;
export function sailSpeed(kind: BoatKind, flow: readonly [number, number], hx: number, hy: number, white = false): number {
  const f = Math.hypot(flow[0], flow[1]), h = Math.hypot(hx, hy), along = f && h ? (flow[0] * hx + flow[1] * hy) / (f * h) : 0;
  return BOATS[kind].speed * (1 + along * (white ? (along > 0 ? RAPIDS_DOWN : RAPIDS_UP) : CURRENT_HELP));
}
// Which waters a hull floats on: a big river's channel, a lake or the sea. A stream or a pond is too small.
export const isBoatWater = (t: number) => t === TileType.DeepWater || t === TileType.LakeWater || t === TileType.SeaWater;
