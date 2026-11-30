// cooking.ts: the hero's kitchen and meal buffs, and rare seeds from traders (FARMING-2026-11-30.md; numbers and
// dishes in shared/src/cooking.ts). The garden itself (graded harvests from the hero's own plots) is zones.ts
// heroFarmApply; rare seed loot is adventureLoot.ts rollLoot.
//   - cooking: at a hearth (own Town Center / Keep / House / Tavern / Bakery / Smokehouse within COOK_REACH tiles, or
//     inside one of your own buildings): one garden produce (best grade first) + the dish's other goods -> one dish of
//     the produce's grade, into the clan's stores.
//   - eating: one dish (best grade first) -> the hero's meal buff of that kind and grade (replaces a weaker or older one).
//   - buffs (HeroLife.meals, saved with the hero): stamina (max + regen, herolife.ts), warmth (no winter exposure,
//     winter.ts), work (the clan's colonists work faster: progression.ts workSpeed, work.ts, colonists.ts builders).
import { TileType, type BuildingInfo } from "@colony/shared/protocol";
import { ENERGY_MAX } from "@colony/shared/herolife";
import { QUALITY_GRADES, type ItemId, PROGRESSION } from "@colony/shared/progression";
import {
  DISH_IDS, DISHES, GARDEN, MEAL, MEAL_LABEL, RARE_SEED_ITEMS, dishCostText, mealEffectText, type DishId, type KitchenSnapshot,
  type MealBuffState,
} from "@colony/shared/cooking";
import type { HeroLife, Player } from "./types.js";
import { players, state } from "./state.js";
import { heroProfileOf } from "./heroes.js";
import { addItem, gatesOpen, itemCount, takeBestItem, takeItem } from "./progression.js";
import { clanIdAt } from "./clans.js";
import { inBounds, ownerAt, tileIndex } from "./tiles.js";
import { ownInterior } from "./interiors.js";
import { siteByNum } from "./sites.js";
import { tradeInfoFor } from "./diplomacy.js";
import { marketTradeInfo } from "./festivals.js";

const COOK_REACH = 3;
const HEARTH_TILES = new Map<TileType, string>([
  [TileType.TownCenter, "the hall's hearth"], [TileType.Keep, "the keep's hearth"], [TileType.House, "a house hearth"],
  [TileType.Tavern, "the tavern kitchen"], [TileType.Bakery, "the bakery oven"], [TileType.Smokehouse, "the smokehouse fire"],
]);

// ---- buffs ----
const meal = (life: HeroLife | undefined, kind: MealBuffState["kind"]) => life?.meals?.find((m) => m.kind === kind);

export function energyMaxOf(life: HeroLife): number {
  const m = meal(life, "stamina");
  return ENERGY_MAX + (m ? MEAL.staminaMax[m.grade - 1] : 0);
}
// Once a second (herolife.ts stepNeeds): counts the buffs down, drops the spent ones; returns the stamina regained.
export function tickMeals(life: HeroLife): number {
  if (!life.meals?.length) return 0;
  const m = meal(life, "stamina");
  const regen = m ? MEAL.staminaRegen[m.grade - 1] : 0;
  for (const b of life.meals) b.left--;
  workTick = -1;
  life.meals = life.meals.filter((b) => b.left > 0);
  if (!life.meals.length) delete life.meals;
  if (life.energy !== undefined) life.energy = Math.min(life.energy, energyMaxOf(life));
  return regen;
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
// The cooking station the hero stands at ("" = none).
export function cookingStationNear(p: Player): string {
  if (ownInterior(p)) return "your hearth";
  const clan = p.clan ?? 0;
  const cx = Math.floor(p.x / 32), cy = Math.floor(p.y / 32);
  for (let dy = -COOK_REACH; dy <= COOK_REACH; dy++) {
    for (let dx = -COOK_REACH; dx <= COOK_REACH; dx++) {
      const x = cx + dx, y = cy + dy;
      if (!inBounds(x, y)) continue;
      const label = HEARTH_TILES.get(state.tiles[tileIndex(x, y)] as TileType);
      if (label && ownerAt(tileIndex(x, y)) === 0 && clanIdAt(x, y) === clan) return label;
    }
  }
  return "";
}

// Why a dish cannot be cooked from the stores ("" = it can). Runs in the hero's clan context.
function missing(id: DishId): string {
  if (gatesOpen()) return "";
  const d = DISHES[id];
  if (itemCount(d.produce) < 1) return `No ${PROGRESSION.items[d.produce].label.toLowerCase()} in your stores (grow it in your garden)`;
  for (const [k, n] of Object.entries(d.items ?? {}) as [ItemId, number][]) if (itemCount(k) < n) return `Needs ${n} ${PROGRESSION.items[k].label.toLowerCase()}`;
  for (const [k, n] of Object.entries(d.stock ?? {})) if ((state.stock[k as keyof typeof state.stock] ?? 0) < n!) return `Needs ${n} ${k}`;
  return "";
}

export function kitchenSnapshot(p: Player): KitchenSnapshot {
  const station = cookingStationNear(p);
  return {
    station,
    dishes: DISH_IDS.map((id) => ({
      id, label: DISHES[id].label, cost: dishCostText(DISHES[id]), effect: mealEffectText(DISHES[id].buff, 1),
      cook: station ? missing(id) : "Stand at a hearth: your hall, a house, the tavern, bakery or smokehouse",
      stock: [...(state.progress.items[id] ?? [0, 0, 0])],
    })),
  };
}

// Cook or eat one dish. Runs in the hero's clan context. Returns the toast ("" never).
export function handleCook(p: Player, op: unknown, dish: unknown): string {
  if (p.dead || !DISH_IDS.includes(dish as DishId)) return "Nothing to cook";
  const id = dish as DishId, d = DISHES[id];
  if (op === "cook") {
    if (!cookingStationNear(p)) return "Stand at a hearth to cook: your hall, a house, the tavern, bakery or smokehouse";
    const why = missing(id);
    if (why) return why;
    const grade = takeBestItem(d.produce) || 1;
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
