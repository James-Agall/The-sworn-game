// Q7b.18: stone by the score; a clean split leaves a cut block, and the Mason's next carving is a grade better for it.
import { gainSkill } from "../herolife.js";
import { state } from "../state.js";
import { miniSave } from "./save.js";
import { TIRED, handYield, type MiniReward } from "./reward.js";

const STONE = 14;
export const reward: MiniReward = { pay(c, r) {
  const n = handYield(STONE, r);
  if (!n) return TIRED;
  state.stock.rock += n;
  gainSkill(c.p, "mining", 15);
  if (r.grade < 3) return `${n} stone.`;
  const m = miniSave();
  m.blocks = (m.blocks ?? 0) + 1;
  return `A clean split: ${n} stone, and a cut block for the Mason's next carving.`;
} };
