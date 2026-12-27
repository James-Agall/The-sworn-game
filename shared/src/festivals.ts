// Festivals and market days (FESTIVALS-2026-11-30.md). Pure tuning, text and types shared by the server
// (server/src/festivals.ts) and the client (the Hall panel row, the festival ground props).
//
// The hero calls a festival from its hall's building panel (Town Center / Castle / Keep): it costs food or goods, at
// most one per season per clan, and runs for a few minutes around the hall (props placed on free ground there, cleaned
// up when it ends). Kinds:
//   harvestFeast   autumn only: food; colony happiness, every villager's opinion, a good chance of a new settler
//   midwinterFire  winter only: wood + food; happiness (a warm fire against the cold), opinion, a settler chance
//   marketDay      any season: visiting traders set up stalls at the hall and trade at better prices while it runs
//   archery / strength / sparring  contests, any season: the hero (if entered) and the colony's best are scored from
//                  their real stats (current combat: damage, HP, armour, bows, skills) with some luck; the winner
//                  is crowned, the prize purse paid
// Called by the town crier (kind "festival"): the call and the outcome (both also Chronicle lines).

export type FestivalKind = "harvestFeast" | "midwinterFire" | "marketDay" | "archery" | "strength" | "sparring" | "joust" | "harvestRace" | "fishing";
export const FESTIVAL_KINDS: readonly FestivalKind[] = ["harvestFeast", "midwinterFire", "marketDay", "archery", "strength", "sparring", "joust", "harvestRace", "fishing"];
export type ContestKind = "archery" | "strength" | "sparring" | "joust" | "harvestRace" | "fishing";
// Q7b.36: the mini game the hero plays for their part in each contest.
export const CONTEST_GAME: Record<ContestKind, string> = { archery: "archery", strength: "strength", sparring: "sparring", joust: "stables", harvestRace: "harvest", fishing: "nethaul" };
export const isContestKind = (k: FestivalKind): k is ContestKind => k in CONTEST_GAME;

// Props placed around the hall while a festival runs (client draws them; missing art -> a stand-in, see the client's
// festivals.ts and SPRITES.md #117).
export type FestivalPropKind = "bunting" | "maypole" | "feastTable" | "bonfire" | "lantern" | "stall" | "crates" | "target" | "stone" | "ring";

// "food" = grain, meat and fruit together (taken from the fullest first).
export type FestivalCostKey = "food" | "wood" | "gold";
export type FestivalCost = Partial<Record<FestivalCostKey, number>>;

export interface FestivalDef {
  label: string;
  // One line for the panel's tooltip.
  blurb: string;
  // Calendar season index (shared/src/calendar.ts SEASONS: 2 autumn, 3 winter) it may be held in; null = any.
  season: number | null;
  cost: FestivalCost;
  // How long it runs (real seconds of game time).
  seconds: number;
  // Colony happiness points while it runs and for moodDays game days after it is called.
  mood: number;
  moodDays: number;
  // Every named villager's opinion of the hero when it ends.
  opinion: number;
  // Chance that a new settler arrives when it ends (needs a free bed).
  settlerChance: number;
  props: FestivalPropKind[];
  // Crier text when it is called (after "By the lord's leave, ").
  cry: string;
  // How it went, first in the outcome line (contests: the results instead).
  after?: string;
}

export const FESTIVALS: Record<FestivalKind, FestivalDef> = {
  harvestFeast: {
    label: "Harvest feast", blurb: "Autumn only. Long tables at the hall, the harvest shared: a happy colony and a good chance of new settlers.",
    season: 2, cost: { food: 40 }, seconds: 180, mood: 8, moodDays: 3, opinion: 4, settlerChance: 0.6,
    props: ["feastTable", "feastTable", "maypole", "bunting", "bunting", "lantern", "lantern", "crates"],
    cry: "a harvest feast at the hall today! Come eat, drink and give thanks",
    after: "the colony feasted and gave thanks for the harvest",
  },
  midwinterFire: {
    label: "Midwinter fire", blurb: "Winter only. A great bonfire at the hall and a hot meal: cheer in the cold months, and word of it travels.",
    season: 3, cost: { wood: 30, food: 20 }, seconds: 180, mood: 8, moodDays: 3, opinion: 4, settlerChance: 0.4,
    props: ["bonfire", "lantern", "lantern", "lantern", "bunting", "bunting", "feastTable"],
    cry: "the midwinter fire is lit at the hall tonight! Come warm your bones",
    after: "the fire burned long and warmed every heart",
  },
  marketDay: {
    label: "Market day", blurb: "Any season. Traders come and set up stalls at the hall: buy and sell at better prices while the market runs (Trade button).",
    season: null, cost: { food: 20, gold: 10 }, seconds: 300, mood: 4, moodDays: 2, opinion: 2, settlerChance: 0.4,
    props: ["stall", "stall", "stall", "stall", "crates", "crates", "bunting", "bunting"],
    cry: "market day at the hall! Traders from afar, fair prices for all",
    after: "the traders packed up their stalls",
  },
  archery: {
    label: "Archery contest", blurb: "Any season. The best shots of the colony (and you, if you enter) shoot three ends at the butts.",
    season: null, cost: { food: 15, gold: 20 }, seconds: 90, mood: 5, moodDays: 2, opinion: 2, settlerChance: 0.25,
    props: ["target", "target", "target", "bunting", "bunting", "maypole"],
    cry: "an archery contest at the hall! Bring your bow, the purse is 20 gold",
  },
  strength: {
    label: "Contest of strength", blurb: "Any season. Lift the stone and toss the log: the strongest of the colony (and you, if you enter) compete.",
    season: null, cost: { food: 15, gold: 20 }, seconds: 90, mood: 5, moodDays: 2, opinion: 2, settlerChance: 0.25,
    props: ["stone", "stone", "crates", "bunting", "bunting", "maypole"],
    cry: "a contest of strength at the hall! Who can lift the stone? The purse is 20 gold",
  },
  sparring: {
    label: "Sparring tourney", blurb: "Any season. Bouts with blunted weapons, knockout rounds: decided by real arms, armour and health, and some luck.",
    season: null, cost: { food: 15, gold: 20 }, seconds: 90, mood: 5, moodDays: 2, opinion: 2, settlerChance: 0.25,
    props: ["ring", "bunting", "bunting", "lantern", "lantern"],
    cry: "a sparring tourney at the hall! Blunted blades, a purse of 20 gold",
  },
  joust: {
    label: "Joust", blurb: "Any season. Rings on the lance and the quintain struck square: horsemen shine, and so may you.",
    season: null, cost: { food: 15, gold: 25 }, seconds: 90, mood: 6, moodDays: 2, opinion: 2, settlerChance: 0.3,
    props: ["ring", "bunting", "bunting", "maypole", "lantern"],
    cry: "a joust at the hall! Couch your lances, the purse is 25 gold",
  },
  harvestRace: {
    label: "Harvest race", blurb: "Autumn only. Who reaps and sows a strip of field the fastest and cleanest? Farmers shine, and so may you.",
    season: 2, cost: { food: 15, gold: 15 }, seconds: 90, mood: 5, moodDays: 2, opinion: 2, settlerChance: 0.3,
    props: ["crates", "crates", "feastTable", "bunting", "bunting"],
    cry: "a harvest race at the hall! Bring your scythe, the purse is 15 gold",
  },
  fishing: {
    label: "Fishing contest", blurb: "Any season, by a river, a lake or the sea. One net each, and the heaviest catch wins: the Dock's people shine, and so may you.",
    season: null, cost: { food: 15, gold: 20 }, seconds: 90, mood: 5, moodDays: 2, opinion: 2, settlerChance: 0.25,
    props: ["crates", "crates", "feastTable", "bunting", "bunting", "lantern"],
    cry: "a fishing contest! Bring your nets to the water, the purse is 20 gold",
  },
};

export const FESTIVAL = {
  // Contestants: at most this many (the hero, if entered, plus the colony's best); at least 2 to hold it.
  CONTEST_FIELD: 8,
  CONTEST_MIN: 2,
  // A contestant's score each round = its skill x (1 +- this, uniform): skill decides most, luck some.
  CONTEST_LUCK: 0.35,
  // The fishing contest needs water this near the hall (tiles).
  FISHING_WATER: 24,
  // Sparring bouts: P(a beats b) = a^k / (a^k + b^k).
  SPAR_POWER: 1.5,
  // The winning villager's opinion ("you crowned them champion"); the hero winning: every villager's opinion, and the
  // purse back to the stores.
  WINNER_OPINION: 6,
  HERO_WIN_OPINION: 2,
  // Q7b.36: the hero who plays their part scores this share of the best rival's skill at 0 and at 100; renown for winning.
  HERO_LOW: 0.45,
  HERO_HIGH: 1.3,
  WIN_RENOWN: 2,
  // Trait colouring of the closing opinion: greedy villagers like a market, devout ones the midwinter fire (an old
  // feast), brave ones a contest.
  TRAIT_BONUS: 2,
  // Market day: the visiting traders' prices are this much better than neutral prices (buy cheaper, sell dearer),
  // each unit bought / sold moves the price by MARKET_STEP; their stock of each good, how much of each they buy,
  // their purse.
  MARKET_BONUS: 0.3,
  MARKET_STEP: 0.01,
  MARKET_STOCK: 30,
  MARKET_BUY_CAP: 30,
  MARKET_PURSE: 300,
  // Props: placed on free ground this many tiles (Chebyshev) from the hall's anchor, at least PROP_GAP apart.
  PROP_MIN_DIST: 2,
  PROP_MAX_DIST: 8,
  PROP_GAP: 2,
  // Past festivals kept for the panel.
  DONE_KEPT: 6,
} as const;

// "40 food", "30 wood and 20 food".
export function festivalCostText(c: FestivalCost): string {
  const parts = (["food", "wood", "gold"] as FestivalCostKey[]).filter((k) => (c[k] ?? 0) > 0).map((k) => `${c[k]} ${k}`);
  return parts.length <= 1 ? parts[0] ?? "nothing" : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

// The Hall panel's festival row (BuildingInfo.festival; own Town Center / Castle / Keep).
export interface FestivalPanelInfo {
  // The season line ("Autumn: one festival a season (none held yet)").
  season: string;
  active?: { kind: FestivalKind; label: string; secondsLeft: number; line: string; entrants?: string[]; heroPlays?: boolean };
  options: { kind: FestivalKind; label: string; cost: string; enabled: boolean; reason: string; blurb: string; contest: boolean }[];
  // The last festivals' outcomes (newest first).
  recent: string[];
}

// Snapshot `festival` (per player: the clan's running festival; null when none; sent only when it changed).
export interface FestivalSnapshot {
  kind: FestivalKind;
  label: string;
  props: { k: FestivalPropKind; x: number; y: number; v: number }[];
}

// The market's prices for a good's n-th unit (TRADE_BASE_PRICE base from the server).
export function marketUnitPrice(base: number, side: "buy" | "sell", n: number, buyMarkup: number, sellFactor: number): number {
  if (side === "buy") return base * buyMarkup * (1 - FESTIVAL.MARKET_BONUS) * (1 + FESTIVAL.MARKET_STEP * n);
  return base * sellFactor * (1 + FESTIVAL.MARKET_BONUS) * Math.max(0.5, 1 - FESTIVAL.MARKET_STEP * n);
}
