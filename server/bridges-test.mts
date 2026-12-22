// Q3.0g bridges. Generates real worlds in-process (no server, no saves) on 4 seeds at 512 and checks: every road that
// meets water crosses it on a bridge (no road tile with water on opposite sides or on 3-4 sides, as road-water-test
// defines a causeway, now for every kind of water), every crossing (4-connected bridge tiles) meets water, each one is
// one kind, every big river / lake / sea crossing is stone, and the worlds show wooden, stone and long (stone, 6+ tiles)
// bridges. Then the build tool on seed 1: a wooden bridge on a stream goes down bank to bank; a stone bridge across a
// wide stretch of a big river is refused with the narrow-point message; a bridge site resolves its whole line.
//   cd server && npx tsx bridges-test.mts
import assert from 'node:assert/strict';
import { TILE_SIZE, TileType, isBridgeTile, isRoadTile, isWaterTile } from '../shared/src/protocol.js';
import { BRIDGE_BIG_RIVER_MAX_SPAN, BRIDGE_LONG_SPAN, bridgePieceAt, bridgeSpanFrom } from '../shared/src/bridgePieces.js';
import { state, clans, players, constructionSites } from './src/state.js';
import { clanById, withClan } from './src/clans.js';
import { generateWorld, setWorldSize } from './src/worldgen.js';
import { WORLDGEN_VERSION } from './src/worldbase.js';
import { loadBuildingTemplates } from './src/buildingTemplates.js';
import { loadSettlementTemplates } from './src/settlementTemplates.js';
import { loadCampTemplates } from './src/camps.js';
import { completeConstruction, handleSetTile, startConstruction } from './src/construction.js';
import { ownerAt, resourceKey } from './src/tiles.js';
import { isInSiteGrounds } from './src/sites.js';
import type { Player } from './src/types.js';

loadBuildingTemplates(); loadSettlementTemplates(); loadCampTemplates();
assert(WORLDGEN_VERSION >= 27);
const log = console.log; console.log = () => {};
const N = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
let wood = 0, stone = 0, long = 0;
try {
  setWorldSize(512);
  for (const seed of [4, 3, 2, 1]) {
    await generateWorld(seed, fn => withClan(clans[0], fn), WORLDGEN_VERSION);
    const W = state.WORLD_TILES_X, H = state.WORLD_TILES_Y, t = state.tiles, msg = (s: string) => `seed ${seed}: ${s}`;
    const at = (x: number, y: number) => x < 0 || y < 0 || x >= W || y >= H ? -1 : t[y * W + x];
    let causeway = 0; const bad: string[] = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const v = t[y * W + x]; if (!isRoadTile(v)) continue;
      const wet = N.map(([dx, dy]) => isWaterTile(at(x + dx, y + dy)));
      if (!isBridgeTile(v) && (wet[0] && wet[2] || wet[1] && wet[3] || wet.filter(Boolean).length >= 3)) { causeway++; bad.push(`road over water ${x},${y}`); }
    }
    assert.equal(causeway, 0, msg(`every road meets water on a bridge (${bad.slice(0, 5).join('; ')})`));
    // Crossings: 4-connected bridge tiles.
    const seen = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) {
      if (seen[i] || !isBridgeTile(t[i])) continue;
      const part = [i]; seen[i] = 1; let big = false, wet = false;
      for (let k = 0; k < part.length; k++) {
        const j = part[k], x = j % W, y = (j - x) / W;
        for (const [dx, dy] of N) {
          const n = at(x + dx, y + dy);
          if (isWaterTile(n)) wet = true;
          if (n === TileType.DeepWater || n === TileType.LakeWater || n === TileType.SeaWater) big = true;
          if (isBridgeTile(n) && !seen[(y + dy) * W + x + dx]) { seen[(y + dy) * W + x + dx] = 1; part.push((y + dy) * W + x + dx); }
        }
      }
      assert(wet, msg(`the crossing at ${i % W},${Math.floor(i / W)} meets water`));
      const kinds = new Set(part.map(j => t[j]));
      assert.equal(kinds.size, 1, msg(`a crossing is one kind of bridge at ${i % W},${Math.floor(i / W)}`));
      const kind = t[i];
      if (big) assert.equal(kind, TileType.StoneBridge, msg(`a big river crossing is stone at ${i % W},${Math.floor(i / W)}`));
      if (kind === TileType.RiverBridge) wood++;
      else if (part.some(j => bridgePieceAt(at, j % W, Math.floor(j / W)).span >= BRIDGE_LONG_SPAN)) long++;
      else stone++;
    }
    log(`seed ${seed}: crossings so far wood ${wood}, stone ${stone}, long ${long}`);
  }
  assert(wood > 0 && stone > 0 && long > 0, `all three bridge kinds appear (wood ${wood}, stone ${stone}, long ${long})`);
  log(`PASS worldgen bridges: every road crosses water on a bridge (4 seeds at 512); crossings: ${wood} wooden, ${stone} stone, ${long} long`);

  // ---- The build tool, on seed 1 (the last generated). ----
  const W = state.WORLD_TILES_X, H = state.WORLD_TILES_Y;
  const at = (x: number, y: number) => x < 0 || y < 0 || x >= W || y >= H ? -1 : state.tiles[y * W + x];
  const free = (x: number, y: number) => ownerAt(y * W + x) === 0 && !isInSiteGrounds(x, y) && !constructionSites.has(resourceKey(x, y));
  const events: string[] = [];
  const hero = {
    id: 'bridge-hero', profileKey: 'bridge-test-hero', clan: 0, dead: false, hp: 100, x: 0, y: 0, input: { dx: 0, dy: 0 },
    socket: { readyState: 1, OPEN: 1, send: (m: string) => { const j = JSON.parse(m); if (j.type === 'event') events.push(j.text ?? j.message ?? ''); } },
  } as unknown as Player;
  players.set(hero.id, hero);
  state.instantBuild = true; state.creative = false;
  Object.assign(state.stock, { wood: 5000, rock: 5000 });
  const build = (x: number, y: number, tile: TileType) => { hero.x = 1.5 * TILE_SIZE; hero.y = 1.5 * TILE_SIZE; withClan(clanById(0), () => handleSetTile(hero, x, y, tile, true)); };
  const find = (want: (x: number, y: number) => boolean) => { for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) if (want(x, y)) return { x, y }; return undefined; };

  // 1. A stream: a wooden bridge anywhere along it, bank to bank.
  const stream = find((x, y) => { if (at(x, y) !== TileType.Water) return false; const s = bridgeSpanFrom(at, x, y); return s.ok && !s.big && s.tiles.length >= 2 && s.tiles.every(([a, b]) => free(a, b)); })!;
  assert(stream, 'a stream to bridge');
  const streamSpan = bridgeSpanFrom(at, stream.x, stream.y); assert(streamSpan.ok);
  const woodBefore = state.stock.wood;
  build(stream.x, stream.y, TileType.RiverBridge);
  for (const [x, y] of streamSpan.tiles) assert.equal(at(x, y), TileType.RiverBridge, `the stream bridge covers ${x},${y} (${JSON.stringify(events)})`);
  assert.equal(woodBefore - state.stock.wood, 5 * streamSpan.tiles.length, 'a wooden bridge costs 5 wood per water tile');
  log(`PASS stream: a ${streamSpan.tiles.length}-tile wooden bridge at ${stream.x},${stream.y}, bank to bank`);

  // 2. A wide stretch of a big river: refused, nothing laid.
  const wide = find((x, y) => { if (at(x, y) !== TileType.DeepWater || !free(x, y)) return false; const s = bridgeSpanFrom(at, x, y); return !s.ok && /narrow point/.test(s.reason); })!;
  assert(wide, 'a wide stretch of a big river');
  events.length = 0;
  const rockBefore = state.stock.rock;
  build(wide.x, wide.y, TileType.StoneBridge);
  assert.equal(at(wide.x, wide.y), TileType.DeepWater, 'no bridge across the wide river');
  assert.equal(state.stock.rock, rockBefore, 'nothing paid');
  assert(events.some(e => new RegExp(`narrow point, at most ${BRIDGE_BIG_RIVER_MAX_SPAN} tiles`).test(e)), `refused with the narrow-point message: ${JSON.stringify(events)}`);
  log(`PASS wide river: a stone bridge at ${wide.x},${wide.y} refused: "${events.find(e => /narrow/.test(e))}"`);

  // 3. A narrow point of a big river (or, failing that, another stream) takes a stone bridge; built as a site, it
  // resolves its whole line when done.
  const narrow = find((x, y) => { if (at(x, y) !== TileType.DeepWater) return false; const s = bridgeSpanFrom(at, x, y); return s.ok && s.tiles.every(([a, b]) => free(a, b)); })
    ?? find((x, y) => { if (at(x, y) !== TileType.Water) return false; const s = bridgeSpanFrom(at, x, y); return s.ok && s.tiles.length >= 2 && s.tiles.every(([a, b]) => free(a, b)); })!;
  const narrowSpan = bridgeSpanFrom(at, narrow.x, narrow.y); assert(narrowSpan.ok);
  const [ax, ay] = narrowSpan.tiles[0];
  withClan(clanById(0), () => startConstruction(ax, ay, TileType.StoneBridge, at(ax, ay), false));
  const site = constructionSites.get(resourceKey(ax, ay))!; site.axis = narrowSpan.axis;
  withClan(clanById(0), () => completeConstruction(resourceKey(ax, ay), site));
  for (const [x, y] of narrowSpan.tiles) assert.equal(at(x, y), TileType.StoneBridge, `the stone bridge site laid ${x},${y}`);
  log(`PASS narrow point: a ${narrowSpan.tiles.length}-tile stone bridge site (${narrowSpan.big ? 'big river' : 'stream'}) at ${ax},${ay} laid bank to bank`);
} finally { console.log = log; }
console.log('PASS bridges: roads cross every river on bridges (wood, stone, long); the build tool spans streams and refuses a wide big river');
process.exit(0);
