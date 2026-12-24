// Work fields: stations that belong together, so one worker can cover several of them while the village is small
// (PLAN-MULTI-STATION-WORKERS-2026-12-08.md).
import { TileType } from "./protocol.js";

export type FieldId = "metal" | "pottery" | "wood" | "livestock" | "bread" | "preserving" | "fine";
export const WORK_FIELDS: Record<FieldId, { label: string; worker: string; tiles: TileType[] }> = {
  metal: { label: "Metal", worker: "Metalworker", tiles: [TileType.CharcoalBurner, TileType.StampMill, TileType.Bloomery, TileType.Blacksmith] },
  pottery: { label: "Pottery and masonry", worker: "Potter and mason", tiles: [TileType.ClayPit, TileType.Kiln, TileType.MasonsYard] },
  wood: { label: "Wood", worker: "Woodwright", tiles: [TileType.LumberjackPost, TileType.CarpentersShop, TileType.Dock, TileType.Shipyard] },
  livestock: { label: "Livestock", worker: "Shepherd", tiles: [TileType.ChickenCoop, TileType.LivestockBarn, TileType.PigSty, TileType.SheepPen, TileType.Pasture, TileType.PigPasture, TileType.WoolFarm] },
  bread: { label: "Bread and drink", worker: "Victualler", tiles: [TileType.Mill, TileType.Bakery, TileType.Brewery] },
  preserving: { label: "Preserving and dairy", worker: "Larderer", tiles: [TileType.SaltWorks, TileType.Smokehouse, TileType.Dairy] },
  fine: { label: "Fine goods", worker: "Fine crafter", tiles: [TileType.Glassworks, TileType.Mint, TileType.LuxuryWorkshop] },
};
export const ROUND_MAX = 3;          // stations one worker can cover
export const ROUND_RANGE_TILES = 30; // every station on a round is within this of every other

const BY_TILE = new Map<number, FieldId>((Object.entries(WORK_FIELDS) as [FieldId, { tiles: TileType[] }][]).flatMap(([id, f]) => f.tiles.map((t) => [t, id] as [number, FieldId])));
export const fieldOf = (tile: number): FieldId | undefined => BY_TILE.get(tile);
