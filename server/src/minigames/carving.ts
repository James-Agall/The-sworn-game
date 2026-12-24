// Q7b.25 Carving: the stone sells as always; a Good or Fine carving also stands in the town (save.ts carvingHappiness).
import { miniSave } from "./save.js";
import { batchReward, type MiniReward } from "./reward.js";

const base = batchReward();
export const reward: MiniReward = { ...base, pay: (c, r) => {
  const text = base.pay(c, r);
  if (!/ made/.test(text) || !r.falloff || r.grade < 2) return text;
  (miniSave().carvings ??= [0, 0])[r.grade - 2]++;
  return `${text} A ${r.grade === 3 ? "fine" : "good"} carving is set up in the town.`;
} };
