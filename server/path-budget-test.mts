// Searches that cannot succeed must not stall ticks on large maps: a failure is remembered, retries are spread out and
// back off, a sealed-off goal is found out cheaply, and the routes found are the quickest (roads, swamps).
import assert from "node:assert/strict";
import { Biome, TileType as T } from "@colony/shared/protocol";
process.env.COLONY_PERF = "1"; // count searches
const { state } = await import("./src/state.js");
const { setTile } = await import("./src/chunks.js");
const { canStepTile, findPath, pathSearchStats } = await import("./src/pathfinding.js");

const map = (w: number) => Object.assign(state, { WORLD_TILES_X: w, WORLD_TILES_Y: w, tiles: new Uint8Array(w * w), biomes: new Uint8Array(w * w), cycleTick: 1000 });
const searches = () => pathSearchStats.searches;
const over = () => pathSearchStats.budgetExceeded;

// Right across a large map of open ground, and round a long wall with one gap far off the line.
let w = 1024;
map(w);
let looked = pathSearchStats.visited;
assert.equal(findPath({ x: 5, y: 5 }, { x: 1000, y: 900 })?.length, 995 + 895);
assert.ok(pathSearchStats.visited - looked < 10000, `looked at ${pathSearchStats.visited - looked} tiles`);
for (let y = 0; y < w; y++) if (y !== 700) state.tiles[y * w + 500] = T.Wall;
state.cycleTick += 5000;
assert.ok(findPath({ x: 400, y: 600 }, { x: 600, y: 590 }), "round the wall, through its gap");
console.log("PASS goals far across a large map are found");

// A wall right across the map: no way there, but more tiles on this side than the budget allows. The gate beside the
// start keeps the search out of the path cache.
w = 512;
map(w);
state.tiles[10 * w + 11] = T.Gate;
for (let y = 0; y < w; y++) state.tiles[y * w + 400] = T.Wall;
const far = (y = 10) => findPath({ x: 10, y }, { x: 500, y: 500 });
assert.equal(far(), null);
assert.equal(over(), 1, "the first search runs out of budget");
let n = searches();
for (let i = 0; i < 50; i++) { state.cycleTick++; assert.equal(far(), null); }
assert.equal(searches(), n, "remembered while fresh");
console.log("PASS an over-budget failure is remembered");

state.cycleTick += 200;
assert.equal(far(), null);
assert.equal(searches(), n + 1, "tried again later");
state.cycleTick += 300;
assert.equal(far(), null);
assert.equal(searches(), n + 1, "the second wait is longer");
state.cycleTick += 101;
assert.equal(far(), null);
assert.equal(searches(), n + 2, "and then it is tried again");
console.log("PASS it is tried again later, less and less often");

// Several units that failed in the same tick do not all search again in one tick.
for (let y = 20; y < 28; y++) assert.equal(far(y), null);
state.cycleTick += 200;
for (let t = 0; t < 8; t++) {
  n = searches();
  for (let y = 20; y < 28; y++) assert.equal(far(y), null);
  assert.ok(searches() - n <= 1, "one retry a tick");
  state.cycleTick++;
}
console.log("PASS retries are spread over ticks");

// Walled in: found out from the goal's side, without flooding the budget.
map(w);
state.tiles[10 * w + 11] = T.Gate;
const ring: number[] = [];
for (let d = -1; d <= 1; d++) for (const [x, y] of [[400 + d, 399], [400 + d, 401], [399, 400 + d], [401, 400 + d]]) ring.push(y * w + x);
for (const i of ring) state.tiles[i] = T.Wall;
const before = over();
const visited = pathSearchStats.visited;
assert.equal(findPath({ x: 10, y: 10 }, { x: 400, y: 400 }), null);
assert.equal(over(), before);
assert.ok(pathSearchStats.visited - visited < 5000, `looked at ${pathSearchStats.visited - visited} tiles`);
// With no gate near either end the answer could be cached: it must not outlive the wall.
state.cycleTick += 5000;
const beside = () => findPath({ x: 340, y: 400 }, { x: 400, y: 400 });
assert.equal(beside(), null);
setTile(400 * w + 399, 0 as T);
state.cycleTick += 200;
assert.ok(beside(), "the wall came down: searched again, not answered from the cache");
console.log("PASS a sealed-off goal is found out cheaply, and opens when the wall does");

assert.ok(findPath({ x: 10, y: 10 }, { x: 10, y: 14 })?.length === 4);
console.log("PASS other paths still found");

// Roads are quicker for the colony's people, not for mobs; swamp is slower for everyone.
map(64);
w = 64;
for (let x = 5; x <= 45; x++) state.tiles[22 * w + x] = T.Road;
const ways = () => findPath({ x: 5, y: 20 }, { x: 45, y: 24 })!;
const onRoad = (p: { x: number; y: number }[]) => p.filter((t) => state.tiles[t.y * w + t.x] === T.Road).length;
assert.ok(ways().length === 44 && onRoad(ways()) >= 35, `${onRoad(ways())} tiles on the road`);
state.hostileMover = true;
assert.ok(onRoad(ways()) < 35, "a mob has no reason to use it");
state.hostileMover = false;
map(64);
for (let y = 10; y < 40; y++) for (let x = 20; x < 30; x++) state.biomes[y * w + x] = Biome.Swamp;
const dry = findPath({ x: 18, y: 10 }, { x: 32, y: 10 })!;
assert.ok(dry.every((t) => state.biomes[t.y * w + t.x] !== Biome.Swamp) && dry.length === 16, "one tile up and round beats ten through a swamp");
console.log("PASS roads are preferred and swamps avoided when that is quicker");

// Random maps of walls, ramparts, ladders and gates: the same length of route, or none, as a plain full search.
let seed = 7;
const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
w = 140;
let routes = 0, none = 0;
const sealedBefore = pathSearchStats.searches;
for (let round = 0; round < 40; round++) {
  map(w);
  state.cycleTick += round * 5000;
  for (let i = 0; i < w * w; i++) if (rnd() < 0.3) state.tiles[i] = [T.Wall, T.Wall, T.Wall, T.Rampart, T.WallLadder, T.SeaWater][Math.floor(rnd() * 6)];
  for (let k = 0; k < 25; k++) {
    const s = { x: Math.floor(rnd() * w), y: Math.floor(rnd() * w) }, g = { x: Math.floor(rnd() * w), y: Math.floor(rnd() * w) };
    const dist = new Int32Array(w * w).fill(-1), q = [s.y * w + s.x];
    dist[q[0]] = 0;
    for (let h = 0; h < q.length; h++) {
      const x = q[h] % w, y = Math.floor(q[h] / w);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const i = (y + dy) * w + x + dx;
        if (canStepTile(x, y, x + dx, y + dy) && dist[i] < 0) { dist[i] = dist[q[h]] + 1; q.push(i); }
      }
    }
    const want = dist[g.y * w + g.x];
    const got = findPath(s, g);
    // Exactly the shortest up to 150 tiles; a little longer is allowed beyond that.
    const near = Math.abs(s.x - g.x) + Math.abs(s.y - g.y) <= 150;
    assert.ok(got && want >= 0 ? got.length >= want && got.length <= (near ? want : want * 1.15) : !got && want < 0, `round ${round}: ${JSON.stringify([s, g])} ${got?.length} for ${want}`);
    want < 0 ? none++ : routes++;
  }
}
assert.ok(routes > 100 && none > 100 && pathSearchStats.searches > sealedBefore);
console.log(`PASS as good as a full search on random maps (${routes} found, ${none} impossible)`);
