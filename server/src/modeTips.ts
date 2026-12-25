// modeTips.ts (Q5.11): strategy mode and campaign mode are introduced one at a time, each once a game: strategy when the
// clan has a Town Center (and a new game has run a while), campaign when it has its first soldiers. Both always work
// (James, Dec 25: introduce, do not lock); opening one earlier shows its tip then. client/src/modeTips.ts draws them.
import { MODE_TIPS, type ModeTip } from "@colony/shared/protocol";
import { armySoldiers } from "./armyUpkeep.js";
import { clanTownCenters } from "./clans.js";
import { snapshotDirty } from "./items.js";
import { state } from "./state.js";

const QUIET_START_TICKS = 90 * 20;

const MOMENT: Record<ModeTip, () => boolean> = {
  strategy: () => state.cycleTick >= QUIET_START_TICKS && clanTownCenters().length > 0,
  campaign: () => armySoldiers().length > 0,
};
export const sanitizeModeTips = (v: unknown): ModeTip[] => (Array.isArray(v) ? MODE_TIPS.filter((t) => v.includes(t)) : []);

// The tips not yet seen, and whether the moment for each has come; undefined once both are seen.
export function modeTipsLeft(): { id: ModeTip; due: boolean }[] | undefined {
  if (state.creative) return undefined;
  const left = MODE_TIPS.filter((t) => !state.progress.modeTips?.includes(t));
  return left.length ? left.map((id) => ({ id, due: MOMENT[id]() })) : undefined;
}

export function modeTipSeen(id: unknown) {
  const seen = sanitizeModeTips([...(state.progress.modeTips ?? []), id]);
  if (seen.length === (state.progress.modeTips?.length ?? 0)) return;
  state.progress.modeTips = seen;
  snapshotDirty.add(state.clan.id);
}
