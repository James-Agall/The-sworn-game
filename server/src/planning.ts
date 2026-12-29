// planning.ts (F1, FIXES-2026-12-28): alone in the world, opening strategy mode stops the day so there is time to plan.
// The Play button (or any other pause / resume) lets it run while strategy mode stays open; leaving strategy mode
// starts it again if it still stands. With a second player connected nothing is stopped.
import type { Player } from "./types.js";
import { players, state } from "./state.js";

// Browser checks that work from strategy mode with the day running turn this off (testhooks.ts planPause).
export const planning = { on: true };

export const planPaused = () => state.isPaused && state.planPause;

export function setPlanning(p: Player, open: boolean) {
  if (!open) return releasePlanning();
  if (!planning.on || state.simHeldForLoad || state.isPaused || players.size !== 1) return;
  state.isPaused = true;
  state.planPause = true;
  state.pausedBy = p.id;
}
export function releasePlanning() {
  if (planPaused()) state.isPaused = false;
  state.planPause = false;
}
// Every tick: somebody joined while the only player was planning.
export function checkPlanning() {
  if (state.planPause && players.size !== 1) releasePlanning();
}
