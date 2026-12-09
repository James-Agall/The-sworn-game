// The code utility picker: the legal tactic with the best score (ties: the earlier in the library, pitched first).
// A tactic that needs the world (a route, a choke) is resolved only when it is the best still standing, so the
// costly checks run for one or two tactics per pick at most. Works with the language model off; a model picker
// (Phase 4b step 6) would choose from the same legal list.
import type { GroupTacticId } from "../types.js";
import type { GroupTactic, TacticView } from "./types.js";

export interface TacticPick {
  id: GroupTacticId;
  score: number;
  reason: string;
  // Legal by the view (before the world checks), best first.
  legal: GroupTacticId[];
  params: unknown;
}

// resolve: the world checks for a tactic (null = not possible); without it (tests of the scores) every legal
// tactic counts as possible. prefer (the model's choice, step 6): taken first when it is legal and possible.
export function pickTactic(v: TacticView, library: readonly GroupTactic[], resolve?: (t: GroupTactic) => unknown, prefer?: GroupTacticId): TacticPick {
  const ranked = library
    .filter((t) => t.legal(v))
    .map((t, i) => ({ t, i, s: t.score(v) }))
    .sort((a, b) => (prefer ? +(b.t.id === prefer) - +(a.t.id === prefer) : 0) || b.s - a.s || a.i - b.i);
  let best: { t: GroupTactic; s: number } | null = null;
  let params: unknown = undefined;
  for (const r of ranked) {
    if (resolve && r.t.resolve) {
      const p = resolve(r.t);
      if (p === null || p === undefined) continue;
      params = p;
    }
    best = r;
    break;
  }
  const ratio = Number.isFinite(v.ratio) ? v.ratio.toFixed(2) : "-";
  return {
    id: best?.t.id ?? "pitched",
    score: best ? best.s : 0,
    reason: `ratio ${ratio} losses ${Math.round(v.losses * 100)}% morale ${Math.round(v.morale)}`,
    legal: ranked.map((r) => r.t.id),
    params,
  };
}
