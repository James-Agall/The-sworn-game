// Q7.13: npm test -- moods-test : a villager's mood and its reasons: a friend killed, a warm bedroom, a fine meal; slow work
// when low, a burst when high, leaving after days of misery; saved with the person.
import assert from "node:assert/strict";
import { TILE_SIZE } from "@colony/shared/protocol";
import { MOOD } from "@colony/shared/village";
import { GAME_DAY_TICKS } from "./src/constants.js";
import { clans, colonists, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { applyWorld, resetWorld, saveFileFor, saveText, type SaveFile } from "./src/saves.js";
import { addItem, itemCount } from "./src/items.js";
import { seedDice } from "./src/repeatable.js";
import { addBond, ensureNamedVillagers, namedVillagers, personCard, villageDawn, villagerView } from "./src/village.js";
import { damageColonist } from "./src/combat.js";
import { applyMood, moodOf, moodReasons } from "./src/moods.js";
import { moodWorkMult, noteMood } from "./src/moodMult.js";
import { troopMealsDawn } from "./src/troopMeals.js";

import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";
loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
seedDice(9);
await resetWorld("normal", 256, false, false);
const in0 = <R,>(fn: () => R): R => withClan(clans[0], fn);
ensureNamedVillagers();
const [a, b, d] = namedVillagers(0);
assert.ok(a && b && d, "three named people");
const has = (c: typeof a, t: string) => moodReasons(c).find((r) => r[1].includes(t))?.[0];

// ---- a friend killed ----
addBond(a, b, 90);
const before = moodOf(a), other = moodOf(d);
b.hp = 1; damageColonist(b, 999);
assert.ok(!colonists.has(b.id));
const loss = has(a, `${b.person!.name} was killed`)!;
assert.ok(loss <= MOOD.friendDeath, "the loss is on their mind, by name");
assert.ok(moodOf(a) <= before - 20, `sinks: ${before} to ${moodOf(a)}`);
applyMood(a); assert.equal(moodWorkMult(a), MOOD.lowWork, "and works slower");
assert.ok(moodOf(d) > other - 20, "someone who was no friend is not struck down");
assert.equal(moodReasons(a)[0][0], Math.min(...moodReasons(a).map((r) => r[0])), "the strongest reason comes first");
const card = in0(() => personCard(0, a.id))!.village!.mood!;
assert.ok(card.why[0].includes(b.person!.name) && card.why[0].startsWith("-") && card.v === moodOf(a), JSON.stringify(card));
console.log(`PASS a friend killed sinks the mood (${before} to ${moodOf(a)}), and the card says why`);

// ---- a fine meal ----
const hungry = moodOf(a);
in0(() => { addItem("meatPie", 12); troopMealsDawn(); });
assert.equal(has(a, "a fine meal"), MOOD.fineMeal);
assert.equal(moodOf(a), Math.min(100, hungry + MOOD.fineMeal));
assert.ok(in0(() => itemCount("meatPie")) >= 1);
in0(() => troopMealsDawn());
assert.equal(moodReasons(a).filter((r) => r[1].includes("a fine meal")).length, 1, "a second pie is not twice the joy");
console.log("PASS a fine meal lifts it");

// ---- low, high ----
a.person!.village!.moods = []; noteMood(a, -60, "a test sorrow", 9);
applyMood(a);
assert.equal(moodWorkMult(a), MOOD.lowWork);
a.person!.village!.moods = []; noteMood(a, 60, "a test joy", 9);
applyMood(a);
assert.equal(moodWorkMult(a), MOOD.burstWork); assert.ok(villagerView(a)!.mood!.burst);
state.cycleTick += MOOD.burstSeconds * 20 + 1; applyMood(a);
assert.equal(moodWorkMult(a), 1, "the burst is short, and the next one is days away");
console.log("PASS low: slower work; high: a short burst of faster work");

// ---- saved, then misery until they leave ----
a.person!.village!.moods = []; noteMood(a, -70, "a test sorrow", 9);
applyWorld((JSON.parse(saveText(in0(() => saveFileFor("slot1")))) as SaveFile).state);
const a2 = colonists.get(a.id)!;
assert.equal(has(a2, "a test sorrow"), -70, "saved with them");
let dawns = 0;
while (colonists.has(a.id) && dawns < 9) { state.cycleTick += GAME_DAY_TICKS; in0(() => villageDawn()); dawns++; }
assert.equal(dawns, MOOD.leaveDays, "they leave after four dawns of misery");
assert.ok(colonists.has(d.id), "the others stay");
console.log("PASS misery for days, and they leave");
console.log("ALL PASS");
process.exit(0);
