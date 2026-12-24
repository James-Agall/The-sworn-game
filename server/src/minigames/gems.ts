// Q7b.27 Gem cutting: jewellery that sells by its sparkle (save.ts gradedWorth).
import { noteStock } from "./goods.js";
import { batchReward, type MiniReward } from "./reward.js";

const base = batchReward();
export const reward: MiniReward = { ...base, pay: (c, r) => noteStock(c, r.falloff > 0 ? r.grade : 1, () => base.pay(c, r)) };
