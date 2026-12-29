// quickOrder.ts (F3, FIXES-2026-12-28): one order to everyone with the hero, given with one key in adventure mode (or on
// the party screen): the followers (indoors too), the regiments marching behind and the hired companion.
//   follow  come along and fight what threatens the hero (Normal stance)
//   hold    stand here and fight from the spot (Defensive stance)
//   charge  go for the enemy: the nearest one to the hero now, then any other in sight (Aggressive stance)
import { type Stance, TILE_SIZE } from "@colony/shared/protocol";
import type { TroopOrder } from "@colony/shared/towns";
import type { Colonist, Mob, Player } from "./types.js";
import { heroProfiles, mobs, state } from "./state.js";
import { clanOf, withClan } from "./clans.js";
import { FOLLOW_BREAK_TILES, followersOf } from "./followers.js";
import { siteIdNeutral } from "./siteLookup.js";
import { handleArmyOrder } from "./orders.js";

const STANCE: Record<TroopOrder, Stance> = { follow: "normal", hold: "defensive", charge: "aggressive" };

function companionOf(p: Player): Colonist | undefined {
  const r = heroProfiles.get(p.profileKey)?.companion;
  return r && r.injuredUntil === undefined ? r.actor : undefined;
}
// The enemy a charge goes for: the nearest to the hero, short of where followers break off and come back.
function chargeTarget(p: Player): Mob | undefined {
  let best: Mob | undefined, bestD = (FOLLOW_BREAK_TILES - 0.5) * TILE_SIZE;
  for (const m of mobs.values()) {
    const d = Math.hypot(m.x - p.x, m.y - p.y);
    if (d >= bestD || m.hp <= 0 || m.passive || m.siteWorker || m.creativeNeutral || (m.siteId && (!m.guardianActive || siteIdNeutral(m.siteId)))) continue;
    (best = m), (bestD = d);
  }
  return best;
}

export function handleQuickOrder(p: Player, order: unknown) {
  if (state.simHeldForLoad || p.dead || (order !== "follow" && order !== "hold" && order !== "charge")) return;
  const stance = STANCE[order];
  withClan(clanOf(p), () => {
    const target = order === "charge" && !p.interior ? chargeTarget(p) : undefined;
    handleArmyOrder(p, order, stance, target?.id);
    // Indoors: off the world map, so the army order does not reach them.
    for (const c of followersOf(p)) {
      c.stance = stance;
      c.holdFire = false;
      c.partyOrder = order === "hold" ? "hold" : "follow";
    }
    const r = heroProfiles.get(p.profileKey)?.companion, c = companionOf(p);
    if (r && c) {
      r.command = order === "hold" ? "hold" : "follow";
      c.partyOrder = r.command;
      c.stance = stance;
      c.holdFire = c.adventureRetreat = false;
      c.targetMobId = target?.id ?? null;
      c.path = [];
      if (order === "hold") Object.assign(c, { rallyX: c.x, rallyY: c.y, rallyTileX: Math.floor(c.x / TILE_SIZE), rallyTileY: Math.floor(c.y / TILE_SIZE) });
    }
  });
}

// The snapshot's `troops`: how many are with this hero and the order most of them have (the sign over the hero).
export function troopsWith(p: Player): { troops?: { n: number; order: TroopOrder } } {
  const c = companionOf(p), all = c ? [...followersOf(p), c] : followersOf(p);
  if (!all.length) return {};
  const holding = all.filter((x) => x.partyOrder === "hold").length, charging = all.filter((x) => x.partyOrder !== "hold" && x.stance === "aggressive").length;
  return { troops: { n: all.length, order: holding * 2 > all.length ? "hold" : charging * 2 > all.length ? "charge" : "follow" } };
}
