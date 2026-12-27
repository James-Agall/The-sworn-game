// Q7.1 / Q7b.2: the recipe book's dishes as a tavern cooks them, for paying guests: out of the stores above their reserves.
import { COMMON_DISHES, DISHES, KNOWN_DISHES, type CommonDishId, type DishId } from "@colony/shared/cooking";
import type { ItemId } from "@colony/shared/progression";
import type { TradeGood } from "@colony/shared/protocol";
import { SHOP_DEFAULT_RESERVE, SHOP_ITEM_RESERVE } from "@colony/shared/shops";
import { itemCount, takeItem } from "./items.js";
import { state } from "./state.js";

export const dishKnown = (id: DishId) => KNOWN_DISHES.includes(id) || !!state.progress.recipeBook?.includes(id);
const goodsOf = (id: CommonDishId) => [
  ...Object.entries(DISHES[id].items ?? {}).map(([key, n]) => ({ key, n, item: true })),
  ...Object.entries(DISHES[id].stock ?? {}).map(([key, n]) => ({ key, n, item: false })),
];
const spare = (g: { key: string; item: boolean }) => (g.item ? itemCount(g.key as ItemId) - SHOP_ITEM_RESERVE : Math.floor(state.stock[g.key as TradeGood] ?? 0) - SHOP_DEFAULT_RESERVE[g.key as TradeGood]);
export const canCook = (id: CommonDishId) => goodsOf(id).every((g) => spare(g) >= g.n);
export function takeDish(id: CommonDishId): boolean {
  if (!canCook(id)) return false;
  for (const g of goodsOf(id)) { if (g.item) takeItem(g.key as ItemId, g.n); else state.stock[g.key as TradeGood] -= g.n; }
  return true;
}
// What an evening's kitchen can offer: the dearest known dishes the stores can spare, and how many of each when all are made.
export function menuFor(kinds: number, each: number): { id: CommonDishId; n: number }[] {
  const used = new Map<string, number>(), out: { id: CommonDishId; n: number }[] = [];
  for (const id of COMMON_DISHES.filter(dishKnown).sort((a, b) => DISHES[b].price! - DISHES[a].price!)) {
    if (out.length >= kinds) break;
    const goods = goodsOf(id), n = Math.min(each, ...goods.map((g) => Math.floor((spare(g) - (used.get(g.key) ?? 0)) / g.n)));
    if (n < 1) continue;
    for (const g of goods) used.set(g.key, (used.get(g.key) ?? 0) + n * g.n);
    out.push({ id, n });
  }
  return out;
}
