// Q3.12: days of food and wages left, and a notice a day before soldiers leave unfed or unpaid. In-process, seeded.
import assert from "node:assert/strict";
import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";
import { generateWorld } from "./src/worldgen.js";
import { clans, colonists, players, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { applyDailyFoodConsumption, spawnColonistForPost } from "./src/colonists.js";
import { hired } from "./src/townLedger.js";
import { townWagesDawn } from "./src/townRecruit.js";
import { armyDays, armySoldiers } from "./src/armyUpkeep.js";
import type { Player } from "./src/types.js";

loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
await generateWorld(11, (fn) => withClan(clans[0], fn));
const events: string[] = [];
players.set("p", { id: "p", clan: 0, dead: false, socket: { readyState: 1, OPEN: 1, send: (s: string) => { const m = JSON.parse(s); if (m.type === "event") events.push(m.text); } } } as unknown as Player);

withClan(clans[0], () => {
  const tc = state.townCenters[0];
  for (const c of [...colonists.values()]) colonists.delete(c.id);
  const soldiers = Array.from({ length: 4 }, () => spawnColonistForPost(tc.x, tc.y, "spearman")!);
  assert.equal(armySoldiers().length, 4);

  // Food: stores empty, so nobody is fed. Dawn 1 warns (one dawn from leaving); from dawn 2 some leave each dawn (Q4b.6).
  Object.assign(state.stock, { grain: 0, meat: 0, fruit: 0 });
  applyDailyFoodConsumption();
  assert.equal(armySoldiers().length, 4, "nobody leaves on the first unfed dawn");
  assert.ok(events.some((e) => /4 soldiers went unfed, and morale falls\. Some will leave at the next dawn unless fed/.test(e)), `food warning a day before: ${events.join(" | ")}`);
  applyDailyFoodConsumption();
  assert.equal(armySoldiers().length, 3, "the first leaves the dawn after the warning");
  for (const c of armySoldiers()) colonists.delete(c.id);

  // Gold: mercenaries unpaid: warning on the first unpaid dawn, gone on the second.
  events.length = 0;
  for (const kind of ["spearman", "archer"] as const) { const c = spawnColonistForPost(tc.x, tc.y, kind)!; hired.set(c.id, { clan: 0, kind, unpaid: 0 }); }
  state.stock.gold = 30;
  const d = armyDays(null);
  assert.ok(d.goldDays !== null && d.goldDays > 0 && d.goldDays < 20, `gold days shown (${d.goldDays})`);
  state.stock.gold = 0;
  assert.equal(armyDays(null).goldDays, 0);
  townWagesDawn(0);
  assert.equal(armySoldiers().length, 2, "still here after the first unpaid dawn");
  assert.ok(events.some((e) => /Wages run out: 2 soldiers leave at next dawn unless paid/.test(e)), `wage warning: ${events.join(" | ")}`);
  townWagesDawn(0);
  assert.equal(armySoldiers().length, 0, "gone after the second");
  assert.equal(armyDays(5).foodDays, 5);
  console.log("army-days: warnings a day before food and wage leaves");
});
process.exit(0);
