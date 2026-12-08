// The code utility picker: the legal tactic with the best score (ties: the earlier in the library, pitched first).
// Works with the language model off; a model picker (Phase 4b step 6) would choose from the same legal list.
import type { GroupTacticId } from "../types.js";
import type { GroupTactic, TacticView } from "./types.js";

export interface TacticPick {
  id: GroupTacticId;
  score: number;
  reason: string;
  legal: GroupTacticId[];
}

export function pickTactic(v: TacticView, library: readonly GroupTactic[]): TacticPick {
  let best: GroupTactic | null = null;
  let bestScore = -Infinity;
  const legal: GroupTacticId[] = [];
  for (const t of library) {
    if (!t.legal(v)) continue;
    legal.push(t.id);
    const s = t.score(v);
    if (s > bestScore) {
      best = t;
      bestScore = s;
    }
  }
  const ratio = Number.isFinite(v.ratio) ? v.ratio.toFixed(2) : "-";
  return {
    id: best?.id ?? "pitched",
    score: best ? bestScore : 0,
    reason: `ratio ${ratio} losses ${Math.round(v.losses * 100)}% morale ${Math.round(v.morale)}`,
    legal,
  };
}
