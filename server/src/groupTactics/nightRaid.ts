// night raid (step 3), raiders only (siteless groups):
//   leave: at night, dawn within NIGHT_RAID_DAWN_SECONDS and the raid not winning clearly: it withdraws in good order
//     (as withdraw: a rear guard, then off the map edge) rather than be caught in daylight.
//   wait: by day, dusk within NIGHT_RAID_DUSK_SECONDS and not winning: it pulls back NIGHT_RAID_BACK_TILES and holds
//     there (fighting what comes into reach) until dark, then picks again (raiders are bolder at night). Once.
//   weak point (Q2.6, at spawn): against walls a raid marches on their weakest point (groupTactics/weakPoint.ts,
//     picked by assault.ts; its own file, as this one is in withdraw's import loop with raids.ts).
import { isMoraleAnchor } from "../regimentState.js";
import { MORALE_WINNING_RATIO } from "../constants.js";
import { clearMobTarget, } from "../tactics.js";
import { isNightNow } from "../tiles.js";
import { holdPost } from "./hold.js";
import { pointBehind, spreadPosts } from "./routes.js";
import { withdraw } from "./withdraw.js";
import type { GroupTactic } from "./types.js";

export const NIGHT_RAID_DAWN_SECONDS = 15;
export const NIGHT_RAID_DUSK_SECONDS = 30;
export const NIGHT_RAID_BACK_TILES = 8;

export const nightRaid: GroupTactic = {
  id: "night_raid",
  legal: (v) => v.contact && v.raid && (
    (v.night && v.toDawn <= NIGHT_RAID_DAWN_SECONDS && v.ratio < MORALE_WINNING_RATIO) ||
    (!v.night && v.toDusk <= NIGHT_RAID_DUSK_SECONDS && v.ratio < 1 && !v.used.includes("night_raid"))),
  score: (v) => (v.night ? 0.75 : 0.66),
  resolve: (_reg, members) => (members.some((m) => !isMoraleAnchor(m)) ? (isNightNow() ? "leave" : "wait") : null),
  start(plan, reg, members, at, params) {
    plan.mode = params as "wait" | "leave";
    if (plan.mode === "leave") {
      withdraw.start(plan, reg, members, at, true);
      return;
    }
    (reg.usedOnce ??= []).push("night_raid");
    reg.flankIds = [];
    plan.point = pointBehind(at.cx, at.cy, at.ex, at.ey, NIGHT_RAID_BACK_TILES);
    const free = members.filter((m) => m.groupId === null && !isMoraleAnchor(m));
    plan.posts = spreadPosts(plan.point, free.map((m) => m.id));
    for (const m of free) {
      plan.ids.add(m.id);
      if (m.tactic === "flank") m.tactic = null;
      clearMobTarget(m);
    }
  },
  check(plan, reg, members, at) {
    if (plan.mode === "leave") return withdraw.check(plan, reg, members, at);
    return isNightNow() || !members.some((m) => plan.ids.has(m.id)) ? "done" : "running";
  },
  step(plan, reg, mob, dt) {
    if (plan.mode === "leave") return withdraw.step(plan, reg, mob, dt);
    const post = plan.posts?.get(mob.id);
    return post ? holdPost(mob, post, dt) : null;
  },
};
