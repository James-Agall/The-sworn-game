// Battle tactics (PLAN-local-llm-npcs.md Phase 4b): the tactic interface. A tactic is code: when it is legal, how
// well it fits (the utility picker takes the best legal score), what it sets up when picked, and how it moves the
// group's members. Per-unit fighting stays in the existing combat code (mobs.ts); tactics only decide where to go.
import type { Difficulty } from "@colony/shared/protocol";
import type { GroupPlan, GroupTacticId, Mob, RegimentState } from "../types.js";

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
}

// Where the group and the enemy stand (pixels): centroids from evaluateRegiment.
export interface BattleSense {
  cx: number;
  cy: number;
  ex: number;
  ey: number;
}

export interface GroupTactic {
  id: GroupTacticId;
  legal(v: TacticView): boolean;
  score(v: TacticView): number;
  // Picked: set the plan's members, roles and waypoints.
  start(plan: GroupPlan, reg: RegimentState, members: Mob[], at: BattleSense): void;
  // Once per regiment evaluation (1 s): "done" ends the plan and the group picks again.
  check(plan: GroupPlan, reg: RegimentState, members: Mob[]): "running" | "done";
  // Per plan member per tick (from mobTactic): "handled" moved it; null leaves it to ordinary behaviour.
  step(plan: GroupPlan, reg: RegimentState, mob: Mob, dt: number): "handled" | null;
}
