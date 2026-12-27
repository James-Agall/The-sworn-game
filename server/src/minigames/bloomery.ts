// Q7b.21 Bloomery: the metal's grade follows the score; steel is held to a tighter heat.
import { batchReward, type MiniReward } from "./reward.js";

export const reward: MiniReward = { ...batchReward(), data: (c) => ({ steel: !!c.recipe?.startsWith("steel") }) };
