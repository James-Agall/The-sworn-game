// Goods that go to the stockpile, which keeps no grades: notes how many of the round's were Good or Fine.
import { CRAFT_RECIPES } from "../constants.js";
import { state } from "../state.js";
import { noteGraded } from "./save.js";
import type { MiniCtx } from "./reward.js";

export function noteStock(c: MiniCtx, grade: number, pay: () => string): string {
  const good = c.recipe?.startsWith("artisan:") ? CRAFT_RECIPES[c.tile]?.output : undefined;
  const had = good ? state.stock[good] : 0, text = pay();
  if (!good) return text;
  const made = Math.round(state.stock[good] - had);
  noteGraded(good, made, grade);
  return made > 0 && grade > 1 ? `${text} ${grade === 3 ? "Fine" : "Good"} work: buyers pay ${grade === 3 ? "half" : "a quarter"} more for it.` : text;
}
