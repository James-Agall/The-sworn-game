// Q7b.6 Dairy, the rack: a good turn a day; three of them ripen the wheels a grade (save.ts newDay takes them off).
import { WHEEL_TURNS, miniSave } from "./save.js";
import type { MiniCtx, MiniReward } from "./reward.js";

const rack = (c: MiniCtx) => (miniSave().wheels ?? []).filter((w) => w.key === `${c.tx},${c.ty}` && !w.turns.includes(miniSave().day));
export const reward: MiniReward = {
  why: (c) => (rack(c).length ? "" : "No wheels to turn on the rack today"),
  data: (c) => ({ wheels: rack(c).reduce((a, w) => a + w.n, 0) }),
  pay(c, r) {
    const ws = rack(c);
    if (r.grade < 2) return "The wheels slip and lie crooked: that turn did them no good. Try again.";
    for (const w of ws) w.turns.push(miniSave().day);
    const left = Math.max(...ws.map((w) => WHEEL_TURNS - w.turns.length));
    return left ? `Turned. ${left} more ${left === 1 ? "day" : "days"} of turning and they ripen.` : "Turned for the third day: ripe by the morning, a grade better.";
  },
};
