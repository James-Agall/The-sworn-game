// Q7b.25 Carving: the stone sells as always; a Good or Fine carving also stands in the town (save.ts carvingHappiness).
import { miniSave } from "./save.js";
import { batchReward, type MiniReward } from "./reward.js";

const base = batchReward();
export const reward: MiniReward = { ...base, pay: (c, r) => {
  const text = base.pay(c, r), m = miniSave();
  // Q7b.18: a cut block from the Quarry makes this carving a grade better.
  const block = r.falloff > 0 && r.grade < 3 && !!m.blocks, grade = Math.min(3, r.grade + (block ? 1 : 0));
  if (!/ made/.test(text) || !r.falloff || grade < 2) return text;
  if (block) m.blocks!--;
  (m.carvings ??= [0, 0])[grade - 2]++;
  return `${text} A ${grade === 3 ? "fine" : "good"} carving is set up in the town.`;
} };
