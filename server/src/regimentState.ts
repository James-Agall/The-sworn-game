// regimentState.ts: what a mob regiment is doing, asked by the fight as well as by its tactics.
import { HungerMark } from "@colony/shared/protocol";
import type { Mob } from "./types.js";
import { regiments, state, tacticsEvents } from "./state.js";

export function regimentKey(m: Mob): string | null {
  return m.groupId ?? m.regimentId ?? m.siteId ?? null;
}

// Bosses and Hunger-marked leaders: morale resistance for their regiment, and they never rout.
export function isMoraleAnchor(m: Mob): boolean {
  return !!m.boss || m.mark !== HungerMark.None;
}

// Battle tactics: a mob walking away in a withdrawal (not its rear guard while that fights) - treated as leaving:
// not chased, not paired, not "still fighting" at a Blood Night dawn. raidOnly: only a raid's (it leaves the map).
// A rally is not leaving: the group is back in the fight within RALLY_MAX_TICKS, so it is fought as before.
export function isWithdrawingMob(m: Mob, raidOnly = false): boolean {
  const key = regimentKey(m);
  const reg = key ? regiments.get(key) : undefined;
  const plan = reg?.plan;
  return !!plan && (plan.id === "withdraw" || (plan.id === "night_raid" && plan.mode === "leave")) && plan.ids.has(m.id) && !plan.rearGuard?.has(m.id) && (!raidOnly || reg!.raid);
}

export function tacticsEvent(regiment: string, type: string, detail?: string) {
  tacticsEvents.push({ tick: state.cycleTick, type, regiment, detail });
  if (tacticsEvents.length > 200) tacticsEvents.shift();
}
