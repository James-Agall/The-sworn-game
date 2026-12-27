// Q7b.34: the deal struck, on the keeper's prices for the rest of the day (shops.ts agreeHaggle).
import type { Haggling } from "@colony/shared/minigames/haggling";
import { activeShopTalk } from "../herolife.js";
import { agreeHaggle, haggleSetup } from "../shops.js";
import type { MiniReward } from "./reward.js";

export const reward: MiniReward = {
  why: (c) => { const ref = activeShopTalk(c.p); return ref ? haggleSetup(c.p, ref).why : "Talk to the keeper of a store first"; },
  data(c) { const { name, width, opinion } = haggleSetup(c.p, activeShopTalk(c.p)!); return { name, width, opinion }; },
  forfeit(c) { const ref = activeShopTalk(c.p); if (ref) agreeHaggle(c.p, ref, null); },
  pay(c, r) {
    const ref = activeShopTalk(c.p);
    return ref ? agreeHaggle(c.p, ref, (r.round.s as Haggling).over === "deal" ? r.score / 100 : null) : "They have gone";
  },
};
