// The get-unstuck push must never take a hero anywhere they could not have walked. Run: `npx tsx unstick-rules-test.mts`.
import assert from "node:assert/strict";
import { TILE_SIZE, TileType } from "@colony/shared/protocol";
import { state } from "./src/state.ts";
import { tileIndex } from "./src/tiles.ts";
import { unstuckSpot } from "./src/pathfinding.ts";

const W = state.WORLD_TILES_X;
const reset = () => state.tiles.fill(TileType.Empty);
const set = (x: number, y: number, t: TileType) => (state.tiles[tileIndex(x, y)] = t);
const at = (t: number) => (t + 0.5) * TILE_SIZE;
const tileOf = (p: { x: number; y: number }) => ({ x: Math.floor(p.x / TILE_SIZE), y: Math.floor(p.y / TILE_SIZE) });

// A wall runs down x = 20; the hero is boxed in on its west side with a building over the edge of their body.
reset();
for (let y = 0; y < 60; y++) set(20, y, TileType.Wall);
set(19, 9, TileType.Wall); set(19, 11, TileType.Wall); set(18, 10, TileType.House);
let spot = unstuckSpot(at(19) - 8, at(10));
assert.ok(spot === null || tileOf(spot).x < 20, "never through the wall");
reset();
for (let y = 0; y < 60; y++) set(20, y, TileType.Rampart);
set(18, 10, TileType.House);
spot = unstuckSpot(at(19) - 8, at(10));
assert.ok(spot && tileOf(spot).x < 20, "never up onto a rampart from the ground");
// Finished around them: out of the whole footprint.
reset();
for (let y = 9; y <= 11; y++) for (let x = 9; x <= 11; x++) set(x, y, TileType.House);
spot = unstuckSpot(at(10), at(10));
assert.ok(spot && state.tiles[tileIndex(tileOf(spot).x, tileOf(spot).y)] === TileType.Empty, "out of a 3x3 building");
// Touching the map edge is not stuck.
reset();
assert.equal(unstuckSpot(W * TILE_SIZE - 10, at(10)), null);
console.log("PASS unstuck rules");
process.exit(0);
