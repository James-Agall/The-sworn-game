// Q3.0h long routes on a river-rich 1024 map. Generates real worlds in-process (no server, no saves) and asks the tile
// pathfinder (findPath, the budgeted far-trip A* of QUEUE-ENGINE E5) for 200 seeded pairs of towns at least 300 tiles
// apart, as a villager or the hero's army walks. A route not found is flooded for: no way there at all (a town walled
// in, a town on an island) is not the search's fault; a way there it did not find is. Prints the routes found, how many
// cross water (by bridge, ford or wading) and the search time: avg / p95 / max. Before the water overhaul (a42db6f4,
// worldgen 25, measured with this same file): see the Q3.0h commit.
//   cd server && npx tsx water-routes-1024-test.mts [pairs per seed]
import assert from 'node:assert/strict';
import { TileType, isRoadTile } from '../shared/src/protocol.js';
process.env.COLONY_PERF = '1';
// Written so it runs unchanged on the commit before the water overhaul (no isWaterTile, no StoneBridge there).
const T = TileType as unknown as Record<string, number>;
const WATER = new Set(['Water', 'DeepWater', 'LakeWater', 'SeaWater'].map(k => T[k]).filter(v => v !== undefined));
const BRIDGE = new Set(['RiverBridge', 'StoneBridge'].map(k => T[k]).filter(v => v !== undefined));
const { state, clans } = await import('./src/state.js');
const { withClan } = await import('./src/clans.js');
const { generateWorld, setWorldSize } = await import('./src/worldgen.js');
const { loadBuildingTemplates } = await import('./src/buildingTemplates.js');
const { loadSettlementTemplates } = await import('./src/settlementTemplates.js');
const { loadCampTemplates } = await import('./src/camps.js');
const { canStepTile, findPath, isWalkableTile, pathSearchStats } = await import('./src/pathfinding.js');
const regionWorld = await import('./src/regionWorld.js');

const SEEDS = [1, 2], PAIRS = Number(process.argv[2] ?? 100), MIN_APART = 300, REGION = 32;
const P95_MS = 60;
loadBuildingTemplates(); loadSettlementTemplates(); loadCampTemplates();
const log = console.log; console.log = () => {};
const times: number[] = [];
let asked = 0, found = 0, bridged = 0, waded = 0, noWay = 0, missed = 0;
const overBefore = pathSearchStats.budgetExceeded;
try {
  setWorldSize(1024);
  for (const seed of SEEDS) {
    await generateWorld(seed, fn => withClan(clans[0], fn));
    const W = state.WORLD_TILES_X, H = state.WORLD_TILES_Y, cities = regionWorld.generatedRegionPlan?.cities ?? [];
    // A town's spot: the road tile nearest its middle (city plans are in region cells), else the nearest walkable tile.
    const spot = (c: { x: number; y: number; w: number; h: number }) => {
      const cx = Math.round((c.x + c.w / 2) * REGION), cy = Math.round((c.y + c.h / 2) * REGION);
      let any: { x: number; y: number } | null = null;
      for (let r = 0; r < 60; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = cx + dx, y = cy + dy;
        if (!isWalkableTile(x, y)) continue;
        if (isRoadTile(state.tiles[y * W + x] as TileType)) return { x, y };
        any ??= { x, y };
      }
      return any;
    };
    const reachable = (s: { x: number; y: number }, g: { x: number; y: number }) => {
      const seen = new Uint8Array(W * H), goal = g.y * W + g.x, q = [s.y * W + s.x];
      seen[q[0]] = 1;
      for (let h = 0; h < q.length; h++) {
        if (q[h] === goal) return true;
        const x = q[h] % W, y = (q[h] - x) / W;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const n = (y + dy) * W + x + dx;
          if (!seen[n] && canStepTile(x, y, x + dx, y + dy)) { seen[n] = 1; q.push(n); }
        }
      }
      return false;
    };
    const spots = cities.map(spot).filter((s): s is { x: number; y: number } => !!s);
    let salt = seed * 7919;
    const rnd = () => (salt = (Math.imul(salt, 1664525) + 1013904223) >>> 0) / 4294967296;
    const pairs = new Set<string>();
    for (let tries = 0; pairs.size < PAIRS && tries < 100000; tries++) {
      const a = Math.floor(rnd() * spots.length), b = Math.floor(rnd() * spots.length), s = spots[a], g = spots[b];
      if (a === b || Math.abs(s.x - g.x) + Math.abs(s.y - g.y) < MIN_APART) continue;
      pairs.add(`${a},${b}`);
    }
    state.hostileMover = false;
    for (const k of pairs) {
      const [a, b] = k.split(',').map(Number);
      state.cycleTick += 10000;
      const t0 = performance.now(), path = findPath(spots[a], spots[b]);
      times.push(performance.now() - t0);
      asked++;
      if (path) {
        found++;
        if (path.some(p => BRIDGE.has(state.tiles[p.y * W + p.x]))) bridged++;
        if (path.some(p => WATER.has(state.tiles[p.y * W + p.x]))) waded++;
      } else if (reachable(spots[a], spots[b])) missed++;
      else noWay++;
    }
  }
} finally { console.log = log; }
times.sort((a, b) => a - b);
const avg = times.reduce((s, t) => s + t, 0) / times.length, p95 = times[Math.floor(times.length * 0.95)], max = times[times.length - 1];
log(`RESULT ${found}/${asked} long routes found (${bridged} over a bridge, ${waded} wading or by a ford); ${noWay} with no way there, ${missed} missed; ` +
  `${pathSearchStats.budgetExceeded - overBefore} over the search budget; search avg ${avg.toFixed(1)} ms, p95 ${p95.toFixed(1)} ms, max ${max.toFixed(1)} ms`);
assert.equal(missed, 0, `${missed} routes there are were not found`);
assert.ok(found >= asked * 0.8, `only ${found} of ${asked} long routes found`);
assert.ok(p95 <= P95_MS, `p95 ${p95.toFixed(1)} ms over ${P95_MS}`);
log('PASS long routes across a river-rich 1024 map are found within the search budget');
