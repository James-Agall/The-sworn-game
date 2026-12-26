// Battle tactics (PLAN-local-llm-npcs.md Phase 4b): the tactic interface. A tactic is code: when it is legal, how
// well it fits (the utility picker takes the best legal score), what it sets up when picked, and how it moves the
// group's members. Per-unit fighting stays in the existing combat code (mobs.ts); tactics only decide where to go.
import type { Difficulty } from "@colony/shared/protocol";
import type { EnemyUnit, GroupPlan, GroupTacticId, Mob, RegimentState } from "../types.js";

// What the picker sees of a group (its own side only; enemy as the summed force near it).
export interface TacticView {
  size: number;
  peak: number;
  // Share of its peak lost (0..1).
  losses: number;
  // Own power / enemy power near it (Lanchester: summed hp x summed damage); Infinity out of contact.
  ratio: number;
  contact: boolean;
  morale: number;
  // A raid / horde (siteless: withdraws off the map) rather than a site's garrison (withdraws home).
  raid: boolean;
  night: boolean;
  rallied: boolean;
  // Tiles from the group's centroid to its home.
  homeTiles: number;
  difficulty: Difficulty;
  // Free fast units of its own (wolves, riders: not leaders), and the enemy soldiers near it / those of them in
  // the rear (archers, casters).
  fast: number;
  enemySoldiers: number;
  enemyRear: number;
  heldChoke: boolean;
  // Step 3: free ranged members; the gap to the enemy (tiles, centroids) and how fast it closes (tiles/s, + = the
  // enemy coming on); seconds to dawn (at night) / to dusk (by day); tactics already used once.
  ranged: number;
  gapTiles: number;
  closing: number;
  toDawn: number;
  toDusk: number;
  used: readonly GroupTacticId[];
  // Q7.7: a camp's or fort's own garrison; whether walls stand round its home; the enemy's engines near.
  site?: boolean;
  walled?: boolean;
  enemySiege?: number;
}

// Where the group and the enemy stand (pixels): centroids from evaluateRegiment.
export interface BattleSense {
  cx: number;
  cy: number;
  ex: number;
  ey: number;
  // The enemy units near the group (evaluateRegiment's scan).
  units: EnemyUnit[];
}

export interface GroupTactic {
  id: GroupTacticId;
  legal(v: TacticView): boolean;
  score(v: TacticView): number;
  // The world checks a legal tactic needs (a route round the line, a choke nearby), at pick time only: its
  // parameters (sub-groups, waypoints), or null when it cannot be done here and now.
  resolve?(reg: RegimentState, members: Mob[], at: BattleSense): unknown;
  // Picked: set the plan's members, roles and waypoints (params: resolve's answer).
  start(plan: GroupPlan, reg: RegimentState, members: Mob[], at: BattleSense, params: unknown): void;
  // Once per regiment evaluation (1 s): "done" ends the plan and the group picks again.
  check(plan: GroupPlan, reg: RegimentState, members: Mob[], at: BattleSense): "running" | "done";
  // Per plan member per tick (from mobTactic): "handled" moved it; "hold" it fights what is in reach without
  // moving; null leaves it to ordinary behaviour.
  step(plan: GroupPlan, reg: RegimentState, mob: Mob, dt: number): "handled" | "hold" | null;
}
