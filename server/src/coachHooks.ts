// coachHooks.ts: what fighting and the hero's snapshot ask of the coach (coach.ts fills these in), so neither has to import the other.
import type { CoachView } from "@colony/shared/coach";
import type { Player } from "./types.js";
export const coachHooks = {
  // The straw target as something to strike, when this player's stands.
  target: (_p: Player): { x: number; y: number; hit: () => void } | null => null,
  dodged: (_p: Player) => {},
  // herolife.ts: its part of the hero's snapshot.
  view: (_p: Player): { coach?: CoachView; coachDummy?: [number, number] } => ({}),
};
