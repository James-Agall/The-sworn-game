// Raid leader's choice of approach: which map edge tonight's raid comes from. Only active when the language model is on
// ("talk" mode): with it off, raids pick a random edge exactly as before. Code lists the four edges with how well each
// is defended; the model may pick one; invalid or slow answers fall back to the least defended edge.
import { TILE_SIZE, TileType } from "@colony/shared/protocol";
import { isGuardOrMilitiaKind } from "./unitKinds.js";
import type { RaidEdge, RaidGroup } from "./types.js";
import { colonists, state } from "./state.js";
import { llm, type LlmClient } from "./llm/client.js";
import { chooseOption, type Decision } from "./llm/strategy.js";
import { clanIdAtIndex, clanTownCenters, townCentersOfClan } from "./clans.js";
import { tileIndicesOf } from "./chunks.js";
import { findAdjacentWalkable, findPath } from "./pathfinding.js";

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

// ---- the raid leader's target (PLAN-local-llm-npcs.md Phase 4) ----
// Today every raid marches on the Town Center. With the model on, its leader may choose another of the colony's
// buildings; the choices are listed by code with what guards each. Model off: nothing changes.
export interface RaidTarget { id: string; label: string; x: number; y: number; guard: number }
const TARGET_KINDS: [string, TileType, string][] = [["farms", TileType.BarnPost, "the farm barn"], ["market", TileType.Market, "the market"], ["forge", TileType.Blacksmith, "the smithy"]];
const GUARD_TILES = 8;

function guardAt(x: number, y: number): number {
  let n = 0;
  for (const c of colonists.values()) if (isGuardOrMilitiaKind(c.kind) && Math.hypot(c.x / TILE_SIZE - x, c.y / TILE_SIZE - y) <= GUARD_TILES) n++;
  for (const t of [TileType.ArcherPost, TileType.KnightPost]) for (const i of tileIndicesOf(t)) if (Math.hypot((i % state.WORLD_TILES_X) - x, Math.floor(i / state.WORLD_TILES_X) - y) <= GUARD_TILES) n++;
  return n;
}
// The Town Center (the usual goal) and the nearest of each other kind to where the raiders stand.
export function raidTargets(from: { x: number; y: number }, clan: number): RaidTarget[] {
  const out: RaidTarget[] = [];
  const nearest = (xs: { x: number; y: number }[]) => xs.sort((a, b) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y))[0];
  const add = (id: string, name: string, at?: { x: number; y: number }) => {
    if (!at) return;
    const guard = guardAt(at.x, at.y);
    out.push({ id, label: `${name}, guarded by ${guard}`, x: at.x, y: at.y, guard });
  };
  add("towncenter", "the town center", nearest(townCentersOfClan(clan).map((t) => ({ x: t.x, y: t.y }))));
  for (const [id, tile, name] of TARGET_KINDS) {
    add(id, name, nearest(tileIndicesOf(tile).filter((i) => clanIdAtIndex(i) === clan).map((i) => ({ x: i % state.WORLD_TILES_X, y: Math.floor(i / state.WORLD_TILES_X) }))));
  }
  return out;
}

// A route as the raiders walk it: the colony's gates are shut to them.
function raiderPath(from: { x: number; y: number }, to: { x: number; y: number }): boolean {
  const prev = state.hostileMover;
  state.hostileMover = true;
  try { return !!findPath(from, to); } finally { state.hostileMover = prev; }
}

export async function adviseRaidTarget(group: RaidGroup, from: { x: number; y: number }, clan: number, client: LlmClient = llm): Promise<Decision | null> {
  if (client.getMode() === "off") return null;
  const targets = raidTargets(from, clan);
  if (targets.length < 2) return null;
  const weakest = targets.reduce((a, b) => (b.guard < a.guard ? b : a));
  const decision = await chooseOption(
    { summary: "Your raiders are about to march. Choose what to strike.", facts: targets.map((t) => t.label) },
    targets.map((t) => ({ id: t.id, label: t.label })), weakest.id, client, Math.random, state.difficulty === "easy" ? 0.3 : 0,
  );
  const pick = targets.find((t) => t.id === decision.id);
  // Only a building the raiders can actually walk to; otherwise they keep to the Town Center.
  const beside = pick && findAdjacentWalkable(pick.x, pick.y);
  // It replaces a weak-point objective (Q2.6, the code's default against walls). Never in a raid the code's assault pick (diversion / siege, groupTactics/assault.ts) arranged: there the horde
  // keeping to the Town Center is part of the plan.
  if (pick && pick.id !== "towncenter" && (!group.objective || group.objective.breach) && !group.assaultPlanned && beside && raiderPath(from, beside)) group.objective = { x: pick.x, y: pick.y, tile: state.tiles[pick.y * state.WORLD_TILES_X + pick.x] };
  return decision;
}
