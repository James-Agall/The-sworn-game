// Q7b.20 Charcoal clamp: more charcoal from the same wood; a flame left burning eats wood from the stockpile.
import { state } from "../state.js";
import type { Clamp } from "@colony/shared/minigames/charcoal";
import { batchReward, type MiniReward } from "./reward.js";

const base = batchReward((id) => id === "charcoal");
export const reward: MiniReward = { ...base, pay: (c, r) => {
  const before = state.stock.wood, text = base.pay(c, r), used = before - state.stock.wood;
  const lost = Math.min(Math.floor(state.stock.wood), Math.ceil((r.round.s as Clamp).burned * Math.max(12, used)));
  state.stock.wood -= lost;
  return lost ? `${text} The flames ate ${lost} more wood.` : text;
} };
