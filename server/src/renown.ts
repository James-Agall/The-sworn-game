// renown.ts: Q3b.6 clan renown (QUEUE-2026-12-19.md; James, 2026-12-23: a new clan stat, Bannerlord-style). One whole
// number per clan (ClanProgress.renown, saved), only ever growing. Gained from returning freed captives (spoils.ts),
// clearing camps (hearths.ts destroyHearth) and won battles (spoils.ts, when the troops gather the field). For now it
// raises the standing towns drift back to (diplomacy.ts settlementsDawn) and the wanderers in a tavern
// (recruit/talk.ts); Phase 4 builds clan tiers on it. A leaf: no other server module but state and constants.
import {
  RENOWN_PER_STANDING, RENOWN_PER_TAVERN_SEAT, RENOWN_STANDING_MAX, RENOWN_TAVERN_SEATS_MAX,
} from "./constants.js";
import type { Clan } from "./state.js";

export const RENOWN_MAX = 1_000_000;

export function renownOf(c: Clan): number {
  return c.progress.renown ?? 0;
}

// Adds `n` (rounded, never negative); returns what was added.
export function addRenown(c: Clan, n: number): number {
  const add = Math.max(0, Math.round(n));
  if (add > 0) c.progress.renown = Math.min(RENOWN_MAX, renownOf(c) + add);
  return add;
}

// The relation every standing town drifts back to for a clan of this renown (on top of neutral).
export function renownStanding(renown: number): number {
  return Math.min(RENOWN_STANDING_MAX, Math.floor(Math.max(0, renown) / RENOWN_PER_STANDING));
}

// Extra wanderers sitting in each tavern for a clan of this renown.
export function renownTavernSeats(renown: number): number {
  return Math.min(RENOWN_TAVERN_SEATS_MAX, Math.floor(Math.max(0, renown) / RENOWN_PER_TAVERN_SEAT));
}

// Save / load: a whole number 0..RENOWN_MAX; 0 (nothing saved) for anything else.
export function sanitizeRenown(raw: unknown): number {
  const n = Math.floor(Number(raw));
  return Number.isFinite(n) && n > 0 ? Math.min(RENOWN_MAX, n) : 0;
}
