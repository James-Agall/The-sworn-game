// Q7b.6 Dairy: the cheese's grade follows the score. The round's wheels go on the rack (save.ts) to be turned.
import { state } from "../state.js";
import { miniSave } from "./save.js";
import { batchReward, type MiniReward } from "./reward.js";

const base = batchReward((id) => id === "cheese");
export const reward: MiniReward = { ...base, pay: (c, r) => {
  const had = [...(state.progress.items.cheese ?? [0, 0, 0])], text = base.pay(c, r), now = state.progress.items.cheese ?? had;
  const g = now.findIndex((n, i) => n > had[i]);
  // A Fine wheel has nothing to gain on the rack: straight to the stores.
  if (g < 0 || g === 2) return text;
  const n = now[g] - had[g], w = miniSave();
  now[g] = had[g];
  (w.wheels ??= []).push({ key: `${c.tx},${c.ty}`, n, grade: g + 1, day: w.day, turns: [] });
  return `${text.replace("In your stores.", "The wheels are on the rack: turn them on three days to ripen them a grade.")}`;
} };
