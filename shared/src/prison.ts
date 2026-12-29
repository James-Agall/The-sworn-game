// prison.ts (F12 to F15, FIXES-2026-12-28): the player's Prison. Easy to tune.
export const PRISON = {
  CELLS: 6,
  // Days a fed, housed prisoner takes to come over by themselves.
  CONVERT_DAYS: 6,
  // The share of that way one talk a day is worth, and a gift with it; both times the hero's name (renownSway).
  TALK: 0.08,
  GIFT: 0.1,
  GIFT_GOLD: 15,
  // Renown that doubles the hero's word (the most it does).
  RENOWN_FULL: 150,
};
export const renownSway = (renown: number) => 1 + Math.min(1, Math.max(0, renown) / PRISON.RENOWN_FULL);
export interface PrisonerView { id: string; name: string; who: string; done: number; hungry: boolean; ready: boolean; daysLeft: number; ransom: number; soldier: string }
export interface PrisonInfo { cells: number; held: PrisonerView[]; hungry: number }
export type PrisonAct = "worker" | "soldier" | "ransom" | "free";
