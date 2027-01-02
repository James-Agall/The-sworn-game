// coach.ts: the coach of a player's real first day (server/src/coach.ts decides, client/src/coach.ts words and draws it).
// One step at a time, ticked by what the player does. Kept in the hero's life, so every player has their own.
import type { StartId } from "./protocol.js";

const TOWN = ["bar", "view", "home", "job", "food", "ground", "goals", "tavern", "arm", "fight", "night", "dawn"] as const;
const OPENING = ["walk", "books", "shift", "gather", "shelter", "hunt", "camp", "ride", "troops", "repair"] as const;
export type CoachStep = (typeof TOWN)[number] | (typeof OPENING)[number];
// The steps of each start, in order.
export const COACH_PATH: Record<StartId | "town", readonly CoachStep[]> = {
  town: ["walk", "gather", ...TOWN],
  wanderer: ["walk", "gather", "shelter", "hunt", "camp", ...TOWN],
  knight: ["walk", "ride", "troops", "camp", ...TOWN],
  exile: ["walk", "repair", ...TOWN],
  tavern: ["walk", "books", "shift", "gather", "camp", ...TOWN],
};
// Steps that are only read: the card has a button for them.
export const COACH_READ: readonly CoachStep[] = ["bar", "goals"];
export const COACH_WALK_TILES = 8, COACH_HITS = 3;

export interface CoachState {
  done: CoachStep[];
  off?: true;
  walked?: number; // tiles
  hits?: number; // blows on the straw target
  dodged?: true;
  viewed?: true; // has been up in strategy mode
  hurt?: number; // damaged buildings when the repair step began
  dummy?: [number, number]; // where the straw target stands
}
export interface CoachView {
  id: CoachStep;
  n: number; // its place in the path, from 1
  of: number;
  count?: [number, number];
  at?: { x: number; y: number }; // tile to point at
  place?: string; // the town of the tavern
}
export function sanitizeCoach(v: unknown): CoachState | undefined {
  if (!v || typeof v !== "object") return undefined;
  const r = v as Record<string, unknown>, all: readonly string[] = [...OPENING, ...TOWN];
  const num = (k: string, max: number) => (typeof r[k] === "number" && Number.isFinite(r[k]) ? { [k]: Math.max(0, Math.min(max, r[k] as number)) } : {});
  const d = r.dummy;
  return {
    done: Array.isArray(r.done) ? (all.filter((s) => (r.done as unknown[]).includes(s)) as CoachStep[]) : [],
    ...(r.off === true ? { off: true as const } : {}), ...(r.dodged === true ? { dodged: true as const } : {}), ...(r.viewed === true ? { viewed: true as const } : {}),
    ...num("walked", COACH_WALK_TILES), ...num("hits", COACH_HITS), ...num("hurt", 999),
    ...(Array.isArray(d) && d.length === 2 && d.every(Number.isInteger) ? { dummy: [d[0], d[1]] as [number, number] } : {}),
  };
}
