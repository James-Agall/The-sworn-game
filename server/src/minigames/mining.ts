// Q7b.17: ore of the level the hero stands on, by how much of the vein was won. The roof hurts; a nest means a fight.
import type { Mining } from "@colony/shared/minigames/mining";
import { gainSkill } from "../herolife.js";
import { addItem, itemCount } from "../items.js";
import { mineBreakNest, mineDigBlock, mineDigRows, mineRoofFalls } from "../mines.js";
import { state } from "../state.js";
import { TIRED, handYield, type MiniCtx, type MiniReward } from "./reward.js";

const ORE = 12;
// Inside, the level they are on (interiors.ts: variant); outside, the first.
const layerOf = (c: MiniCtx) => (c.p.interior ? (c.p.interior.variant ?? 0) + 1 : 1);
export const reward: MiniReward = {
  why: (c) => mineDigBlock(c.tx, c.ty, layerOf(c)) || (mineDigRows(c.tx, c.ty, layerOf(c)).length ? "" : "Nothing to dig on this level"),
  data: (c) => ({ layer: layerOf(c) }),
  pay(c, r) {
    const s = r.round.s as Mining, layer = c.data.layer, out: string[] = [];
    let left = s.ore ? handYield(ORE, r) : 0;
    const rows = mineDigRows(c.tx, c.ty, layer), share = Math.ceil(left / Math.max(1, rows.length));
    for (const d of rows) {
      // No more of an ore than the stores hold.
      const n = Math.min(share, left, d.res === "iron" ? left : Math.max(0, d.cap - itemCount(d.res)));
      if (n <= 0) continue;
      left -= n;
      if (d.res === "iron") state.stock.iron += n;
      else addItem(d.res, n);
      out.push(`${n} ${d.label.toLowerCase()}`);
    }
    gainSkill(c.p, "mining", 15);
    const text = out.length ? `${out.join(", ")} won from the vein.` : r.falloff ? "No ore this time." : TIRED;
    if (s.caved) { mineRoofFalls(c.p); return `${text} The roof came down on you!`; }
    return s.nest && mineBreakNest(c.tx, c.ty, layer) ? `${text} You broke into a nest: to arms!` : text;
  },
};
