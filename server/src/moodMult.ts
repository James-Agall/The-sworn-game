// Q7.13: what a villager's mood does to their work (moods.ts fills this in; missing = an ordinary mood). Sad: slower.
// In high spirits: a short burst of faster work, and now and then a better piece.
import { GAME_DAY_TICKS } from "./constants.js";
import { state } from "./state.js";
import type { MoodView } from "@colony/shared/village";
import type { Colonist } from "./types.js";

// Set by moods.ts.
export const moodHooks: { view: (c: Colonist) => MoodView | undefined; dawn: (c: Colonist) => boolean } = { view: () => undefined, dawn: () => false };
// Something that happened to them: `d` on their mood for `days` days. The same text again starts over, not twice.
export function noteMood(c: Colonist, d: number, text: string, days: number) {
  const m = c.person?.village, day = Math.floor(state.cycleTick / GAME_DAY_TICKS);
  if (!m) return;
  m.moods = [...(m.moods ?? []).filter((x) => x[1] !== text && x[2] > day), [d, text, day + days] as [number, string, number]].slice(-8);
}
export const moodWork = new Map<string, number>();
export const moodWorkMult = (c: { id: string }) => moodWork.get(c.id) ?? 1;
export const moodGradeBonus = (c: { id: string }) => ((moodWork.get(c.id) ?? 1) > 1 && Math.random() < 0.25 ? 1 : 0);
