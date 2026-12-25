// Q4c.10 a Lock beside rapids: before it a sea ship finds no way down the rapids and a rowboat strikes rocks there; with it the
// ship passes both ways without damage, always on deep water, the rowboat too, and a planned way goes through; pulled down,
// the rapids are back. A Lock may stand only beside a big river's rapids. In-process. `npm test -- lock-test`.
import assert from "node:assert/strict";
import { TileType as T } from "@colony/shared/protocol";
import { BOATS } from "@colony/shared/boats";
import { clans, colonists, mobs, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { generateWorld, setWorldSize } from "./src/worldgen.js";
import { WORLDGEN_VERSION } from "./src/worldbase.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadCampTemplates } from "./src/camps.js";
import { addBoat, floats } from "./src/boats.js";
import { setTile } from "./src/chunks.js";
import { lockShoreProblem, rapidsAt } from "./src/locks.js";
import { planSail, rapidsRoll, stepSailing, whiteAt } from "./src/sailing.js";
import { tileAtOrNone } from "./src/tiles.js";

loadBuildingTemplates(); loadSettlementTemplates(); loadCampTemplates();
const log = console.log, DT = 1 / 20;
type Spot = [number, number];
let found: { a: Spot; b: Spot; lock: Spot } | undefined;
await withClan(clans[0], async () => {
  for (const seed of [4, 2, 3, 5, 7, 8, 9, 11]) {
    console.log = () => {}; setWorldSize(512); await generateWorld(seed, (fn) => withClan(clans[0], fn), WORLDGEN_VERSION); console.log = log;
    mobs.clear(); colonists.clear();
    const W = state.WORLD_TILES_X, seen = new Set<number>();
    for (let i = 0; i < W * W && !found; i++) {
      const x0 = i % W, y0 = Math.floor(i / W);
      if (seen.has(i) || !floats(x0, y0) || !rapidsAt(x0, y0)) continue;
      // This run of deep white water, the calm deep water at its ends, and its banks.
      const run = new Set([i]), calm: Spot[] = [], banks: Spot[] = [];
      for (const k of run) for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        const x = k % W + dx, y = Math.floor(k / W) + dy, n = y * W + x, by = Math.max(Math.abs(dx), Math.abs(dy)) === 1;
        if (by && floats(x, y)) { if (rapidsAt(x, y)) { run.add(n); seen.add(n); } else calm.push([x, y]); }
        else if (tileAtOrNone(x, y) === T.Empty && !lockShoreProblem(x, y)) banks.push([x, y]);
      }
      if (run.size < 6 || !banks.length) continue;
      for (const a of calm) for (const b of calm) if (!found && Math.hypot(a[0] - b[0], a[1] - b[1]) > 4 && planSail("rowboat", a, b, 5000) && !planSail("seaShip", a, b, 60_000)) found = { a, b, lock: banks[Math.floor(banks.length / 2)] };
    }
    log(`seed ${seed}: ${found ? "rapids that stop a sea ship" : "none"}`);
    if (found) break;
  }
  assert.ok(found, "rapids on a big river");
  const { a, b, lock } = found, W = state.WORLD_TILES_X, at = lock[1] * W + lock[0], was = state.tiles[at];
  assert.ok(/rapids/.test(lockShoreProblem(5, 5)), "nowhere else");
  const mid = planSail("rowboat", a, b)!.path, row = addBoat("rowboat", [a]);
  assert.ok(mid.length > 1 && rapidsRoll(row, 1, () => 0.001) !== "", "rocks for a rowboat");
  delete state.progress.boats;

  setTile(at, T.RiverLock);
  for (const [from, to] of [[a, b], [b, a]]) for (const kind of ["seaShip", "rowboat"] as const) {
    const way = planSail(kind, from, to);
    assert.ok(way, `a way for the ${kind}`);
    const boat = addBoat(kind, [from]);
    boat.x = from[0] + 0.5; boat.y = from[1] + 0.5; boat.route = way.path; boat.bound = "there";
    let rapids = 0;
    for (let n = 0; n < 20_000 && boat.route; n++) {
      stepSailing(DT);
      assert.ok(floats(Math.floor(boat.x), Math.floor(boat.y)) && !whiteAt(boat.x, boat.y), "deep, calm water");
      if (rapidsAt(Math.floor(boat.x), Math.floor(boat.y))) rapids++;
    }
    assert.ok(!boat.route && rapids > 0 && boat.hp === BOATS[kind].hp && Math.hypot(boat.x - to[0] - 0.5, boat.y - to[1] - 0.5) < 1, `${kind}: through ${rapids} ticks of rapids at ${boat.hp} hull`);
    delete state.progress.boats;
  }
  log("PASS with a Lock a sea ship and a rowboat pass the rapids both ways without a scratch");
  setTile(at, was);
  assert.ok(!planSail("seaShip", a, b, 60_000), "gone with the Lock");
  log("PASS the Lock pulled down, the rapids stop a sea ship again");
});
process.exit(0);
