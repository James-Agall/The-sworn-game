// Phase 7b: what each mini game pays, by id. One import and one line per game.
import type { MiniReward } from "./reward.js";
import { reward as bakery } from "./bakery.js";
import { reward as brewery } from "./brewery.js";

export const MINI_REWARDS: Record<string, MiniReward> = {
  bakery,
  brewery,
};
