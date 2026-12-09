// pitched: today's behaviour, advance and fight (flanking when it can, wall cover and morale stay in tactics.ts). The default:
// always legal; easy difficulty leans to it, and raiders are a little bolder at night.
import type { GroupTactic } from "./types.js";

export const PITCHED_SCORE = 0.5;
export const EASY_PITCHED_BIAS = 0.15;

export const pitched: GroupTactic = {
  id: "pitched",
  legal: () => true,
  score: (v) => PITCHED_SCORE + (v.difficulty === "easy" ? EASY_PITCHED_BIAS : 0) + (v.raid && v.night ? 0.05 : 0),
  start: () => {},
  check: () => "running",
  step: () => null,
};
