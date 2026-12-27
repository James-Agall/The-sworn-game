// Q7b.31: at the workshop, a well fitted engine is done sooner; in the field, the hero's stones fall on what stands there.
import type { Siege } from "@colony/shared/minigames/siege";
import { TILE_SIZE, TileType } from "@colony/shared/protocol";
import { gainSkill } from "../herolife.js";
import { catapultNear, catapultTarget, engineFitted, engineUnderWay, fitEngine, heroStone } from "../siege.js";
import { unitStats } from "../units.js";
import type { MiniCtx, MiniReward } from "./reward.js";

const REACH = TILE_SIZE * 3, FIT_SHARE = 0.7;
const engine = (c: MiniCtx) => catapultNear(c.p.clan ?? 0, c.p.x, c.p.y, REACH);
const fitting = (c: MiniCtx) => c.tile === TileType.SiegeWorkshop && !!engineUnderWay(c.tx, c.ty);
export const reward: MiniReward = {
  why(c) {
    if (fitting(c)) return engineFitted(c.tx, c.ty) ? "This engine is fitted already" : "";
    const e = engine(c);
    return e ? (catapultTarget(e) ? "" : "Nothing in range of the catapult") : "No engine is being built here: order one first";
  },
  data: (c) => ({ fit: fitting(c) }),
  pay(c, r) {
    const s = r.round.s as Siege;
    gainSkill(c.p, "building", 10);
    if (s.fit) {
      const saved = fitEngine(c.tx, c.ty, (FIT_SHARE * r.score * r.falloff) / 100);
      return saved ? `Well fitted: the engine is done ${Math.round(saved / 20)} seconds sooner.` : "The joints had to be cut again: no time saved.";
    }
    const e = engine(c);
    if (!e) return "The engine has moved off";
    if (!r.falloff) return "Your arms are done: the crew lays the engine from here.";
    const hits = s.shots.filter((q) => heroStone(e, q * r.falloff, `p:${c.p.id}`)).length;
    // Those stones were wound and loosed like any others.
    e.attackCooldownTicks = unitStats(e).cooldown * Math.max(1, s.shots.length);
    return `${hits} of ${s.shots.length} stones found their mark.`;
  },
};
