// Q7b.33: the healer's tent of a camp of the clan's by the hero, while it stands and works: the wounded can be tended there.
import { TileType } from "@colony/shared/protocol";
import { CAMP_NEAR_TILES } from "./constants.js";
import { HALF_X, HALF_Y, PLAN, works } from "./hostCampData.js";
import { state } from "./state.js";
import { tileIndex, tileOfPixel } from "./tiles.js";
import type { Player } from "./types.js";

const HEALER_TILES = PLAN.flatMap((row, j) => [...row].flatMap((ch, i) => (ch === "h" ? [{ dx: i - HALF_X, dy: j - HALF_Y }] : [])));
export function healerTentNear(p: Player, reach = CAMP_NEAR_TILES): { tx: number; ty: number } | undefined {
  if (p.interior || p.onRoad) return undefined;
  const at = tileOfPixel(p.x, p.y);
  return (state.progress.hostCamps ?? []).filter((c) => works(c, "healer")).flatMap((c) => HEALER_TILES.map((h) => ({ tx: c.x + h.dx, ty: c.y + h.dy })))
    .filter((t) => state.tiles[tileIndex(t.tx, t.ty)] === TileType.Tent && Math.hypot(t.tx - at.x, t.ty - at.y) <= reach)
    .sort((a, b) => Math.hypot(a.tx - at.x, a.ty - at.y) - Math.hypot(b.tx - at.x, b.ty - at.y))[0];
}
