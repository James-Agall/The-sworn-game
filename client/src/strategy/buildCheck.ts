// Building from strategy view: why the hovered spot will not take the chosen building ("" = it should). Advisory
// only: the server decides (construction.ts) and says why it refused.
import { BUILD_COSTS, footprintOf, footprintPartOffsets } from "@colony/shared/buildings";
import { STRUCTURE_ORDER_RANGE_TILES } from "@colony/shared/structures";
import { TileType, isBridgeTile } from "@colony/shared/protocol";
import { bridgeSpanFrom } from "@colony/shared/bridgePieces";

export interface BuildSpot {
  tool: TileType;
  tx: number;
  ty: number;
  // -1 off the map.
  tileAt: (x: number, y: number) => number;
  // The hero and the clan's own Town Centers, in tiles.
  anchors: { x: number; y: number }[];
  stock: Partial<Record<string, number>>;
  locked: string[] | undefined;
  creative: boolean;
  // Wall, floor, furniture and zone tools follow their own ground rules: only the range is checked for them.
  rangeOnly: boolean;
}

export function inOrderRange(anchors: { x: number; y: number }[], tx: number, ty: number): boolean {
  return anchors.some((a) => Math.max(Math.abs(a.x - tx), Math.abs(a.y - ty)) <= STRUCTURE_ORDER_RANGE_TILES);
}

export const TOO_FAR_TEXT = `Too far: within ${STRUCTURE_ORDER_RANGE_TILES} tiles of your hero or a Town Center`;

export function buildProblem(s: BuildSpot): string {
  if (!inOrderRange(s.anchors, s.tx, s.ty)) return TOO_FAR_TEXT;
  if (s.rangeOnly || s.tool === TileType.Empty) return "";
  if (s.locked) return `Locked. Needs: ${s.locked.join(", ")}`;
  const here = s.tileAt(s.tx, s.ty);
  // The same building (or one of its other tiles) again is an upgrade: the server prices and checks that.
  if (here === s.tool || here === TileType.BuildingPart) return "";
  // Q3.0g: a bridge on water, bank to bank (the cost is per water tile of the span).
  if (isBridgeTile(s.tool)) {
    const span = bridgeSpanFrom(s.tileAt, s.tx, s.ty);
    if (!span.ok) return span.reason;
    if (s.creative) return "";
    const per = (BUILD_COSTS as Partial<Record<number, Record<string, number>>>)[s.tool] ?? {};
    const short = Object.entries(per).filter(([k, n]) => (s.stock[k] ?? 0) < n * span.tiles.length).map(([k, n]) => `${n * span.tiles.length} ${k}`);
    return short.length > 0 ? `Not enough: needs ${short.join(", ")}` : "";
  }
  const ground = s.tool === TileType.RockMinePost ? TileType.Rock : s.tool === TileType.IronMinePost ? TileType.IronOre
    : s.tool === TileType.Drawbridge ? TileType.Moat : TileType.Empty;
  // F20: a gate may stand on a road.
  if (here !== ground && !(s.tool === TileType.Gate && (here === TileType.Road || here === TileType.CobbleRoad))) {
    return ground === TileType.Rock ? "A Quarry goes on plain grey rock" : ground === TileType.IronOre ? "A Mine goes on an iron ore outcrop"
      : ground === TileType.Moat ? "A drawbridge goes on a moat" : "Something is in the way";
  }
  if (footprintPartOffsets(footprintOf(s.tool)).some(([dx, dy]) => s.tileAt(s.tx + dx, s.ty + dy) !== TileType.Empty)) {
    const fp = footprintOf(s.tool);
    return `Needs a clear ${fp.w}x${fp.h} block`;
  }
  if (s.creative) return "";
  const cost = (BUILD_COSTS as Partial<Record<number, Record<string, number>>>)[s.tool] ?? {};
  const short = Object.entries(cost).filter(([k, n]) => (s.stock[k] ?? 0) < n).map(([k, n]) => `${n} ${k}`);
  return short.length > 0 ? `Not enough: needs ${short.join(", ")}` : "";
}
