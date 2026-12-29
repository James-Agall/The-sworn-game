// Town ranks (F24, F25, FIXES-2026-12-28): Hamlet, Village, Town. A town rises when every goal of its next rank is met,
// and never falls back. Each rank opens buildings (`UNLOCKS`) and brings people looking for a home more often. The same
// goals make the list on the screen and the steward's advice. Every number here is meant to be tuned.
import { TileType } from "./protocol.js";

export const RANK_NAMES = ["Hamlet", "Village", "Town"] as const;
export type RankCount = "houses" | "field" | "soldiers" | "people" | "buildings" | "market";
export interface RankGoal { count: RankCount; target: number; label: string; hint: string }
// GOALS[n]: what makes a town of rank n one of rank n + 1.
export const RANK_GOALS: RankGoal[][] = [
  [
    { count: "houses", target: 3, label: "Build 3 houses", hint: "Cottages, from the Build tab: homes let more people live here" },
    { count: "field", target: 12, label: "Plant a farm (12 tiles sown)", hint: "Paint a growing zone from the Build tab, Zones, and put a farmer to work" },
    { count: "soldiers", target: 3, label: "Recruit 3 soldiers", hint: "Train them at a Militia Camp, or hire fighters in a tavern" },
    { count: "people", target: 14, label: "14 people in town", hint: "Take in the people who come to the edge of town looking for a home" },
  ],
  [
    { count: "people", target: 30, label: "30 people in town", hint: "Homes and full stores: then people come, and stay" },
    { count: "houses", target: 8, label: "8 houses", hint: "Cottages, from the Build tab" },
    { count: "buildings", target: 20, label: "20 buildings of any kind", hint: "Workshops, stores, houses: walls and furniture do not count" },
    { count: "soldiers", target: 12, label: "12 soldiers", hint: "More barracks, or men from the taverns" },
    { count: "market", target: 1, label: "Build a Bazaar", hint: "Trade brings gold: it pays the soldiers" },
  ],
];
// Buildings that need the town to be of a rank (beside what progression.ts asks). James chose an early Keep: not here.
export const RANK_UNLOCKS: Partial<Record<TileType, number>> = {
  [TileType.Blacksmith]: 1, [TileType.Market]: 1, [TileType.Tavern]: 1, [TileType.Stables]: 1, [TileType.KnightPost]: 1,
  [TileType.SiegeWorkshop]: 2, [TileType.LuxuryWorkshop]: 2, [TileType.GoldShop]: 2, [TileType.Glassworks]: 2, [TileType.Mint]: 2,
};
// F22: the first stage is for people, homes and food: raising a building to a higher level waits for this rank.
export const RANK_UPGRADES = 1;
// Days between people looking for a home are shortened to this share, and two come together this often (newcomers.ts).
export const RANK_NEWCOMERS = [{ gap: 1, pair: 0.3 }, { gap: 0.6, pair: 0.45 }, { gap: 0.4, pair: 0.6 }];

export interface RankView {
  rank: number;
  // Goals of the next rank; none at the highest.
  goals: { label: string; hint: string; progress: number; target: number }[];
  // What the next rank opens, in names (upgrades too).
  opens: string[];
}
export const rankLine = (rank: number) => `a ${RANK_NAMES[rank]} (see your goals)`;
