// Modular building phase 3 (2026-11-09, docs/colony2d/PLAN-rimworld-stardew.md): zones, shared by the server
// (server/src/zones.ts: tiles, crops, piles, jobs, saves) and the client (Zones tab, overlays, zone list).
//
// A ZONE is a painted set of tiles owned by a clan: GROWING (a crop: tilled, sown, tended, harvested tile by tile),
// STOCKPILE (storage with filters: haulers bring loose goods to it), HOME (idle villagers wander there) and ANIMAL (a
// placeholder for phase 5d, no logic yet). A tile is in at most one zone. Zones are not tiles: they live beside the
// tile layer (no setTile, no chunk versions, no diff log), saved as run-length tile lists.
export type ZoneKind = "growing" | "stockpile" | "home" | "animal" | "watch" | "orchard";
export const ZONE_KINDS: readonly ZoneKind[] = ["growing", "stockpile", "home", "animal", "watch", "orchard"];
export const ZONE_KIND_LABEL: Record<ZoneKind, string> = { growing: "Growing zone", stockpile: "Stockpile", home: "Home area", animal: "Animal area", orchard: "Orchard", watch: "Watch patrol" };
// Overlay colours (0xRRGGBB).
export const ZONE_KIND_COLOR: Record<ZoneKind, number> = { growing: 0x6fcf4f, stockpile: 0xe0b040, home: 0x4fa8e0, animal: 0xc070d0, orchard: 0xb4ab42, watch: 0x849aae };

// ---- crops (yields / times: server/src/constants.ts ZONE_* from the Farm Plot / Hemp Field numbers) ----
// Agriculture extras: hops (shared/src/agri.ts HOPS_PER_TILE) go straight into the stores as an item (no loose pile).
// Hero's garden (FARMING-2026-11-30.md): rare crops grow only in the hero's own plots (never in growing zones); their
// seeds come from caves, ruins, bandit camps and traders, and their produce (an item, graded 1-3) is cooked into dishes.
export type CropId = "wheat" | "hemp" | "hops" | "goldenBeet" | "saffron" | "honeyMelon" | "peas" | "turnip" | "pumpkin";
export const CROPS: readonly CropId[] = ["wheat", "hemp", "hops", "goldenBeet", "saffron", "honeyMelon", "peas", "turnip", "pumpkin"];
// Q7.8 crop rotation: a tile that bore another crop last time gives this much more. A growing zone set to rotate sows
// every other time the first of these that is in season (its own crop when none is).
export const ROTATION_YIELD = 1.25;
export const ROTATION_CROPS: readonly CropId[] = ["peas", "turnip", "pumpkin", "hemp", "wheat"];
export const RARE_CROPS: readonly CropId[] = ["goldenBeet", "saffron", "honeyMelon"];
export const isRareCrop = (c: CropId) => RARE_CROPS.includes(c);
export const CROP_LABEL: Record<CropId, string> = {
  wheat: "Wheat (grain)", hemp: "Hemp (cloth)", hops: "Hops (ale)", goldenBeet: "Golden beet (rare)", saffron: "Saffron crocus (rare)",
  honeyMelon: "Honey melon (rare)", peas: "Peas (spring)", turnip: "Turnips (autumn)", pumpkin: "Pumpkins (late summer, autumn)",
};
// Stock resource each crop yields (null: an item, see CROP_ITEM).
export const CROP_RESOURCE: Record<CropId, "grain" | "cotton" | null> = { wheat: "grain", hemp: "cotton", hops: null, goldenBeet: null, saffron: null, honeyMelon: null, peas: null, turnip: null, pumpkin: null };
export const CROP_ITEM: Partial<Record<CropId, "hops" | "goldenBeet" | "saffron" | "honeyMelon" | "peas" | "turnip" | "pumpkin">> = { peas: "peas", turnip: "turnip", pumpkin: "pumpkin", hops: "hops", goldenBeet: "goldenBeet", saffron: "saffron", honeyMelon: "honeyMelon" };

// Per growing tile. Stage 0 untilled (no state stored), 1 tilled, 2 sown, 3 growing, 4 ripe.
export const CropStage = { Untilled: 0, Tilled: 1, Sown: 2, Growing: 3, Ripe: 4 } as const;
// Fraction of the grow time a sown tile reads as "sown" before "growing".
export const CROP_SOWN_FRACTION = 1 / 3;

// ---- stockpile filters ----
export type StockCategory = "food" | "wood" | "stone" | "ore" | "metal" | "cloth" | "tools" | "weapons" | "armour" | "other";
export const STOCK_CATEGORIES: readonly StockCategory[] = ["food", "wood", "stone", "ore", "metal", "cloth", "tools", "weapons", "armour", "other"];
export const STOCK_CATEGORY_LABEL: Record<StockCategory, string> = {
  food: "Food", wood: "Wood", stone: "Stone", ore: "Ore", metal: "Metal", cloth: "Cloth", tools: "Tools", weapons: "Weapons",
  armour: "Armour", other: "Other goods",
};
// The category of each stock resource (metal / weapons / armour are items and gear: no loose goods of theirs yet).
export const RESOURCE_CATEGORY: Record<string, StockCategory> = {
  grain: "food", meat: "food", fruit: "food", wood: "wood", rock: "stone", iron: "ore", wool: "cloth", cotton: "cloth",
  clothes: "cloth", tools: "tools", luxuryItems: "other", gold: "other", alcohol: "other",
};
// Loose goods on the wire / in saves: an index into this list.
// Crop code bit (ZonesSnapshot.crops): sown with gaps, a thin patch.
export const THIN_CROP = 256;
export const PILE_RESOURCES = ["grain", "meat", "fruit", "wood", "rock", "iron", "wool", "cotton", "clothes", "tools", "luxuryItems", "gold", "alcohol"] as const;

// ---- Gap closure G2 (2026-11-10): stockpile capacity, overflow, tallies ----
// A stockpile holds STOCKPILE_CAPACITY_PER_TILE weight per tile (x STOCKPILE_STOREROOM_CAPACITY_MULT for a tile inside a
// storeroom room: shelves and chests). A unit of a good weighs STOCK_WEIGHT[res] (default 1). A hauler takes a load to
// the nearest stockpile whose filters take it AND that has room for it (loads already on their way count), carrying no
// more than fits; with none, to an own Barn (food / cloth) or a Town Center as before (stock, no tally). A load that no
// longer fits when it arrives goes into the stock untallied (as if left at the Town Center).
// Tally model: a stockpile's tally is what is physically stored there, a share of the clan stock. Once a second the
// clan's net outflow of each good (stock fell by more than the deliveries added) is taken from the stockpiles first,
// oldest stockpile (lowest id) first; and the tallies of a good never add up to more than the stock of it.
export const STOCKPILE_CAPACITY_PER_TILE = 40;
export const STOCKPILE_STOREROOM_CAPACITY_MULT = 1.5;
// Clay pit and pottery: clay pots kept in the clan's store (storage jars) raise every stockpile's capacity by
// STOCKPILE_POT_BONUS_PER_POT each, up to STOCKPILE_POT_BONUS_MAX.
export const STOCKPILE_POT_BONUS_PER_POT = 0.01;
export const STOCKPILE_POT_BONUS_MAX = 0.25;
export const STOCK_WEIGHT: Partial<Record<string, number>> = { gold: 0.1, luxuryItems: 0.5 };
export function stockWeight(res: string): number {
  return STOCK_WEIGHT[res] ?? 1;
}

// Most tiles one zoneEdit may name (like a structure order) and how far from the hero / an own Town Center.
export const ZONE_EDIT_MAX_TILES = 400;
export const ZONE_EDIT_RANGE_TILES = 40;

// Client-only Zones tab tools (never sent as tiles).
export const ZONE_TOOL_WHEAT = 210;
export const ZONE_TOOL_HEMP = 211;
export const ZONE_TOOL_STOCKPILE = 212;
export const ZONE_TOOL_HOME = 213;
export const ZONE_TOOL_ANIMAL = 214;
export const ZONE_TOOL_ERASE = 215;
export const ZONE_TOOL_ORCHARD = 217;
export const ZONE_TOOL_WATCH = 216;
export const ZONE_TOOLS: readonly number[] = [ZONE_TOOL_WHEAT, ZONE_TOOL_HEMP, ZONE_TOOL_STOCKPILE, ZONE_TOOL_HOME, ZONE_TOOL_ANIMAL, ZONE_TOOL_ERASE, ZONE_TOOL_WATCH, ZONE_TOOL_ORCHARD];
export function isZoneTool(t: number): boolean {
  return t >= ZONE_TOOL_WHEAT && t <= ZONE_TOOL_ORCHARD;
}

// Run-length tile lists: [start, length, start, length, ...] over ascending tile indices.
export function rleEncode(sorted: readonly number[]): number[] {
  const out: number[] = [];
  for (let k = 0; k < sorted.length; ) {
    let n = 1;
    while (k + n < sorted.length && sorted[k + n] === sorted[k] + n) n++;
    out.push(sorted[k], n);
    k += n;
  }
  return out;
}
export function rleDecode(rle: readonly number[]): number[] {
  const out: number[] = [];
  for (let k = 0; k + 1 < rle.length; k += 2) for (let n = 0; n < rle[k + 1]; n++) out.push(rle[k] + n);
  return out;
}

// Snapshot (`zones`, resent when the clan's zones / crops / piles change).
export interface ZoneSnapshot {
  homePaused?: boolean;
  patrol?:import('./watch.js').WatchRoute;
  id: number;
  kind: ZoneKind;
  name: string;
  crop?: CropId;
  // Q7.8: every other sowing is another crop (ROTATION_CROPS).
  rotate?: boolean;
  filters?: StockCategory[];
  // RLE tile indices.
  tiles: number[];
  // Stockpiles: goods delivered here still in the stock, by resource.
  stored?: Record<string, number>;
  // Gap closure G2: stockpiles: capacity and the weight stored (the zone list's fill bar).
  capacity?: number;
  used?: number;
  // Animal paddocks (shared/src/animals.ts PADDOCK_*): an Animal area's fence state.
  paddock?: PaddockSnapshot;
}
export interface PaddockSnapshot {
  fenced: boolean;
  // Fenced: the enclosed ground (RLE) and its size; open: why (`why`) and size 0.
  area?: number[];
  size: number;
  why?: string;
  // Tiles the linked animals need (PADDOCK_TILES_PER_ANIMAL), how many animals are linked, mean grass 0-100, and the
  // bare (overgrazed) tiles (RLE).
  need: number;
  animals: number;
  grass: number;
  bare?: number[];
}
export interface ZonesSnapshot {
  zones: ZoneSnapshot[];
  // Crop tiles with a stage > 0 (zone tiles, then the clan's hero plots outside zones), flattened [tile, code, ...]: code =
  // stage (bits 0-2) | 8 if tended / watered | (a hero plot's own crop index + 1) << 4 (Stardew phase 5a).
  crops: number[];
  // Loose goods, flattened [tile, PILE_RESOURCES index, amount (floored), ...].
  piles: number[];
}
