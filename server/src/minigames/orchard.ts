// Q7b.11: fruit by the score.
import { gainSkill } from "../herolife.js";
import { state } from "../state.js";
import { TIRED, handYield, type MiniReward } from "./reward.js";

const FRUIT = 14;
export const reward: MiniReward = { pay(c, r) {
  const n = handYield(FRUIT, r);
  if (!n) return TIRED;
  state.stock.fruit += n;
  gainSkill(c.p, "foraging", 15);
  return `${n} fruit for the stockpile.`;
} };
