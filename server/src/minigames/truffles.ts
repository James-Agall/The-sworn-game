// Q7b.10: truffles, a luxury the hunters' and farmers' stores sell (shared/src/shops.ts). Needs woods near the sty.
import { TileType } from "@colony/shared/protocol";
import type { Truffles } from "@colony/shared/minigames/truffles";
import { gainSkill } from "../herolife.js";
import { addItem } from "../items.js";
import { state } from "../state.js";
import { inBounds, tileIndex } from "../tiles.js";
import { TIRED, type MiniReward } from "./reward.js";

const WOODS = 18, TREES = 8;
export const reward: MiniReward = {
  why(c) {
    let n = 0;
    for (let y = c.ty - WOODS; y <= c.ty + WOODS; y++) for (let x = c.tx - WOODS; x <= c.tx + WOODS; x++) if (inBounds(x, y) && state.tiles[tileIndex(x, y)] === TileType.Tree) n++;
    return n >= TREES ? "" : `Truffles grow under trees: too few within ${WOODS} tiles of the sty`;
  },
  pay(c, r) {
    if (!r.falloff) return TIRED;
    const found = (r.round.s as Truffles).list.filter((t) => t.state === "found").length, n = Math.round(found * r.falloff);
    if (n) addItem("truffles", n, r.grade);
    gainSkill(c.p, "foraging", 15);
    return n ? `${n} truffles dug up. A luxury: the hunters' and farmers' stores sell them dearly.` : "The pig had them all.";
  },
};
