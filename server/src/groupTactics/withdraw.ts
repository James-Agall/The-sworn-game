// withdraw: retreat in good order when losing badly. A rear guard (a quarter of the melee, those nearest the enemy)
// keeps fighting for WITHDRAW_REAR_GUARD_TICKS while the rest walk off at their normal pace (not a rout: no morale
// shock, no "break and flee"); then the rear guard follows. Raiders leave by the map edge away from the enemy and
// are gone there; a site's garrison falls back home. Leaders (morale anchors) stand and fight, as in a rout.
import { TICK_RATE, TILE_SIZE } from "@colony/shared/protocol";
import { isMoraleAnchor, tacticsEvent } from "../regimentState.js";
import { RAID_LEAVE_MAX_TICKS } from "../constants.js";
import { raidGroups, state } from "../state.js";
import { clearMobTarget, despawnMob, fleeEdgePoint, fleeStep, } from "../tactics.js";
import { raidGroupMembers, releaseRaidMob, sideRaids } from "../raids.js";
import { holdPost } from "./hold.js";
import { nearestMeleeSoldier } from "../units.js";
import { tileOfPixel } from "../tiles.js";
import type { Mob } from "../types.js";
import type { GroupTactic } from "./types.js";

export const WITHDRAW_MAX_RATIO = 0.5;
export const WITHDRAW_MIN_LOSSES = 0.5;
export const WITHDRAW_REAR_GUARD_SHARE = 0.25;
export const WITHDRAW_REAR_GUARD_TICKS = 8 * TICK_RATE;
const GARRISON_WITHDRAW_TICKS = 30 * TICK_RATE;
// A garrison closer to home than this has nowhere to fall back to.
export const HOME_NEAR_TILES = 3;

export const withdraw: GroupTactic = {
  id: "withdraw",
  legal: (v) => v.contact && v.ratio < WITHDRAW_MAX_RATIO && v.losses >= WITHDRAW_MIN_LOSSES && (v.raid || v.homeTiles > HOME_NEAR_TILES),
  // Someone to withdraw (a lone leader stands and fights).
  resolve: (_reg, members) => (members.some((m) => !isMoraleAnchor(m)) ? true : null),
  score: (v) => 0.6 + (WITHDRAW_MAX_RATIO - v.ratio) + 0.3 * (v.losses - WITHDRAW_MIN_LOSSES) + (v.morale < 40 ? 0.1 : 0) - (v.raid && v.night ? 0.05 : 0),
  start(plan, reg, members, at) {
    const movers: Mob[] = members.filter((m) => !isMoraleAnchor(m));
    // A raid group still (partly) in formation breaks up and goes too.
    const group = raidGroups.get(reg.id);
    if (group) {
      for (const m of raidGroupMembers(group)) {
        if (!movers.includes(m) && !isMoraleAnchor(m)) movers.push(m);
        releaseRaidMob(m);
      }
      raidGroups.delete(group.id);
    }
    // A group off on a side target is never re-formed into a march (updateSideRaids).
    sideRaids.delete(reg.id);
    reg.flankIds = [];
    const now = state.cycleTick;
    plan.untilTick = now + (reg.raid ? RAID_LEAVE_MAX_TICKS : GARRISON_WITHDRAW_TICKS);
    plan.dests = new Map();
    plan.rearGuard = new Set();
    plan.rearUntilTick = now + WITHDRAW_REAR_GUARD_TICKS;
    if (movers.length >= 3) {
      const d = (m: Mob) => Math.hypot(m.x - at.ex, m.y - at.ey);
      const n = Math.max(1, Math.round(movers.length * WITHDRAW_REAR_GUARD_SHARE));
      for (const m of movers.filter((m) => m.melee).sort((a, b) => d(a) - d(b)).slice(0, n)) plan.rearGuard.add(m.id);
    }
    // One way out for the whole raid: away from the enemy as seen from the group's centre (per-mob directions
    // scattered a group fighting towers all round, some through the colony).
    const g = { x: at.cx, y: at.cy };
    const edge = reg.raid ? fleeEdgePoint(g as Mob, at.ex, at.ey) : null;
    for (const m of movers) {
      plan.ids.add(m.id);
      if (m.tactic === "flank") m.tactic = null;
      plan.dests.set(m.id, edge ?? { x: reg.homeX, y: reg.homeY });
      if (!plan.rearGuard.has(m.id)) clearMobTarget(m);
    }
  },
  check(plan, reg, members) {
    if (state.cycleTick >= (plan.untilTick ?? 0) && !reg.raid) return "done";
    const moving = members.filter((m) => plan.ids.has(m.id));
    if (moving.length === 0) return "done";
    if (!reg.raid && moving.every((m) => Math.hypot(m.x - reg.homeX, m.y - reg.homeY) <= HOME_NEAR_TILES * TILE_SIZE)) return "done";
    return "running";
  },
  step(plan, reg, mob, dt) {
    const dest = plan.dests?.get(mob.id);
    if (!dest) return null;
    if (plan.rearGuard?.has(mob.id)) {
      if (state.cycleTick < (plan.rearUntilTick ?? 0)) return null;
      plan.rearGuard.delete(mob.id);
      clearMobTarget(mob);
    }
    if (reg.raid) {
      const t = tileOfPixel(mob.x, mob.y);
      const onEdge = t.x <= 0 || t.y <= 0 || t.x >= state.WORLD_TILES_X - 1 || t.y >= state.WORLD_TILES_Y - 1;
      if (onEdge || state.cycleTick >= (plan.untilTick ?? 0) || Math.hypot(dest.x - mob.x, dest.y - mob.y) < TILE_SIZE * 0.75) {
        despawnMob(mob);
        tacticsEvent(reg.id, "despawn", mob.kind);
        return "handled";
      }
    } else if (Math.hypot(dest.x - mob.x, dest.y - mob.y) <= TILE_SIZE * 1.5) return holdPost(mob, dest, dt);
    // Cornered (a soldier on it): it fights back.
    if (nearestMeleeSoldier(mob.x, mob.y, TILE_SIZE * 1.2)) return null;
    if (mob.targetType) clearMobTarget(mob);
    return fleeStep(mob, dest.x, dest.y, mob.speed, dt) ? "handled" : null;
  },
};
