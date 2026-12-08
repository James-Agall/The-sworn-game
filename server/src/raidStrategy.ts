// Raid leader's choice of approach: which map edge tonight's raid comes from. Only active when the language model is on
// ("talk" mode): with it off, raids pick a random edge exactly as before. Code lists the four edges with how well each
// is defended; the model may pick one; invalid or slow answers fall back to the least defended edge.
import { TileType } from "@colony/shared/protocol";
import type { RaidEdge } from "./types.js";
import { state } from "./state.js";
import { llm } from "./llm/client.js";
import { chooseOption, type Decision } from "./llm/strategy.js";
import { clanTownCenters } from "./clans.js";
import { WALL_TILES } from "./constants.js";

const EDGES: RaidEdge[] = ["north", "south", "west", "east"];
const DEFENCE = new Set<number>([...WALL_TILES, TileType.Tower, TileType.ArcherTower, TileType.Gate]);
const RADIUS = 45;
export const lastRaidDecision: { by: string; edge: RaidEdge | null; reason: string; day: number } = { by: "", edge: null, reason: "", day: -1 };
let preferred: RaidEdge | null = null;
export const takeRaidEdgePreference = (): RaidEdge | null => { const e = preferred; return e; };
export const clearRaidEdgePreference = () => { preferred = null; };
export const setRaidEdgePreference = (e: RaidEdge | null) => { preferred = e; };

// Walls, towers and gates within RADIUS of the first Town Center, grouped by the side of the town they stand on.
export function edgeDefence(): Record<RaidEdge, number> {
  const out: Record<RaidEdge, number> = { north: 0, south: 0, west: 0, east: 0 };
  const tc = clanTownCenters()[0];
  if (!tc) return out;
  const W = state.WORLD_TILES_X, H = state.WORLD_TILES_Y;
  for (let y = Math.max(0, tc.y - RADIUS); y < Math.min(H, tc.y + RADIUS); y++) {
    for (let x = Math.max(0, tc.x - RADIUS); x < Math.min(W, tc.x + RADIUS); x++) {
      if (!DEFENCE.has(state.tiles[y * W + x])) continue;
      const dx = x - tc.x, dy = y - tc.y;
      out[Math.abs(dy) >= Math.abs(dx) ? (dy < 0 ? "north" : "south") : (dx < 0 ? "west" : "east")]++;
    }
  }
  return out;
}

export const leastDefended = (d: Record<RaidEdge, number>): RaidEdge => EDGES.reduce((best, e) => (d[e] < d[best] ? e : best), EDGES[0]);

// Called once at dawn for the coming night. Does nothing (and makes no model call) while the model is off.
export async function adviseRaidEdge(day: number): Promise<Decision | null> {
  preferred = null;
  if (llm.getMode() === "off") return null;
  const d = edgeDefence();
  const decision = await chooseOption(
    { summary: "A raid forms tonight. Choose the edge to approach from.", facts: EDGES.map((e) => `${e} edge: ${d[e]} wall, gate and tower tiles on that side of the town`) },
    EDGES.map((e) => ({ id: e, label: `${e} edge` })), leastDefended(d), llm, Math.random, state.difficulty === "easy" ? 0.3 : 0,
  );
  preferred = decision.id as RaidEdge;
  Object.assign(lastRaidDecision, { by: decision.by, edge: preferred, reason: decision.reason, day });
  return decision;
}
