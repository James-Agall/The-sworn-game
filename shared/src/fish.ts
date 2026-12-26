// Q7.4: fish. A river, a lake and the sea each have their own, which change with the season and sell at different prices.
// Shared: server/src/fishing.ts (the hero, the Dock, the fishing boats, selling), the client's labels and guide.
export type FishWater = "river" | "lake" | "sea";
export type FishId =
  | "trout" | "grayling" | "salmon" | "sturgeon"
  | "perch" | "carp" | "pike" | "goldenCarp"
  | "mackerel" | "herring" | "cod" | "tunny";
// seasons: 0 spring .. 3 winter. price: gold for one in a town by its own water, before the town's own mood for it.
export interface FishDef { label: string; water: FishWater; seasons: readonly number[]; price: number; food: number; rare?: true }
export const FISH: Record<FishId, FishDef> = {
  trout: { label: "Trout", water: "river", seasons: [0, 1], price: 2, food: 1 },
  salmon: { label: "Salmon", water: "river", seasons: [1, 2], price: 4, food: 1.5 },
  grayling: { label: "Grayling", water: "river", seasons: [2, 3], price: 2, food: 1 },
  sturgeon: { label: "Sturgeon (rare)", water: "river", seasons: [0, 1, 2, 3], price: 40, food: 4, rare: true },
  perch: { label: "Perch", water: "lake", seasons: [0, 1], price: 1.5, food: 1 },
  carp: { label: "Carp", water: "lake", seasons: [1, 2], price: 2.5, food: 1.2 },
  pike: { label: "Pike", water: "lake", seasons: [2, 3], price: 3, food: 1.5 },
  goldenCarp: { label: "Golden carp (rare)", water: "lake", seasons: [0, 1, 2, 3], price: 50, food: 2, rare: true },
  mackerel: { label: "Mackerel", water: "sea", seasons: [0, 1], price: 2, food: 1 },
  herring: { label: "Herring", water: "sea", seasons: [1, 2], price: 1.5, food: 1 },
  cod: { label: "Cod", water: "sea", seasons: [2, 3], price: 3, food: 1.5 },
  tunny: { label: "Tunny (rare)", water: "sea", seasons: [0, 1, 2, 3], price: 60, food: 5, rare: true },
};
export const FISH_IDS = Object.keys(FISH) as FishId[];
export const FISH_WATER_LABEL: Record<FishWater, string> = { river: "river", lake: "lake", sea: "sea" };
export const fishIn = (water: FishWater, season: number, rare = false): FishId[] => FISH_IDS.filter((f) => FISH[f].water === water && FISH[f].seasons.includes(season) && !!FISH[f].rare === rare);
// What swims onto the hook: `r` and `pick` are two dice (0 to 1), `rare` the chance of a rare one.
export function hookFish(water: FishWater, season: number, rare: number, r: number, pick: number): FishId {
  const list = fishIn(water, season, r < rare);
  return list[Math.min(list.length - 1, Math.floor(pick * list.length))];
}

// The hero's gear, best first. bite: seconds to wait for one (from, to); window: seconds to let go of E once it bites;
// rare: the chance that it is a rare one. The net is no game: hold on, and it comes up with two common ones.
export type FishGear = "rod" | "net" | "hand";
export const FISHING: Record<FishGear, { label: string; bite: readonly [number, number]; window: number; rare: number; amount: number }> = {
  rod: { label: "Fishing with a rod", bite: [7, 12], window: 1.2, rare: 0.05, amount: 1 },
  net: { label: "Casting a net", bite: [22, 22], window: 0, rare: 0, amount: 2 },
  hand: { label: "Fishing by hand", bite: [11, 17], window: 0.9, rare: 0.015, amount: 1 },
};
export const RARE_WINDOW = 0.75; // a rare fish pulls harder: this much of the time to let go
export const DOCK_RARE = 0.01, BOAT_RARE = 0.02;
