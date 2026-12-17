// pincer: a larger force (PINCER_MIN_GROUP+) splits into two wings - its leftmost and rightmost free melee, a
// PINCER_WING_SHARE each - that swing out round both ends of the enemy line and strike its end soldiers from the
// sides, while the centre (the rest, ranged too) holds back where it stands, fighting only what reaches it. When
// both wings have struck (or PINCER_CENTRE_HOLD_TICKS passed) the centre closes in. Legal only with both sides open
// (walkable arc points and a bounded route for each wing).
import { TICK_RATE, TILE_SIZE } from "@colony/shared/protocol";
import { isRearMob, mobRole } from "../mobRoles.js";
import { isMoraleAnchor, tacticsEvent } from "../regimentState.js";
import { mobs, state } from "../state.js";
import { sendFlankers, } from "../tactics.js";

import type { EnemyUnit, Mob } from "../types.js";
import { holdPost } from "./hold.js";
import { centroid, lineFrame, routeOpen, walkableAt } from "./routes.js";
import type { GroupTactic } from "./types.js";

export const PINCER_MIN_GROUP = 10;
export const PINCER_WING_SHARE = 0.3;
export const PINCER_ARC_TILES = 5;
// Share of archers / casters among the enemy from which it is not tried.
export const PINCER_MAX_ARCHERS = 0.25;
export const PINCER_CENTRE_HOLD_TICKS = 15 * TICK_RATE;

interface Wing { mobs: Mob[]; waypoints: { x: number; y: number }[]; target: EnemyUnit; side: number }

export function pincerWings(members: Mob[], units: EnemyUnit[], cx: number, cy: number): Wing[] | null {
  const soldiers = units.filter((u) => u.type === "colonist");
  if (soldiers.length < 2) return null;
  const f = lineFrame(soldiers, cx, cy);
  const movers = members.filter((m) => m.groupId === null && !m.tactic && !isMoraleAnchor(m) && !isRearMob(m) && mobRole(m) !== "siege");
  const n = Math.floor(members.length * PINCER_WING_SHARE);
  if (n < 2 || movers.length < 2 * n + 1) return null;
  const byLat = movers.slice().sort((a, b) => f.lat(a) - f.lat(b));
  const wings: Wing[] = [];
  for (const s of [-1, 1]) {
    const wing = s < 0 ? byLat.slice(0, n) : byLat.slice(-n);
    const end = s > 0 ? f.hi : f.lo;
    const out = end + s * PINCER_ARC_TILES * TILE_SIZE;
    const ahead = Math.min(f.dl, 4 * TILE_SIZE);
    // Out to its side short of the line, then in level with the line's end.
    const w0 = { x: f.ex + f.lx * out - f.dx * ahead, y: f.ey + f.ly * out - f.dy * ahead };
    const w1 = { x: f.ex + f.lx * (end + s * 2 * TILE_SIZE), y: f.ey + f.ly * (end + s * 2 * TILE_SIZE) };
    if (![w0, w1, { x: (w0.x + w1.x) / 2, y: (w0.y + w1.y) / 2 }].every(walkableAt)) return null;
    if (!routeOpen(centroid(wing), [w0, w1], soldiers)) return null;
    const target = soldiers.reduce((b, u) => (s * f.lat(u) > s * f.lat(b) ? u : b));
    wings.push({ mobs: wing, waypoints: [w0, w1], target, side: s });
  }
  return wings;
}

export const pincer: GroupTactic = {
  id: "pincer",
  // Not against archers: the centre would stand and be shot while the wings go round.
  legal: (v) => v.contact && v.size >= PINCER_MIN_GROUP && v.enemySoldiers >= 2 && v.ratio >= 0.8 && v.enemyRear < PINCER_MAX_ARCHERS * v.enemySoldiers,
  // A larger force closing from both sides beats a one-sided flank.
  score: (v) => 0.66 + 0.04 * Math.min(1, (v.size - PINCER_MIN_GROUP) / PINCER_MIN_GROUP),
  resolve: (_reg, members, at) => pincerWings(members, at.units, at.cx, at.cy),
  start(plan, reg, members, _at, params) {
    const wings = params as Wing[];
    const inWing = new Set<string>();
    plan.wingIds = [];
    for (const w of wings) {
      for (const m of w.mobs) {
        inWing.add(m.id);
        plan.wingIds.push(m.id);
      }
      sendFlankers(reg, w.mobs, w.waypoints, w.target.id, "pincerWing", `side ${w.side}`);
    }
    plan.hold = new Set();
    plan.posts = new Map();
    plan.untilTick = state.cycleTick + PINCER_CENTRE_HOLD_TICKS;
    for (const m of members) {
      if (inWing.has(m.id) || m.groupId !== null || isMoraleAnchor(m) || m.tactic) continue;
      plan.ids.add(m.id);
      plan.hold.add(m.id);
      plan.posts.set(m.id, { x: m.x, y: m.y });
    }
  },
  check(plan, reg, _members, at) {
    if (plan.hold && plan.hold.size > 0) {
      const flying = (plan.wingIds ?? []).some((id) => mobs.get(id)?.tactic === "flank");
      // Shot at while it waits, nobody near enough to strike back: it goes in.
      const shot = [...plan.hold].some((id) => { const m = mobs.get(id); return m && m.lastDamagedTick > state.cycleTick - TICK_RATE && m.lastDamagedTick > plan.since && !at.units.some((u) => Math.hypot(u.x - m.x, u.y - m.y) < 2.5 * TILE_SIZE); });
      if (!flying || shot || state.cycleTick >= (plan.untilTick ?? 0)) {
        plan.hold.clear();
        tacticsEvent(reg.id, "pincerClose", shot ? "under fire" : flying ? "timeout" : "wings struck");
      }
    }
    return "running";
  },
  step(plan, _reg, mob, dt) {
    if (!plan.hold?.has(mob.id)) return null;
    const post = plan.posts?.get(mob.id);
    return post ? holdPost(mob, post, dt) : null;
  },
};
