// village.ts: villagers who remember you + villager requests (VILLAGE-PEOPLE-2026-11-29.md). Shared by the server
// (server/src/village.ts) and the client (person card, journal, bubbles): traits, opinion words, the views sent to the
// client and every tuning number in one block.
import type { HeroSkill } from "./herolife.js";

export type VillagerTrait = "brave" | "greedy" | "devout" | "gossip";
export const VILLAGER_TRAITS: VillagerTrait[] = ["brave", "greedy", "devout", "gossip"];
export const TRAIT_LABEL: Record<VillagerTrait, string> = { brave: "Brave", greedy: "Greedy", devout: "Devout", gossip: "Gossip" };
export const TRAIT_HELP: Record<VillagerTrait, string> = {
  brave: "Respects a hero who fights. Joins your fights nearby once Devoted.",
  greedy: "Gold moves them more than goods. Holds a failed errand against you.",
  devout: "Cares for the Church: glad when one is built, hurt when one falls.",
  gossip: "Tells the neighbours what you did, good or bad.",
};

export type VillageRequestKind = "fetch" | "hunt" | "clearCamp" | "repair";
export type VillageRewardKind = "gold" | "goods" | "skill";

// ---- tuning (one block) ----
export const VILLAGE = {
  NAMED_MAX: 8,
  OPINION_MIN: -100,
  OPINION_MAX: 100,
  REASONS_KEPT: 3,
  // Gifts (one counted per villager per game day).
  GIFT_GOLD: 10,
  GIFT_GOLD_OPINION: 6,
  GIFT_GOODS_QTY: 3,
  GIFT_GOODS_OPINION: 5,
  // Rescue: the hero kills a hostile attacking them or within RESCUE_RANGE tiles of them (once a day each).
  RESCUE_RANGE_TILES: 4,
  RESCUE_OPINION: 12,
  // Brave: hero kills within BRAVE_KILL_RANGE tiles, capped per day.
  BRAVE_KILL_RANGE_TILES: 8,
  BRAVE_KILL_OPINION: 2,
  BRAVE_KILL_DAY_CAP: 6,
  // Losses. A hero within HERO_NEAR_TILES halves a building loss and softens a family death.
  HOUSE_LOST_OPINION: -10,
  WORK_LOST_OPINION: -6,
  HERO_NEAR_TILES: 15,
  FAMILY_DEATH_OPINION: -8,
  FAMILY_DEATH_NEAR_OPINION: -3,
  MOURNING_DAYS: 1,
  // Devout.
  CHURCH_BUILT_OPINION: 10,
  CHURCH_LOST_OPINION: -12,
  // Requests.
  REQUEST_DONE_OPINION: 20,
  REQUEST_DONE_BRAVE_BONUS: 5,
  REQUEST_FAIL_OPINION: -15,
  REQUEST_GIVE_UP_OPINION: -12,
  REQUEST_DECLINE_OPINION: -3,
  REQUEST_IGNORE_OPINION: -6,
  // Trait weights.
  BRAVE_RESCUE_MULT: 1.5,
  BRAVE_HUNT_FAIL_MULT: 1.5,
  GREEDY_GOLD_MULT: 2,
  GREEDY_GOODS_MULT: 0.5,
  GREEDY_FETCH_FAIL_MULT: 1.5,
  DEVOUT_GOLD_MULT: 0.5,
  // Gossip: a deed moving a gossip's opinion by GOSSIP_MIN+ is passed on at GOSSIP_SHARE to the GOSSIP_FRIENDS nearest.
  GOSSIP_MIN: 4,
  GOSSIP_SHARE: 0.4,
  GOSSIP_FRIENDS: 3,
  // Daily drift toward 0 (at dawn).
  DRIFT_PER_DAY: 1,
  // Words.
  DEVOTED_AT: 60,
  FRIENDLY_AT: 20,
  WARY_BELOW: -20,
  RESENTFUL_AT: -60,
  // Behaviour thresholds.
  AVOID_AT: -40,
  AVOID_RANGE_TILES: 3,
  AVOID_STEP_TILES: 4,
  JOIN_AT: 60,
  JOIN_RANGE_TILES: 10,
  JOIN_FIGHT_RANGE_TILES: 6,
  JOIN_SECONDS: 45,
  LEAVE_AT: -75,
  LEAVE_DAYS: 3,
  // Greetings.
  GREET_RANGE_TILES: 3,
  GREET_COOLDOWN_SECONDS: 60,
  BUBBLE_SECONDS: 4,
  // Requests.
  REQUEST_MAX: 3,
  REQUEST_CHANCE: 0.6,
  REQUEST_MIN_OPINION: -40,
  REQUEST_COOLDOWN_DAYS: 3,
  REQUEST_OFFER_DAYS: 2,
  REQUEST_DONE_KEPT: 8,
  HUNT_RANGE_TILES: 30,
  HUNT_KILLS: 3,
  CAMP_RANGE_TILES: 45,
  SKILL_REWARD_XP: 25,
} as const;

export const REQUEST_DAYS: Record<VillageRequestKind, number> = { fetch: 3, hunt: 3, clearCamp: 5, repair: 3 };
export const REQUEST_GOLD: Record<VillageRequestKind, number> = { fetch: 15, hunt: 25, clearCamp: 40, repair: 10 };
// Fetch errands: what is asked for and how much ("stock" goods come from the hero's pack first, then the stores;
// "item" goods are crafted items in the stores).
export const FETCH_GOODS: { good: string; qty: number; label: string; from: "stock" | "item" }[] = [
  { good: "wood", qty: 10, label: "wood", from: "stock" },
  { good: "grain", qty: 8, label: "grain", from: "stock" },
  { good: "meat", qty: 5, label: "meat", from: "stock" },
  { good: "fruit", qty: 6, label: "fruit", from: "stock" },
  { good: "clothes", qty: 2, label: "cloth", from: "stock" },
  { good: "bread", qty: 3, label: "bread", from: "item" },
];
// The goods a "goods" reward puts in the stores.
export const REWARD_GOODS: { good: "fruit" | "meat" | "grain"; qty: number }[] = [
  { good: "fruit", qty: 6 },
  { good: "meat", qty: 6 },
  { good: "grain", qty: 8 },
];
// The hero skill a "skill" reward teaches, by the villager's job (work type word in its role label); speech otherwise.
export const JOB_SKILL: [RegExp, HeroSkill][] = [
  [/wood|lumber/i, "woodcutting"], [/mine|quarr|miner/i, "mining"], [/farm/i, "farming"], [/hunt/i, "hunting"],
  [/build|carpent/i, "building"], [/smith/i, "smithing"], [/bak/i, "baking"], [/mill/i, "milling"], [/fish/i, "fishing"],
];

export type OpinionWord = "Devoted" | "Friendly" | "Neutral" | "Wary" | "Resentful";
export function opinionWord(op: number): OpinionWord {
  if (op >= VILLAGE.DEVOTED_AT) return "Devoted";
  if (op >= VILLAGE.FRIENDLY_AT) return "Friendly";
  if (op > VILLAGE.WARY_BELOW) return "Neutral";
  if (op > VILLAGE.RESENTFUL_AT) return "Wary";
  return "Resentful";
}

// The person card's section (WorkTabRow.village).
export interface VillagerView {
  trait: VillagerTrait;
  opinion: number;
  word: OpinionWord;
  // Newest first: "+12 you saved them from raiders".
  reasons: string[];
  // A short line about their open request, if any.
  request?: string;
  mourning?: boolean;
}

// Greeting bubbles over your villagers (HeroLifeSnapshot.villageBubbles).
export interface VillageBubble {
  id: string;
  text: string;
}
