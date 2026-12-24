// Q4.11: what happens when a town is taken (conquest.ts sets it), kept apart so that construction.ts need not import
// conquest.ts (an import loop).
import type { SiteState, TownCenter } from "./types.js";
export const HOLD_DAYS = 6;
export const townTaken: { run: (s: SiteState, tc: TownCenter) => void } = { run: () => {} };
