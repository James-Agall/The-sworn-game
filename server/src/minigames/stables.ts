// Q7b.12: the horsemen of this stable gain XP, and those who muster within DRILL_DAYS start with more (soldierLevels.ts drillStart).
import { trainSoldiers } from "../soldierLevels.js";
import { setMiniEffect } from "./save.js";
import { TIRED, type MiniReward } from "./reward.js";

export const DRILL_XP = 60, DRILL_DAYS = 3;
export const reward: MiniReward = { data: () => ({ joust: false }), pay(c, r) {
  const xp = Math.round((DRILL_XP * r.falloff * r.score) / 100);
  if (!xp) return TIRED;
  const n = trainSoldiers((q) => q.kind === "cavalry" && q.postX === c.tx && q.postY === c.ty, xp);
  setMiniEffect("cavalryDrill", xp, DRILL_DAYS);
  return `${n ? `${n} ${n === 1 ? "horseman" : "horsemen"} drilled with you: +${xp} experience. ` : ""}Cavalry mustered in the next ${DRILL_DAYS} days start with +${xp} experience.`;
} };
