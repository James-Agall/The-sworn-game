// Q7b.2: gold and tips for each order served, out of the stores' food; and the house's name, which brings guests
// (visitors.ts visitorCap and how often they come).
import { waiting, type Kitchen } from "@colony/shared/minigames/kitchen";
import { gainSkill } from "../herolife.js";
import { state } from "../state.js";
import { miniSave } from "./save.js";
import { TIRED, type MiniReward } from "./reward.js";

const FOOD = ["grain", "meat", "fruit"] as const, PER_EVENING = 10, PRICE = 3, TIP = 3;
const larder = () => FOOD.reduce((n, f) => n + Math.floor(state.stock[f] ?? 0), 0);
export const reward: MiniReward = {
  why: () => (larder() >= PER_EVENING ? "" : `An evening's cooking takes ${PER_EVENING} food from the stores`),
  pay(c, r) {
    if (!r.falloff) return TIRED;
    const s = r.round.s as Kitchen, had = larder(), served = s.tickets.filter((t) => t.q).slice(0, had), lost = s.tickets.length - served.length - waiting(s).length;
    let left = served.length;
    for (const f of FOOD) { const n = Math.min(left, Math.floor(state.stock[f] ?? 0)); state.stock[f] -= n; left -= n; }
    const gold = Math.round(served.reduce((a, t) => a + PRICE + TIP * t.q!, 0) * r.falloff);
    state.stock.gold = (state.stock.gold ?? 0) + gold;
    const m = miniSave(), was = m.fame ?? 0;
    m.fame = Math.max(0, Math.min(10, was + Math.round((r.score - 50) / 12)));
    gainSkill(c.p, "baking", 12);
    return `${served.length} orders served: ${gold} gold with tips${lost > 0 ? `; ${lost} walked out hungry` : ""}. ${m.fame > was ? "Word of the kitchen spreads: more guests will come." : m.fame < was ? "The house's name suffers." : ""}`;
  },
};
