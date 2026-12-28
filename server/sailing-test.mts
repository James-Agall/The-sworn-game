// Q4c.3 boats on the water, on seeded worlds: a river trip is quicker downstream than back up; no step of any trip or of a
// hero steering about leaves the deep water (but for the shallows by a Dock); rapids sometimes hurt a rowboat and take cargo,
// never a sea ship, which is refused there; boarding, stepping ashore, sinking and mending. `npm test -- sailing`.
import assert from "node:assert/strict";
import { TileType as T, TILE_SIZE } from "@colony/shared/protocol";
import { BOATS, sailSpeed, type BoatKind } from "@colony/shared/boats";
import { WaterDepth, waterFlowAt } from "@colony/shared/water";
import { clans, players, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { generateWorld, setWorldSize } from "./src/worldgen.js";
import { WORLDGEN_VERSION } from "./src/worldbase.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadCampTemplates } from "./src/camps.js";
import { setTile } from "./src/chunks.js";
import { addBoat, boatOfHero, floats, nearYard, type Boat } from "./src/boats.js";
import { boatsPayloadFor, heroBoatInteract, hullFits, leaveBoat, planSail, rapidsRoll, sailHero, sailStep, stepSailing, underBridge, whiteAt } from "./src/sailing.js";
import { worldRng } from "./src/abstract.js";
import { tileAtOrNone, waterDepth } from "./src/tiles.js";
import { worldWater } from "./src/worldWater.js";
import type { Player } from "./src/types.js";

loadBuildingTemplates(); loadSettlementTemplates(); loadCampTemplates();
const log = console.log;
const world = async (seed: number) => { console.log = () => {}; setWorldSize(512); await generateWorld(seed, (fn) => withClan(clans[0], fn), WORLDGEN_VERSION); console.log = log; };
await world(4);
const DT = 1 / 20;
const hero = { id: "hero", profileKey: "sailing-test", clan: 0, dead: false, hp: 100, x: 0, y: 0, input: { dx: 0, dy: 0 }, socket: { readyState: 1, OPEN: 1, bufferedAmount: 0, send: () => {} } } as unknown as Player;
players.set(hero.id, hero);
state.creative = false;
const wet = (b: { x: number; y: number }) => { const x = Math.floor(b.x), y = Math.floor(b.y); return floats(x, y) || underBridge(x, y) || (nearYard(x, y) && waterDepth(x, y) === WaterDepth.Shallow); };
// Every tile of white water a hull can reach, and a calm stretch of big river.
const scan = (ok: (x: number, y: number) => boolean) => { const out: [number, number][] = [], W = state.WORLD_TILES_X; for (let i = 0; i < W * state.WORLD_TILES_Y; i++) { const x = i % W, y = (i / W) | 0; if (ok(x, y)) out.push([x, y]); } return out; };
const run = (b: Boat, path: [number, number][], limit = 40000) => {
  b.route = path; b.bound = "there";
  let n = 0;
  for (; n < limit && b.route; n++) { stepSailing(DT); assert.ok(wet(b), `on deep water at ${b.x.toFixed(1)},${b.y.toFixed(1)}`); }
  return n * DT;
};

await withClan(clans[0], async () => {
  // ---- downstream and upstream ----
  const river = scan((x, y) => tileAtOrNone(x, y) === T.DeepWater && floats(x, y));
  assert.ok(river.length > 200, `the world has big rivers (${river.length} deep tiles)`);
  let best: { from: [number, number]; to: [number, number]; seconds: number } | undefined;
  for (let k = 0; k < river.length; k += Math.ceil(river.length / 30)) {
    // Ride the current from here, as far as it takes a drifting course.
    const b: Boat = { id: "probe", kind: "riverBarge", x: river[k][0] + 0.5, y: river[k][1] + 0.5, hp: 1 };
    const from: [number, number] = [...river[k]];
    for (let i = 0; i < 1200; i++) { const f = waterFlowAt(worldWater!, b.x, b.y); if (!sailStep(b, f[0], f[1], DT)) break; }
    const to: [number, number] = [Math.floor(b.x), Math.floor(b.y)], way = planSail("riverBarge", from, to);
    if (way && way.path.length > 1 && (!best || way.seconds > best.seconds) && !way.path.some(([x, y]) => whiteAt(x, y))) best = { from, to, seconds: way.seconds };
  }
  assert.ok(best && best.seconds > 4, "a stretch of river to sail");
  const trip = (from: [number, number], to: [number, number]) => { delete state.progress.boats; const b = addBoat("riverBarge", [from]); return run(b, planSail("riverBarge", from, to)!.path); };
  const down = trip(best.from, best.to), up = trip(best.to, best.from);
  assert.ok(down < up * 0.75, `the same river trip: ${down.toFixed(1)} s down, ${up.toFixed(1)} s up`);
  log(`PASS the same river trip takes ${down.toFixed(1)} s downstream and ${up.toFixed(1)} s upstream`);

  // ---- under a bridge ----
  const span = scan((x, y) => underBridge(x, y)).map((q) => {
    for (const [dx, dy] of [[1, 0], [0, 1]]) { let a = 1, z = 1; while (underBridge(q[0] - dx * a, q[1] - dy * a)) a++; while (underBridge(q[0] + dx * z, q[1] + dy * z)) z++;
      const from: [number, number] = [q[0] - dx * a, q[1] - dy * a], to: [number, number] = [q[0] + dx * z, q[1] + dy * z]; if (floats(...from) && floats(...to)) return { from, to }; }
    return null;
  }).find((q) => q);
  assert.ok(span, "a bridge over a big river");
  const under = planSail("riverBarge", span.from, span.to), mast = planSail("seaShip", span.from, span.to);
  assert.ok(under && under.path.length < 6, "a barge goes under it");
  assert.ok(!mast || mast.seconds > under.seconds * 2, "a sea ship does not");
  trip(span.from, span.to);
  log("PASS a barge passes under a bridge, a sea ship does not");

  // ---- the helm: a hero steering blindly about never leaves the water ----
  delete state.progress.boats;
  const at = best.from, rng = worldRng(7), row = addBoat("rowboat", [at]);
  row.hp = 1e9;
  hero.x = (at[0] + 0.5) * TILE_SIZE; hero.y = (at[1] + 3) * TILE_SIZE;
  assert.ok(heroBoatInteract(hero) && boatOfHero(hero) === row, "E takes the helm");
  let far = 0;
  for (let i = 0; i < 20000; i++) {
    if (i % 30 === 0) hero.input = { ...hero.input, dx: Math.floor(rng() * 3) - 1, dy: Math.floor(rng() * 3) - 1 };
    sailHero(hero, DT);
    assert.ok(wet(row), `steering: on deep water at ${row.x.toFixed(1)},${row.y.toFixed(1)}`);
    assert.ok(Math.abs(hero.x / TILE_SIZE - row.x) < 1e-6, "the hero goes with the boat");
    far = Math.max(far, Math.hypot(row.x - at[0], row.y - at[1]));
  }
  assert.ok(far > 5, `it got about (${far.toFixed(0)} tiles)`);
  assert.ok(leaveBoat(row, true) && !boatOfHero(hero));
  assert.ok(waterDepth(Math.floor(hero.x / TILE_SIZE), Math.floor(hero.y / TILE_SIZE)) === WaterDepth.Land, "ashore on dry ground");
  // The shallows: only by a Dock.
  const bank = scan((x, y) => (tileAtOrNone(x, y) === T.DeepWater || tileAtOrNone(x, y) === T.LakeWater) && waterDepth(x, y) === WaterDepth.Shallow && !nearYard(x, y)).find(([x, y]) => tileAtOrNone(x + 1, y) === T.Empty)!;
  assert.ok(!hullFits("rowboat", ...bank), "no hull in the shallows");
  setTile(bank[1] * state.WORLD_TILES_X + bank[0] + 1, T.Dock);
  assert.ok(hullFits("rowboat", ...bank), "but by a Dock");
  log("PASS a hero steers a boat and never leaves the deep water but by a Dock");
});

// ---- rapids: on the first seeds that have them on a big river ----
let rapids: [number, number][] = [];
for (const seed of [4, 1, 2, 3, 5, 6, 7, 8]) {
  if (seed !== 4) await world(seed);
  rapids = scan((x, y) => floats(x, y) && whiteAt(x + 0.5, y + 0.5));
  log(`seed ${seed}: ${rapids.length} deep tiles of white water`);
  if (rapids.length > 10) break;
}
withClan(clans[0], () => {
  assert.ok(rapids.length > 10, "a big river with rapids");
  assert.ok(rapids.every(([x, y]) => hullFits("rowboat", x, y) && !hullFits("seaShip", x, y)), "a rowboat may go, a sea ship is refused");
  const [rx, ry] = rapids[Math.floor(rapids.length / 2)];
  assert.equal(planSail("seaShip", [rx, ry], [rx, ry]), null, "no way for a sea ship there");
  const flow = waterFlowAt(worldWater!, rx + 0.5, ry + 0.5);
  assert.ok(sailSpeed("rowboat", flow, ...(flow as [number, number]), true) > 2 * BOATS.rowboat.speed && sailSpeed("rowboat", flow, -flow[0], -flow[1], true) < BOATS.rowboat.speed / 3, "fast down, hard up");
  const rng = worldRng(11);
  let hurt = 0, lost = 0, sound = 0;
  for (let i = 0; i < 300; i++) {
    const b: Boat = { id: "r", kind: "rowboat", x: rx + 0.5, y: ry + 0.5, hp: BOATS.rowboat.hp, cargo: { wood: 20 } };
    for (let k = 0; k < 400 && whiteAt(b.x, b.y) && b.hp > 0; k++) { const made = sailStep(b, flow[0], flow[1], DT); if (!made) break; rapidsRoll(b, made, rng); }
    if (b.hp < BOATS.rowboat.hp) hurt++; else sound++;
    if ((b.cargo?.wood ?? 0) < 20) lost++;
  }
  assert.ok(hurt > 5 && lost > 0 && lost < hurt && sound > 30, `300 runs of the rapids: ${hurt} hurt, ${lost} lost cargo, ${sound} sound`);
  const ship = { id: "s", kind: "seaShip" as BoatKind, x: rx, y: ry, hp: 400 };
  for (let i = 0; i < 300; i++) rapidsRoll(ship, 1, rng);
  assert.equal(ship.hp, 400);
  log(`PASS 300 rowboats through the rapids: ${hurt} hurt, ${lost} lost cargo, ${sound} sound; a sea ship is refused`);

  // A boat that breaks up puts its hero ashore.
  delete state.progress.boats;
  const b = addBoat("rowboat", [[rx, ry]]);
  b.pilot = hero.profileKey; b.hp = 0.001;
  hero.input = { ...hero.input, dx: flow[0], dy: flow[1] };
  for (let i = 0; i < 60000 && state.progress.boats; i++) { b.x = rx + 0.5; b.y = ry + 0.5; sailHero(hero, DT); }
  assert.equal(state.progress.boats, undefined, "it sinks");
  assert.deepEqual(boatsPayloadFor(null).map((r) => [r[0], r[5], r[7]]), [[b.id, 0, 3]], "and is sent as going down");
  state.cycleTick += 60;
  assert.equal(boatsPayloadFor(null).length, 0, "for three seconds");
  assert.ok(waterDepth(Math.floor(hero.x / TILE_SIZE), Math.floor(hero.y / TILE_SIZE)) === WaterDepth.Land, "the hero swims ashore");

  // Mending at a yard.
  const calm = scan((x, y) => y > 4 && floats(x, y) && !whiteAt(x + 0.5, y + 0.5))[0], old = addBoat("fishingBoat", [calm]);
  old.hp = 50; state.stock.wood = 1; state.cycleTick = 0;
  stepSailing(DT);
  assert.equal(old.hp, 50, "no yard, no mending");
  setTile((calm[1] - 1) * state.WORLD_TILES_X + calm[0], T.Dock);
  for (let i = 0; i < 400; i++) { state.cycleTick++; stepSailing(DT); }
  assert.ok(old.hp === 66 && state.stock.wood === 0, `mended while the wood lasts (${old.hp}, ${state.stock.wood})`);
  log("PASS a wreck puts its hero ashore; a yard mends for wood");
});
process.exit(0);
