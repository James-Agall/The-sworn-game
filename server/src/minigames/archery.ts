// Q7b.30: the archers of this range who train with the hero gain XP on the day.
import { trainSoldiers } from "../soldierLevels.js";
import { gainSkill } from "../herolife.js";
import { TIRED, type MiniReward } from "./reward.js";

export const TRAIN_XP = 50;
export const reward: MiniReward = { pay(c, r) {
  const xp = Math.round((TRAIN_XP * r.falloff * r.score) / 100);
  if (!xp) return r.falloff ? "Nobody learnt much from that." : TIRED;
  const n = trainSoldiers((q) => q.postX === c.tx && q.postY === c.ty && q.kind === "archer", xp);
  gainSkill(c.p, "hunting", 5);
  return n ? `${n} of your archers trained with you: +${xp} experience each.` : "Good practice, but no archers serve here to learn from it.";
} };
