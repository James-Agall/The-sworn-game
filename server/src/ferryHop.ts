// Q4c.4 the hop of a path over a ferry (ferries.ts): a leaf, so that pathfinding.ts can plan and wait for one without importing
// the boats. A path crosses as two landings that are not neighbours, one after the other.
import type { TileCoord } from "./types.js";
export const ferryHop = {
  // A way from start to goal by a ferry of the acting clan, given the search on foot; null: there is none.
  path: (_start: TileCoord, _goal: TileCoord, _walk: (a: TileCoord, b: TileCoord) => TileCoord[] | null): TileCoord[] | null => null,
  // Has the acting clan any ferry?
  running: (): boolean => false,
  // Worth asking `path` though there is a way on foot of this many tiles?
  shorter: (_start: TileCoord, _goal: TileCoord, _walked: number): boolean => false,
  // The way is for a cart (wagons.ts): only a boat that can take one will do.
  wagon: false,
  // `who` stands at a landing with the far one next on its path: it waits for the boat. False: no ferry runs there now.
  wait: (_who: { x: number; y: number; path: TileCoord[] }, _to: TileCoord): boolean => false,
};
const apart = (a: TileCoord, b: TileCoord) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > 2;
// Whether a path crosses by ferry.
export const hasHop = (path: TileCoord[]): boolean => path.some((t, i) => i > 0 && apart(t, path[i - 1]));
// The next step is over the water (in a crowd at the landing, near it will do): true while the walker waits for the ferry.
export function atFerry(who: { x: number; y: number; path: TileCoord[] }, tile: number): boolean {
  const [a, z] = who.path, here = { x: Math.floor(who.x / tile), y: Math.floor(who.y / tile) };
  if (z && apart(a, z) && Math.hypot(who.x / tile - a.x - 0.5, who.y / tile - a.y - 0.5) < 2.5 && ferryHop.wait(who, z)) { who.path.shift(); return true; }
  return apart(here, a) && ferryHop.wait(who, a);
}
