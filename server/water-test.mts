// Q3.0d river systems and coast. Generates real worlds in-process (no server, no saves) on 4 seeds at 512 and checks:
// every planned river / lake / sea tile is still water (or a bridge where a road crosses) after everything else is
// stamped, so no river has a gap; every river runs from its first cell to a lake or the sea, on the plan and on the
// tiles; each world has a sea coast, a river-rich lowland and a dry area; towns sit off the water and are all
// reachable on foot from the start (roads cross rivers on bridges); flow directions are stored.
//   cd server && npx tsx water-test.mts
import assert from 'node:assert/strict';
import { TileType, isBridgeTile, isSolidTile, isGateTile, isWaterTile } from '../shared/src/protocol.js';
import { planWater, waterTiles, waterFlowAt, waterFastAt, waterCellKind, WaterKind } from '../shared/src/water.js';
import { state, clans, sites } from './src/state.js';
import { withClan } from './src/clans.js';
import { generateWorld, setWorldSize } from './src/worldgen.js';
import { generatedRegionPlan } from './src/regionWorld.js';
import { WORLDGEN_VERSION } from './src/worldbase.js';
import { loadBuildingTemplates } from './src/buildingTemplates.js';
import { loadSettlementTemplates } from './src/settlementTemplates.js';
import { loadCampTemplates } from './src/camps.js';

loadBuildingTemplates(); loadSettlementTemplates(); loadCampTemplates();
assert(WORLDGEN_VERSION >= 26);
const log = console.log; console.log = () => {};
const SIZE = 512;
let fast = 0;
try {
  setWorldSize(SIZE);
  for (const seed of [1, 2, 3, 4]) {
    await generateWorld(seed, fn => withClan(clans[0], fn), WORLDGEN_VERSION);
    const W = state.WORLD_TILES_X, H = state.WORLD_TILES_Y, at = (s: string) => `seed ${seed}: ${s}`;
    const plan = generatedRegionPlan!;
    assert(plan?.water, at('the region plan stores the water summary'));
    const water = planWater(W, H, state.worldNoiseSalt), raster = waterTiles(water);
    assert.equal(plan.water.cells.length, water.cols * water.rows);

    // No gaps: nothing generated after the water cut it. Roads cross on bridges.
    let bridges = 0;
    for (let i = 0; i < raster.length; i++) {
      if (raster[i] === WaterKind.None) continue;
      const t = state.tiles[i];
      if (isBridgeTile(t)) { bridges++; continue; }
      assert(isWaterTile(t), at(`planned water at ${i % W},${Math.floor(i / W)} is still water (tile ${t})`));
    }
    assert(bridges > 0, at('roads cross rivers on bridges'));

    // On the plan: every river cell flows downhill cell by cell into a lake or the sea.
    let rivers = 0, sources = 0;
    const fed = new Uint8Array(water.kind.length);
    for (let c = 0; c < water.kind.length; c++) if (water.kind[c] >= WaterKind.Stream && water.kind[c] <= WaterKind.BigRiver) fed[water.down[c]] = 1;
    for (let c = 0; c < water.kind.length; c++) {
      const k = water.kind[c];
      if (k < WaterKind.Stream || k > WaterKind.BigRiver) continue;
      rivers++; if (!fed[c]) sources++;
      let d = c, steps = 0;
      while (water.kind[d] !== WaterKind.Lake && water.kind[d] !== WaterKind.Sea) {
        assert(water.kind[d] >= WaterKind.Stream && water.kind[d] <= WaterKind.BigRiver, at(`river from cell ${c} stays river until a lake or the sea`));
        assert(water.kind[water.down[d]] === WaterKind.Lake || water.kind[water.down[d]] === WaterKind.Sea || water.acc[water.down[d]] >= water.acc[d], at('rivers only grow downstream'));
        assert(waterCellKind(plan.water, d % water.cols, Math.floor(d / water.cols)) === water.kind[d], at('summary keeps the cell kind'));
        d = water.down[d];
        assert(++steps < water.kind.length, at('no river loops'));
      }
    }
    assert(rivers > 40 && sources > 8, at(`a river network (${rivers} river cells, ${sources} sources)`));
    assert(water.kind.some(k => k === WaterKind.BigRiver), at('at least one big river'));
    assert(water.lakes.length >= 1 && raster.includes(WaterKind.Lake), at('at least one lake'));

    // On the tiles: every connected stretch of river water touches a lake or the sea.
    const seen = new Uint8Array(W * H);
    let stretches = 0;
    for (let i = 0; i < raster.length; i++) {
      if (seen[i] || raster[i] < WaterKind.Stream || raster[i] > WaterKind.BigRiver) continue;
      stretches++;
      let ends = false;
      const q = [i]; seen[i] = 1;
      for (let n = 0; n < q.length; n++) {
        const x = q[n] % W, y = Math.floor(q[n] / W);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const j = ny * W + nx, k = raster[j];
          if (k === WaterKind.Lake || k === WaterKind.Sea) ends = true;
          else if (k !== WaterKind.None && !seen[j]) { seen[j] = 1; q.push(j); }
        }
      }
      assert(ends, at(`the river through ${i % W},${Math.floor(i / W)} runs unbroken into a lake or the sea`));
    }

    // Three kinds of country: a sea coast, river-rich lowland, dry hills.
    const regionTiles = (r: { x: number; y: number }) => { const out: number[] = []; for (let y = r.y * 32; y < Math.min(H, r.y * 32 + 32); y++) for (let x = r.x * 32; x < Math.min(W, r.x * 32 + 32); x++) out.push(y * W + x); return out; };
    const riverShare = (rs: typeof plan.regions) => { let n = 0, river = 0; for (const r of rs) for (const i of regionTiles(r)) { n++; if (raster[i] >= WaterKind.Stream && raster[i] <= WaterKind.BigRiver) river++; } return n ? river / n : 0; };
    const by = (c: string) => plan.regions.filter(r => r.country === c);
    const land = plan.regions.filter(r => r.country !== 'sea');
    assert(by('sea').length >= 2 && by('coast').length >= plan.regions.length * .05, at(`a coast with open sea (${by('sea').length} sea, ${by('coast').length} coast regions)`));
    const seaEdge = plan.regions.some(r => r.country === 'sea' && (r.x === 0 || r.y === 0 || r.x === plan.columns - 1 || r.y === plan.rows - 1));
    assert(seaEdge, at('the sea lies on a map edge'));
    const lowland = riverShare(by('lowland'));
    assert(by('lowland').length >= land.length * .25 && lowland >= .02, at(`river-rich lowland (${(lowland * 100).toFixed(1)}% river tiles)`));
    const dry = by('hills').filter(r => regionTiles(r).every(i => raster[i] === WaterKind.None));
    assert(dry.length >= land.length * .08, at(`a dry area (${dry.length} of ${land.length} land regions are hills with no water at all)`));
    assert(lowland > riverShare(by('hills')) * 2, at('the lowland is far wetter than the hills'));

    // Towns keep off the water and stay reachable on foot from the start: roads cross rivers on bridges.
    for (const s of sites.values()) if (s.layout?.startsWith('region-city-')) {
      for (let y = s.y0; y <= s.y1; y++) for (let x = s.x0; x <= s.x1; x++) assert(raster[y * W + x] === WaterKind.None, at(`town ${s.name} stands on dry land`));
    }
    const tc = state.townCenters[0], reach = new Uint8Array(W * H), q = [tc.y * W + tc.x];
    reach[q[0]] = 1;
    for (let n = 0; n < q.length; n++) {
      const x = q[n] % W, y = Math.floor(q[n] / W);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx, t = state.tiles[j];
        if (!reach[j] && (!isSolidTile(t) || isGateTile(t))) { reach[j] = 1; q.push(j); }
      }
    }
    let towns = 0;
    for (const s of sites.values()) if (s.layout?.startsWith('region-city-')) {
      towns++;
      assert([[0, 1], [0, -1], [1, 0], [-1, 0]].some(([dx, dy]) => reach[(s.keepY + dy) * W + s.keepX + dx]), at(`town ${s.name} is reachable on foot from the start`));
    }
    assert(towns >= 8, at(`towns are placed (${towns})`));

    // Flow directions are stored: a river tile knows which way it runs; lakes and the sea are still.
    const riverTile = raster.findIndex(k => k === WaterKind.River || k === WaterKind.BigRiver);
    const [fx, fy] = waterFlowAt(plan.water, riverTile % W, Math.floor(riverTile / W));
    assert(fx !== 0 || fy !== 0, at('river tiles have a flow direction'));
    // Q3.0e white water: only river cells, stored in the summary, found again by tile.
    for (const c of plan.water.fast ?? []) assert(water.dir[c] > 0 && water.fast[c], at(`white water cell ${c} is a river cell on a steep drop`));
    fast += plan.water.fast?.length ?? 0;
    if (plan.water.fast?.length) { const c = plan.water.fast[0]; assert(waterFastAt(plan.water, (c % water.cols + .5) * water.cell, (Math.floor(c / water.cols) + .5) * water.cell), at('waterFastAt finds a white water cell')); }
    log(`seed ${seed}: coast ${water.coast}, ${rivers} river cells from ${sources} sources, ${stretches} river stretches, ${water.lakes.length} lakes, ${bridges} bridge tiles, ${towns} towns; lowland ${(lowland * 100).toFixed(1)}% river, ${dry.length} dry hill regions`);
  }
} finally { console.log = log; }
assert(fast > 0, 'some white water on 4 seeds at 512');
console.log('PASS water: 4 seeds at 512 - rivers unbroken from source to lake or sea, a coast, river-rich lowland and a dry area, towns off the water and reachable over bridges, flow and white water stored');
process.exit(0);
