// Phase 7b: the rounds being played now, and whose holds the world still. Kept apart so saves.ts can clear them.
import type { MiniCfg } from "@colony/shared/minigames";
import type { MiniCtx } from "./reward.js";

export interface Session { ctx: MiniCtx; cfg: MiniCfg; startedAt: number; tick: number; falloff: number; told?: boolean }
export const sessions = new Map<string, Session>();
// The player whose round holds the world still.
export const pause: { by: string | null } = { by: null };
// Another world is loaded: nothing of the old one pays into it.
export function resetMiniSessions() {
  sessions.clear();
  pause.by = null;
}
