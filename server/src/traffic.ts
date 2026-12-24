// Q4.14: where a clan's people walk (the road traffic overlay): steps onto each tile, halved every game day. Not saved.
import { state } from "./state.js";
import { gameDay } from "./today.js";

const steps = new Map<number, Map<number, number>>();
let day = -1;
let world: Uint8Array | null = null;

function roll() {
  if (world !== state.tiles) {
    world = state.tiles;
    steps.clear();
    day = gameDay();
  }
  for (const d = gameDay(); day < d; day++) {
    if (steps.size === 0) { day = d; break; }
    for (const [clan, m] of steps) {
      for (const [i, n] of m) if (n < 2) m.delete(i); else m.set(i, n / 2);
      if (!m.size) steps.delete(clan);
    }
  }
}
export function noteStep(clan: number, x: number, y: number) {
  if (world !== state.tiles || day !== gameDay()) roll();
  let m = steps.get(clan);
  if (!m) steps.set(clan, (m = new Map()));
  const i = y * state.WORLD_TILES_X + x;
  m.set(i, (m.get(i) ?? 0) + 1);
}
// The clan's busiest tiles, busiest first.
export function busiestTiles(clan: number, max: number): { x: number; y: number; n: number }[] {
  roll();
  return Array.from(steps.get(clan) ?? []).sort((a, b) => b[1] - a[1]).slice(0, max)
    .map(([i, n]) => ({ x: i % state.WORLD_TILES_X, y: Math.floor(i / state.WORLD_TILES_X), n }));
}
