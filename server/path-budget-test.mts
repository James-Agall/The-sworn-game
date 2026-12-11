// A search that runs out of node budget (large maps) is not run again every tick, even when it passed a gate.
import assert from "node:assert/strict";
import { TileType as T } from "@colony/shared/protocol";
process.env.COLONY_PERF = "1"; // count searches
const { state } = await import("./src/state.js");
const { findPath, pathSearchStats } = await import("./src/pathfinding.js");

const w = 512;
Object.assign(state, { WORLD_TILES_X: w, WORLD_TILES_Y: w, tiles: new Uint8Array(w * w), cycleTick: 1000 });
// The goal (400, 400) is walled in, and a gate stands beside the start, so the search is not path-cached.
for (let d = -1; d <= 1; d++) for (const [x, y] of [[400 + d, 399], [400 + d, 401], [399, 400 + d], [401, 400 + d]]) state.tiles[y * w + x] = T.Wall;
state.tiles[10 * w + 11] = T.Gate;
const searches = () => pathSearchStats.searches;
const ask = () => findPath({ x: 10, y: 10 }, { x: 400, y: 400 });

assert.equal(ask(), null);
const after = searches();
assert.ok(pathSearchStats.budgetExceeded >= 1, "the first search runs out of budget");
for (let i = 0; i < 50; i++) { state.cycleTick++; assert.equal(ask(), null); }
assert.equal(searches(), after, "remembered while fresh");
console.log("PASS an over-budget failure is remembered");

state.cycleTick += 200;
assert.equal(ask(), null);
assert.equal(searches(), after + 1, "tried again later");
console.log("PASS it is tried again later");

// A near goal is unaffected.
assert.ok(findPath({ x: 10, y: 10 }, { x: 10, y: 14 })?.length === 4);
console.log("PASS other paths still found");
