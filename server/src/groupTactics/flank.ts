// flank: split - the pinning group (everyone else) engages the front as in a pitched fight, the flanking group (fast
// units, else a fifth of the front's far wing) loops wide round the end of the enemy line and hits its archers / its
// end from the side or rear. The mechanism is tactics.ts's (flankRoute / tryFlank / the per-mob "flank" tactic):
// legal only for 6+ members against a line of 2+ soldiers with an open side and a bounded route round it; the
// signal to go is the pin trading blows (tryFlank, checked once a second); after a flank lands, another may go.
import { flankRouteCached, tryFlank } from "../tactics.js";
import type { GroupTactic } from "./types.js";

export const FLANK_MIN_GROUP = 6;

export const flank: GroupTactic = {
  id: "flank",
  legal: (v) => v.contact && v.size >= FLANK_MIN_GROUP && v.enemySoldiers >= 2,
  // Better than a straight fight whenever it can be done (today's regiments flanked whenever they could).
  score: (v) => 0.6 + 0.05 * Math.min(1, v.ratio),
  resolve: (reg, members, at) => flankRouteCached(reg, members, at.units, at.cx, at.cy, false),
  start(_plan, reg, members, at) {
    tryFlank(reg, members, at.units, at.cx, at.cy);
  },
  // Then tactics.ts evaluateRegiment keeps calling tryFlank once a second, as for pitched.
  check: () => "running",
  step: () => null,
};
