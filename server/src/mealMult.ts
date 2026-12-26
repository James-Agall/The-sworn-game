// Q7.1: what the dish a soldier ate at dawn does to the blows they deal and take (served by troopMeals.ts).
import { DISHES } from "@colony/shared/cooking";
import { state } from "./state.js";
import type { Colonist } from "./types.js";

const eaten = (c: Colonist) => (c.meal && c.meal.until > state.cycleTick ? DISHES[c.meal.dish]?.troop : undefined);
export const mealDamageMult = (c: Colonist) => 1 + (eaten(c)?.dealt ?? 0);
export const mealTakenMult = (c: Colonist) => 1 - (eaten(c)?.taken ?? 0);
