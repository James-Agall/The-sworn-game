// Hero's garden + cooking (FARMING-2026-11-30.md). Shared by the server (server/src/cooking.ts, zones.ts heroFarmApply,
// adventureLoot.ts, diplomacy / festivals trade) and the client (the Pack panel's Kitchen, the HUD meal strip, the guide).
//
// Garden: a crop the hero grows in its OWN plot (a hero plot outside growing zones) is harvested at a quality grade
// 1-3 (progression.ts QUALITY_GRADES): +1 when it was fertilised (manure), +1 when the hero's farming skill is at least
// GARDEN.fineSkill. Colony fields stay grade 1. Grain / hemp from the garden: the yield is multiplied by the grade's
// value; hops and the rare crops go into the stores as an item of that grade. A Fine rare harvest gives a seed back.
//
// Cooking: a dish is cooked by the hero at a cooking station (a hearth: the Town Center / Castle / Keep, the Tavern,
// the Bakery, the Smokehouse; or inside a home / hall interior). Its grade is the grade of the garden produce used
// (best first). Eaten, it gives the hero a timed meal buff; a better grade is stronger.
import type { ItemId, StockKey } from "./progression.js";
import type { CropId } from "./zones.js";

export const GARDEN = {
  // Farming skill level for the +1 grade.
  fineSkill: 3,
  // Rare seed loot: a chest / cache in a cave, ruin or bandit camp holds one rare seed when its loot hash % 3 != 2.
  // Trader price per rare seed (gold, before the market / relation discount).
  seedPrice: 30,
} as const;

// Rare crop -> seed / produce item.
export const RARE_SEED: Partial<Record<CropId, ItemId>> = { goldenBeet: "goldenBeetSeeds", saffron: "saffronBulbs", honeyMelon: "honeyMelonSeeds" };
export const RARE_SEED_ITEMS: ItemId[] = ["goldenBeetSeeds", "saffronBulbs", "honeyMelonSeeds"];

// Garden grade of a harvest from the hero's own plot.
export function gardenGrade(fertilised: boolean, farmLevel: number): 1 | 2 | 3 {
  return (1 + (fertilised ? 1 : 0) + (farmLevel >= GARDEN.fineSkill ? 1 : 0)) as 1 | 2 | 3;
}

export type MealBuff = "stamina" | "warmth" | "work";
export type DishId = "beetStew" | "saffronBroth" | "melonTart" | CommonDishId;
// Q7.1: dishes from common crops. Baked at the Bakery too, where they feed the soldiers (troopMeals.ts); the Tavern cooks
// them for its lodgers, for gold (visitors.ts). All but the first must be found: put the right goods in the pot at a hearth.
export type CommonDishId = "meatPie" | "peasePottage" | "turnipStew" | "pumpkinBread" | "fruitTart";
export const COMMON_DISHES: CommonDishId[] = ["meatPie", "peasePottage", "turnipStew", "pumpkinBread", "fruitTart"];
export const DISH_IDS: DishId[] = ["beetStew", "saffronBroth", "melonTart", ...COMMON_DISHES];
// Known from the start; the others go into the clan's recipe book (progress.recipeBook) when they are found.
export const KNOWN_DISHES: DishId[] = ["beetStew", "saffronBroth", "melonTart", "meatPie"];

export interface DishDef {
  label: string;
  buff: MealBuff;
  // The garden produce that sets the dish's grade (one used, best grade first).
  produce?: ItemId;
  // Other ingredients: animal goods (items, any grade) and stock.
  items?: Partial<Record<ItemId, number>>;
  stock?: Partial<Record<StockKey, number>>;
  // Common dishes: what a soldier who ate it gains for the day (shares), what a tavern guest pays, and the book's hint.
  troop?: { dealt?: number; taken?: number };
  price?: number;
  hint?: string;
}
export const DISHES: Record<DishId, DishDef> = {
  beetStew: { label: "Golden beet stew", buff: "stamina", produce: "goldenBeet", stock: { meat: 2 } },
  saffronBroth: { label: "Saffron broth", buff: "warmth", produce: "saffron", items: { milk: 1 } },
  melonTart: { label: "Honey melon tart", buff: "work", produce: "honeyMelon", items: { egg: 1, flour: 1 } },
  meatPie: { label: "Meat pie", buff: "stamina", items: { flour: 2 }, stock: { meat: 2 }, troop: { dealt: 0.12 }, price: 8, hint: "Flour and meat" },
  peasePottage: { label: "Pease pottage", buff: "stamina", items: { peas: 2 }, stock: { grain: 2 }, troop: { dealt: 0.06, taken: 0.06 }, price: 6, hint: "Something green from the spring fields, and grain" },
  turnipStew: { label: "Turnip stew", buff: "warmth", items: { turnip: 2 }, stock: { meat: 1 }, troop: { taken: 0.12 }, price: 7, hint: "A root that likes the cold, and meat" },
  pumpkinBread: { label: "Pumpkin bread", buff: "work", items: { pumpkin: 1, flour: 2 }, troop: { dealt: 0.08, taken: 0.08 }, price: 9, hint: "The big orange fruit of autumn, and flour" },
  fruitTart: { label: "Fruit tart", buff: "work", items: { flour: 1, egg: 1 }, stock: { fruit: 2 }, troop: { dealt: 0.05, taken: 0.05 }, price: 7, hint: "Fruit, flour and something from the coop" },
};
export const TROOP_MEAL_SOLDIERS = 4; // one pot feeds this many for a day
export function troopEffectText(id: DishId): string {
  const t = DISHES[id].troop;
  return [t?.dealt ? `${Math.round(t.dealt * 100)}% more damage` : "", t?.taken ? `${Math.round(t.taken * 100)}% less damage taken` : ""].filter(Boolean).join(", ");
}
// What can go into the pot, and the dish a set of goods makes (their amounts are the recipe's).
export const POT_GOODS = ["flour", "peas", "turnip", "pumpkin", "egg", "milk", "cheese", "hops", "grain", "meat", "fruit"] as const;
export type PotGood = (typeof POT_GOODS)[number];
export function dishFrom(goods: readonly string[]): CommonDishId | null {
  const key = [...new Set(goods)].sort().join();
  return COMMON_DISHES.find((id) => [...Object.keys(DISHES[id].items ?? {}), ...Object.keys(DISHES[id].stock ?? {})].sort().join() === key) ?? null;
}
export function dishCostText(d: DishDef): string {
  const parts = d.produce ? [`1 ${d.produce === "goldenBeet" ? "golden beet" : d.produce === "honeyMelon" ? "honey melon" : "saffron"}`] : [];
  for (const [k, n] of Object.entries(d.items ?? {})) parts.push(`${n} ${k}`);
  for (const [k, n] of Object.entries(d.stock ?? {})) parts.push(`${n} ${k}`);
  return parts.join(" + ");
}

// Per grade (index = grade - 1).
export const MEAL = {
  // How long a meal buff lasts (real seconds).
  seconds: { stamina: [300, 360, 420], warmth: [240, 360, 480], work: [300, 360, 420] } as Record<MealBuff, number[]>,
  // Combat stamina: extra maximum and regeneration per second; tool energy is unchanged.
  staminaMax: [20, 35, 50],
  staminaRegen: [0.3, 0.5, 0.8],
  // Work: the clan's colonists work this much faster (x 1 + value).
  workSpeed: [0.1, 0.15, 0.25],
} as const;

export const MEAL_LABEL: Record<MealBuff, string> = { stamina: "Well fed", warmth: "Warmed", work: "Feasted" };
export function mealEffectText(kind: MealBuff, grade: number): string {
  const g = Math.max(1, Math.min(3, grade)) - 1;
  if (kind === "stamina") return `+${MEAL.staminaMax[g]} max stamina, +${MEAL.staminaRegen[g]} stamina a second`;
  if (kind === "warmth") return "no winter cold for the hero";
  return `your villagers work ${Math.round(MEAL.workSpeed[g] * 100)}% faster`;
}

// Saved on the hero's life (HeroLifeData.meals): one buff per kind.
export interface MealBuffState {
  kind: MealBuff;
  grade: 1 | 2 | 3;
  // Seconds left.
  left: number;
}
export function sanitizeMeals(raw: unknown): MealBuffState[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: MealBuffState[] = [];
  for (const m of raw.slice(0, 3) as Record<string, unknown>[]) {
    if (!m || !["stamina", "warmth", "work"].includes(m.kind as string) || out.some((o) => o.kind === m.kind)) continue;
    const grade = Number.isInteger(m.grade) && (m.grade as number) >= 1 && (m.grade as number) <= 3 ? (m.grade as 1 | 2 | 3) : 1;
    const left = typeof m.left === "number" && Number.isFinite(m.left) ? Math.max(0, Math.min(3600, Math.floor(m.left))) : 0;
    if (left > 0) out.push({ kind: m.kind as MealBuff, grade, left });
  }
  return out.length ? out : undefined;
}

// Snapshot (HeroLifeSnapshot.kitchen): where the hero can cook now ("" = no station near) and each dish's state.
export interface KitchenSnapshot {
  station: string;
  dishes: { id: DishId; label: string; cost: string; effect: string; cook: string; stock: number[]; hint?: string }[]; // hint: not in the recipe book yet
  pot?: PotGood[]; // the goods in store that can go into the pot
}
