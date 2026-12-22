// Q3.0e: the world's water summary (flow directions, white water), set with the region plan (regionWorld.ts) and sent
// in the welcome so the client can draw currents. Kept apart so net.ts need not import world generation.
import type { WaterSummary } from '@colony/shared/water';
export let worldWater: WaterSummary | undefined;
export function setWorldWater(water: WaterSummary | undefined) { worldWater = water; }
