// Poaching in a real stamped settlement: a resident goes at once, stays gone across sleep and wake, and the town
// is back to strength after the refill period. Run through the runner: `npm test -- recruit-town`.
import assert from "node:assert/strict";
import * as stt from "./src/settlementTemplates.js";
import { gates, hearths, mobs, state } from "./src/state.js";
import { clearSites, despawnSiteWorkers, removeResident, spawnSiteWorkers } from "./src/sites.js";
import { clearOwners } from "./src/tiles.js";
import { markTileRegistryStale } from "./src/chunks.js";
import { gameDay } from "./src/diplomacy.js";
import { poached, REPLACED_AFTER_DAYS } from "./src/recruit/departed.js";
import { GAME_DAY_TICKS } from "./src/constants.js";
import * as bt from "./src/buildingTemplates.js";
import { TileType } from "@colony/shared/protocol";
bt.loadBuildingTemplates();
stt.loadSettlementTemplates();
state.tiles.fill(TileType.Empty);
markTileRegistryStale();
mobs.clear(); hearths.clear(); clearOwners(); clearSites(); gates.clear();
const tpl = stt.settlementTemplateById("village-street")!;
const s = stt.stampSettlement(tpl, 20, 20);
const workers = () => s.workers.map((id) => mobs.get(id)!).filter(Boolean);
const count = (role: string) => workers().filter((m) => m.siteWorker === role).length;
s.awake = true; s.sighted = true;
spawnSiteWorkers(s);
const full = s.workers.length, movable = count("farm") + count("mine"), trader = s.workers[0];
assert.ok(movable >= 2, `the test town has farm or mine residents (${movable})`);

poached.push({ site: s.id, day: gameDay() });
removeResident(s.id);
assert.equal(s.workers.length, full - 1, "one resident leaves at once");
assert.ok(s.workers.includes(trader), "the trader stays");

despawnSiteWorkers(s); spawnSiteWorkers(s);
assert.equal(s.workers.length, full - 1, "still gone after the town sleeps and wakes");

for (let i = 0; i < 40; i++) poached.push({ site: s.id, day: gameDay() });
despawnSiteWorkers(s); spawnSiteWorkers(s);
assert.ok(s.workers.length > 0 && s.workers[0] === trader, "even a heavily poached town keeps its trader");
poached.length = 1;

state.cycleTick += REPLACED_AFTER_DAYS * GAME_DAY_TICKS;
despawnSiteWorkers(s); spawnSiteWorkers(s);
assert.equal(s.workers.length, full, "a newcomer has filled the place");
console.log("PASS poaching in a real settlement");
process.exit(0);
