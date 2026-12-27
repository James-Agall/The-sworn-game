// Q7b.27: jewellery and other luxuries sold to rich towns: those that live by trade, or whose purse is full.
import { JEWELLERY_RICH_PURSE, JEWELLERY_PRICE, JEWELLERY_SLIDE } from "@colony/shared/industry";
import { GAME_DAY_TICKS, SETTLEMENT_PRODUCTION } from "./constants.js";
import { gradedWorth } from "./minigames/save.js";
import { state } from "./state.js";
import type { SiteState } from "./types.js";

const RICH_INCOME = 30; // gold a day
const LOTS = [5, 10, 20];
export const richTown = (s: SiteState) => (SETTLEMENT_PRODUCTION[s.template]?.gold ?? 0) >= RICH_INCOME || (s.stock.gold ?? 0) >= JEWELLERY_RICH_PURSE;
const today = () => Math.floor(state.cycleTick / GAME_DAY_TICKS);
const soldToday = (s: SiteState) => (s.jewelsSold?.day === today() ? s.jewelsSold.n : 0);
export const jewelsInStore = () => Math.floor(state.stock.luxuryItems ?? 0);
// Each one sold today lowers the price. favour: what friends pay more, as for other goods (diplomacy.ts).
function plain(favour: number, s: SiteState, n: number): number {
  const each = JEWELLERY_PRICE * favour;
  let g = 0;
  for (let i = 0; i < n; i++) g += each * Math.max(0.3, 1 - JEWELLERY_SLIDE * (soldToday(s) + i));
  return g;
}
export function jewelOffers(favour: number, s: SiteState): { n: number; gold: number }[] {
  const have = jewelsInStore();
  return [...new Set(LOTS.map((n) => Math.min(n, have)))].filter((n) => n > 0).map((n) => ({ n, gold: Math.floor(plain(favour, s, n)) }));
}
export function sellJewels(favour: number, s: SiteState, want: number): { text: string; gold: number } {
  const have = jewelsInStore(), n = Math.min(Math.floor(want), have);
  if (!(n > 0)) return { text: "You have none left.", gold: 0 };
  const base = plain(favour, s, n), purse = Math.floor(s.stock.gold ?? 0);
  if (purse < Math.floor(base)) return { text: `"I haven't the coin for that today."`, gold: 0 };
  // The best pieces go first, and are paid by their sparkle, as far as the purse goes.
  const gold = Math.min(purse, Math.floor((base * gradedWorth("luxuryItems", n, have)) / n)), more = gold - Math.floor(base);
  if (gold < 1) return { text: `"I have more of it than I can sell on today."`, gold: 0 };
  state.stock.luxuryItems -= n;
  s.jewelsSold = { day: today(), n: soldToday(s) + n };
  s.stock.gold = purse - gold;
  state.stock.gold = (state.stock.gold ?? 0) + gold;
  return { text: `Sold ${n} luxury items for ${gold} gold${more > 0 ? `, ${more} of it for fine work` : ""}.`, gold };
}
