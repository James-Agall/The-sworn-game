// target the archers: against an enemy that relies on ranged (TARGET_ARCHERS_MIN_SHARE+ of its soldiers in the
// rear, 2+ of them) a fast group (its free wolves / riders) runs past the end of the line and goes straight for the
// nearest archer / caster; the rest fight as in a pitched battle. Legal only with a walkable, bounded route past
// the line's end on one side.
import { TILE_SIZE } from "@colony/shared/protocol";
import { mobRole } from "../mobRoles.js";
import { isMoraleAnchor } from "../regimentState.js";
import { sendFlankers } from "../tactics.js";

import type { EnemyUnit, Mob } from "../types.js";
import { centroid, lineFrame, routeOpen, walkableAt } from "./routes.js";
import type { GroupTactic } from "./types.js";

export const TARGET_ARCHERS_MIN_SHARE = 0.3;
const PAST_LINE_TILES = 2;

interface Run { runners: Mob[]; waypoint: { x: number; y: number }; target: EnemyUnit; side: number }

export function archerRun(members: Mob[], units: EnemyUnit[], cx: number, cy: number): Run | null {
  const soldiers = units.filter((u) => u.type === "colonist");
  const rear = soldiers.filter((u) => u.rear);
  const runners = members.filter((m) => m.groupId === null && !m.tactic && !isMoraleAnchor(m) && mobRole(m) === "fast");
  if (rear.length < 2 || runners.length === 0) return null;
  const f = lineFrame(soldiers, cx, cy);
  const at = centroid(runners);
  const prefer = Math.sign(f.lat(at)) || 1;
  for (const s of [prefer, -prefer]) {
    const end = s > 0 ? f.hi : f.lo;
    // Level with the line, just past its end.
    const w = { x: f.ex + f.lx * (end + s * PAST_LINE_TILES * TILE_SIZE), y: f.ey + f.ly * (end + s * PAST_LINE_TILES * TILE_SIZE) };
    if (!walkableAt(w) || !routeOpen(at, [w], soldiers)) continue;
    const target = rear.reduce((b, u) => (Math.hypot(u.x - w.x, u.y - w.y) < Math.hypot(b.x - w.x, b.y - w.y) ? u : b));
    return { runners, waypoint: w, target, side: s };
  }
  return null;
}

export const targetArchers: GroupTactic = {
  id: "target_archers",
  legal: (v) => v.contact && v.fast >= 1 && v.enemyRear >= 2 && v.enemyRear >= TARGET_ARCHERS_MIN_SHARE * v.enemySoldiers,
  score: (v) => 0.6 + 0.2 * (v.enemyRear / Math.max(1, v.enemySoldiers)),
  resolve: (_reg, members, at) => archerRun(members, at.units, at.cx, at.cy),
  start(_plan, reg, _members, _at, params) {
    const r = params as Run;
    sendFlankers(reg, r.runners, [r.waypoint], r.target.id, "targetArchers", `side ${r.side}`);
  },
  check: () => "running",
  step: () => null,
};
