// Q3.11 NPC towns pay upkeep, the fast part (no worldgen): a town's soldiers (garrison + its band on the march) eat
// and draw wages at dawn by the player's own rates (armyUpkeep.ts troopRation / troopWage, own soldiers); a town short
// of food loses those it cannot feed after UNFED_DAYS_BEFORE_LEAVING dawns, short of gold those it cannot pay after
// OWN_UNPAID_DAYS_BEFORE_LEAVING; a short town buys no more soldiers; town food is on the colony's scale. The 20-day
// run on 3 generated worlds is town-upkeep-test.mts.
import assert from "node:assert/strict";
import { mobs, parkedMobs, sites, state } from "./src/state.js";
import { spawnGuardian } from "./src/worldgen.js";
import { townUpkeep, townUpkeepStats, warbands, type Warband } from "./src/warbands.js";
import { troopRation, troopWage } from "./src/armyUpkeep.js";
import {
  ARMY_RATION, FOOD_PER_COLONIST_PER_DAY, OWN_UNPAID_DAYS_BEFORE_LEAVING, OWN_WAGE_SHARE, SETTLEMENT_PRODUCTION, SETTLEMENT_STOCK_CAP,
  TOWN_FOOD_SCALE, UNFED_DAYS_BEFORE_LEAVING, settlementStockCap,
} from "./src/constants.js";
import { TROOPS } from "@colony/shared/towns";
import type { SiteState } from "./src/types.js";

let n = 0;
function town(stock: SiteState["stock"], guards = 4, archers = 2): SiteState {
  const id = `settlement:upkeep-${n++}`;
  const x = 10 + n * 12, y = 20;
  const garrison = Array.from({ length: guards + archers }, (_, k) => spawnGuardian(k < guards ? "townGuard" : "townArcher", { x: x + k, y: y + 1 }, id, "fort").id);
  const s = {
    id, num: n, kind: "fort", faction: "human", template: "hearthmoor", name: `Town ${n}`, personality: "aggressive",
    x0: x - 3, y0: y - 3, x1: x + 3, y1: y + 3, apron: 2, keepX: x, keepY: y, homeX: 0, homeY: 0, tier: 1, growthTick: 0,
    awake: false, lastSimTick: 0, provoked: false, stock: { ...stock }, garrisonRoster: { townGuard: guards, townArcher: archers },
    garrisonMax: guards + archers, garrison, workers: [], posts: [], sighted: true, cleared: false, captured: false, owner: null,
  } as SiteState;
  sites.set(id, s);
  return s;
}
const living = (s: SiteState) => s.garrison.filter((id) => mobs.has(id) || parkedMobs.has(id)).length;
const close = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 0.11, `${what}: ${a} vs ${b}`);

// One source of truth: the town's rates are the player's (own soldiers: OWN_WAGE_SHARE of the TROOPS wage).
assert.equal(troopRation("spearman"), ARMY_RATION.spearman * FOOD_PER_COLONIST_PER_DAY);
assert.equal(troopRation("cavalry"), ARMY_RATION.cavalry * FOOD_PER_COLONIST_PER_DAY);
assert.equal(troopWage("archer", false), TROOPS.archer.wage * OWN_WAGE_SHARE);
assert.equal(troopWage("archer", true), TROOPS.archer.wage);
// One food scale: town food output and caps are x TOWN_FOOD_SCALE; other goods as before; every template feeds its 6 guards.
assert.equal(TOWN_FOOD_SCALE, FOOD_PER_COLONIST_PER_DAY);
assert.equal(settlementStockCap("grain"), Math.round(SETTLEMENT_STOCK_CAP * TOWN_FOOD_SCALE));
assert.equal(settlementStockCap("iron"), SETTLEMENT_STOCK_CAP);
for (const [t, p] of Object.entries(SETTLEMENT_PRODUCTION)) {
  const food = (p!.grain ?? 0) + (p!.fruit ?? 0) + (p!.meat ?? 0);
  assert.ok(food >= 6 * troopRation("spearman"), `${t} grows food for its own 6 guards (${food})`);
}

// Fed and paid: 6 soldiers (4 guards as spearmen, 2 archers) eat 6 rations, grain first, and draw 6 own wages.
const rich = town({ grain: 3 * troopRation("spearman"), fruit: 100, gold: 50 });
assert.equal(townUpkeep(rich), true, "a town with stores to spare can keep one more");
close(rich.stock.grain ?? 0, 0, "grain eaten first");
close(rich.stock.fruit ?? 0, 100 - 3 * troopRation("spearman"), "then fruit");
close(rich.stock.gold ?? 0, 50 - 4 * troopWage("spearman", false) - 2 * troopWage("archer", false), "wages from the purse");
assert.deepEqual({ ...townUpkeepStats.get(rich.id)!, day: 0 }, { day: 0, soldiers: 6, fed: 6, paid: 6, left: 0 });
assert.equal(living(rich), 6);

// No food: kept through the grace, then the ones it cannot feed leave (with food for 3, three stay).
const hungry = town({ gold: 500 });
for (let d = 1; d <= UNFED_DAYS_BEFORE_LEAVING; d++) {
  hungry.stock.grain = 3 * troopRation("spearman") + 0.5;
  const more = townUpkeep(hungry);
  assert.equal(more, false, "a short town buys no more");
  const st = townUpkeepStats.get(hungry.id)!;
  assert.equal(st.fed, 3, `day ${d}: fed 3`);
  assert.equal(living(hungry), d < UNFED_DAYS_BEFORE_LEAVING ? 6 : 3, `day ${d}: ${d < UNFED_DAYS_BEFORE_LEAVING ? "grace" : "the unfed leave"}`);
}
assert.equal(hungry.unfedDays, undefined, "the rest are fed: the count starts again");
hungry.stock.grain = 0;
townUpkeep(hungry);
townUpkeep(hungry);
assert.equal(living(hungry), 0, "no food at all: they all go after the grace");

// No gold: OWN_UNPAID_DAYS_BEFORE_LEAVING dawns, then those it cannot pay leave.
const poor = town({ grain: 1000 });
for (let d = 1; d <= OWN_UNPAID_DAYS_BEFORE_LEAVING; d++) {
  poor.stock.gold = 2.5;
  townUpkeep(poor);
  assert.equal(townUpkeepStats.get(poor.id)!.paid, 2, `day ${d}: paid 2`);
  assert.equal(living(poor), d < OWN_UNPAID_DAYS_BEFORE_LEAVING ? 6 : 2, `day ${d}`);
}

// Its band on the march is its soldiers too: fed first, and leaves last.
const banded = town({ grain: 0, gold: 500 }, 1, 0);
const w = { id: "warband:upkeep", faction: "town", template: "hearthmoor", roster: { townGuard: 2 }, memberIds: [], route: [{ x: 0, y: 0 }], idx: 0, x0: 0, y0: 0,
  sighted: false, materialised: false, retries: 0, spawnedTick: 0, wokeTick: 0, fromSite: banded.id, target: "none" } as Warband;
warbands.set(w.id, w);
for (let d = 0; d < UNFED_DAYS_BEFORE_LEAVING; d++) townUpkeep(banded);
assert.equal(townUpkeepStats.get(banded.id)!.soldiers, 3, "garrison + band counted");
assert.equal(living(banded), 0, "the garrison goes first");
assert.ok(!warbands.has(w.id), "then the band, and an empty band is gone");
state.cycleTick = 0;
console.log(`PASS town upkeep (quick): ration ${troopRation("spearman")}, wage ${troopWage("spearman", false)}; grace ${UNFED_DAYS_BEFORE_LEAVING} unfed / ${OWN_UNPAID_DAYS_BEFORE_LEAVING} unpaid dawns`);
