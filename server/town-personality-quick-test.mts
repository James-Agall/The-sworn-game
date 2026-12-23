// Q3.8 town personalities, the fast part (no worldgen): ten made-up towns get half aggressive, half passive, the same
// again when assigned afresh (an old save's load); after 20 dawns of the town economy the aggressive ones field more
// soldiers (bought from their purse) and the passive ones hold more stock; aggressive towns offer more and better
// volunteers. The 20-day run on 3 generated worlds is town-personality-test.mts.
import assert from "node:assert/strict";
import { TRADE_GOODS } from "@colony/shared/protocol";
import { clans, mobs, parkedMobs, sites, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { spawnGuardian } from "./src/worldgen.js";
import { settlementsDawn } from "./src/diplomacy.js";
import { townsSnapshot } from "./src/townRecruit.js";
import { AGGRESSIVE_EXTRA_SOLDIERS_MAX, AGGRESSIVE_SOLDIER_GOLD, assignTownPersonalities } from "./src/townPersonality.js";
import { GAME_DAY_TICKS, SETTLEMENT_PRODUCTION } from "./src/constants.js";
import { troopRation } from "./src/armyUpkeep.js";
import type { Player, SiteState, SiteTemplateId } from "./src/types.js";

const templates: SiteTemplateId[] = ["hearthmoor", "ironhold", "riverwatch"];
for (let i = 0; i < 10; i++) {
  const id = `settlement:quick-${i}`;
  const x = 10 + i * 12, y = 20;
  const garrison = [0, 1, 2].map((k) => spawnGuardian(k < 2 ? "townGuard" : "townArcher", { x: x + k, y: y + 1 }, id, "fort").id);
  sites.set(id, {
    id, num: i + 1, kind: "fort", faction: "human", template: templates[i % 3], name: `Town ${i}`,
    x0: x - 3, y0: y - 3, x1: x + 3, y1: y + 3, apron: 2, keepX: x, keepY: y, homeX: 0, homeY: 0, tier: 1, growthTick: 0,
    awake: false, lastSimTick: 0, provoked: false, stock: { grain: 40, gold: 50 }, garrisonRoster: { townGuard: 2, townArcher: 1 },
    garrisonMax: 3, garrison, workers: [], posts: [], sighted: true, cleared: false, captured: false, owner: null,
  } as SiteState);
}
const towns = () => [...sites.values()];
assignTownPersonalities();
const first = new Map(towns().map((s) => [s.id, s.personality]));
assert.equal(towns().filter((s) => s.personality === "aggressive").length, 5, "half aggressive");
assert.equal(towns().filter((s) => s.personality === "passive").length, 5, "half passive");
for (const s of towns()) delete s.personality;
assignTownPersonalities();
for (const s of towns()) assert.equal(s.personality, first.get(s.id), `${s.id}: same personality when assigned afresh`);

// Volunteers: at the same standing, an aggressive town offers more soldiers, a level higher.
const player = { clan: 0, x: 0, y: 0, dead: false } as unknown as Player;
const snap = townsSnapshot(player);
const offers = (p: string) => snap.towns.filter((t) => t.personality === p).flatMap((t) => t.offers.filter((o) => o.kind !== "villager"));
const per = (p: string) => offers(p).length / snap.towns.filter((t) => t.personality === p).length;
assert.ok(snap.towns.every((t) => t.personality), "the Towns window gets each town's personality");
assert.ok(per("aggressive") > per("passive"), `more volunteers (${per("aggressive")} vs ${per("passive")})`);
assert.ok(Math.min(...offers("aggressive").map((o) => o.level)) > Math.max(...offers("passive").map((o) => o.level)), "better volunteers");

for (let d = 0; d < 20; d++) {
  state.cycleTick += GAME_DAY_TICKS;
  withClan(clans[0], () => settlementsDawn());
}
const soldiers = (s: SiteState) => s.garrison.filter((id) => mobs.has(id) || parkedMobs.has(id)).length;
const stock = (s: SiteState) => TRADE_GOODS.reduce((n, g) => n + Math.floor(s.stock[g] ?? 0), 0);
const avg = (p: string, f: (s: SiteState) => number) => { const l = towns().filter((s) => s.personality === p); return l.reduce((n, s) => n + f(s), 0) / l.length; };
for (const s of towns()) {
  // Q3.11: it buys only the soldiers its own food feeds and its purse pays for (Q3.13 half rations: a mining town's
  // food feeds 12, its gold buys fewer; more would come by trade).
  const p = SETTLEMENT_PRODUCTION[s.template] ?? {};
  const feeds = Math.floor(((p.grain ?? 0) + (p.fruit ?? 0) + (p.meat ?? 0)) / troopRation("spearman"));
  if (s.personality === "aggressive" && feeds >= 3 + AGGRESSIVE_EXTRA_SOLDIERS_MAX && (s.stock.gold ?? 0) >= AGGRESSIVE_SOLDIER_GOLD) assert.equal(soldiers(s), 3 + AGGRESSIVE_EXTRA_SOLDIERS_MAX, `${s.id}: bought its extra soldiers`);
  else if (s.personality === "aggressive") assert.ok(soldiers(s) > 3 && soldiers(s) <= 3 + AGGRESSIVE_EXTRA_SOLDIERS_MAX, `${s.id}: bought what its food, purse and caravans support (${soldiers(s)}, own food feeds ${feeds}, gold ${Math.floor(s.stock.gold ?? 0)})`);
  else assert.equal(soldiers(s), 3, `${s.id}: a passive town buys none`);
}
const sA = avg("aggressive", soldiers), sP = avg("passive", soldiers), kA = avg("aggressive", stock), kP = avg("passive", stock);
assert.ok(kP > kA, `passive towns hold more stock (${kP} vs ${kA})`);
console.log(`PASS town personalities (quick): soldiers ${sA} vs ${sP}, stock ${kA.toFixed(0)} vs ${kP.toFixed(0)}, volunteers ${per("aggressive")} vs ${per("passive")}`);
