// A leaf (no import loop): progression.ts and others ask here about town ranks; ranks.ts fills it in.
import type { RankView } from "@colony/shared/ranks";
export const rankHooks: { view: () => RankView | undefined; update: () => void } = { view: () => undefined, update: () => {} };
// Off (the older scripted tests, which know nothing of ranks): SWORN_RANKS=0.
export const ranksOn = () => process.env.SWORN_RANKS !== "0";
