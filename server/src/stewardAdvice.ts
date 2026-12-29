// stewardAdvice.ts (F26): what the town needs most, in the steward's words: food first, then hands, homes and materials,
// then whatever the next rank (ranks.ts, the goal card) still waits for. Fills adviceHooks in stewardWords.ts.
import { RANK_NAMES } from "@colony/shared/ranks";
import { foodDaysNow, peopleSnapshot, settlementStats } from "./colonists.js";
import { rankHooks } from "./rankHooks.js";
import { state } from "./state.js";
import { adviceHooks } from "./stewardWords.js";

// Below this the steward speaks of it (food in days: the stockpile's own "low" mark).
export const ADVICE = { FOOD_DAYS: 4, WOOD: 60, ROCK: 30 };
export type Need = "food" | "workers" | "houses" | "wood" | "stone" | "goal";
export interface TownNeed { need: Need; line: string }

// The active clan's needs, the most pressing first.
export function townNeeds(): TownNeed[] {
  const out: TownNeed[] = [], add = (need: Need, line: string) => { out.push({ need, line }); };
  const goals = (rankHooks.view()?.goals ?? []).filter((g) => g.progress < g.target);
  const days = foodDaysNow();
  if (days !== null && days < ADVICE.FOOD_DAYS) {
    const field = goals.find((g) => /farm/i.test(g.label));
    add("food", `Food. The stores hold ${days < 1 ? "less than a day" : `${Math.floor(days)} day${Math.floor(days) === 1 ? "" : "s"}`} of it. ${field ? "Sow a field, and post a hunter until it is ripe" : "Post more farmers and hunters, or buy grain in a town"}`);
  }
  const { free, vacancies } = peopleSnapshot();
  const beds = settlementStats().reduce((n, s) => n + s.cap - s.used - s.pending, 0);
  if (free === 0) add("workers", `Workers. ${vacancies > 0 ? `${vacancies} post${vacancies === 1 ? " stands" : "s stand"} empty and` : "Everybody has a post, so"} nobody is free to build or carry. Take in people who look for a home${beds > 0 ? "" : ", once there is a bed for them"}`);
  if (beds <= 0) add("houses", "Houses. Every bed is taken, so nobody new can settle here. Build a cottage or two");
  if (!state.creative && state.stock.wood < ADVICE.WOOD) add("wood", `Wood. Only ${Math.floor(state.stock.wood)} is left. Put another man at the Lumberjack`);
  if (!state.creative && state.stock.rock < ADVICE.ROCK) add("stone", `Stone. Only ${Math.floor(state.stock.rock)} is left. Send somebody to the Quarry`);
  for (const g of goals) add("goal", `${g.label}${g.target > 1 ? ` (${g.progress} of ${g.target})` : ""}. ${g.hint}`);
  return out;
}
adviceHooks.say = () => {
  const [first, ...rest] = townNeeds(), v = rankHooks.view();
  if (!first) return "The town wants for nothing that I can see.";
  const next = v && RANK_NAMES[v.rank + 1], then = rest.slice(0, 2).map((n) => n.line.split(/[.(]/)[0].trim());
  const lead = first.need === "goal" ? `We lack nothing pressing. To make this ${next ? `a ${next}` : "a greater town"}: ` : "What we need most: ";
  return `${lead}${first.line[0].toLowerCase()}${first.line.slice(1)}.${then.length ? ` After that: ${then.map((t) => t[0].toLowerCase() + t.slice(1)).join("; then ")}.` : ""}`;
};
