// Holding a post (the pincer's centre, a held choke): fight whatever comes within reach without moving ("hold":
// updateMob attacks but never walks), else walk back to the post. The foe lookup uses the colonist grid (battle.ts
// colonistsNear), so it costs a few neighbours per member per tick, not a scan of every colonist.
import { TILE_SIZE } from "@colony/shared/protocol";
import { isGuardOrMilitiaKind } from "../unitKinds.js";
import { colonistsNear } from "../battle.js";
import { players, state } from "../state.js";
import { clearMobTarget, fleeStep } from "../tactics.js";

import type { Mob } from "../types.js";

export function foeInReach(mob: Mob): { type: "colonist" | "player"; id: string } | null {
  const reach = mob.range + (mob.melee ? TILE_SIZE * 0.5 : 0);
  let best: { type: "colonist" | "player"; id: string } | null = null;
  let bestD = reach;
  for (const c of colonistsNear(mob.x, mob.y, reach)) {
    if (c.hp <= 0 || !isGuardOrMilitiaKind(c.kind)) continue;
    const d = Math.hypot(c.x - mob.x, c.y - mob.y);
    if (d <= bestD) {
      bestD = d;
      best = { type: "colonist", id: c.id };
    }
  }
  if (!state.testPlayersIgnored) {
    for (const p of players.values()) {
      if (p.dead || p.interior) continue;
      const d = Math.hypot(p.x - mob.x, p.y - mob.y);
      if (d <= bestD) {
        bestD = d;
        best = { type: "player", id: p.id };
      }
    }
  }
  return best;
}

export function holdPost(mob: Mob, post: { x: number; y: number }, dt: number): "handled" | "hold" | null {
  const foe = foeInReach(mob);
  if (foe) {
    if (mob.targetId !== foe.id) {
      clearMobTarget(mob);
      mob.targetType = foe.type;
      mob.targetId = foe.id;
    }
    return "hold";
  }
  if (mob.targetType) clearMobTarget(mob);
  if (Math.hypot(post.x - mob.x, post.y - mob.y) <= TILE_SIZE * 0.4) return "handled";
  return fleeStep(mob, post.x, post.y, mob.speed, dt) ? "handled" : null;
}
