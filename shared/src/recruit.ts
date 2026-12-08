// Recruiting by persuasion: shared types and the offer parser. The parser is pure and code-owned: a model never
// creates or changes an offer. An offer only counts once the player confirms it and the server charges the gold.
export const MAX_UPFRONT_GOLD = 2000;
export const MAX_WEEKLY_WAGE = 200;
export const WAGE_PERIOD_DAYS = 7;
export const WAGE_MISSES_BEFORE_LEAVING = 3;

export interface Offer { upfront: number; wage: number } // gold paid when they join, and gold paid every week after
export type OfferResult = { ok: true; offer: Offer } | { ok: false; reason: string };

const NUM = String.raw`(?<![\d.\-])(\d{1,6})(?![\d.])`;
// "50 gold", "pay you 50 gold", "10 gold a week", "50 gold now and 5 gold a week", "5 gold weekly".
const WEEKLY = new RegExp(String.raw`${NUM}\s*(?:gold|coins?|gp|crowns?)?\s*(?:a|per|each|every|/)\s*week|${NUM}\s*(?:gold|coins?|gp|crowns?)?\s*weekly|weekly\s*(?:wage\s*)?(?:of\s*)?${NUM}`, "i");
const GOLD = new RegExp(String.raw`${NUM}\s*(?:gold|coins?|gp|crowns?)`, "i");

// Reads what the player typed. Returns the structured offer, or why there is none. Never throws.
export function parseOffer(text: string): OfferResult {
  const s = String(text ?? "").slice(0, 200);
  let wage = 0, rest = s;
  const w = WEEKLY.exec(s);
  if (w) { wage = Number(w[1] ?? w[2] ?? w[3]); rest = s.replace(w[0], " "); }
  const g = GOLD.exec(rest);
  const upfront = g ? Number(g[1]) : 0;
  if (!w && !g) return { ok: false, reason: "No gold amount found." };
  if (!Number.isSafeInteger(upfront) || !Number.isSafeInteger(wage) || upfront < 0 || wage < 0) return { ok: false, reason: "Offers are whole numbers of gold." };
  if (upfront > MAX_UPFRONT_GOLD) return { ok: false, reason: `Too large: at most ${MAX_UPFRONT_GOLD} gold up front.` };
  if (wage > MAX_WEEKLY_WAGE) return { ok: false, reason: `Too large: at most ${MAX_WEEKLY_WAGE} gold a week.` };
  if (upfront === 0 && wage === 0) return { ok: false, reason: "An offer needs some gold." };
  return { ok: true, offer: { upfront, wage } };
}
export const offerText = (o: Offer) => [o.upfront ? `${o.upfront} gold when they join` : "", o.wage ? `${o.wage} gold a week` : ""].filter(Boolean).join(" and ");
