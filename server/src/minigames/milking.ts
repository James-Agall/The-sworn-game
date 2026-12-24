// Q7b.8: milk from the cows that are due, by the score; how it was done stays with the cow.
import { gainSkill } from "../herolife.js";
import { miniDue, miniTake } from "../animals.js";
import type { MiniReward } from "./reward.js";

export const reward: MiniReward = {
  why: (c) => (miniDue(c.tx, c.ty) ? "" : "No cow here has milk to give now"),
  pay(c, r) {
    const mood = Math.round((r.score - 50) / 5), t = miniTake(c.tx, c.ty, 4, 0.5 + r.score / 100, mood);
    gainSkill(c.p, "farming", 12);
    return `${t.n} ${t.product} from ${t.heads} ${t.heads === 1 ? "cow" : "cows"}. ${mood > 0 ? "They are the happier for it." : mood < 0 ? "They are upset with you." : ""}`;
  },
};
