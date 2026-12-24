// Phase 7b: what the mini games keep with the clan (state.progress.minigames; optional: older saves have none).
import { state } from "../state.js";
import { gameDay } from "../today.js";

export interface MiniSave {
  day: number;
  // Rounds paid today, by "game:x,y" (the bonus falls off: MINI_FALLOFF).
  rounds: Record<string, number>;
}
export function miniSave(): MiniSave {
  const m = (state.progress.minigames ??= { day: gameDay(), rounds: {} });
  if (m.day !== gameDay()) {
    m.day = gameDay();
    m.rounds = {};
  }
  return m;
}
