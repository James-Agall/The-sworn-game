// Building data shared by the server and the client (QUEUE item 5, stage 1: placement costs).
// BUILD_COSTS is the one definition of what placing a new building (level 1) or ground tile costs: the
// server's placementCost reads it through the named constants in server/src/constants.ts, and the
// client builds its build-tool cost text from it. Upgrade costs (House tiers, Stables / Keep / Tower /
// Town Center levels) are still server-only, in constants.ts.
import { TileType } from "./protocol.js";

export type BuildCost = Partial<Record<"wood" | "rock" | "iron" | "tools" | "wool" | "gold", number>>;

const CRAFT_BUILDING: BuildCost = { wood: 10, iron: 5 };
const FOOD_HUT: BuildCost = { wood: 15 };
const SHOP: BuildCost = { wood: 15 };

export const BUILD_COSTS = {
  [TileType.CityWatch]:{wood:30,rock:45,iron:8},
  [TileType.Prison]: { wood: 20, rock: 40 },
  // Walls & gates (2026-10-23): walls 3x their old 1 wood / 1 rock.
  [TileType.Wall]: { wood: 3 },
  [TileType.StoneWall]: { rock: 3 },
  [TileType.Gate]: { wood: 10, rock: 5 },
  [TileType.Rampart]: { rock: 12, wood: 3 },
  [TileType.WallLadder]: { wood: 6 },
  [TileType.LargeGateH]: { rock: 24, wood: 20, iron: 8 },
  [TileType.LargeGateV]: { rock: 24, wood: 20, iron: 8 },
  [TileType.WideBridgeH]: { wood: 40, iron: 16 },
  [TileType.WideBridgeV]: { wood: 40, iron: 16 },
  // Modular building phase 1 (2026-11-09, shared/src/structures.ts): room pieces.
  [TileType.WoodDoor]: { wood: 5 },
  [TileType.StoneDoor]: { wood: 2, rock: 4 },
  [TileType.WoodWindow]: { wood: 4 },
  [TileType.StoneWindow]: { rock: 4 },
  [TileType.WoodFloor]: { wood: 1 },
  [TileType.StoneFloor]: { rock: 1 },
  [TileType.Bed]: { wood: 6 },
  // Modular building phase 2 (shared/src/rooms.ts): furniture.
  [TileType.Table]: { wood: 4 },
  [TileType.Chair]: { wood: 2 },
  [TileType.Chest]: { wood: 4 },
  [TileType.Shelf]: { wood: 3 },
  [TileType.Hearth]: { rock: 8 },
  [TileType.Lamp]: { wood: 1, iron: 1 },
  [TileType.Rug]: { wool: 4 },
  [TileType.Workbench]: { wood: 6 },
  [TileType.Statue]: { rock: 12 },
  [TileType.WeaponRack]: { wood: 4, iron: 1 },
  // Gap closure G1: 2-tile pieces cost as one piece.
  [TileType.LongTable]: { wood: 7 },
  [TileType.Wardrobe]: { wood: 6 },
  [TileType.MedicineChest]: { wood: 5 },
  // Moats & drawbridges (phase H): a drawbridge goes on a moat tile. Phase I: moat 1 -> 4 wood (it never
  // breaks and mobs never target it, so it must not undercut a 3-wood wall).
  [TileType.Moat]: { wood: 4 },
  [TileType.Drawbridge]: { wood: 25, iron: 10 },
  // Q3.0g: per water tile of the span (a 3-tile stream crossing in wood: 15 wood).
  [TileType.RiverBridge]: { wood: 5 },
  [TileType.StoneBridge]: { rock: 6, wood: 2 },
  // Gap closure G8: a yard fence piece of an animal-house blueprint (the settlement / camp fence prop, now buildable).
  [TileType.PropFence]: { wood: 2 },
  // Animal paddocks (2026-11-18): the 1-tile gate in a fence line.
  [TileType.FenceGate]: { wood: 4 },
  [TileType.Road]: { rock: 1 },
  [TileType.CobbleRoad]: { rock: 2 },
  [TileType.KnightPost]: { iron: 10, rock: 5 },
  [TileType.ArcherPost]: { wood: 10 },
  [TileType.MilitiaPost]: { wood: 5, iron: 5 },
  [TileType.Stables]: { wood: 20, rock: 10, iron: 10 },
  [TileType.SiegeWorkshop]: { wood: 30, iron: 15, rock: 15 },
  [TileType.Tower]: { wood: 20, rock: 15 },
  // 2026-11-29 (James): a stone keep costs mostly stone (was wood 60, rock 40).
  [TileType.Keep]: { wood: 30, rock: 90, iron: 20 },
  [TileType.TownCenter]: { wood: 60, rock: 30, iron: 20 },
  // Houses got costlier with barracks housing (2026-10-29): 10 wood -> 20 wood + 5 rock.
  [TileType.House]: { wood: 20, rock: 5 },
  [TileType.BarnPost]: { wood: 15 },
  // 2x2 pastures (2026-10-30): were free as 1x1s; the four-tile paddock needs fencing. Upgrades stay free.
  [TileType.Pasture]: { wood: 10 },
  [TileType.WoolFarm]: { wood: 10 },
  // Pig Pasture and the 2x2 Orchard (2026-11-06): the same fencing as the 2x2 pastures.
  [TileType.PigPasture]: { wood: 10 },
  [TileType.Orchard]: { wood: 10 },
  [TileType.ChurchPost]: { wood: 60, rock: 40, gold: 25 },
  [TileType.WardStone]: { wood: 20, tools: 10 },
  [TileType.BuildersGuild]: { wood: 15 },
  [TileType.HunterHut]: FOOD_HUT,
  [TileType.ForagerHut]: FOOD_HUT,
  [TileType.Market]: SHOP,
  [TileType.GoldShop]: SHOP,
  [TileType.Tavern]: { wood: 20, rock: 10 },
  [TileType.TailorShop]: CRAFT_BUILDING,
  // One furnace (2026-11-19): a stone forge round the bronze anvil, no iron (the Blacksmith comes before any iron ore:
  // Mine L2 needs its bronze pickaxe). The old CRAFT_BUILDING cost (wood + iron) under COLONY_UNLOCK_ALL.
  [TileType.Blacksmith]: { wood: 10, rock: 8 },
  [TileType.LuxuryWorkshop]: CRAFT_BUILDING,
  [TileType.Brewery]: CRAFT_BUILDING,
  // Progression tree phase 3: the metal chain's stations.
  [TileType.CharcoalBurner]: { wood: 15, rock: 5 },
  // Clay pit and pottery: 8 bricks in store (a gate) stand in for 10 of the Bloomery's rock.
  [TileType.Bloomery]: { wood: 10, rock: 15 },
  // Phase 4: food.
  [TileType.Mill]: { wood: 20, rock: 10 },
  [TileType.Bakery]: { wood: 10, rock: 8 },
  // Clay pit and pottery.
  [TileType.ClayPit]: { wood: 10 },
  [TileType.Kiln]: { wood: 10, rock: 10 },
  // Deep mines: sunk on their deposits (an upgrade costs the build cost again x the new level).
  [TileType.CoalMine]: { wood: 15, rock: 5 },
  [TileType.CopperMine]: { wood: 15, rock: 10 },
  [TileType.TinMine]: { wood: 15, rock: 10 },
  // Agriculture extras (shared/src/agri.ts; an upgrade costs the build cost again x the new level).
  [TileType.SaltWorks]: { wood: 12, rock: 6 },
  [TileType.Smokehouse]: { wood: 15, rock: 5 },
  [TileType.Dairy]: { wood: 15, rock: 8 },
  [TileType.Cellar]: { wood: 10, rock: 20 },
  // Industry extras (shared/src/industry.ts; an upgrade costs the build cost again x the new level).
  [TileType.Foundry]: { wood: 15, rock: 15 },
  [TileType.CarpentersShop]: { wood: 20 }, [TileType.MasonsYard]: { wood: 20, rock: 10 },
  [TileType.StampMill]: { wood: 25, rock: 10, iron: 4 },
  [TileType.Dock]: { wood: 25, rock: 5 }, [TileType.Shipyard]: { wood: 60, rock: 20, iron: 10 },
  // Q4c.10: dear, for it opens a river to every ship.
  [TileType.RiverLock]: { wood: 120, rock: 200, iron: 30 },
  [TileType.Glassworks]: { wood: 15, rock: 20 },
  [TileType.Mint]: { wood: 10, rock: 25, iron: 6 },
  [TileType.LimeQuarry]: { wood: 15, rock: 5 },
  [TileType.GoldMine]: { wood: 15, rock: 10 },
  [TileType.LeadMine]: { wood: 15, rock: 10 },
  // Stardew phase 5d: animal houses (an upgrade costs the build cost again x the new level).
  [TileType.ChickenCoop]: { wood: 15, rock: 5 },
  [TileType.LivestockBarn]: { wood: 30, rock: 10 },
  [TileType.PigSty]: { wood: 20, rock: 5 },
  [TileType.SheepPen]: { wood: 20 },
} satisfies Partial<Record<TileType, BuildCost>>;

// A Blacksmith stops crafting tools while the stock holds this many (server constants.ts; client tool text).
export const BLACKSMITH_TOOLS_STOCK_CAP = 30;

// "10 wood + 5 rock" ("Free" for a tile with no entry).
export function buildCostText(tile: TileType): string {
  const cost: BuildCost = (BUILD_COSTS as Partial<Record<TileType, BuildCost>>)[tile] ?? {};
  const parts = Object.entries(cost).map(([key, amount]) => `${amount} ${key}`);
  return parts.length > 0 ? parts.join(" + ") : "Free";
}

// ---- Multi-tile footprints (2026-10-30) ----
// A building listed here covers w x h tiles. Its anchor is the TOP-LEFT tile (the tile the player places /
// clicks with the build tool), which holds the building's own TileType and every per-building record
// (level, HP, workers, clan); the other tiles hold TileType.BuildingPart. A building of such a type
// without its part tiles is a legacy 1x1 (saves from before footprints), which keeps working as before.
// The footprint is derived from the tiles alone (no extra snapshot / save field): see footprintAnchorOf.
export interface Footprint {
  w: number;
  h: number;
}
export const FOOTPRINT_BY_TILE: Partial<Record<TileType, Footprint>> = {
  [TileType.CityWatch]:{w:2,h:2},
  [TileType.Prison]: { w: 2, h: 2 },
  [TileType.Keep]: {w:5,h:5},
  [TileType.SiteKeep]: {w:5,h:5},
  [TileType.RuinedKeep]: {w:5,h:5},
  [TileType.KnightPost]: {w:3,h:3},
  [TileType.CastleLevel2]: {w:3,h:3},
  [TileType.CastleLevel3]: {w:3,h:3},
  [TileType.Pasture]: { w: 2, h: 2 },
  [TileType.WoolFarm]: { w: 2, h: 2 },
  // 2026-11-06: Pig Pasture, and Orchards 4x the area (2x2, like the pastures; old saves' orchards stay 1x1, x1).
  [TileType.PigPasture]: { w: 2, h: 2 },
  [TileType.Orchard]: { w: 2, h: 2 },
};

// ---- Pasture animals (2026-11-06): the balance numbers for every pasture, in one place ----
// Per footprint tile per farmhand cycle (FARMHAND_CYCLE_DAYS; a complete 2x2 yields x4, a legacy 1x1 x1). The old
// meat Pasture gave 90 meat + 1 hide a cycle per tile; now every pasture gives more meat than that:
//  - Cow Pasture (TileType.Pasture; old saves' pastures are cows): meat + hide.
//  - Pig Pasture: the most meat, no hide.
//  - Sheep Pasture (TileType.WoolFarm): wool as before (the Tailor's input) + meat.
// ---- Food balance (2026-11-06): every food producer except hunting and foraging ----
// Applied in one place each: FOOD_OUTPUT_MULT to grain per harvest (server constants FARM_YIELD_PER_HARVEST) and to
// every food farmhand batch (orchard fruit, pasture meat / hide / wool: colonists.ts updateFarmhand);
// FOOD_TIME_MULT to the crop grow time (FARM_GROW_TICKS) and to the food farms' farmhand cycle
// (economy.ts effectiveFarmhandCycleTicks). Hemp, hunters, foragers and the hero's own gathering are unchanged.
export const FOOD_OUTPUT_MULT = 0.5;
export const FOOD_TIME_MULT = 2;

// ---- Farm labour (2026-11-06): fields have no workers of their own ----
// Farm Plots (grain) and Hemp Fields are tended by the farmers of a staffed Barn within BARN_FIELD_RADIUS_TILES
// (Chebyshev). A Barn employs BARN_FIELD_SHARES_BY_LEVEL[level - 1] farmers and each keeps FIELDS_PER_FARMER fields
// productive, so a Barn with N farmers tends at most N x FIELDS_PER_FARMER fields (the nearest first). A field with
// no such Barn ("No barn in range", or every Barn in range already full) does not grow.
export const BARN_FIELD_RADIUS_TILES = 8;
export const BARN_FIELD_SHARES_BY_LEVEL = [2, 3, 4];
export const FIELDS_PER_FARMER = 4;
// Crafting plan step 1 (2026-12-10): a Barn employs this many full-time farmers at any level; free villagers are
// called in to the growing zones at planting and harvest (server work.ts). Old fields keep their capacity
// (BARN_FIELD_SHARES_BY_LEVEL x FIELDS_PER_FARMER while the Barn is staffed).
export const BARN_FULLTIME_FARMERS = 1;

export interface PastureYield {
  meat: number;
  wool?: number;
  hide?: number;
}
export const PASTURE_YIELDS: Partial<Record<TileType, PastureYield>> = {
  [TileType.Pasture]: { meat: 120, hide: 1 },
  [TileType.PigPasture]: { meat: 160 },
  [TileType.WoolFarm]: { meat: 100, wool: 90 },
};
// Largest w / h in FOOTPRINT_BY_TILE (bounds the anchor search).
export const FOOTPRINT_MAX_SIDE = 5;
const ONE_BY_ONE: Footprint = { w: 1, h: 1 };

// The footprint a NEW placement of `tile` takes (1x1 for ordinary buildings).
export function footprintOf(tile: number): Footprint {
  return FOOTPRINT_BY_TILE[tile as TileType] ?? ONE_BY_ONE;
}

// Offsets of the part tiles (every tile of the block but the anchor's).
export function footprintPartOffsets(fp: Footprint): [number, number][] {
  const out: [number, number][] = [];
  for (let dy = 0; dy < fp.h; dy++) for (let dx = 0; dx < fp.w; dx++) if (dx || dy) out.push([dx, dy]);
  return out;
}

// tileAt returns -1 (or anything but BuildingPart) off the map.
export type TileAt = (x: number, y: number) => number;

// True when every part tile of the fp block anchored at (x, y) is a BuildingPart.
export function hasFootprintParts(tileAt: TileAt, x: number, y: number, fp: Footprint): boolean {
  if (fp.w === 1 && fp.h === 1) return false;
  for (const [dx, dy] of footprintPartOffsets(fp)) if (tileAt(x + dx, y + dy) !== TileType.BuildingPart) return false;
  return true;
}

// The footprint the building at anchor (x, y) actually covers: its type's footprint when its part tiles
// are all there, else 1x1 (a legacy building). `sizeAt` gives the footprint of the type at a tile (for a
// construction site: of the building it will become), or null.
export function placedFootprintAt(tileAt: TileAt, sizeAt: (x: number, y: number) => Footprint | null, x: number, y: number): Footprint {
  const fp = sizeAt(x, y);
  if(fp&&hasFootprintParts(tileAt,x,y,fp))return fp;
  // Preserve earlier 3x3 keeps when neighbouring buildings prevent a safe expansion.
  if(fp?.w===5&&hasFootprintParts(tileAt,x,y,{w:3,h:3}))return {w:3,h:3};
  return ONE_BY_ONE;
}

// The anchor of the BuildingPart at (x, y): the tile up / left of it whose complete block covers it (a part
// belongs to exactly one block: blocks never overlap and are stamped / cleared whole). null for an orphan.
export function footprintAnchorOf(
  tileAt: TileAt,
  sizeAt: (x: number, y: number) => Footprint | null,
  x: number,
  y: number
): { x: number; y: number } | null {
  for (let dy = 0; dy < FOOTPRINT_MAX_SIDE; dy++) {
    for (let dx = 0; dx < FOOTPRINT_MAX_SIDE; dx++) {
      if (!dx && !dy) continue;
      const ax = x - dx;
      const ay = y - dy;
      if (tileAt(ax, ay) === TileType.BuildingPart) continue;
      const fp = placedFootprintAt(tileAt,sizeAt,ax,ay);
      if (dx < fp.w && dy < fp.h && fp.w*fp.h>1) return { x: ax, y: ay };
    }
  }
  return null;
}
