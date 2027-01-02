// Q7b.2: gold and tips for each order served: plain food from the stores, and the recipe book's dishes from their goods; and the house's name, which brings guests
// (visitors.ts visitorCap and how often they come).
import { DISHES as BOOK } from "@colony/shared/cooking";
import { bookDish, waiting, type Kitchen } from "@colony/shared/minigames/kitchen";
import { gainSkill } from "../herolife.js";
import { state } from "../state.js";
import { menuFor, takeDish } from "../tavernDishes.js";
import { miniSave } from "./save.js";
import { noteShift } from "../taverns.js";
import { TIRED, type MiniReward } from "./reward.js";

const FOOD = ["grain", "meat", "fruit"] as const, PER_EVENING = 10, PRICE = 3, TIP = 3, BOOK_KINDS = 3, BOOK_EACH = 4;
const larder = () => FOOD.reduce((n, f) => n + Math.floor(state.stock[f] ?? 0), 0);
export const reward: MiniReward = {
  why: () => (larder() >= PER_EVENING ? "" : `An evening's cooking takes ${PER_EVENING} food from the stores`),
  data: () => ({ menu: menuFor(BOOK_KINDS, BOOK_EACH).map((d) => bookDish(d.id, d.n)) }),
  pay(c, r) {
    if (!r.falloff) return TIRED;
    const s = r.round.s as Kitchen, out = s.tickets.filter((t) => t.q), dish = (t: { dish: number }) => s.menu[t.dish].id;
    // The book's dishes first: they take goods of their own, and some of the same food.
    const book = out.filter((t) => { const id = dish(t); return id && takeDish(id); }), plain = out.filter((t) => !dish(t)).slice(0, larder()), served = [...book, ...plain];
    const lost = s.tickets.length - served.length - waiting(s).length;
    let left = plain.length;
    for (const f of FOOD) { const n = Math.min(left, Math.floor(state.stock[f] ?? 0)); state.stock[f] -= n; left -= n; }
    const gold = Math.round(served.reduce((a, t) => a + (dish(t) ? BOOK[dish(t)!].price! : PRICE) + TIP * t.q!, 0) * r.falloff);
    state.stock.gold = (state.stock.gold ?? 0) + gold;
    const m = miniSave(), was = m.fame ?? 0;
    m.fame = Math.max(0, Math.min(10, was + Math.round((r.score - 50) / 12)));
    noteShift(c.tx, c.ty, r.score);
    gainSkill(c.p, "baking", 12);
    return `${served.length} orders served${book.length ? `, ${book.length} from the recipe book` : ""}: ${gold} gold with tips${lost > 0 ? `; ${lost} walked out hungry` : ""}. ${m.fame > was ? "Word of the kitchen spreads: more guests will come." : m.fame < was ? "The house's name suffers." : ""}`;
  },
};
