// Q7b.15: herbs to the stores, where the infirmary (structures.ts) and the healer's tent take them.
import type { Foraging } from "@colony/shared/minigames/foraging";
import { gainSkill } from "../herolife.js";
import { addItem } from "../items.js";
import { TIRED, handYield, type MiniReward } from "./reward.js";

const HERBS = 6;
export const reward: MiniReward = { pay(c, r) {
  if (!r.falloff) return TIRED;
  const n = Math.max(0, handYield(HERBS, r) - (r.score < 30 ? 3 : 0)), bad = (r.round.s as Foraging).bad;
  if (n) addItem("herbs", n, r.grade);
  gainSkill(c.p, "foraging", 15);
  return `${n} herbs for the infirmary${bad ? `; ${bad} poisonous ${bad === 1 ? "one" : "ones"} spoiled part of the basket` : ""}.`;
} };
