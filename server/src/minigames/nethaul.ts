// Q7b.16: a net hauled at the Dock: the water's own fish (fishing.ts), as many as the net still holds.
import type { NetHaul } from "@colony/shared/minigames/nethaul";
import { recipeById } from "@colony/shared/progression";
import { dockLands, fishInStore, fishList } from "../fishing.js";
import { gainSkill } from "../herolife.js";
import { itemCount } from "../items.js";
import { TIRED, handYield, type MiniReward } from "./reward.js";

const CATCH = 8;
export const reward: MiniReward = {
  why: () => (itemCount("fishingNet") < 1 ? "Needs a fishing net in store" : fishInStore() >= (recipeById("netFish")?.cap ?? Infinity) ? "The stores hold all the fish they can" : ""),
  pay(c, r) {
    gainSkill(c.p, "fishing", 15);
    if (!r.falloff) return TIRED;
    const n = handYield(CATCH, r), { tears } = r.round.s as NetHaul, torn = tears ? ` It tore ${tears === 1 ? "once" : `${tears} times`}, and some swam out.` : "";
    return n ? `The net comes up with ${fishList(dockLands(c.tx, c.ty, n))}.${torn}` : `The net comes up empty.${torn}`;
  },
};
