// Q7b.14: a clean kill gives a Fine hide and all the meat; a wounded deer runs, and little is found of it.
import type { Hunting } from "@colony/shared/minigames/hunting";
import { gainSkill } from "../herolife.js";
import { addItem } from "../items.js";
import { state } from "../state.js";
import type { MiniReward } from "./reward.js";

const MEAT = 14;
export const reward: MiniReward = { pay(c, r) {
  if (!r.falloff) return "The woods are empty: the game has moved off for today.";
  const how = (r.round.s as Hunting).result;
  gainSkill(c.p, "hunting", how === "clean" ? 20 : 8);
  if (how === "clean") {
    const meat = Math.max(1, Math.round(MEAT * r.falloff));
    state.stock.meat += meat;
    addItem("hide", 1, 3);
    return `A clean kill: ${meat} meat and a Fine hide.`;
  }
  if (how === "wounded") { const meat = Math.max(1, Math.round((MEAT / 4) * r.falloff)); state.stock.meat += meat; return `Wounded: it ran off. You track it a while and bring ${meat} meat home.`; }
  return how === "missed" ? "The arrow went wide, and the deer is gone." : "It caught wind of you and was gone.";
} };
