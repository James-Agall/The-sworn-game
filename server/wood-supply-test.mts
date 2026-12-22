// Q3.6 wood supply: one lumberjack's wood per game day (simulated in-process, seeded) against what one builder spends
// per game day (from the build costs and build times). In-process on a hand-made map, no server.
//   cd server && npx tsx wood-supply-test.mts          (prints the numbers; asserts the balance)
import assert from "node:assert/strict";
import { TileType as T, TILE_SIZE, TICK_RATE } from "@colony/shared/protocol";
import { BUILD_COSTS } from "@colony/shared/buildings";
import { GAME_DAY_TICKS, DAY_TICKS } from "./src/constants.js";
import { buildingHp, colonists, hearths, mobs, players, respawnQueue, state } from "./src/state.js";
import { markTileRegistryStale, setTile } from "./src/chunks.js";
import { newPerson, spawnColonistForPost, updateColonist } from "./src/colonists.js";
import { buildTicksFor } from "./src/construction.js";

const W = 80, H = 60, TCX = 40, TCY = 30, PX = 20, PY = 30, DAYS = 3;
let seed = 12345;
Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

state.WORLD_TILES_X = W; state.WORLD_TILES_Y = H; state.worldWidth = W * TILE_SIZE; state.worldHeight = H * TILE_SIZE;
state.tiles = new Uint8Array(W * H); state.biomes = new Uint8Array(W * H);
state.cellHead = new Int32Array(W * H).fill(-1); state.cellNext = new Int32Array(64);
state.siteGrounds = new Uint8Array(W * H); state.hostileMover = false; state.seasonsOff = true;
state.routeCost = new Float64Array(W * H);
colonists.clear(); mobs.clear(); players.clear(); hearths.clear(); buildingHp.clear(); respawnQueue.length = 0;
markTileRegistryStale();
state.townCenters = [{ x: TCX, y: TCY, level: 1, hp: 1000 } as any];
setTile(TCY * W + TCX, T.TownCenter);
setTile(PY * W + PX, T.LumberjackPost);
state.buildingTargetsDirty = true;
state.cycleTick = 10 * GAME_DAY_TICKS + 100;
state.stock.wood = 0;
// A ring of trees (every free tile 3..6 tiles from the post; sizes come from the tile hash as in the real world).
const trees = () => { for (let y = PY - 6; y <= PY + 6; y++) for (let x = PX - 6; x <= PX + 6; x++) {
  const d = Math.max(Math.abs(x - PX), Math.abs(y - PY)); if (d >= 3 && d <= 6 && state.tiles[y * W + x] === T.Empty) setTile(y * W + x, T.Tree); } };
trees();
const c = spawnColonistForPost(PX, PY, "lumberjack");
c.person = newPerson("start", -1000);
c.x = (PX + 0.5) * TILE_SIZE; c.y = (PY + 1.5) * TILE_SIZE;
const log = console.log; console.log = () => {};
for (let i = 0; i < DAYS * GAME_DAY_TICKS; i++) {
  state.cycleTick++;
  updateColonist(c, 1 / TICK_RATE);
  if (i % (TICK_RATE * 60) === 0) trees(); // regrowth keeps the ring full: this measures the worker, not the forest
}
console.log = log;
const woodPerDay = state.stock.wood / DAYS;

// One builder at rate 1, working all daylight (DAY_TICKS): wood spent per day on one kind of building.
const perDay = (t: T, level = 1) => (BUILD_COSTS[t]?.wood ?? 0) / (buildTicksFor(t, level) / TICK_RATE) * (DAY_TICKS / TICK_RATE);
const house = perDay(T.House), wall = perDay(T.Wall), mixed = (house + wall) / 2;
console.log(`lumberjack: ${woodPerDay.toFixed(1)} wood per game day (${DAYS} days, seeded)`);
console.log(`builder at full speed, building flat out: house ${house.toFixed(0)}, wall ${wall.toFixed(0)}, mix ${mixed.toFixed(0)} wood per game day`);
console.log(`one lumberjack keeps one builder busy ${(100 * woodPerDay / mixed).toFixed(1)}% of the time (house/wall mix)`);
assert.ok(woodPerDay > 0, "the lumberjack cuts wood");
assert.ok(woodPerDay >= 0.4 * mixed, `one lumberjack feeds a builder at least 40% of flat-out (${woodPerDay.toFixed(0)} vs ${mixed.toFixed(0)})`);
assert.ok(woodPerDay >= 2 * 124 * 0.95, "about twice the wood a day it cut before Q3.6 (124 under the runner, 138 raw)");
console.log("PASS wood supply");
