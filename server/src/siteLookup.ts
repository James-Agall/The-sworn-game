// siteLookup.ts: a site by its owner-map number, and what that says about its gates and towers.
import type { SiteState } from "./types.js";
import { RELATION_NEUTRAL, RELATION_WARY_MIN, SITE_SURGE_TOWER_RANGE_TILES } from "./constants.js";
import { clans, sites, state } from "./state.js";
import { isNightNow } from "./tiles.js";

export const siteByNumCache = new Map<number, SiteState>();

export function siteByNum(num: number): SiteState | undefined {
  const known = siteByNumCache.get(num);
  if (known && known.num === num && sites.get(known.id) === known) return known;
  for (const s of sites.values()) if (s.num === num) { siteByNumCache.set(num, s); return s; }
  return undefined;
}

// True when `num` is a fort's owner-map number and that fort is asleep (its towers / gates do not tick).
export function siteNumAsleep(num: number): boolean {
  if (num === 0) return false;
  const s = siteByNum(num);
  return !!s && !s.awake;
}

// A razed fort's gates let the colony through (builders walk in to rebuild the keep).
export function siteNumCleared(num: number): boolean {
  const s = num === 0 ? undefined : siteByNum(num);
  return !!s && s.cleared;
}

// Extra tower range (tiles) for a fort's towers during its anti-kite surge.
export function siteTowerRangeBonus(num: number): number {
  const s = num === 0 ? undefined : siteByNum(num);
  return s && (s.surgeUntilTick ?? 0) > state.cycleTick ? SITE_SURGE_TOWER_RANGE_TILES : 0;
}

// A standing human settlement nobody has attacked lately: its guards stay put, its towers hold fire, its
// gates let the colony through by day, and soldiers never pick its buildings / folk on their own.
export function isNeutralSite(s: SiteState): boolean {
  return s.faction === "human" && !s.cleared && !s.captured && !s.provoked;
}

export function siteNumNeutral(num: number): boolean {
  const s = num === 0 ? undefined : siteByNum(num);
  return !!s && isNeutralSite(s);
}

export function siteIdNeutral(siteId: string): boolean {
  const s = sites.get(siteId);
  return !!s && isNeutralSite(s);
}

// A neutral settlement's gates: open to players / colonists by day, shut at night (phase F: a vassal's stay
// open at night too, so its levy can march out / home).
export function siteGateWelcomes(num: number): boolean {
  if (!siteNumNeutral(num) || (isNightNow() && siteByNum(num)?.vassalOf == null)) return false;
  // Shut only when every clan is hostile to the town: a gate cannot tell whose people are walking up to it, so one
  // clan's quarrel must not lock out its allies.
  return !clans.every((c) => (c.relations[num] ?? RELATION_NEUTRAL) < RELATION_WARY_MIN);
}
