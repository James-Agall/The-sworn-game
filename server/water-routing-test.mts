// Q3.0h routes and water, on small drawn maps (no server, no world generation): villagers and armies (hostileMover off)
// and mobs (on) going between two points cross a river by its bridge rather than through white water, wade by a calm
// stretch (a ford) when there is no bridge, go through white water only when there is no other way, and never set foot
// in deep water. A bank made in one chunk (here an island in a stream) opens a way through water in the chunk beside
// it: a cached "no way" there is not kept.
//   cd server && npx tsx water-routing-test.mts
import assert from 'node:assert/strict';
import { TileType as T, isBridgeTile, isWaterTile } from '../shared/src/protocol.js';
import { WaterDepth, waterFastAt, type WaterSummary } from '../shared/src/water.js';
import { state } from './src/state.js';
import { setTile } from './src/chunks.js';
import { setWorldWater } from './src/worldWater.js';
import { findPath } from './src/pathfinding.js';
import { waterDepth } from './src/tiles.js';
import type { TileCoord } from './src/types.js';

const S = 64;
const map = () => Object.assign(state, { WORLD_TILES_X: S, WORLD_TILES_Y: S, tiles: new Uint8Array(S * S), biomes: new Uint8Array(S * S), cycleTick: state.cycleTick + 10000 });
const fill = (x0: number, x1: number, t: T) => { for (let y = 0; y < S; y++) for (let x = x0; x <= x1; x++) state.tiles[y * S + x] = t; };
const row = (y: number, x0: number, x1: number, t: T) => { for (let x = x0; x <= x1; x++) state.tiles[y * S + x] = t; };
const at = (p: TileCoord) => state.tiles[p.y * S + p.x];
// A water summary of 8-tile cells: cell columns 3 and 4 (tiles 24-39) a river flowing south, white water from cell row
// `fastFrom` down (tiles 8 * fastFrom on).
const river = (fastFrom: number): WaterSummary => {
  let cells = '';
  const fast: number[] = [];
  for (let cy = 0; cy < 8; cy++) for (let cx = 0; cx < 8; cx++) {
    const wet = cx === 3 || cx === 4;
    cells += wet ? 'V' : 'A'; // 'V': WaterKind.River (2) * 9 + flow south (3)
    if (wet && cy >= fastFrom) fast.push(cy * 8 + cx);
  }
  return { cell: 8, cols: 8, rows: 8, coast: 'N', cells, fast };
};
const white = (p: TileCoord, w: WaterSummary) => isWaterTile(at(p)) && waterFastAt(w, p.x + .5, p.y + .5);
const both = (fn: (who: string) => void) => { for (const hostile of [false, true]) { state.hostileMover = hostile; state.cycleTick += 10000; fn(hostile ? 'a mob' : 'a villager'); } state.hostileMover = false; };

try {
  // A stream (tiles 30-32, shallow all across) with a wooden bridge on row 12 and white water from row 8 down.
  let w = river(1);
  setWorldWater(w);
  map(); fill(30, 32, T.Water); row(12, 30, 32, T.RiverBridge);
  assert.ok(white({ x: 31, y: 28 }, w) && !white({ x: 31, y: 4 }, w), 'the drawn river is white from row 8');
  both((who) => {
    const path = findPath({ x: 20, y: 28 }, { x: 42, y: 28 });
    assert.ok(path, `${who} finds a way`);
    assert.ok(path.some((p) => isBridgeTile(at(p))), `${who} crosses by the bridge`);
    assert.ok(!path.some((p) => white(p, w)), `${who} keeps out of the white water`);
  });
  log('PASS the bridge is taken over white water');

  // No bridge: the calm stretch above row 16 is waded (a ford) instead.
  w = river(2);
  setWorldWater(w);
  map(); fill(30, 32, T.Water);
  both((who) => {
    const path = findPath({ x: 20, y: 40 }, { x: 42, y: 40 })!;
    assert.ok(path.some((p) => isWaterTile(at(p))) && !path.some((p) => white(p, w)), `${who} wades the calm stretch`);
  });
  // White water all along: crossed, since there is no other way.
  w = river(0);
  setWorldWater(w);
  both((who) => {
    const path = findPath({ x: 20, y: 40 }, { x: 42, y: 40 });
    assert.ok(path?.some((p) => white(p, w)), `${who} goes through white water when it must`);
  });
  setWorldWater(undefined);
  log('PASS a ford is waded rather than white water, and white water only when there is no other way');

  // A big river (tiles 28-36, deep but along its 1-tile edges) with a stone bridge on row 50.
  map(); fill(28, 36, T.DeepWater); row(50, 28, 36, T.StoneBridge);
  assert.equal(waterDepth(28, 10), WaterDepth.Shallow);
  assert.equal(waterDepth(32, 10), WaterDepth.Deep);
  both((who) => {
    const path = findPath({ x: 20, y: 10 }, { x: 44, y: 10 });
    assert.ok(path?.some((p) => isBridgeTile(at(p))), `${who} goes round by the bridge`);
    assert.ok(!path.some((p) => waterDepth(p.x, p.y) === WaterDepth.Deep), `${who} never steps in deep water`);
    assert.equal(findPath({ x: 20, y: 10 }, { x: 32, y: 10 }), null, `${who} has no way into deep water`);
  });
  map(); fill(28, 36, T.DeepWater);
  both((who) => assert.equal(findPath({ x: 20, y: 10 }, { x: 44, y: 10 }), null, `${who}: no bridge, no ford, no way`));
  log('PASS deep water is never entered');

  // A stream from tile 28 to 40: shallow 2 tiles from each bank, deep between. Chunk 0 ends at tile 31. No way across,
  // and the search never reaches chunk 1, so the cached "no way" depends on chunk 0 only. Islands in chunk 1 (tiles 32,
  // 35 and 38 of row 20) make the water round them shallow, tiles 30 and 31 of chunk 0 too: there is a way now.
  map(); fill(28, 40, T.Water);
  assert.equal(findPath({ x: 5, y: 20 }, { x: 50, y: 20 }), null);
  assert.equal(findPath({ x: 5, y: 20 }, { x: 50, y: 20 }), null);
  for (const x of [32, 35, 38]) setTile(20 * S + x, T.Empty);
  state.cycleTick += 10000;
  assert.ok(findPath({ x: 5, y: 20 }, { x: 50, y: 20 }), 'the islands open a way; the cached answer is not kept');
  log('PASS a bank made in one chunk renews the paths cached in the chunk beside it');
} finally {
  setWorldWater(undefined);
}
function log(s: string) { console.log(s); }
