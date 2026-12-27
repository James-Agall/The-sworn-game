// Q7b.4 Bakery: the grade goes to the loaves and to the hero's meal: the first slice fills by the bread's grade. (The
// visitors' meals of Q7.1 aren't built; bread already carries its grade in the stores for them.)
import { eatMeal } from "../cooking.js";
import { batchReward, type MiniReward } from "./reward.js";

const base = batchReward((id) => id === "bread" || id === "flatbread");
export const reward: MiniReward = { ...base, pay: (c, r) => {
  const text = base.pay(c, r);
  return /made/.test(text) && r.falloff > 0 ? `${text} You eat the first slice. ${eatMeal(c.p, "beetStew", r.grade)}.` : text;
} };
