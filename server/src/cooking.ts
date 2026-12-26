// cooking.ts: the hero's kitchen and meal buffs, and rare seeds from traders (FARMING-2026-11-30.md; numbers and
// dishes in shared/src/cooking.ts). The garden itself (graded harvests from the hero's own plots) is zones.ts
// heroFarmApply; rare seed loot is adventureLoot.ts rollLoot.
//   - cooking: inside one of your own Town Center / Keep / House / Tavern / Bakery / Smokehouse, at its hearth or oven
//     (crafting plan step 5: no cooking from outside the building): one garden produce (best grade first) + the dish's other goods -> one dish of
//     the produce's grade, into the clan's stores.
//   - eating: one dish (best grade first) -> the hero's meal buff of that kind and grade (replaces a weaker or older one).
//   - buffs (HeroLife.meals, saved with the hero): combat stamina (max + regen, playerCombat.ts), warmth (no winter exposure,
//     winter.ts), work (the clan's colonists work faster: progression.ts workSpeed, work.ts, colonists.ts builders).
import { TileType, type BuildingInfo } from "@colony/shared/protocol";
import { ENERGY_MAX } from "@colony/shared/herolife";
import { QUALITY_GRADES, type ItemId, PROGRESSION } from "@colony/shared/progression";
import {
  DISH_IDS, DISHES, GARDEN, MEAL, MEAL_LABEL, RARE_SEED_ITEMS, dishCostText, mealEffectText, type DishId, type KitchenSnapshot, POT_GOODS, type PotGood, dishFrom, troopEffectText,
  type MealBuffState,
} from "@colony/shared/cooking";
import { addItem, itemCount, takeBestItem, takeItem } from "./items.js";
import { siteByNum } from "./siteLookup.js";
import type { HeroLife, Player } from "./types.js";
import { players, state } from "./state.js";
import { heroProfileOf } from "./heroes.js";
import { dishKnown, gatesOpen } from "./progression.js";
import { inBounds, ownerAt, tileIndex } from "./tiles.js";
import { ownInteriorNear } from "./interiors.js";

import { tradeInfoFor } from "./diplomacy.js";
import { marketTradeInfo } from "./festivals.js";

const HEARTH_TILES = new Map<TileType, string>([
  [TileType.TownCenter, "the hall's hearth"], [TileType.Keep, "the keep's hearth"], [TileType.House, "a house hearth"],
  // (not the Tavern: its kitchen cooks for paying guests, visitors.ts)
  [TileType.Bakery, "the bakery oven"], [TileType.Smokehouse, "the smokehouse fire"],
]);

// ---- buffs ----
const meal = (life: HeroLife | undefined, kind: MealBuffState["kind"]) => life?.meals?.find((m) => m.kind === kind);

// Tool energy is separate from combat stamina. Meals no longer increase the tool meter.
export function energyMaxOf(_life: HeroLife): number { return ENERGY_MAX; }
// Once per second: expire buffs. Combat regeneration reads the active meal directly.
export function tickMeals(life: HeroLife): number {
  if(!life.meals?.length)return 0;
  for(const b of life.meals)b.left--;
  workTick=-1;life.meals=life.meals.filter(b=>b.left>0);
  if(!life.meals.length)delete life.meals;
  if(life.energy!==undefined)life.energy=Math.min(life.energy,ENERGY_MAX);
  return 0;
}
// Winter (winter.ts): a warmed hero is never out in the cold.
export function heroMealWarm(p: Player): boolean {
  return !!meal(heroProfileOf(p).life, "warmth");
}
// Colonists' work-speed factor: the best "work" meal among the clan's heroes (cached per tick).
let workTick = -1;
const workByClan = new Map<number, number>();
export function mealWorkMult(clan: number): number {
  if (workTick !== state.cycleTick) {
    workTick = state.cycleTick;
    workByClan.clear();
    for (const p of players.values()) {
      const m = p.dead ? undefined : meal(heroProfileOf(p).life, "work");
      if (m) workByClan.set(p.clan ?? 0, Math.max(workByClan.get(p.clan ?? 0) ?? 1, 1 + MEAL.workSpeed[m.grade - 1]));
    }
  }
  return workByClan.get(clan) ?? 1;
}

// ---- kitchen ----
// The cooking station the hero stands at ("" = none): inside an own hearth building, beside its hearth or oven.
const COOK_PROPS = new Set(["hearth", "oven"]);
export const COOK_WHERE = "Go inside your hall, a house, a bakery or smokehouse and stand at its hearth or oven to cook";
export function cookingStationNear(p: Player): string {
  return p.interior && ownInteriorNear(p, COOK_PROPS) ? HEARTH_TILES.get(p.interior.tile as TileType) ?? "" : "";
}

// Why a dish cannot be cooked from the stores ("" = it can). Runs in the hero's clan context.
function missing(id: DishId): string {
  if (gatesOpen()) return "";
  const d = DISHES[id];
  if (d.produce && itemCount(d.produce) < 1) return `No ${PROGRESSION.items[d.produce].label.toLowerCase()} in your stores (grow it in your garden)`;
  for (const [k, n] of Object.entries(d.items ?? {}) as [ItemId, number][]) if (itemCount(k) < n) return `Needs ${n} ${PROGRESSION.items[k].label.toLowerCase()}`;
  for (const [k, n] of Object.entries(d.stock ?? {})) if ((state.stock[k as keyof typeof state.stock] ?? 0) < n!) return `Needs ${n} ${k}`;
  return "";
}

const potHas = (g: PotGood): number => Math.floor(g in state.stock ? state.stock[g as keyof typeof state.stock] : itemCount(g as ItemId));
export function kitchenSnapshot(p: Player): KitchenSnapshot {
  const station = cookingStationNear(p);
  return {
    station,
    pot: POT_GOODS.filter((g) => potHas(g) > 0),
    dishes: DISH_IDS.map((id) => ({
      ...(dishKnown(id) ? {} : { hint: DISHES[id].hint ?? "" }),
      id, label: DISHES[id].label, cost: dishCostText(DISHES[id]), effect: mealEffectText(DISHES[id].buff, 1) + (DISHES[id].troop ? `; soldiers: ${troopEffectText(id)}` : ""),
      cook: !station ? COOK_WHERE : dishKnown(id) ? missing(id) : "Not in your recipe book yet",
      stock: [...(state.progress.items[id] ?? [0, 0, 0])],
    })),
  };
}

// Cook or eat one dish. Runs in the hero's clan context. Returns the toast ("" never).
export function handleCook(p: Player, op: unknown, dish: unknown): string {
  if (!p.dead && op === "try") return tryPot(p, dish);
  if (p.dead || !DISH_IDS.includes(dish as DishId)) return "Nothing to cook";
  const id = dish as DishId, d = DISHES[id];
  if (op === "cook") {
    if (!cookingStationNear(p)) return COOK_WHERE;
    if (!dishKnown(id)) return "That is not in your recipe book yet: try goods in the pot";
    const why = missing(id);
    if (why) return why;
    const grade = d.produce ? takeBestItem(d.produce) || 1 : 1;
    for (const [k, n] of Object.entries(d.items ?? {}) as [ItemId, number][]) takeItem(k, n);
    for (const [k, n] of Object.entries(d.stock ?? {})) state.stock[k as keyof typeof state.stock] -= n!;
    addItem(id, 1, grade);
    return `You cook ${QUALITY_GRADES[grade - 1].label.toLowerCase()} ${d.label.toLowerCase()} (to your stores)`;
  }
  if (op === "eat") {
    const grade = takeBestItem(id);
    if (!grade) return `No ${d.label.toLowerCase()} in your stores: cook some first`;
    return eatMeal(p, id, grade as 1 | 2 | 3);
  }
  return "Nothing to cook";
}

// Q7.1: two or three goods in the pot ("flour+meat"). The right ones make a dish and write it in the recipe book; the
// wrong ones are wasted, one of each.
function tryPot(p: Player, raw: unknown): string {
  if (!cookingStationNear(p)) return COOK_WHERE;
  const goods = typeof raw === "string" ? [...new Set(raw.split("+"))] : [];
  if (goods.length < 2 || goods.length > 3 || !goods.every((g) => (POT_GOODS as readonly string[]).includes(g))) return "Put two or three different goods in the pot";
  const short = (goods as PotGood[]).find((g) => potHas(g) < 1);
  if (short) return `No ${short} in your stores`;
  const id = dishFrom(goods);
  if (!id) {
    for (const g of goods as PotGood[]) if (g in state.stock) state.stock[g as keyof typeof state.stock] -= 1; else takeItem(g as ItemId, 1);
    return `${goods.join(", ")}: nobody would eat that. The pot is wasted`;
  }
  if (dishKnown(id)) return `That makes ${DISHES[id].label.toLowerCase()}: you know it already`;
  const why = missing(id);
  if (why) return `This smells promising, but there is too little of it. ${why}`;
  state.progress.recipeBook = [...(state.progress.recipeBook ?? []), id];
  return `New in your recipe book: ${DISHES[id].label.toLowerCase()} (${dishCostText(DISHES[id])}). ${handleCook(p, "cook", id)}`;
}

// The meal buff itself (also the test hook): the stronger of the old and new grade, the full time of the new one.
export function eatMeal(p: Player, id: DishId, grade: 1 | 2 | 3): string {
  const prof = heroProfileOf(p);
  const life = prof.life;
  if (!life) return "You have no appetite";
  const kind = DISHES[id].buff;
  const old = meal(life, kind);
  const g = Math.max(grade, old?.grade ?? 1) as 1 | 2 | 3;
  life.meals = [...(life.meals ?? []).filter((m) => m.kind !== kind), { kind, grade: g, left: MEAL.seconds[kind][grade - 1] }];
  workTick = -1;
  return `${MEAL_LABEL[kind]} (${QUALITY_GRADES[g - 1].label}): ${mealEffectText(kind, g)} for ${Math.round(MEAL.seconds[kind][grade - 1] / 60)} minutes`;
}

// ---- rare seeds from traders ----
export function withSeeds(t: BuildingInfo["trade"] | undefined): BuildingInfo["trade"] | undefined {
  if (!t) return t;
  return { ...t, seeds: RARE_SEED_ITEMS.map((item) => ({ item, label: PROGRESSION.items[item].label, price: Math.max(1, Math.round(GARDEN.seedPrice * t.discount)) })) };
}
// buySeed at a settlement's market or the own hall on market day. Runs in the sender's clan context.
export function handleBuySeed(p: Player, tx: unknown, ty: unknown, item: unknown): string {
  if (!Number.isInteger(tx) || !Number.isInteger(ty) || !inBounds(tx as number, ty as number) || !RARE_SEED_ITEMS.includes(item as ItemId)) return "Bad trade";
  const x = tx as number, y = ty as number;
  const site = siteByNum(ownerAt(tileIndex(x, y)));
  const t = marketTradeInfo(x, y, state.clan.id) ?? (site ? tradeInfoFor(site, p) : undefined);
  if (!t) return "No traders here";
  if (!t.canTrade) return t.reason || "They will not trade";
  const price = Math.max(1, Math.round(GARDEN.seedPrice * t.discount));
  if ((state.stock.gold ?? 0) < price) return `Not enough gold (${price} needed)`;
  state.stock.gold -= price;
  addItem(item as ItemId, 1);
  return `Bought ${PROGRESSION.items[item as ItemId].label.toLowerCase()} for ${price} gold`;
}
