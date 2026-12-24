// Q4c.5 river barges, on a seeded world: on the same route between two places by the water a barge carries more goods than the
// best wagon and is there sooner; a trade run loads at the clan's Dock, sells in the port town and comes home with the gold;
// a supply caravan for a host by the water goes by barge, with all the pack lacks, and the barge comes back; kept in a save.
// `npm test -- barge`.
import assert from "node:assert/strict";
import { TileType as T, TILE_SIZE as TS, TICK_RATE } from "@colony/shared/protocol";
import { ARMY_HOME_RANGE_TILES, COLONIST_SPEED, GAME_DAY_TICKS, WAGON_LEVELS } from "./src/constants.js";
import { clans, colonists, mobs, players, sites, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { generateWorld, setWorldSize } from "./src/worldgen.js";
import { WORLDGEN_VERSION } from "./src/worldbase.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadCampTemplates } from "./src/camps.js";
import { setTile } from "./src/chunks.js";
import { addBoat, floats, sanitizeBoats, type Boat } from "./src/boats.js";
import { planSail, shoreNear, stepSailing } from "./src/sailing.js";
import { cargoBudget, handleBoatTrade, idle, stepBarges } from "./src/barges.js";
import { havens, portOf } from "./src/ports.js";
import { standingTown } from "./src/diplomacy.js";
import { walkPath } from "./src/pathfinding.js";
import { spawnSoldierAt } from "./src/creative.js";
import { sendCaravan, stepSupplyCaravans } from "./src/supplyCaravans.js";
import { caravansForSave, restoreCaravans, supplyCaravans } from "./src/onRoad.js";
import { logisticsOf } from "./src/armyUpkeep.js";
import type { Player, SiteState } from "./src/types.js";

loadBuildingTemplates(); loadSettlementTemplates(); loadCampTemplates();
const log = console.log, quiet = async <X,>(fn: () => Promise<X>) => { console.log = () => {}; try { return await fn(); } finally { console.log = log; } };
const said: string[] = [];
const hero = { id: "hero", profileKey: "barge-test", clan: 0, dead: false, hp: 100, x: 0, y: 0, input: { dx: 0, dy: 0 }, orderWindowAt: 0, orderWindowCount: 0,
  socket: { readyState: 1, OPEN: 1, bufferedAmount: 0, send: (m: string) => { const j = JSON.parse(m); if (j.text) said.push(j.text); } } } as unknown as Player;
const step = (until: () => boolean, seconds: number) => { let n = 0; for (; n < seconds * TICK_RATE && !until(); n++) { state.cycleTick++; stepSailing(1 / TICK_RATE); stepBarges(); stepSupplyCaravans(); } return n / TICK_RATE; };
const wagon = WAGON_LEVELS[WAGON_LEVELS.length - 1], wagonSpeed = (COLONIST_SPEED * wagon.speed) / TS;

interface Route { town: SiteState; from: [number, number]; to: [number, number]; sail: number; road: number }
let route: Route | undefined;
for (const seed of [4, 1, 2, 3]) {
  await quiet(async () => { setWorldSize(512); await generateWorld(seed, (fn) => withClan(clans[0], fn), WORLDGEN_VERSION); });
  withClan(clans[0], () => {
    const W = state.WORLD_TILES_X;
    for (const s of sites.values()) if (standingTown(s) && portOf(s)) for (let i = 0; i < W * state.WORLD_TILES_Y; i += 1777) {
      const x = i % W, y = Math.floor(i / W), d = Math.hypot(x - s.keepX, y - s.keepY);
      if (d < 60 || d > 150 || !floats(x, y) || !shoreNear(x + 0.5, y + 0.5, 3)) continue;
      const to = portOf(s)!.berths[0], way = planSail("riverBarge", [x, y], to), a = shoreNear(x + 0.5, y + 0.5, 3)!, z = shoreNear(to[0] + 0.5, to[1] + 0.5, 8);
      const road = way && z && walkPath({ x: Math.floor(a.x / TS), y: Math.floor(a.y / TS) }, { x: Math.floor(z.x / TS), y: Math.floor(z.y / TS) });
      if (road && way.seconds < road.length / wagonSpeed && Math.hypot(a.x - z.x, a.y - z.y) > (ARMY_HOME_RANGE_TILES + 8) * TS && (!route || way.seconds > route.sail)) route = { town: s, from: [x, y], to, sail: way.seconds, road: road.length / wagonSpeed };
    }
  });
  if (route) { log(`seed ${seed}: ${route.town.name}`); break; }
}
assert.ok(route, "a port town with water and a road to it");
const r = route;
players.set(hero.id, hero); mobs.clear(); colonists.clear();
state.creative = false; state.cycleTick = 10 * GAME_DAY_TICKS + 100;

withClan(clans[0], () => {
  const W = state.WORLD_TILES_X;
  // ---- the same route by barge and by the best wagon ----
  delete state.progress.boats;
  const barge = addBoat("riverBarge", [r.from]);
  barge.route = planSail("riverBarge", r.from, r.to)!.path; barge.bound = "there";
  const took = step(() => !barge.route, 600);
  assert.ok(took < r.road, `the barge takes ${took.toFixed(0)} s, the wagon ${r.road.toFixed(0)}`);
  assert.ok(cargoBudget("riverBarge") > wagon.cargo, "it carries more");
  log(`PASS the same route: a barge ${took.toFixed(0)} s with ${cargoBudget("riverBarge")} gold of goods, the best wagon ${r.road.toFixed(0)} s with ${wagon.cargo}`);

  // ---- a trade run from the clan's Dock ----
  const dry = shoreNear(r.from[0] + 0.5, r.from[1] + 0.5, 3)!;
  Object.assign(barge, { x: r.from[0] + 0.5, y: r.from[1] + 0.5 });
  Object.assign(state.stock, { wood: 1500, rock: 1500, gold: 0, grain: 3000 });
  r.town.sighted = true; r.town.stock.gold = 5000;
  handleBoatTrade(hero, barge.id, r.town.name, havens);
  assert.ok(idle(barge) && /your own yards/.test(said.at(-1)!), "it loads only at a yard");
  setTile(Math.floor(dry.y / TS) * W + Math.floor(dry.x / TS), T.Dock);
  clans[0].relations[r.town.num] = -50;
  handleBoatTrade(hero, barge.id, r.town.name, havens);
  assert.ok(idle(barge) && /Friendly/.test(said.at(-1)!), `no trade with those who are no friends (${said.at(-1)})`);
  clans[0].relations[r.town.num] = 60;
  handleBoatTrade(hero, barge.id, r.town.name, havens);
  assert.equal(barge.trade?.leg, "out", said.at(-1));
  assert.ok(barge.trade!.value > wagon.cargo, `${barge.trade!.value} gold of goods aboard`);
  assert.ok((state.stock.wood ?? 0) + (state.stock.rock ?? 0) + (state.stock.grain ?? 0) < 6000, "the goods left the stores");
  const kept = sanitizeBoats(JSON.parse(JSON.stringify(state.progress.boats)))![0];
  assert.deepEqual([kept.trade, kept.cargo], JSON.parse(JSON.stringify([barge.trade, barge.cargo])));
  const trip = step(() => !barge.trade, 900);
  assert.ok(!barge.cargo && state.stock.gold > 0 && Math.hypot(barge.x - r.from[0], barge.y - r.from[1]) < 2, `home with ${state.stock.gold} gold`);
  log(`PASS a trade run brings ${state.stock.gold} gold home in ${trip.toFixed(0)} s (${said.at(-1)})`);

  // ---- a host's supplies ----
  state.townCenters = [{ x: Math.floor(dry.x / TS), y: Math.floor(dry.y / TS), level: 1, hp: 1000, maxHp: 1000, clan: 0, name: "Dockham" } as never];
  const land = shoreNear(r.to[0] + 0.5, r.to[1] + 0.5, 8)!;
  const men = Array.from({ length: 20 }, () => { const c = spawnSoldierAt("spearman", land.x, land.y, 0)!; c.marchWith = hero.profileKey; return c; });
  const need = () => { Object.assign(state.stock, { grain: 5000, wood: 500, gold: 500 }); logisticsOf().pack = 0; };
  const boats = state.progress.boats!;
  need(); delete state.progress.boats;
  const cart = sendCaravan(clans[0])!, cartTime = cart.path.at(-1)!.t;
  assert.ok(cart && !cart.boat, "with no boat it goes by road");
  supplyCaravans.clear();
  need(); state.progress.boats = boats;
  const run = sendCaravan(clans[0])!, runTime = run.path.at(-1)!.t;
  assert.ok(run?.boat && barge.errand === run.id, `by barge: ${said.at(-1)}`);
  assert.ok(run.goods.food > cart.goods.food && runTime < cartTime && run.risk <= cart.risk, `barge ${run.goods.food} food in ${runTime / 20} s at ${run.risk}, cart ${cart.goods.food} in ${cartTime / 20} s at ${cart.risk}`);
  const saved = JSON.parse(JSON.stringify(caravansForSave()));
  restoreCaravans(saved);
  assert.equal(JSON.stringify(caravansForSave()), JSON.stringify(saved));
  const now = [...supplyCaravans.values()][0];
  now.raidAt = undefined;
  step(() => supplyCaravans.size === 0, 900);
  assert.equal(logisticsOf().pack, run.goods.food, "the food is in the pack");
  step(() => !barge.route, 900);
  assert.ok(idle(barge) && Math.hypot(barge.x - r.from[0], barge.y - r.from[1]) < 2, "and the barge is back at its berth");
  log(`PASS supplies by barge: ${run.goods.food} food in ${(runTime / 20).toFixed(0)} s (by cart ${cart.goods.food} in ${(cartTime / 20).toFixed(0)} s), and the barge comes back`);
  // The boat lost on the way: so are the goods.
  need();
  const last = sendCaravan(clans[0])!;
  assert.ok(last?.boat);
  state.progress.boats = state.progress.boats!.filter((b: Boat) => b !== barge);
  step(() => supplyCaravans.size === 0, 5);
  assert.ok(supplyCaravans.size === 0 && /is lost/.test(said.at(-1)!) && men.length === 20, "a boat lost takes the goods with it");
  log("PASS a boat lost takes its goods with it");
});
process.exit(0);
