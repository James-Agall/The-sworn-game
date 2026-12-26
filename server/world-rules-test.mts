// Q6.4: a world's own rules (raid frequency, upkeep, permanent death) change the game as they say, are saved with the
// world, and end with it. In-process, seeded: the clock jumps to each day's raid hour.
import assert from "node:assert/strict";
import { TICK_RATE, cleanWorldRules, worldRulesText } from "@colony/shared/protocol";
import { GAME_DAY_TICKS } from "./src/constants.js";
import { clans, colonists, mobs, raidGroups, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { dayTicksFor } from "./src/tiles.js";
import { stepSimulation } from "./src/sim.js";
import { applyWorld, resetWorld, saveFileFor, saveText, type SaveFile } from "./src/saves.js";
import { spawnSoldierAt } from "./src/creative.js";
import { soldierRation, soldierWage, troopWage } from "./src/armyUpkeep.js";
import { seedDice } from "./src/repeatable.js";
import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";

loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();

const text = () => saveText(withClan(clans[0], () => saveFileFor("slot1")));
// Raiders sent on each of the first 10 days.
function raids(): number[] {
  const out: number[] = [];
  for (let day = 0; day < 10; day++) {
    raidGroups.clear(); mobs.clear();
    state.cycleTick = day * GAME_DAY_TICKS + Math.floor(dayTicksFor(day) / 2) - 2;
    for (let i = 0; i < 4; i++) stepSimulation();
    out.push([...mobs.values()].filter((m) => m.groupId !== null && !m.siteId).length);
  }
  return out;
}
async function world(rules: unknown) {
  seedDice(64);
  await resetWorld("normal", 160, false, false, rules);
  return withClan(clans[0], () => {
    const tc = state.townCenters[0];
    let man = null;
    for (let k = 3; k < 40 && !man; k++) man = spawnSoldierAt("militia", (tc.x + k + 0.5) * 32, (tc.y + 0.5) * 32, 0);
    const cost = { wage: soldierWage(man!), food: soldierRation(man!) };
    colonists.delete(man!.id);
    return { cost, raids: raids() };
  });
}
const plain = await world(undefined);
assert.ok(plain.raids.every((n) => n > 0), `every night by default: ${plain.raids}`);
assert.equal(state.hardcore, false);
assert.ok(!text().includes('"rules"'), "ordinary rules add nothing to the save");

const calm = await world({ raids: "fewer", upkeep: "light" });
assert.deepEqual(calm.raids.map((n) => n > 0), plain.raids.map((_, d) => d % 2 === 1), `every other night: ${calm.raids}`);
assert.equal(calm.cost.wage, plain.cost.wage / 2); assert.equal(calm.cost.food, plain.cost.food / 2);
console.log(`PASS fewer raids and light upkeep (raiders a day ${calm.raids})`);

const harsh = await world({ raids: "more", upkeep: "strict", hardcore: true });
assert.deepEqual(harsh.raids.slice(0, 5).map((n) => n > 0), [true, true, true, true, true]);
assert.ok(harsh.raids[6] > plain.raids[6] * 1.5 && harsh.raids[9] > plain.raids[9] * 1.5, `two bands on days 6 and 9: ${harsh.raids} against ${plain.raids}`);
assert.equal(harsh.cost.wage, plain.cost.wage * 1.5); assert.equal(harsh.cost.food, plain.cost.food * 1.5);
assert.equal(troopWage("militia", true), 1, "other towns keep the plain rates");
assert.equal(state.hardcore, true);
console.log(`PASS more raids, strict upkeep, permanent death (raiders a day ${harsh.raids}, ordinary ${plain.raids})`);

// Saved with the world; the next world starts plain.
const saved = (JSON.parse(text()) as SaveFile).state;
await resetWorld("normal", 160);
assert.deepEqual([state.rules, state.hardcore], [{}, false], "a new world does not inherit them");
applyWorld(saved);
assert.deepEqual([state.rules, state.hardcore], [{ raids: "more", upkeep: "strict" }, true], "back with the save");
assert.deepEqual(cleanWorldRules({ raids: "lots", upkeep: 3, hardcore: "yes" }), {}, "nonsense is the ordinary rule");
assert.equal(worldRulesText({ raids: "fewer", hardcore: true }), "raids every other night, permanent death");
console.log("PASS saved, not inherited, cleaned");
console.log("ALL PASS");
process.exit(0);
