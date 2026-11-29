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
  // Spread: a deed moving someone's opinion by SPREAD_MIN+ reaches their friends at FRIEND_SHARE (a gossip: GOSSIP_SHARE,
  // and also its GOSSIP_EXTRA nearest neighbours) and their rivals inverted at RIVAL_SHARE. Never re-spread.
  SPREAD_MIN: 4,
  FRIEND_SHARE: 0.25,
  GOSSIP_SHARE: 0.4,
  GOSSIP_EXTRA: 3,
  RIVAL_SHARE: 0.15,
  // Relationships (Person.village.bonds: [colonist id, -100..100], at most BOND_SLOTS kept, the weakest dropped).
  BOND_SLOTS: 8,
  BOND_MAX: 100,
  FRIENDS_MAX: 3,
  RIVALS_MAX: 2,
  FRIEND_AT: 40,
  RIVAL_AT: -30,
  // The slow pass: each villager once per RELATION_PASS_SECONDS (about a game hour), spread over the seconds.
  RELATION_PASS_SECONDS: 23,
  // Per pass: sharing a home / a workplace / standing within BOND_NEAR_TILES (times the traits' pair factor).
  BOND_HOME: 1,
  BOND_WORK: 1,
  BOND_NEAR: 0.5,
  BOND_NEAR_TILES: 4,
  // Events: fought side by side (a kill with them within BOND_SIDE_RANGE_TILES); one took the other's job.
  BOND_SIDE_BY_SIDE: 12,
  BOND_SIDE_RANGE_TILES: 5,
  BOND_JOB_RIVAL: -20,
  BOND_DECAY_PER_DAY: 1,
  // Grief for a friend (family uses FAMILY_DEATH_*).
  FRIEND_DEATH_OPINION: -4,
  FRIEND_DEATH_NEAR_OPINION: -1,
  // Colony happiness: up to FRIENDS_HAPPY_MAX points x the share of people with a friend within FRIEND_NEAR_TILES.
  FRIENDS_HAPPY_MAX: 4,
  FRIEND_NEAR_TILES: 12,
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

// How two traits get on when they share a home / a job / a street (negative: they grate, and drift toward rivalry).
export function pairFactor(a: VillagerTrait, b: VillagerTrait): number {
  if (a === "greedy" && b === "greedy") return -0.5;
  if (a === b) return 1.5;
  const k = [a, b].sort().join("+");
  if (k === "devout+gossip" || k === "devout+greedy") return 0.3;
  return 1;
}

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
  // Relationships (names; ids for the person card's links).
  family?: PersonLink[];
  friends?: PersonLink[];
  rivals?: PersonLink[];
}
export interface PersonLink {
  id: string;
  name: string;
  // Family: "parent" / "child" / "sibling" / "partner" / "spouse"; friends / rivals: the bond (-100..100).
  rel?: string;
}
// The person card's detail for one person (WorkTabSnapshot.card), for anyone of the clan (soldiers, children too).
export interface PersonCardView {
  id: string;
  name: string;
  village?: VillagerView;
}

// Greeting bubbles over your villagers (HeroLifeSnapshot.villageBubbles).
export interface VillageBubble {
  id: string;
  text: string;
}
