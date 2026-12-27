// Q7b.7: the round cuts and sows the field's real tiles (zones.ts). A clean quick cut brings bonus grain; how evenly a
// tile was sown is its next crop's yield, and a bare one stays unsown.
import { cleanCut, tileCut, tileSown, type Harvest } from "@colony/shared/minigames/harvest";
import { state } from "../state.js";
import { gainSkill } from "../herolife.js";
import { heroFarmApply, heroFarmCheck, heroZoneCrop, miniField, setStand } from "../zones.js";
import type { MiniCtx, MiniReward } from "./reward.js";

const REACH = 16, MOST = 40;
const field = (c: MiniCtx) => miniField(c.p.clan ?? 0, c.tx, c.ty, REACH, MOST);
// What evenness makes of the next crop: gaps up to half lost, no gaps a sixth more.
export const standOf = (even: number) => (even >= 0.97 ? 1.2 : Math.max(0.5, even));
export const reward: MiniReward = {
  why: (c) => (field(c).length ? "" : `No ripe or bare field within ${REACH} tiles of the Barn`),
  data(c) {
    const f = field(c), x = Math.min(...f.map((t) => t.x)), y = Math.min(...f.map((t) => t.y));
    return { tiles: f.map((t) => ({ x: t.x - x, y: t.y - y, ripe: t.ripe })), at: { x, y } };
  },
  pay(c, r) {
    const s = r.round.s as Harvest, { x, y } = c.data.at, clan = c.p.clan ?? 0, bonus = 1 + 0.5 * cleanCut(s) * r.falloff;
    let grain = 0, cut = 0, sown = 0, thin = 0;
    s.tiles.forEach((t, k) => {
      const i = (y + t.y) * state.WORLD_TILES_X + x + t.x;
      if (t.ripe && tileCut(s, k) >= 0.5 && !heroFarmCheck("harvest", i, clan)) {
        const got = heroFarmApply("harvest", i, clan, heroZoneCrop(i, clan) ?? "wheat");
        const n = got && got.res !== "hops" ? got.n * tileCut(s, k) * bonus : 0;
        if (got && got.res !== "hops") state.stock[got.res] += n;
        grain += n;
        cut++;
      }
      const even = tileSown(s, k);
      if (even < 0.15 || heroFarmCheck("sow", i, clan)) return;
      heroFarmApply("sow", i, clan, heroZoneCrop(i, clan) ?? "wheat");
      setStand(i, standOf(even));
      sown++;
      if (even < 0.9) thin++;
    });
    gainSkill(c.p, "farming", 10 + cut + sown);
    return `${cut ? `${cut} tiles reaped: ${Math.round(grain)} into the stockpile${bonus > 1.1 ? ` (a clean cut, +${Math.round((bonus - 1) * 100)}%)` : ""}. ` : ""}${sown ? `${sown} sown${thin ? `, ${thin} of them thinly` : " evenly"}.` : "Nothing sown."}`;
  },
};
