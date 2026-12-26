// Q7.1: the Bakery's dishes for soldiers. At dawn a clan's dishes go out, one pot for TROOP_MEAL_SOLDIERS soldiers; a
// soldier who ate one hits harder or stands firmer for the day (shared/src/cooking.ts DISHES troop; mealMult.ts). Saved with the soldier.
import { DISH_IDS, DISHES, TROOP_MEAL_SOLDIERS, troopEffectText, type DishId } from "@colony/shared/cooking";
import { GAME_DAY_TICKS } from "./constants.js";
import { colonists, state } from "./state.js";
import { itemCount, takeBestItem } from "./items.js";
import { isSoldierKind } from "./unitKinds.js";
import { broadcastEvent } from "./net.js";
import { MOOD } from "@colony/shared/village";
import { noteMood } from "./moodMult.js";

// sim.ts, at dawn for every clan. One pot of each dish stays in the stores for the hero.
export function troopMealsDawn() {
  const id = state.clan.id;
  const men = [...colonists.values()].filter((c) => (c.clan ?? 0) === id && c.hp > 0 && isSoldierKind(c.kind));
  const served = new Map<DishId, number>();
  while (men.length) {
    const dish = DISH_IDS.filter((d) => DISHES[d].troop && itemCount(d) > 1).sort((a, b) => itemCount(b) - itemCount(a))[0];
    if (!dish || !takeBestItem(dish)) break;
    const table = men.splice(0, TROOP_MEAL_SOLDIERS);
    for (const c of table) c.meal = { dish, until: state.cycleTick + GAME_DAY_TICKS };
    served.set(dish, (served.get(dish) ?? 0) + table.length);
  }
  // Q7.13: what is over after the soldiers feeds villagers, four to a pot: a fine meal lifts the mood.
  const folk = [...colonists.values()].filter((c) => (c.clan ?? 0) === id && c.hp > 0 && c.person?.village && !isSoldierKind(c.kind));
  while (folk.length) {
    const dish = DISH_IDS.filter((d) => DISHES[d].troop && itemCount(d) > 1).sort((a, b) => itemCount(b) - itemCount(a))[0];
    if (!dish || !takeBestItem(dish)) break;
    for (const c of folk.splice(0, TROOP_MEAL_SOLDIERS)) noteMood(c, MOOD.fineMeal, `a fine meal: ${DISHES[dish].label.toLowerCase()}`, MOOD.mealDays);
  }
  if (served.size) broadcastEvent("build", `The bakery feeds your soldiers: ${[...served].map(([d, n]) => `${DISHES[d].label.toLowerCase()} for ${n} (${troopEffectText(d)})`).join("; ")}`);
}
