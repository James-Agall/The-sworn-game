// Q4c.8 crews: every boat of the clan has its hands, who eat and draw wages at dawn by a militiaman's rates; the party screen and
// the army's totals show them; unpaid or unfed they go ashore and the boat cannot sail until a crew is taken on; a crew can
// be paid off; a hired boat's crew costs nothing more; a fishing boat at a yard brings in fish. In-process. `npm test -- boat-crew`.
import assert from "node:assert/strict";
import { TileType } from "@colony/shared/protocol";
import { BOATS } from "@colony/shared/boats";
import { GAME_DAY_TICKS, OWN_UNPAID_DAYS_BEFORE_LEAVING, UNFED_DAYS_BEFORE_LEAVING } from "./src/constants.js";
import { clans, colonists, mobs, players, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { generateWorld, setWorldSize } from "./src/worldgen.js";
import { WORLDGEN_VERSION } from "./src/worldbase.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadCampTemplates } from "./src/camps.js";
import { addBoat, floats, sanitizeBoats } from "./src/boats.js";
import { fishInStore } from "./src/fishing.js";
import { crewsDawn, fishCatch, handleBoatCrew } from "./src/crews.js";
import { armyUpkeepView, troopRation, troopWage } from "./src/armyUpkeep.js";
import { handleBoatOrder } from "./src/sailing.js";
import { setTile } from "./src/chunks.js";
import type { Player } from "./src/types.js";

loadBuildingTemplates(); loadSettlementTemplates(); loadCampTemplates();
const log = console.log;
console.log = () => {}; setWorldSize(256); await generateWorld(4, (fn) => withClan(clans[0], fn), WORLDGEN_VERSION); console.log = log;
const said: string[] = [];
const p = { id: "p", profileKey: "crew", clan: 0, dead: false, hp: 100, x: 0, y: 0, input: { dx: 0, dy: 0 }, socket: { readyState: 1, OPEN: 1, bufferedAmount: 0, send: (m: string) => { const j = JSON.parse(m); if (j.text) said.push(j.text); } } } as unknown as Player;
players.set(p.id, p); mobs.clear(); colonists.clear();
state.creative = false; state.cycleTick = GAME_DAY_TICKS;
const W = state.WORLD_TILES_X;
let sea: [number, number] | undefined;
for (let y = 10; y < W - 10 && !sea; y++) for (let x = 10; x < W - 10 && !sea; x++) if (floats(x, y) && floats(x + 3, y) && floats(x, y + 3) && !floats(x - 5, y)) sea = [x, y];
assert.ok(sea, "water");
withClan(clans[0], () => {
  delete state.progress.boats;
  Object.assign(state.stock, { gold: 100, grain: 1000, fruit: 0, meat: 0 });
  const view = () => armyUpkeepView();
  const ship = addBoat("seaShip", [sea!]), n = BOATS.seaShip.crew;
  const row = view().fleet[0];
  assert.ok(row.crew === n && Math.abs(row.wages - n * troopWage("militia", false)) < 0.06 && Math.abs(row.food - n * troopRation("militia")) < 0.06, JSON.stringify(row));
  assert.ok(view().wages === Math.ceil(n * troopWage("militia", false)) && view().food === Math.ceil(n * troopRation("militia")) && view().goldDays === 100 / (n * troopWage("militia", false)), "in the army's totals and days left");
  crewsDawn();
  assert.ok(state.stock.gold === 100 - view().wages && state.stock.grain === 1000 - view().food, `a dawn: ${state.stock.gold} gold, ${state.stock.grain} grain`);
  log(`PASS a sea ship's crew of ${n} costs ${view().wages} gold and ${view().food} food a day, in the party screen and at dawn`);

  const hired = addBoat("riverBarge", [sea!], { hired: { from: "A port", until: 1e9 } });
  assert.ok(view().fleet[1].hired && !view().fleet[1].wages && view().wages === 5, "a hired boat's crew is in its hire");
  state.progress.boats = [ship]; void hired;

  state.stock.gold = 0;
  for (let i = 0; i < OWN_UNPAID_DAYS_BEFORE_LEAVING; i++) { assert.ok(!ship.laidUp); crewsDawn(); }
  assert.ok(ship.laidUp && !view().wages && !view().fleet[0].crew, "unpaid, they go ashore");
  const kept = sanitizeBoats(JSON.parse(JSON.stringify([ship])))!;
  assert.ok(kept[0].laidUp, "saved so");
  handleBoatOrder(p, ship.id, "x", () => [{ name: "x", x: sea![0] + 3, y: sea![1] }]);
  assert.ok(!ship.route && /no crew/.test(said.at(-1)!), said.at(-1));
  handleBoatCrew(p, ship.id, true);
  assert.ok(!ship.laidUp && view().fleet[0].crew === n);
  state.stock.gold = 100; Object.assign(state.stock, { grain: 0, fruit: 0, meat: 0 });
  for (let i = 0; i < UNFED_DAYS_BEFORE_LEAVING; i++) crewsDawn();
  assert.ok(ship.laidUp && state.stock.grain === 0, "unfed too");
  handleBoatCrew(p, ship.id, true); handleBoatCrew(p, ship.id, false);
  assert.ok(ship.laidUp, "paid off by the player");
  log("PASS a crew without wages or food goes ashore, and the boat sails only once another is taken on");

  // A fishing boat, by a Dock.
  delete state.progress.boats;
  const net = addBoat("fishingBoat", [sea!]);
  Object.assign(state.stock, { gold: 100, grain: 100, fruit: 0, meat: 0 });
  crewsDawn();
  assert.equal(fishInStore(), 0, "no fish without a yard to land them");
  let land = -1;
  for (let y = sea![1] - 8; y <= sea![1] + 8 && land < 0; y++) for (let x = sea![0] - 8; x <= sea![0] + 8; x++) if (!floats(x, y)) { land = y * W + x; break; }
  assert.ok(land >= 0, "a shore near");
  setTile(land, TileType.Dock);
  assert.equal(view().fleet[0].fish, fishCatch());
  crewsDawn();
  assert.ok(fishInStore() === fishCatch() && net.kind === "fishingBoat", `${fishInStore()} fish`);
  log(`PASS a fishing boat at a Dock lands ${fishCatch()} fish a day (its crew eats ${view().fleet[0].food})`);
});
process.exit(0);
