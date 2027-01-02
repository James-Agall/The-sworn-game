// The Blacksmith's rows for the crafting window: progression.ts sends them, heroes.ts (which imports it) works them out.
import type { ForgeRow } from "@colony/shared/protocol";
export const tradeExtras: { forge?: () => ForgeRow[] } = {};
