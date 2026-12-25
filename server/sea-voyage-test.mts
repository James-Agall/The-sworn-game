// Q4c.6 the host by sea, in-process on seeded worlds: a hero with 40 soldiers near a sea ship is taken by it from one port to
// another when that is much the quicker way (or the only one); the ship carries them, all land together, a dawn on the way is
// eaten from the pack, the ship lies in the new port afterwards; without room for all there is no voyage; a save on the way
// keeps it; the host can turn at sea, and the way never leaves the water. `npm test -- sea-voyage`.
import assert from "node:assert/strict";
import { TILE_SIZE as TS, TICK_RATE, TileType } from "@colony/shared/protocol";
import { GAME_DAY_TICKS } from "./src/constants.js";
import { clans, colonists, mobs, players, sites, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { generateWorld, setWorldSize } from "./src/worldgen.js";
import { WORLDGEN_VERSION } from "./src/worldbase.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadCampTemplates } from "./src/camps.js";
import { addBoat, floats } from "./src/boats.js";
import { planSail, shoreNear } from "./src/sailing.js";
import { portOf, boatRows } from "./src/ports.js";
import { standingTown } from "./src/diplomacy.js";
import { spawnSoldierAt } from "./src/creative.js";
import { applyDailyFoodConsumption } from "./src/colonists.js";
import { logisticsOf } from "./src/armyUpkeep.js";
import { handleHostTravel, planRoute, stepHostTravel, travelView } from "./src/hostTravel.js";
import { addPirate, stepPirates } from "./src/seaFight.js";
import { fights, pirates } from "./src/pirates.js";
import { atSea } from "./src/seaVoyage.js";
import { journeys, journeysForSave, restoreJourneys } from "./src/onRoad.js";
import type { Player, SiteState } from "./src/types.js";

loadBuildingTemplates(); loadSettlementTemplates(); loadCampTemplates();
const log = console.log;
const p = { id: "p", profileKey: "profile:sea", clan: 0, dead: false, hp: 100, x: 0, y: 0, input: { dx: 0, dy: 0 }, socket: { readyState: 1, OPEN: 1, bufferedAmount: 0, send: (m: string) => { const j = JSON.parse(m); if (j.text) said.push(j.text); } } } as unknown as Player;
const said: string[] = [];
interface Trip { a: SiteState; b: SiteState; from: [number, number]; sea: number; land: number }
let trip: Trip | undefined;
for (const seed of [4, 1, 2, 3, 5, 6, 7, 8]) {
  console.log = () => {}; setWorldSize(1024); await generateWorld(seed, (fn) => withClan(clans[0], fn), WORLDGEN_VERSION); console.log = log;
  const ports = [...sites.values()].filter((s) => standingTown(s) && portOf(s));
  for (const a of ports) for (const b of ports) if (!trip && a !== b && Math.hypot(a.keepX - b.keepX, a.keepY - b.keepY) > 150) {
    const from = portOf(a)!.berths[0], to = portOf(b)!.berths[0], land = planRoute({ x: from[0], y: from[1] }, { x: to[0], y: to[1] }, 70)?.at(-1)!.t ?? Infinity;
    if (land < 2.5 * TICK_RATE * (Math.hypot(from[0] - to[0], from[1] - to[1]) / 6)) continue;
    const sail = planSail("seaShip", from, to);
    if (!sail) continue;
    if (sail.seconds * TICK_RATE + 200 < land * 0.6 && sail.seconds > 25) trip = { a, b, from, sea: sail.seconds, land: land / TICK_RATE };
  }
  log(`seed ${seed}: ${ports.length} ports${trip ? `, ${trip.a.name} to ${trip.b.name}: ${trip.sea.toFixed(0)} s by sea, ${trip.land.toFixed(0)} by land` : ""}`);
  if (trip) break;
}
assert.ok(trip, "two ports with the sea between them");
const { a, b, from } = trip;
players.set(p.id, p); mobs.clear(); colonists.clear();
withClan(clans[0], () => {
  for (const s of [a, b]) s.sighted = true;
  state.creative = false; state.townCenters = [{ x: 5, y: 5, level: 1, hp: 1000, maxHp: 1000, clan: 0, name: "Far home" } as never];
  const quay = shoreNear(from[0] + 0.5, from[1] + 0.5, 12)!, aim = shoreNear(portOf(b)!.berths[0][0] + 0.5, portOf(b)!.berths[0][1] + 0.5, 12)!, to = { x: Math.floor(aim.x / TS), y: Math.floor(aim.y / TS) };
  p.x = quay.x; p.y = quay.y;
  const men = Array.from({ length: 40 }, () => { const c = spawnSoldierAt("spearman", quay.x, quay.y, 0)!; c.marchWith = p.profileKey; return c; });
  const pass = (until: () => boolean, seconds: number) => { let n = 0; for (; n < seconds * TICK_RATE && !until(); n++) { state.cycleTick++; stepHostTravel(); } return n / TICK_RATE; };
  state.cycleTick = 10 * GAME_DAY_TICKS;
  delete state.progress.boats;
  assert.ok(!travelView(p, to).plan!.ship, "no ship, no voyage");
  const barge = addBoat("riverBarge", [from]);
  assert.ok(!travelView(p, to).plan!.ship, "a barge has no room for 41");
  state.progress.boats = []; assert.ok(barge);
  const ship = addBoat("seaShip", [from]);
  const plan = travelView(p, to).plan!;
  assert.ok(plan.ship && !plan.blocked, `by ship to ${plan.ship}`);
  log(`PASS the way to ${b.name} goes by ship: ${plan.seconds} s`);

  logisticsOf().pack = 400;
  handleHostTravel(p, to);
  const j = journeys.get(p.profileKey)!;
  assert.ok(j.units.length === 40 && j.ships?.[0] === ship.id && ship.errand === j.key, said.at(-1));
  assert.ok(pass(() => atSea(j, state.cycleTick), 200) < 200, "they put to sea");
  pass(() => false, 20);
  assert.ok(Math.hypot(ship.x - p.x / TS, ship.y - p.y / TS) < 1 && men[7].x === p.x && /Sailing with the host/.test(boatRows()[0].state), "the ship carries the host");
  const wet = () => { const q = j.path.filter((r) => r.wet); return q.every((r) => floats(Math.floor(r.x), Math.floor(r.y)) || r === q[0] || r === q.at(-1)); };
  assert.ok(wet(), "the way at sea keeps to the water");
  const before = logisticsOf().pack;
  applyDailyFoodConsumption();
  assert.ok(logisticsOf().pack < before && men.every((c) => !c.unfedDays), `a dawn at sea eats from the pack (${before} to ${logisticsOf().pack})`);
  const saved = JSON.parse(JSON.stringify(journeysForSave()));
  for (const c of j.units) colonists.set(c.id, c);
  restoreJourneys(saved);
  assert.equal(JSON.stringify(journeysForSave()), JSON.stringify(saved));
  log(`PASS at sea the ship carries them, a dawn takes ${(before - logisticsOf().pack).toFixed(0)} food from the pack, and a save keeps the voyage`);

  // Turned about at sea, and back again: still by ship.
  handleHostTravel(p, { x: Math.floor(quay.x / TS), y: Math.floor(quay.y / TS) });
  const back = journeys.get(p.profileKey)!;
  assert.ok(back.ships?.length === 1 && atSea(back, state.cycleTick + 1), `turned: ${said.at(-1)}`);
  pass(() => false, 2);
  handleHostTravel(p, to);
  // Q4c.7: pirates meet them half way: the host stands on its deck again, and with the pirates dead it sails on by itself.
  pass(() => atSea(journeys.get(p.profileKey)!, state.cycleTick + 10 * TICK_RATE) && state.tiles[Math.floor(ship.y) * state.WORLD_TILES_X + Math.floor(ship.x)] === TileType.SeaWater, 60);
  addPirate(Math.floor(ship.x), Math.floor(ship.y), 24);
  for (let n = 0; n < 5 * TICK_RATE && !fights.size; n++) { state.cycleTick++; stepHostTravel(); stepPirates(1 / TICK_RATE); }
  assert.ok(fights.size === 1 && !journeys.size && !p.onRoad && ship.aboard?.length === 40 && men.every((c) => colonists.has(c.id)), `grappled: ${said.at(-1)}`);
  // Undecided for too long, the ships part and the host goes on; met again, the pirates are beaten.
  [...fights.values()][0].since -= 1e6;
  for (let n = 0; n < 2 * TICK_RATE && fights.size; n++) { state.cycleTick++; stepPirates(1 / TICK_RATE); }
  assert.ok(!fights.size && journeys.get(p.profileKey)?.ships?.[0] === ship.id && pirates.size >= 1, `parted: ${said.at(-1)}`);
  mobs.clear(); [...pirates.values()][0].restUntil = 0;
  for (let n = 0; n < 5 * TICK_RATE && !fights.size; n++) { state.cycleTick++; stepHostTravel(); stepPirates(1 / TICK_RATE); }
  assert.equal(fights.size, 1, "met again");
  mobs.clear();
  for (let n = 0; n < 2 * TICK_RATE && fights.size; n++) { state.cycleTick++; stepPirates(1 / TICK_RATE); }
  const on = journeys.get(p.profileKey);
  assert.ok(!fights.size && on?.ships?.[0] === ship.id && on.units.length === 40 && !ship.pilot && !ship.aboard && state.progress.boats!.length === 2, `sails on: ${said.at(-1)}`);
  log("PASS pirates grapple the ship on its way; once they are beaten the host sails on");
  const took = pass(() => !journeys.size, 900);
  assert.ok(!journeys.size && !p.onRoad, `landed after ${took} s`);
  const live = [...colonists.values()].filter((c) => c.marchWith === p.profileKey);
  assert.equal(live.length, 40, "all forty");
  const spread = Math.max(...live.map((c) => Math.hypot(c.x - p.x, c.y - p.y) / TS)), off = Math.hypot(p.x / TS - to.x, p.y / TS - to.y);
  assert.ok(spread < 25 && off < 20, `they stand together (${spread.toFixed(0)} tiles) at ${b.name} (${off.toFixed(0)} away)`);
  const berth = portOf(b)!.berths[0];
  assert.ok(!ship.errand && Math.hypot(ship.x - berth[0], ship.y - berth[1]) < 40 && floats(Math.floor(ship.x), Math.floor(ship.y)), `the ship lies in the new port, free (${ship.errand} at ${ship.x},${ship.y}, port ${berth}, ${JSON.stringify(j.ships)})`);
  log(`PASS forty soldiers land together at ${b.name}, and the ship lies there`);
});
process.exit(0);
