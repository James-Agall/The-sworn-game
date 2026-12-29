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
// Prisoners outside a cell (captives.ts): how they walk and how a guard fetches them. Tiles, seconds; SPEED in px a second.
export const MARCH = {
  FIRST_TILES: 1.3,
  GAP_TILES: 0.8,
  // Of the hero's own speed; further behind than LOST_TILES (a boat, a gate, a jump) they are simply there again.
  KEEP_UP: 1.1,
  LOST_TILES: 12,
  SPEED: 90,
  // Near home: a guard sets out for them. They must be this near the hero's town, the guard this near them.
  HOME_TILES: 16,
  GUARD_TILES: 24,
  FETCH_TILES: 2,
  GIVE_UP_S: 40,
  // With no guard to send, the hero hands them over this near the door.
  DOOR_TILES: 6,
};
export const renownSway = (renown: number) => 1 + Math.min(1, Math.max(0, renown) / PRISON.RENOWN_FULL);
export interface PrisonerView { id: string; name: string; who: string; done: number; hungry: boolean; ready: boolean; daysLeft: number; ransom: number; soldier: string }
// `hall`: these stand bound at the Town Hall (no cells: they do not come over there).
export interface PrisonInfo { cells: number; held: PrisonerView[]; hungry: number; hall?: boolean }
export type PrisonAct = "worker" | "soldier" | "ransom" | "free";
