// Q7b.26 Tailoring: the grade follows the score; a cloth laid with hardly any waste makes extra garments.
import { used, type Tailoring } from "@colony/shared/minigames/tailoring";
import { payMiniBatch } from "../herolife.js";
import { noteStock } from "./goods.js";
import { batchReward, type MiniReward } from "./reward.js";

// From this share of the cloth used the bonus grows to +50% at all of it.
const THRIFT = 0.75;
export const reward: MiniReward = { ...batchReward(), pay: (c, r) => {
  const thrift = Math.max(0, (used(r.round.s as Tailoring) - THRIFT) / (1 - THRIFT)), grade = r.falloff > 0 ? r.grade : 1;
  return noteStock(c, grade, () => payMiniBatch(c.p, c.recipe ?? "", { grade, bonus: 0.5 * thrift * r.falloff }, r.score, c.game.seconds));
} };
