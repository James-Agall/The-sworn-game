// Q7b.5 Brewery: the ale's grade follows the score (the Tavern's buyers pay for it: shops.ts sellFromColonyStore); a bad
// batch sours, and half of it is lost.
import { itemCount, takeItem } from "../items.js";
import { batchReward, type MiniReward } from "./reward.js";

export const SOUR = 25;
const base = batchReward((id) => id === "ale");
export const reward: MiniReward = { ...base, pay: (c, r) => {
  const had = itemCount("ale"), text = base.pay(c, r), made = itemCount("ale") - had;
  if (r.score >= SOUR || made < 2) return text;
  const lost = Math.floor(made / 2);
  takeItem("ale", lost);
  return `The batch soured: ${lost} ale poured away, ${made - lost} kept.`;
} };
