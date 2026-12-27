// Q7b.19: more gold dust or washed tin from the same ore.
import { batchReward } from "./reward.js";

export const reward = batchReward((id) => id === "goldDust" || id === "washedTin");
