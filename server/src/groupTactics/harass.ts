// harass / skirmish (step 3): a group that is mostly ranged, against an enemy that is mostly melee, shoots and
// falls back: a ranged member with an enemy melee soldier within HARASS_KITE_TILES steps away from it (never
// closing in); otherwise it shoots as usual. The melee screen fights as in a pitched battle. Caught (a soldier on
// it) it fights back. HARASS_MAX_TICKS, then the group picks again.
import { TICK_RATE, TILE_SIZE } from "@colony/shared/protocol";
import { isMoraleAnchor } from "../regimentState.js";
import { state } from "../state.js";
import { fleeStep, } from "../tactics.js";
import { isWalkableTile } from "../pathfinding.js";
import { nearestMeleeSoldier } from "../units.js";
import { tileOfPixel } from "../tiles.js";
import type { GroupTactic } from "./types.js";

export const HARASS_KITE_TILES = 3;
export const HARASS_MAX_TICKS = 30 * TICK_RATE;
export const HARASS_MIN_SHARE = 0.5;
const HARASS_STEP_TILES = 2;

export const harass: GroupTactic = {
  id: "harass",
  legal: (v) => v.contact && v.ranged >= 2 && v.ranged >= HARASS_MIN_SHARE * v.size && v.enemySoldiers >= 1 && v.enemyRear < 0.3 * v.enemySoldiers,
  score: (v) => 0.58 + 0.2 * (v.ranged / Math.max(1, v.size)),
  start(plan, _reg, members) {
    plan.untilTick = state.cycleTick + HARASS_MAX_TICKS;
    for (const m of members) if (m.groupId === null && !m.melee && !isMoraleAnchor(m)) plan.ids.add(m.id);
  },
  check(plan, _reg, members) {
    return state.cycleTick >= (plan.untilTick ?? 0) || !members.some((m) => plan.ids.has(m.id)) ? "done" : "running";
  },
  step(_plan, _reg, mob, dt) {
    const foe = nearestMeleeSoldier(mob.x, mob.y, HARASS_KITE_TILES * TILE_SIZE);
    if (!foe) return null;
    const d = Math.hypot(mob.x - foe.x, mob.y - foe.y);
    if (d <= TILE_SIZE * 1.2) return null;
    const gx = mob.x + ((mob.x - foe.x) / d) * HARASS_STEP_TILES * TILE_SIZE;
    const gy = mob.y + ((mob.y - foe.y) / d) * HARASS_STEP_TILES * TILE_SIZE;
    const t = tileOfPixel(gx, gy);
    if (!isWalkableTile(t.x, t.y)) return null;
    return fleeStep(mob, gx, gy, mob.speed, dt) ? "handled" : null;
  },
};
