// rally / regroup: after heavy losses (RALLY_MIN_LOSSES of its peak) and not clearly winning, the group breaks
// contact, gathers at a rally point (raiders: RALLY_BACK_TILES behind the group, away from the enemy; a garrison:
// its home), and once most of it has gathered (or RALLY_MAX_TICKS passed) it picks again. Once per group.
// Leaders (morale anchors) stand and fight meanwhile; anyone with a soldier on it fights back.
import { TICK_RATE, TILE_SIZE } from "@colony/shared/protocol";
import { MORALE_WINNING_RATIO } from "../constants.js";
import { state } from "../state.js";
import { clearMobTarget, fleeStep, isMoraleAnchor } from "../tactics.js";
import { isWalkableTile } from "../pathfinding.js";
import { nearestMeleeSoldier } from "../units.js";
import { tileOfPixel, tileToPixelCenter } from "../tiles.js";
import { HOME_NEAR_TILES } from "./withdraw.js";
import type { GroupTactic } from "./types.js";

export const RALLY_MIN_LOSSES = 0.4;
export const RALLY_BACK_TILES = 6;
export const RALLY_MAX_TICKS = 12 * TICK_RATE;
// Gathered: this share of the plan's members within RALLY_GATHER_TILES of the point.
const RALLY_GATHERED_SHARE = 0.75;
const RALLY_GATHER_TILES = 2.5;
const RALLY_ARRIVED_TILES = 1.5;

export const rally: GroupTactic = {
  id: "rally",
  legal: (v) => v.contact && !v.rallied && v.losses >= RALLY_MIN_LOSSES && v.ratio < MORALE_WINNING_RATIO && (v.raid || v.homeTiles > HOME_NEAR_TILES),
  score: (v) => 0.55 + 0.3 * (v.losses - RALLY_MIN_LOSSES) + (v.morale < 40 ? 0.1 : 0),
  start(plan, reg, members, at) {
    reg.rallied = true;
    reg.flankIds = [];
    plan.untilTick = state.cycleTick + RALLY_MAX_TICKS;
    if (reg.raid) {
      const dl = Math.hypot(at.cx - at.ex, at.cy - at.ey) || 1;
      const back = RALLY_BACK_TILES * TILE_SIZE;
      const t = tileOfPixel(at.cx + ((at.cx - at.ex) / dl) * back, at.cy + ((at.cy - at.ey) / dl) * back);
      // The nearest walkable tile within 3 of it (else the group's own centroid).
      let point = { x: at.cx, y: at.cy };
      search: for (let r = 0; r <= 3; r++) {
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || !isWalkableTile(t.x + dx, t.y + dy)) continue;
            point = tileToPixelCenter({ x: t.x + dx, y: t.y + dy });
            break search;
          }
        }
      }
      plan.point = point;
    } else plan.point = { x: reg.homeX, y: reg.homeY };
    for (const m of members) {
      if (isMoraleAnchor(m) || m.groupId !== null) continue;
      plan.ids.add(m.id);
      if (m.tactic === "flank") m.tactic = null;
      clearMobTarget(m);
    }
  },
  check(plan, _reg, members) {
    if (state.cycleTick >= (plan.untilTick ?? 0)) return "done";
    const p = plan.point!;
    let n = 0;
    let near = 0;
    for (const m of members) {
      if (!plan.ids.has(m.id)) continue;
      n++;
      if (Math.hypot(m.x - p.x, m.y - p.y) <= RALLY_GATHER_TILES * TILE_SIZE) near++;
    }
    return n === 0 || near >= n * RALLY_GATHERED_SHARE ? "done" : "running";
  },
  step(plan, _reg, mob, dt) {
    const p = plan.point!;
    if (nearestMeleeSoldier(mob.x, mob.y, TILE_SIZE * 1.2)) return null;
    if (Math.hypot(p.x - mob.x, p.y - mob.y) <= RALLY_ARRIVED_TILES * TILE_SIZE) {
      if (mob.targetType) clearMobTarget(mob);
      return "handled";
    }
    if (mob.targetType) clearMobTarget(mob);
    return fleeStep(mob, p.x, p.y, mob.speed, dt) ? "handled" : null;
  },
};
