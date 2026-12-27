// Q7b.22 Forge: tools and gear by the score (herolife.ts completeBatch: Poor gear is flawed, Fine a tier better).
import { batchReward, type MiniReward } from "./reward.js";

const base = batchReward();
// Tired rounds (no more bonus today) still make a sound piece, never a flawed one.
export const reward: MiniReward = { ...base, pay: (c, r) => base.pay(c, r.falloff > 0 ? r : { ...r, grade: 2, falloff: c.recipe?.startsWith("forge:") ? 1 : 0 }) };
