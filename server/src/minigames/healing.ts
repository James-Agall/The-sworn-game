// Q7b.33: the clan's own wounded nearby: those you saved get back most of their strength at once, and are out of danger.
import type { Healing } from "@colony/shared/minigames/healing";
import { TILE_SIZE } from "@colony/shared/protocol";
import { gainSkill } from "../herolife.js";
import { itemCount, takeItem } from "../items.js";
import { colonists } from "../state.js";
import type { Colonist } from "../types.js";
import type { MiniCtx, MiniReward } from "./reward.js";

export const NEAR_TILES = 40, HEAL = 0.6, HURT = 0.95, MAX = 14;
export function wounded(c: MiniCtx): Colonist[] {
  const x = (c.tx + 0.5) * TILE_SIZE, y = (c.ty + 0.5) * TILE_SIZE;
  return [...colonists.values()]
    .filter((q) => (q.clan ?? 0) === (c.p.clan ?? 0) && q.hp > 0 && q.hp < q.maxHp * HURT && !q.levyOf && Math.hypot(q.x - x, q.y - y) <= NEAR_TILES * TILE_SIZE)
    .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || (a.id < b.id ? -1 : 1))
    .slice(0, MAX);
}
export const reward: MiniReward = {
  why: (c) => (wounded(c).length ? "" : `Nobody within ${NEAR_TILES} tiles is wounded`),
  data: (c) => ({ patients: wounded(c).length }),
  pay(c, r) {
    const s = r.round.s as Healing, saved = s.list.filter((p) => p.state === "saved").length, list = wounded(c);
    // The worst hurt first; herbs from the stores do more for them.
    const n = Math.round((list.length * saved) / s.list.length);
    let herbs = 0;
    for (const q of list.slice(0, n)) {
      const dose = itemCount("herbs") > 0 && takeItem("herbs", 1);
      if (dose) herbs++;
      q.hp = Math.min(q.maxHp, q.hp + q.maxHp * HEAL * (dose ? 1.3 : 1));
    }
    gainSkill(c.p, "foraging", 10);
    return `${n} of ${list.length} wounded are back on their feet${herbs ? ` (${herbs} herbs used)` : ""}.${n < list.length ? " The rest must mend by themselves." : ""}`;
  },
};
