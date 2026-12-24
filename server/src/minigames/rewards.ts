// Phase 7b: what each mini game needs before it starts and pays when it ends. One entry per game (MINI_REWARDS).
import type { MiniGame, MiniRound, Rng } from "@colony/shared/minigames";
import type { TileType } from "@colony/shared/protocol";
import type { Player } from "../types.js";
import { miniBatchRows, payMiniBatch } from "../herolife.js";

export interface MiniCtx { p: Player; game: MiniGame; tx: number; ty: number; tile: TileType; recipe?: string; data?: any }
export interface MiniResult { score: number; grade: 1 | 2 | 3; bonus: number; falloff: number; round: MiniRound }
export interface MiniReward {
  // Why it can't be played here now ("" = it can).
  why?(c: MiniCtx): string;
  // The batches to choose from (a crafting game); why: missing goods, a cap.
  recipes?(c: MiniCtx): { id: string; label: string; why: string }[];
  // What the round is about; sent to the player with the seed and used again to check the score.
  data?(c: MiniCtx, rng: Rng): unknown;
  // Pays; the line the player reads.
  pay(c: MiniCtx, r: MiniResult): string;
}

// A crafting game: the round makes about a minute's worth of a batch the hero could make at the block. The score sets
// its grade, or (pays "yield") adds up to +50%.
export function batchReward(only?: (recipeId: string) => boolean): MiniReward {
  const rows = (c: MiniCtx) => miniBatchRows(c.p).filter((r) => !only || only(r.id));
  return {
    recipes: rows,
    why: (c) => (rows(c).length ? "" : "Walk up to the crafting block inside to work here"),
    pay: (c, r) => payMiniBatch(c.p, c.recipe ?? "", c.game.pays === "grade" ? { grade: r.falloff > 0 ? r.grade : 1 } : { bonus: r.bonus }, r.score, c.game.seconds),
  };
}

export const MINI_REWARDS: Record<string, MiniReward> = {
};
