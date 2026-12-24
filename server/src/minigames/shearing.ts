// Q7b.9: wool from the sheep that are due. A whole fleece is Fine wool (save.ts fineWool: the Tailor's work gains a grade).
import type { Shearing } from "@colony/shared/minigames/shearing";
import { gainSkill } from "../herolife.js";
import { miniDue, miniTake } from "../animals.js";
import { noteGraded } from "./save.js";
import type { MiniReward } from "./reward.js";

export const reward: MiniReward = {
  why: (c) => (miniDue(c.tx, c.ty) ? "" : "No sheep here has a fleece to shear now"),
  pay(c, r) {
    const whole = r.grade === 3 && !(r.round.s as Shearing).nicks, t = miniTake(c.tx, c.ty, 4, 0.5 + r.score / 100, r.score < 50 ? -8 : 2);
    if (whole) noteGraded("wool", t.n, 3);
    gainSkill(c.p, "farming", 12);
    return `${t.n} wool from ${t.heads} sheep. ${whole ? "Whole fleeces: Fine wool for the Tailor." : (r.round.s as Shearing).nicks ? "Nicked and torn: plain wool." : ""}`;
  },
};
