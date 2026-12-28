// The looks of the boats and where their pictures lie in the sheets (art-sources/boats-raised-2026-12-27/render.mjs). No
// Pixi here, so the test can read it.
import type { BoatKind } from "@colony/shared/boats";

export type BoatLook = "rowboat" | "fishingBoat" | "fishingBoatSail" | "riverBarge" | "riverBargeCabin" | "seaShip" | "seaShipTwoMast" | "pirateShip";
type Cell = [w: number, h: number, originX: number, originY: number];
// cell / fight: one picture and the point of it that lies on the boat's place; deck: its height in the picture; sails: has a mast.
export interface LookDef { cell: Cell; fight: Cell; deck: number; sails: boolean; wake: BoatKind }
const SMALL: Cell = [132, 132, 66, 82], BARGE: Cell = [190, 190, 95, 118], SHIP: Cell = [256, 260, 128, 168];
const small = (deck: number, sails: boolean, wake: BoatKind): LookDef => ({ cell: SMALL, fight: [136, 120, 68, 80], deck, sails, wake });
const barge = (sails: boolean): LookDef => ({ cell: BARGE, fight: [240, 176, 120, 110], deck: 3.9, sails, wake: "riverBarge" });
const ship: LookDef = { cell: SHIP, fight: [300, 236, 150, 168], deck: 9, sails: true, wake: "seaShip" };
export const LOOKS: Record<BoatLook, LookDef> = {
  rowboat: small(1.9, false, "rowboat"), fishingBoat: small(3.9, true, "fishingBoat"), fishingBoatSail: small(3.9, true, "fishingBoat"),
  riverBarge: barge(false), riverBargeCabin: barge(true), seaShip: ship, seaShipTwoMast: ship, pirateShip: ship,
};
// How flat the water lies in the view (it is seen from 50 degrees).
export const PLANE = Math.sin((50 * Math.PI) / 180);

// Two looks to most kinds, for variety only: a boat keeps the one its id gives it. Pirates (clan -1) have their own.
const PAIRS: Record<BoatKind, [BoatLook, BoatLook]> = { rowboat: ["rowboat", "rowboat"], fishingBoat: ["fishingBoat", "fishingBoatSail"], riverBarge: ["riverBargeCabin", "riverBarge"], seaShip: ["seaShip", "seaShipTwoMast"] };
export const boatLook = (id: string, kind: BoatKind, clan: number): BoatLook => (clan < 0 ? "pirateShip" : PAIRS[kind][id.charCodeAt(id.length - 1) & 1]);
export const boatFrame = ([w, h]: Cell, i: number, cols: number): Cell => [(i % cols) * w, Math.floor(i / cols) * h, w, h];

// The ground of a boarding fight, in tiles along and across: as server/src/seaFight.ts DECK.
export const FIGHT_DECK: Record<BoatKind, [number, number]> = { rowboat: [2, 1], fishingBoat: [2, 1], riverBarge: [4, 2], seaShip: [5, 2] };
// Where planks lie between grappled hulls (px): two over each rail that a hull shares with the one above it.
export function gangplanks<T>(boats: { of: T; kind: BoatKind; x: number; y: number }[], tile = 32): Map<T, [number, number][]> {
  const out = new Map<T, [number, number][]>();
  for (const low of boats) for (const high of boats) {
    const [ll, lh] = FIGHT_DECK[low.kind], [hl, hh] = FIGHT_DECK[high.kind], edge = high.y + (hh * tile) / 2;
    if (low === high || Math.abs(low.y - (lh * tile) / 2 - edge) > tile / 4 || Math.abs(low.x - high.x) > tile) continue;
    const mid = ll < hl ? low.x : high.x, off = (Math.min(ll, hl) * tile) / 4;
    out.set(low.of, [[mid - off, edge], [mid + off, edge]]);
  }
  return out;
}
