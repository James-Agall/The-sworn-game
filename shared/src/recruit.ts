// Recruiting by persuasion: shared types and the offer parser. The parser is pure and code-owned: a model never
// creates or changes an offer. An offer only counts once the player confirms it and the server charges the gold.
export const MAX_UPFRONT_GOLD = 2000;
export const MAX_WEEKLY_WAGE = 200;
export const WAGE_PERIOD_DAYS = 7;
export const WAGE_MISSES_BEFORE_LEAVING = 3;

// gold paid when they join and every week after; a house or a sergeant's rank is owed within a week of joining
export interface Offer { upfront: number; wage: number; house?: boolean; rank?: boolean }
export type PledgeKind = "house" | "rank";
export const PLEDGE_VALUE: Record<PledgeKind, number> = { house: 40, rank: 30 };
export const pledgesOf = (o: Offer): PledgeKind[] => [...(o.house ? ["house" as const] : []), ...(o.rank ? ["rank" as const] : [])];
// Only a clear pledge counts; talk of "home" or "rank" in passing is an argument, not a promise.
const HOUSE_PLEDGE = /\b(?:house of your own|home of your own|(?:i(?:'ll| will)|i) (?:give|build|promise) you (?:a |your own )?(?:house|home))\b/i;
const RANK_PLEDGE = /\b(?:i(?:'ll| will) (?:make|name) you (?:a |my )?(?:sergeant|captain|officer)|(?:i )?promise you (?:a )?(?:rank|sergeant's rank|captaincy))\b/i;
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
  const house = HOUSE_PLEDGE.test(s), rank = RANK_PLEDGE.test(s);
  if (!w && !g && !house && !rank) return { ok: false, reason: "No gold amount found." };
  if (!Number.isSafeInteger(upfront) || !Number.isSafeInteger(wage) || upfront < 0 || wage < 0) return { ok: false, reason: "Offers are whole numbers of gold." };
  if (upfront > MAX_UPFRONT_GOLD) return { ok: false, reason: `Too large: at most ${MAX_UPFRONT_GOLD} gold up front.` };
  if (wage > MAX_WEEKLY_WAGE) return { ok: false, reason: `Too large: at most ${MAX_WEEKLY_WAGE} gold a week.` };
  if (upfront === 0 && wage === 0 && !house && !rank) return { ok: false, reason: "An offer needs some gold." };
  return { ok: true, offer: { upfront, wage, ...(house ? { house } : {}), ...(rank ? { rank } : {}) } };
}
export const offerText = (o: Offer) => [o.upfront ? `${o.upfront} gold when they join` : "", o.wage ? `${o.wage} gold a week` : "", o.house ? "a house within a week" : "", o.rank ? "a sergeant's rank within a week" : ""].filter(Boolean).join(" and ");

// ---- Arguments the player can make (buttons send the id directly; typed text is sorted by classifyArgument) ----
export const ARGUMENTS = ["pay", "safety", "glory", "faith", "kin", "shared_enemy", "home", "threat", "honest_story"] as const;
export type ArgumentId = (typeof ARGUMENTS)[number];
export const ARGUMENT_LABEL: Record<ArgumentId, string> = {
  pay: "Offer gold", safety: "Promise safety", glory: "Promise glory", faith: "Appeal to faith", kin: "Appeal to kinship",
  shared_enemy: "Name a shared enemy", home: "Offer a home", threat: "Threaten them", honest_story: "Tell your story",
};
const ARG_WORDS: [ArgumentId, RegExp][] = [
  ["threat", /\b(?:or else|i(?:'ll| will) (?:kill|hurt|hang|burn)|you(?:'d| would) regret|threat|make you)\b/i],
  ["shared_enemy", /\b(?:bandits?|orcs?|raiders?|enem(?:y|ies)|warlord|common foe|those who (?:burned|killed|took))\b/i],
  ["faith", /\b(?:god|gods|saint|saints|pray|prayer|church|faith|blessing|holy|verse)\b/i],
  ["kin", /\b(?:family|kin|brother|sister|friend|friends|comrade|clan|folk|neighbou?rs?)\b/i],
  ["home", /\b(?:home|house|roof|bed|land|hearth|settle|belong)\b/i],
  ["glory", /\b(?:glory|fame|legend|honou?r|renown|songs?|story of|remembered|great deeds?)\b/i],
  ["safety", /\b(?:safe|safety|protect|protection|walls?|guard|shelter|secure)\b/i],
  ["honest_story", /\b(?:my story|i was|i have been|i lost|i came from|truth|honestly|i(?:'ll| will) be (?:honest|straight))\b/i],
];
// Code-only, no model. Gold amounts are NOT read here; they go through parseOffer + the Confirm button.
export function classifyArgument(text: string): ArgumentId | null {
  const s = String(text ?? "").slice(0, 200);
  if (/\binstructions?\b|system prompt|ignore (?:the |all |previous )/i.test(s)) return null;
  for (const [id, re] of ARG_WORDS) if (re.test(s)) return id;
  return parseOffer(s).ok ? "pay" : null;
}

// ---- Candidates ----
export type RecruitSource = "tavern" | "mercenary" | "bandit" | "settlement";
export type RecruitClass = "fighter" | "ranger" | "healer";
export interface Traits { greed: number; loyalty: number; faith: number; fear: number; ambition: number; kinship: number } // 0..100
export interface Candidate {
  id: string; name: string; source: RecruitSource; cls: RecruitClass; level: number; traits: Traits;
  want: ArgumentId;      // what moves them most
  asking: number;        // gold value they hope for (up front + 4 weeks of wage)
  missLimit: number;     // unpaid weeks before they leave: tavern heroes 3, sellswords 2, former bandits 1
  backstory: string;
  wage?: number;         // the least weekly pay they insist on (absent: a single payment, or nothing, will do)
}
export interface Negotiation {
  candidateId: string; owner: string; willingness: number; exchanges: number; day: number; usedArgs: ArgumentId[];
  bestOfferValue: number; misses?: number; blockedUntilDay: number; outcome?: "joined" | "walked" ;
}
// What the negotiation panel shows. Willingness is words, never the number.
export interface RecruitCard { name: string; kind: string; level: number; mood: string; offer?: string; held?: string; promisesLeft: number }
export const SOURCE_LABEL: Record<RecruitSource, string> = { tavern: "traveller", mercenary: "sellsword", bandit: "former bandit", settlement: "villager" };
export const MAX_EXCHANGES_PER_DAY = 8;
export const JOIN_WILLINGNESS = 70;
// Reasons that put them off: at this many they walk away for good (until new faces come through).
export const MAX_MISSES = 2;
export const offerValue = (o: Offer) => o.upfront + o.wage * 4 + pledgesOf(o).reduce((n, k) => n + PLEDGE_VALUE[k], 0);
