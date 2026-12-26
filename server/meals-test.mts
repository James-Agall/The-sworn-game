// Q7.1: cooking from common crops. The recipe book fills in at the hearth; the Bakery's dishes reach the soldiers at dawn and
// change the blows; the Tavern sells its dishes to lodgers and gives nobody a buff; vegetables keep their seasons; the old
// dishes and the book are saved. In-process.
import assert from "node:assert/strict";
import { TILE_SIZE, TileType as T } from "@colony/shared/protocol";
import { COMMON_DISHES, DISHES, dishFrom, KNOWN_DISHES } from "@colony/shared/cooking";
import { cropInSeason, DAYS_PER_SEASON } from "@colony/shared/calendar";
import { applyWorld, resetWorld, saveFileFor, saveText, type SaveFile } from "./src/saves.js";
import { clans, colonists, players, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { addItem, itemCount } from "./src/items.js";
import { handleCook, kitchenSnapshot } from "./src/cooking.js";
import { dishKnown, recipeReady } from "./src/progression.js";
import { stationRecipes } from "@colony/shared/progression";
import { troopMealsDawn } from "./src/troopMeals.js";
import { mealDamageMult, mealTakenMult } from "./src/mealMult.js";
import { damageColonist } from "./src/combat.js";
import { tavernDish } from "./src/visitors.js";
import { heroProfileOf } from "./src/heroes.js";
import { lifeOf } from "./src/herolife.js";
import { spawnSoldierAt } from "./src/creative.js";
import { GAME_DAY_TICKS } from "./src/constants.js";
import { enterInterior, interiorDebug } from "./src/interiors.js";
import { seedDice } from "./src/repeatable.js";
import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";
import type { Player } from "./src/types.js";

loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
seedDice(71);
await resetWorld("normal", 256, false, false);
const in0 = <R,>(fn: () => R): R => withClan(clans[0], fn);
const tc = state.townCenters[0];
const p = {
  id: "hero", profileKey: "hero", clan: 0, isHost: true, x: (tc.x + 0.5) * TILE_SIZE, y: (tc.y + 2) * TILE_SIZE, hp: 100, dead: false, color: 0, input: { dx: 0, dy: 0 }, attackCooldownTicks: 0,
  poisonTicksRemaining: 0, poisonDamagePerTick: 0, profileSentVersion: -1, heroesSentVersion: -1, view: { x: 0, y: 0, halfW: 640, halfH: 400 }, viewSetAt: 0,
  orderWindowAt: 0, orderWindowCount: 0, socket: { readyState: 1, OPEN: 1, bufferedAmount: 0, send: () => {} },
} as unknown as Player;
players.set(p.id, p);
lifeOf(p);

// ---- the recipe book ----
for (const id of COMMON_DISHES) assert.equal(dishFrom([...Object.keys(DISHES[id].items ?? {}), ...Object.keys(DISHES[id].stock ?? {})].reverse()), id, `${id}: its goods make it, whatever the order`);
assert.ok(in0(() => dishKnown("meatPie") && dishKnown("beetStew") && !dishKnown("turnipStew")));
in0(() => { addItem("turnip", 6); addItem("flour", 6); addItem("clayOven", 1); });
assert.match(in0(() => handleCook(p, "try", "turnip+meat")), /Go inside/);
assert.equal(enterInterior(p, tc.x, tc.y), "");
{
  const m = interiorDebug(p).view!.map, hearth = m.props.find((q) => q.prop === "hearth")!;
  p.interior!.x = (hearth.x + 0.5) * TILE_SIZE; p.interior!.y = (hearth.y + 0.5) * TILE_SIZE;
}
state.stock.meat = 50; state.stock.grain = 50;
assert.ok(in0(() => kitchenSnapshot(p)).dishes.find((d) => d.id === "turnipStew")!.hint, "the book hints at it");
assert.match(in0(() => handleCook(p, "try", "flour+grain")), /wasted/);
assert.equal(state.stock.grain, 49); assert.equal(in0(() => itemCount("flour")), 5);
assert.match(in0(() => handleCook(p, "cook", "turnipStew")), /recipe book/);
const stew = stationRecipes(T.Bakery).find((r) => r.dish === "turnipStew")!;
assert.equal(in0(() => recipeReady(stew, true)), false, "the Bakery cannot bake what is not in the book");
assert.match(in0(() => handleCook(p, "try", "meat+turnip")), /New in your recipe book/);
assert.deepEqual(in0(() => [dishKnown("turnipStew"), itemCount("turnipStew"), itemCount("turnip"), recipeReady(stew, true)]), [true, 1, 4, true]);
assert.match(in0(() => handleCook(p, "eat", "turnipStew")), /Warmed/);
assert.equal(heroProfileOf(p).life!.meals!.length, 1);
console.log("PASS the recipe book fills in at the hearth, and the Bakery cooks from it");

// ---- the soldiers ----
const men = Array.from({ length: 6 }, (_, i) => spawnSoldierAt("spearman", tc.x * TILE_SIZE + i * 8, (tc.y + 4) * TILE_SIZE, 0, { level: 1, gear: 0 })!);
const blow = (c: (typeof men)[number]) => { const was = c.hp; damageColonist(c, 5); const n = was - c.hp; c.hp = was; return n; };
const plain = blow(men[0]);
in0(() => { addItem("turnipStew", 3); troopMealsDawn(); });
assert.equal(in0(() => itemCount("turnipStew")), 1, "two pots for six, one stays for the hero");
assert.ok(men.every((c) => c.meal?.dish === "turnipStew" && Math.abs(mealTakenMult(c) - 0.88) < 1e-9));
assert.ok(Math.abs(blow(men[0]) / plain - 0.88) < 0.02, `a blow is softer: ${blow(men[0])} against ${plain}`);
men[0].meal = { dish: "meatPie", until: state.cycleTick + 10 };
assert.ok(Math.abs(mealDamageMult(men[0]) - 1.12) < 1e-9);
state.cycleTick += GAME_DAY_TICKS + 1;
assert.ok(men.every((c) => mealTakenMult(c) === 1 && mealDamageMult(c) === 1), "for one day");
console.log("PASS the Bakery's dishes reach the soldiers at dawn, for a day");

// ---- the tavern ----
Object.assign(state.stock, { meat: 100, grain: 100, fruit: 100 });
in0(() => { addItem("flour", 20); });
const stores = { flour: in0(() => itemCount("flour")), meat: state.stock.meat, stew: in0(() => itemCount("turnipStew")) };
assert.equal(in0(() => tavernDish()), DISHES.meatPie.price, "the dearest it can spare: a meat pie");
assert.deepEqual([in0(() => itemCount("flour")), state.stock.meat, in0(() => itemCount("turnipStew"))], [stores.flour - 2, stores.meat - 2, stores.stew]);
assert.ok(men.every((c) => mealDamageMult(c) === 1) && heroProfileOf(p).life!.meals!.length === 1, "no buff for anyone");
state.stock.meat = 41;
assert.equal(in0(() => tavernDish()), 0, "never from the reserve");
console.log("PASS the Tavern's dishes bring gold and no buffs");

// ---- seasons, saves ----
const at = (s: number) => Math.floor(s * DAYS_PER_SEASON);
assert.deepEqual((["peas", "turnip", "pumpkin"] as const).map((c) => [0, 1, 2, 3].filter((s) => cropInSeason(c, at(s) + DAYS_PER_SEASON - 1))), [[0], [2], [1, 2]]);
in0(() => addItem("melonTart", 2, 3));
men[1].meal = { dish: "meatPie", until: state.cycleTick + 500 };
applyWorld((JSON.parse(saveText(in0(() => saveFileFor("slot1")))) as SaveFile).state);
assert.ok(in0(() => dishKnown("turnipStew") && itemCount("melonTart") === 2 && !dishKnown("fruitTart")), "the book and the old dishes are saved");
assert.equal(colonists.get(men[1].id)!.meal!.dish, "meatPie");
assert.equal(KNOWN_DISHES.length, 4);
console.log("PASS vegetables keep their seasons; dishes, book and meals are saved");
console.log("ALL PASS");
process.exit(0);
