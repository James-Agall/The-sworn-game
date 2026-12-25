// Q4c.10 locks: a Lock on the bank beside rapids takes boats round them. The whole run of white water beside it (as far as
// LOCK_REACH_TILES) is calm for every boat, big ones and other clans' too: no rocks, no current that carries it off, and
// a sea ship may pass. sailing.ts whiteAt asks here; waders still meet the rapids.
import { TileType, isWaterTile } from "@colony/shared/protocol";
import { waterFastAt } from "@colony/shared/water";
import { floats } from "./boats.js";
import { tileIndicesOf } from "./chunks.js";
import { LOCK_REACH_TILES } from "./constants.js";
import { state } from "./state.js";
import { tileAtOrNone } from "./tiles.js";
import { worldWater } from "./worldWater.js";

export const rapidsAt = (x: number, y: number) => !!worldWater && isWaterTile(tileAtOrNone(x, y)) && waterFastAt(worldWater, x + 0.5, y + 0.5);
// How far from the bank the white water may begin, and how much smooth water may lie between two parts of one run.
const BESIDE_TILES = 3, GAP_TILES = 4;

let from: readonly number[] | undefined, water: unknown;
const calm = new Set<number>();
export function lockCalms(tx: number, ty: number): boolean {
  const locks = tileIndicesOf(TileType.RiverLock);
  if (locks !== from || water !== worldWater) {
    from = locks; water = worldWater;
    calm.clear();
    for (const i of locks) takeRound(i % state.WORLD_TILES_X, Math.floor(i / state.WORLD_TILES_X));
  }
  return calm.size > 0 && calm.has(ty * state.WORLD_TILES_X + tx);
}
function takeRound(lx: number, ly: number) {
  const W = state.WORLD_TILES_X, gap = new Map<number, number>();
  for (let y = ly - BESIDE_TILES; y <= ly + BESIDE_TILES; y++) for (let x = lx - BESIDE_TILES; x <= lx + BESIDE_TILES; x++) if (rapidsAt(x, y)) gap.set(y * W + x, 0);
  const todo = [...gap.keys()];
  for (let k = 0; k < todo.length; k++) {
    const i = todo[k], x = i % W, y = Math.floor(i / W), g = gap.get(i)!;
    if (!g) calm.add(i);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy, n = ny * W + nx;
      if (Math.hypot(nx - lx, ny - ly) > LOCK_REACH_TILES || !isWaterTile(tileAtOrNone(nx, ny))) continue;
      const ng = rapidsAt(nx, ny) ? 0 : g + 1;
      if (ng > GAP_TILES || (gap.get(n) ?? Infinity) <= ng) continue;
      gap.set(n, ng); todo.push(n);
    }
  }
}
// Why a Lock cannot stand here, or "".
export function lockShoreProblem(tx: number, ty: number): string {
  let bank = false, white = false, deep = false;
  for (let y = ty - BESIDE_TILES; y <= ty + BESIDE_TILES; y++) for (let x = tx - BESIDE_TILES; x <= tx + BESIDE_TILES; x++) {
    if (!isWaterTile(tileAtOrNone(x, y))) continue;
    if (Math.max(Math.abs(x - tx), Math.abs(y - ty)) === 1) bank = true;
    if (rapidsAt(x, y)) { white = true; if (floats(x, y)) deep = true; }
  }
  if (!bank || !white) return "A Lock must stand on the bank of a river, right beside rapids";
  return deep ? "" : "These rapids are too small for any boat: a Lock belongs on a big river";
}
