// Q7b.13: wood by the score, more from a tree laid on the cart path; a mishap hurts a woodman or the hut.
import { landing, turn, type Felling } from "@colony/shared/minigames/felling";
import { gainSkill } from "../herolife.js";
import { colonists, state } from "../state.js";
import { TIRED, handYield, type MiniReward } from "./reward.js";

const WOOD = 18, MISHAP_WOOD = 8;
export const reward: MiniReward = { pay(c, r) {
  const s = r.round.s as Felling, how = landing(s);
  gainSkill(c.p, "woodcutting", 15);
  if (how === "mishap") {
    const hit = s.things.reduce((a, b) => (Math.abs(turn(s.fall ?? 0, b.a)) < Math.abs(turn(s.fall ?? 0, a.a)) ? b : a));
    const man = hit.kind === "man" ? [...colonists.values()].find((q) => q.postX === c.tx && q.postY === c.ty && q.hp > 0) : undefined;
    if (man) { man.hp = Math.max(1, man.hp - man.maxHp * 0.4); return `The tree came down on ${man.person?.name ?? "a woodman"}! Hurt, and the wood is matchwood.`; }
    const lost = Math.min(Math.floor(state.stock.wood), MISHAP_WOOD);
    state.stock.wood -= lost;
    return `The tree came down on ${hit.kind === "man" ? "the woodpile" : "the hut"}! ${lost} wood gone in mending.`;
  }
  const n = Math.round(handYield(WOOD, r) * (how === "path" ? 1.25 : 1));
  if (!n) return TIRED;
  state.stock.wood += n;
  return `${n} wood${how === "path" ? ", laid right on the cart path: no hauling" : ""}.`;
} };
