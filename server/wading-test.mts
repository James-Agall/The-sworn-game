// Q3.0f crossing water. Generates a real world in-process (seed 1 at 512, no server, no saves) and checks: a unit
// wades across a small river and across a big river's ford, slower than on land; deep water (a big river's channel, a
// lake's middle, the sea) is refused to walking and to paths; wading upstream is slower than downstream; white water
// carries a wader downstream and hurts a little, never below its floor.
//   cd server && npx tsx wading-test.mts
import assert from 'node:assert/strict';
import { TICK_RATE, TILE_SIZE, TileType, isBridgeTile, isWaterTile } from '../shared/src/protocol.js';
import { WATER_CELL, WaterDepth, WaterKind, WADE_DOWNSTREAM, WADE_UPSTREAM, WHITE_WATER_HP_FLOOR, fordAt, waterCellKind, waterDepthAt, waterFastAt, waterFlowAt } from '../shared/src/water.js';
import { state, clans, mobs } from './src/state.js';
import { withClan } from './src/clans.js';
import { generateWorld, setWorldSize } from './src/worldgen.js';
import { generatedRegionPlan } from './src/regionWorld.js';
import { WORLDGEN_VERSION } from './src/worldbase.js';
import { loadBuildingTemplates } from './src/buildingTemplates.js';
import { loadSettlementTemplates } from './src/settlementTemplates.js';
import { loadCampTemplates } from './src/camps.js';
import { advanceAlongPath, collidesAt, findPath, isWalkableTile } from './src/pathfinding.js';
import { biomeSpeedMultiplier } from './src/groundSpeed.js';
import { updateWhiteWater } from './src/wading.js';
import type { Mob, TileCoord } from './src/types.js';

loadBuildingTemplates(); loadSettlementTemplates(); loadCampTemplates();
const log = console.log; console.log = () => {};
try {
  setWorldSize(512);
  await generateWorld(1, fn => withClan(clans[0], fn), WORLDGEN_VERSION);
  const W = state.WORLD_TILES_X, H = state.WORLD_TILES_Y, water = generatedRegionPlan!.water!;
  const at = (x: number, y: number) => x < 0 || y < 0 || x >= W || y >= H ? -1 : state.tiles[y * W + x];
  const depth = (x: number, y: number) => waterDepthAt(at, x, y, water);
  const centre = (t: TileCoord) => ({ x: (t.x + .5) * TILE_SIZE, y: (t.y + .5) * TILE_SIZE });
  const bridgeNear = (x: number, y: number, r: number) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (isBridgeTile(at(x + dx, y + dy))) return true; return false; };
  // Walks a path at `speed` px/s and returns the seconds it took.
  const walk = (from: TileCoord, path: TileCoord[], speed = 100) => {
    const e = { ...centre(from), path: path.map(p => ({ ...p })) };
    let ticks = 0;
    while (e.path.length && ticks < 20 * TICK_RATE) { advanceAlongPath(e, 1 / TICK_RATE, speed); ticks++; }
    assert.equal(e.path.length, 0, 'the walk reaches its end');
    return ticks / TICK_RATE;
  };
  // Seconds a path takes per tile.
  const pace = (from: TileCoord, path: TileCoord[]) => walk(from, path) / path.length;
  // A plain stretch of land to compare with: a straight row of 6 open tiles.
  let land: { from: TileCoord; path: TileCoord[] } | undefined;
  for (let y = 40; y < H - 40 && !land; y += 7) for (let x = 40; x < W - 40 && !land; x += 7) {
    const row = Array.from({ length: 7 }, (_, k) => ({ x: x + k, y }));
    if (row.every(t => at(t.x, t.y) === TileType.Empty && state.biomes[t.y * W + t.x] === 0)) land = { from: row[0], path: row.slice(1) };
  }
  assert(land, 'a stretch of open plain');
  const landPace = pace(land.from, land.path);

  // 1. A small river: land, 1-4 tiles of planned river water (no bridge near), land, along a row or a column.
  let small: { from: TileCoord; to: TileCoord } | undefined;
  for (let y = 4; y < H - 4 && !small; y++) for (let x = 4; x < W - 4 && !small; x++) {
    if (at(x, y) !== TileType.Water || waterCellKind(water, Math.floor(x / WATER_CELL), Math.floor(y / WATER_CELL)) < WaterKind.Stream || bridgeNear(x, y, 12)) continue;
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      if (small || isWaterTile(at(x - dx, y - dy)) || at(x - dx, y - dy) !== TileType.Empty) continue;
      // Q3.0h: water on both sides of where the line goes in, so the river is not a step round (a path would walk that).
      if (!isWaterTile(at(x + dy, y + dx)) || !isWaterTile(at(x - dy, y - dx))) continue;
      let k = 0; while (k < 5 && at(x + dx * k, y + dy * k) === TileType.Water) k++;
      if (k >= 1 && k <= 4 && at(x + dx * k, y + dy * k) === TileType.Empty) small = { from: { x: x - dx, y: y - dy }, to: { x: x + dx * k, y: y + dy * k } };
    }
  }
  assert(small, 'a small river with open banks');
  for (let t = { ...small.from }; t.x !== small.to.x || t.y !== small.to.y; t = { x: t.x + Math.sign(small.to.x - t.x), y: t.y + Math.sign(small.to.y - t.y) })
    if (isWaterTile(at(t.x, t.y))) { assert.equal(depth(t.x, t.y), WaterDepth.Shallow, 'a small river is shallow all across'); assert(isWalkableTile(t.x, t.y), 'and can be walked'); }
  const smallPath = findPath(small.from, small.to);
  assert(smallPath && smallPath.some(t => at(t.x, t.y) === TileType.Water), 'a path wades the small river');
  const smallPace = pace(small.from, smallPath);
  assert(smallPace > landPace * 1.2, `wading the small river is slow (${smallPace.toFixed(3)} s a tile, land ${landPace.toFixed(3)})`);

  // 2. A ford: the head of a big river, waded from bank to bank across the current.
  let ford: { from: TileCoord; to: TileCoord } | undefined;
  let fords = 0;
  for (let y = 2; y < H - 2 && !ford; y++) for (let x = 2; x < W - 2 && !ford; x++) {
    if (at(x, y) !== TileType.DeepWater || !fordAt(water, x + .5, y + .5)) continue;
    fords++;
    const [fx, fy] = waterFlowAt(water, x + .5, y + .5), px = -fy, py = fx;
    const bankOf = (s: number) => { for (let k = 1; k < 10; k++) { const t = { x: x + Math.round(px * k * s / Math.hypot(px, py)), y: y + Math.round(py * k * s / Math.hypot(px, py)) }; if (!isWaterTile(at(t.x, t.y))) return at(t.x, t.y) === TileType.Empty ? t : undefined; } return undefined; };
    const a = bankOf(1), b = bankOf(-1);
    if (a && b && !bridgeNear(x, y, 10)) ford = { from: a, to: b };
  }
  assert(ford, `a big river's ford with open banks (${fords} ford tiles seen)`);
  const fordPath = findPath(ford.from, ford.to);
  assert(fordPath && fordPath.some(t => at(t.x, t.y) === TileType.DeepWater), 'a path wades the ford');
  assert(fordPath.length < 20, `the way over the ford is short (${fordPath.length} tiles)`);
  const fordPace = pace(ford.from, fordPath);
  assert(fordPace > landPace * 1.2, `wading the ford is slow (${fordPace.toFixed(3)} s a tile)`);

  // 3. Deep water is refused: a big river's channel away from its ford, a lake's middle, the sea.
  const deepOf = (tile: TileType) => { for (let i = 0; i < W * H; i++) if (state.tiles[i] === tile && depth(i % W, Math.floor(i / W)) === WaterDepth.Deep) return { x: i % W, y: Math.floor(i / W) }; return undefined; };
  for (const tile of [TileType.DeepWater, TileType.LakeWater, TileType.SeaWater]) {
    const d = deepOf(tile);
    assert(d, `deep ${TileType[tile]} exists`);
    assert(!isWalkableTile(d.x, d.y), `deep ${TileType[tile]} cannot be walked`);
    assert(collidesAt(centre(d).x, centre(d).y), `a hero cannot stand in deep ${TileType[tile]}`);
    assert.equal(findPath(land.from, d), null, `no path ends in deep ${TileType[tile]}`);
  }
  // A big river's edge is a shallow band, its channel deep.
  let edge = 0, channel = 0;
  for (let i = 0; i < W * H; i++) if (state.tiles[i] === TileType.DeepWater && !fordAt(water, i % W + .5, Math.floor(i / W) + .5)) depth(i % W, Math.floor(i / W)) === WaterDepth.Shallow ? edge++ : channel++;
  assert(edge > 100 && channel > 100, `big rivers: a shallow edge (${edge} tiles) and a deep channel (${channel})`);

  // 4. Upstream is slower than downstream: one tile of river water along its current, walked both ways.
  let reach: { a: TileCoord; b: TileCoord } | undefined;
  for (let i = 0; i < W * H && !reach; i++) {
    const x = i % W, y = Math.floor(i / W);
    if (at(x, y) !== TileType.Water || depth(x, y) !== WaterDepth.Shallow || waterFastAt(water, x + .5, y + .5)) continue;
    const [fx, fy] = waterFlowAt(water, x + .5, y + .5);
    if (!fx === !fy) continue; // a straight (not diagonal) current
    if (at(x + fx, y + fy) === TileType.Water && isWalkableTile(x + fx, y + fy)) reach = { a: { x, y }, b: { x: x + fx, y: y + fy } };
  }
  assert(reach, 'a straight stretch of river');
  const down = walk(reach.a, [reach.b]), up = walk(reach.b, [reach.a]);
  assert(up > down * 1.4, `upstream (${up.toFixed(2)} s) is slower than downstream (${down.toFixed(2)} s)`);
  const ra = centre(reach.a), [fx, fy] = waterFlowAt(water, reach.a.x + .5, reach.a.y + .5);
  assert(Math.abs(biomeSpeedMultiplier(ra.x, ra.y, fx, fy) - WADE_DOWNSTREAM) < 1e-9 && Math.abs(biomeSpeedMultiplier(ra.x, ra.y, -fx, -fy) - WADE_UPSTREAM) < 1e-9, 'with / against the current');

  // 5. White water: a wader drifts downstream and takes a little damage, never below the floor.
  let rapid: TileCoord | undefined;
  for (let i = 0; i < W * H && !rapid; i++) {
    const x = i % W, y = Math.floor(i / W);
    if (isWaterTile(at(x, y)) && isWalkableTile(x, y) && waterFastAt(water, x + .5, y + .5)) {
      const [gx, gy] = waterFlowAt(water, x + .5, y + .5);
      if ((gx || gy) && isWalkableTile(x + gx, y + gy)) rapid = { x, y };
    }
  }
  assert(rapid, 'wadeable white water');
  const [gx, gy] = waterFlowAt(water, rapid.x + .5, rapid.y + .5);
  const start = centre(rapid), wader = { id: 'wader', ...start, hp: 40, maxHp: 40 } as unknown as Mob;
  mobs.clear(); mobs.set(wader.id, wader);
  for (let t = 1; t <= 3 * TICK_RATE; t++) updateWhiteWater(1 / TICK_RATE, t);
  const drift = ((wader.x - start.x) * gx + (wader.y - start.y) * gy) / Math.hypot(gx, gy);
  assert(drift > 10, `the wader drifts downstream (${drift.toFixed(1)} px in 3 s)`);
  assert(wader.hp < 40 && wader.hp >= 36, `and takes small damage (${40 - wader.hp} hp in 3 s)`);
  wader.x = start.x; wader.y = start.y; wader.hp = 11;
  for (let t = 1; t <= 10 * TICK_RATE; t++) { updateWhiteWater(1 / TICK_RATE, t); wader.x = start.x; wader.y = start.y; }
  assert.equal(wader.hp, Math.ceil(40 * WHITE_WATER_HP_FLOOR), 'white water never takes a wader below its floor');
  mobs.clear();
  log(`wading: land ${landPace.toFixed(3)} s/tile, small river ${smallPace.toFixed(3)}, ford ${fordPace.toFixed(3)} (${fordPath.length} tiles); upstream ${up.toFixed(2)} s, downstream ${down.toFixed(2)} s a tile; white water drift ${drift.toFixed(0)} px and 3 hp in 3 s`);
} finally { console.log = log; }
console.log('PASS wading: a small river and a ford are waded slowly, deep water is refused, upstream is slower than downstream, white water carries and hurts a little');
process.exit(0);
