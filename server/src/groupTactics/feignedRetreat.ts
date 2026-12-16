// feigned retreat (step 3): the front of the group (the lure: half its free melee, those nearest the enemy) breaks
// off and falls back to a trap FEIGN_BACK_TILES behind the group, where the rest (archers first) already wait and
// hold; pursuers that follow the lure meet the whole group there. When the lure is home (or FEIGN_MAX_TICKS) the
// group picks again (a straight fight, at the trap). Once per group; never with heavy losses (that is a rally).
import { TICK_RATE, TILE_SIZE } from "@colony/shared/protocol";
import { isMoraleAnchor } from "../regimentState.js";
import { state } from "../state.js";
import { clearMobTarget, fleeStep, } from "../tactics.js";
import { nearestMeleeSoldier } from "../units.js";
import { holdPost } from "./hold.js";
import { pointBehind, spreadPosts } from "./routes.js";
import type { Mob } from "../types.js";
import type { GroupTactic } from "./types.js";

export const FEIGN_MIN_GROUP = 6;
export const FEIGN_BACK_TILES = 6;
export const FEIGN_MAX_TICKS = 12 * TICK_RATE;
const FEIGN_ARRIVED_TILES = 1.5;

export const feignedRetreat: GroupTactic = {
  id: "feigned_retreat",
  // An even-ish fight (not losing badly, not winning outright) with an enemy line to lure.
  legal: (v) => v.contact && v.size >= FEIGN_MIN_GROUP && v.enemySoldiers >= 2 && v.ratio >= 0.6 && v.ratio <= 1.6 && v.losses < 0.3 &&
    !v.used.includes("feigned_retreat"),
  // Under a flank (today's first choice) unless archers wait at the trap (then just over it).
  score: (v) => 0.57 + (v.ranged >= 2 ? 0.09 : 0),
  resolve(_reg, members) {
    const free = members.filter((m) => m.groupId === null && !isMoraleAnchor(m) && m.tactic !== "flank");
    const melee = free.filter((m) => m.melee);
    return melee.length >= 2 && free.length - Math.ceil(melee.length / 2) >= 2 ? free : null;
  },
  start(plan, reg, _members, at, params) {
    const free = params as Mob[];
    (reg.usedOnce ??= []).push("feigned_retreat");
    reg.flankIds = [];
    plan.untilTick = state.cycleTick + FEIGN_MAX_TICKS;
    plan.point = pointBehind(at.cx, at.cy, at.ex, at.ey, FEIGN_BACK_TILES);
    const d = (m: Mob) => Math.hypot(m.x - at.ex, m.y - at.ey);
    const melee = free.filter((m) => m.melee).sort((a, b) => d(a) - d(b));
    plan.lure = new Set(melee.slice(0, Math.ceil(melee.length / 2)).map((m) => m.id));
    const waiters = free.filter((m) => !plan.lure!.has(m.id));
    plan.posts = spreadPosts(plan.point, waiters.map((m) => m.id));
    for (const m of free) {
      plan.ids.add(m.id);
      clearMobTarget(m);
    }
  },
  check(plan, _reg, members) {
    if (state.cycleTick >= (plan.untilTick ?? 0)) return "done";
    const p = plan.point!;
    const out = members.filter((m) => plan.lure?.has(m.id));
    return out.every((m) => Math.hypot(m.x - p.x, m.y - p.y) <= FEIGN_ARRIVED_TILES * TILE_SIZE) ? "done" : "running";
  },
  step(plan, _reg, mob, dt) {
    const p = plan.point!;
    if (!plan.lure?.has(mob.id)) return holdPost(mob, plan.posts?.get(mob.id) ?? p, dt);
    if (Math.hypot(p.x - mob.x, p.y - mob.y) <= FEIGN_ARRIVED_TILES * TILE_SIZE) return holdPost(mob, p, dt);
    // Caught (a soldier on it): it fights back.
    if (nearestMeleeSoldier(mob.x, mob.y, TILE_SIZE * 1.2)) return null;
    if (mob.targetType) clearMobTarget(mob);
    return fleeStep(mob, p.x, p.y, mob.speed, dt) ? "handled" : null;
  },
};
