// Build tool definitions: categories and the toolbar list (split out of main.ts, no behaviour change).
import { PRISON } from "@colony/shared/prison";
import {
  BARN_FIELD_SHARES_BY_LEVEL, BARN_FULLTIME_FARMERS, BARN_FIELD_RADIUS_TILES, BLACKSMITH_TOOLS_STOCK_CAP, buildCostText, FIELDS_PER_FARMER, FOOD_OUTPUT_MULT, PASTURE_YIELDS,
} from "@colony/shared/buildings";
import { TileType, VISION_RADIUS_TOWER } from "@colony/shared/protocol";
import {
  HOUSE_CAPACITY, HOUSE_SPECIES, PADDOCK_FENCE_HP, PADDOCK_GATE_HP, PADDOCK_GRAZE_FEED_SHARE, PADDOCK_MAX_TILES, SPECIES_LABEL, type HouseKind,
} from "@colony/shared/animals";
import { ROOM_TOOL_STONE, ROOM_TOOL_WOOD } from "@colony/shared/structures";
import { BLUEPRINT_TOOL } from "@colony/shared/buildingTemplates";
import { BRIDGE_BIG_RIVER_MAX_SPAN, BRIDGE_MAX_SPAN } from "@colony/shared/bridgePieces";
import {
  CROP_LABEL, ZONE_TOOL_ORCHARD, ZONE_TOOL_WATCH, ZONE_TOOL_ANIMAL, ZONE_TOOL_ERASE, ZONE_TOOL_HEMP, ZONE_TOOL_HOME, ZONE_TOOL_STOCKPILE, ZONE_TOOL_WHEAT,
  STOCKPILE_CAPACITY_PER_TILE, STOCKPILE_POT_BONUS_MAX, STOCKPILE_POT_BONUS_PER_POT, STOCKPILE_STOREROOM_CAPACITY_MULT,
} from "@colony/shared/zones";
import { CLAY_PIT_WATER_RADIUS_TILES, TABLEWARE_HAPPINESS, TABLEWARE_MIN } from "@colony/shared/progression";
import {
  ALE_HAPPINESS, CELLAR_SPOIL_CUT, IRON_PLOW_GROWTH_MULT, IRON_PLOW_YIELD_MULT, ORCHARD_YIELD_BY_AGE, SALT_WORKS_WATER_RADIUS_TILES, SPOIL_PER_DAY,
} from "@colony/shared/agri";
import {
  BRONZE_ARMOUR_FORGE_BRONZE, BRONZE_TOOL_SPEED, BRONZE_WEAPON_FORGE_BRONZE, STAMP_MILL_WATER_RADIUS_TILES, STEEL_FINE_TIER_BONUS,
  BOTTLED_ALE_BONUS, BOTTLES_MIN, GLAZED_WINDOWS_MIN, LEAD_GLAZE_GRADE_BONUS, MINT_COINS_PER_BATCH, MINT_GOLD_PER_COIN, JEWELLERY_LUXURIES
} from "@colony/shared/industry";
import {
  ROOM_BARRACKS_MIN_BEDS, ROOM_BEAUTY_POINTS, ROOM_WARMTH_AREA_TILES, ROOM_WARMTH_PER_HEARTH, ROOM_WARMTH_PER_LAMP, ROOM_WORKBENCH_MAX,
  ROOM_WORKBENCH_SPEED,
} from "@colony/shared/rooms";

function animalTool(tile: TileType, kind: HouseKind, label: string, extra: string): ToolDef {
  const species = HOUSE_SPECIES[kind].map((sp) => SPECIES_LABEL[sp].toLowerCase()).join(" / ");
  return {
    tile, label, key: "", category: "farming",
    cost: `${buildCostText(tile)} (upgradeable: ${HOUSE_CAPACITY[kind].join(" / ")} animals by level). Houses ${species}: buy them in its panel; needs feed (hay / grain) and water; an Animal Keeper post. ${extra}`,
  };
}
const ANIMAL_TOOLS: ToolDef[] = [
  animalTool(TileType.ChickenCoop, "coop", "Chicken Coop", "Eggs daily."),
  animalTool(TileType.LivestockBarn, "barn", "Cattle Barn", "Cows give milk daily (not the farming Barn). Horses live in the Stables."),
  animalTool(TileType.PigSty, "sty", "Pig Sty", "Pigs: the most meat when slaughtered."),
  animalTool(TileType.SheepPen, "pen", "Sheep Pen", "Wool every 3 days."),
  // Animal paddocks: fence an Animal area in (fences, a gate, walls or water all round, up to PADDOCK_MAX_TILES inside).
  {
    tile: TileType.PropFence, label: "Fence", key: "", category: "farming",
    cost: `${buildCostText(TileType.PropFence)} per piece, ${PADDOCK_FENCE_HP} HP. Drag lays a line. Close an Animal area in (fences, a Fence Gate, walls or water all round, up to ${PADDOCK_MAX_TILES} tiles inside) to make a paddock: nearby animals stay inside and graze it (up to ${Math.round(PADDOCK_GRAZE_FEED_SHARE * 100)}% of their feed)`,
  },
  {
    tile: TileType.FenceGate, label: "Fence Gate", key: "", category: "farming",
    cost: `${buildCostText(TileType.FenceGate)}, ${PADDOCK_GATE_HP} HP. A gate in a fence line: opens for your people, shut to monsters (lock it from its info panel)`,
  },
];

export type ToolCategory = "structure" | "blueprints" | "zones" | "combat" | "farming" | "industry" | "civic" | "trade" | "first";

export interface ToolDef {
  tile: TileType;
  label: string;
  key: string;
  cost: string;
  category: ToolCategory;
  // Modular building phase 1: how a drag paints (blueprint orders, placeStructure): a straight wall line, a
  // filled rectangle, or a room outline. Without it a tool places one tile per click as before.
  drag?: "line" | "rect" | "room";
  // Modular building phase 3: retired from new play (Farm Plot, Hemp Field): shown only in creative mode.
  legacy?: boolean;
}

// F22: what the first stage is about (soldiers, houses, farms and what they need), in one tab while the town is a Hamlet.
// Each tool stands in its own category as well.
export const FIRST_TOOLS = [TileType.House, ZONE_TOOL_WHEAT as TileType, TileType.MilitiaPost, TileType.LumberjackPost, TileType.HunterHut, TileType.ForagerHut, TileType.RockMinePost, ZONE_TOOL_STOCKPILE as TileType];
export const inCategory = (t: ToolDef, c: ToolCategory) => (c === "first" ? FIRST_TOOLS.includes(t.tile) : t.category === c);

// Break has no category of its own — it's pinned so it's always visible regardless of
// which category tab is active (see refreshToolbarVisibility).
export const TOOL_CATEGORIES: { key: ToolCategory; label: string }[] = [
  { key: "first", label: "First steps" },
  { key: "civic", label: "Town" },
  { key: "farming", label: "Food" },
  { key: "industry", label: "Workshops" },
  { key: "combat", label: "Defence" },
  { key: "trade", label: "Trade" },
  { key: "structure", label: "Walls and rooms" },
  { key: "blueprints", label: "Blueprints" },
  { key: "zones", label: "Fields and zones" },
];

// "Each batch: 240 meat + 2 hide" for a complete 2x2 pasture (x4 its per-tile PASTURE_YIELDS, x FOOD_OUTPUT_MULT).
function pastureYieldText(tile: TileType): string {
  const y = PASTURE_YIELDS[tile];
  if (!y) return "";
  const n = (v: number) => Math.round(v * 4 * FOOD_OUTPUT_MULT);
  const parts = [`${n(y.meat)} meat`, ...(y.wool ? [`${n(y.wool)} wool`] : []), ...(y.hide ? [`${n(y.hide)} hide`] : [])];
  return `Each batch: ${parts.join(" + ")}`;
}

// Esc (weapon ready): no build tool picked. Client-only, never sent; matches no tile and no toolbar button, so the
// toolbar highlights nothing and the ghost / cursor highlight stay hidden. A click places and demolishes nothing.
export const TOOL_NONE = -1 as TileType;

export const TOOLS: ToolDef[] = [
  // Modular building phase 1: walls are the Structure section's wall pieces (a drag paints a straight line).
  { tile: TileType.Wall, label: "Wood Wall", key: "1", cost: `${buildCostText(TileType.Wall)}. 200 HP. Drag paints a line`, category: "structure", drag: "line" },
  { tile: TileType.StoneWall, label: "Stone Wall", key: "2", cost: `${buildCostText(TileType.StoneWall)}. 900 HP. Drag paints a line`, category: "structure", drag: "line" },
  { tile: ROOM_TOOL_WOOD, label: "Wood Room", key: "", cost: `Drag a rectangle: wood wall outline (${buildCostText(TileType.Wall)} per tile). An enclosed room (up to 144 tiles inside, nothing but floor / beds) gets a roof`, category: "structure", drag: "room" },
  { tile: ROOM_TOOL_STONE, label: "Stone Room", key: "", cost: `Drag a rectangle: stone wall outline (${buildCostText(TileType.StoneWall)} per tile)`, category: "structure", drag: "room" },
  { tile: TileType.WoodDoor, label: "Wood Door", key: "", cost: `${buildCostText(TileType.WoodDoor)}. 160 HP. On ground or cut into a wall: opens for your people, shut to monsters until broken`, category: "structure" },
  { tile: TileType.StoneDoor, label: "Stone Door", key: "", cost: `${buildCostText(TileType.StoneDoor)}. 500 HP. Needs a Quarry`, category: "structure" },
  { tile: TileType.WoodWindow, label: "Wood Window", key: "", cost: `${buildCostText(TileType.WoodWindow)}. 120 HP. A wall piece (blocks like a wall); cut into a wall`, category: "structure", drag: "line" },
  { tile: TileType.StoneWindow, label: "Stone Window", key: "", cost: `${buildCostText(TileType.StoneWindow)}. 500 HP. Needs a Quarry`, category: "structure", drag: "line" },
  { tile: TileType.WoodFloor, label: "Wood Floor", key: "", cost: `${buildCostText(TileType.WoodFloor)} per tile. Drag fills a rectangle`, category: "structure", drag: "rect" },
  { tile: TileType.StoneFloor, label: "Stone Floor", key: "", cost: `${buildCostText(TileType.StoneFloor)} per tile. Needs a Quarry. Drag fills a rectangle`, category: "structure", drag: "rect" },
  { tile: TileType.Bed, label: "Bed", key: "", cost: `${buildCostText(TileType.Bed)}. 2 tiles (R turns it). In a roofed room: +1 population and a home for one (a bedroom with N beds = N slots)`, category: "structure" },
  // Modular building phase 2 (shared/src/rooms.ts): furniture sets a room's role and stats (click inside a room).
  { tile: TileType.Table, label: "Table", key: "", cost: `${buildCostText(TileType.Table)}. Table + Hearth in a room = kitchen / dining (meals: +happiness). Beauty +${ROOM_BEAUTY_POINTS[TileType.Table]}`, category: "structure" },
  { tile: TileType.Chair, label: "Chair", key: "", cost: `${buildCostText(TileType.Chair)}. Beauty +${ROOM_BEAUTY_POINTS[TileType.Chair]}`, category: "structure" },
  { tile: TileType.Chest, label: "Chest", key: "", cost: `${buildCostText(TileType.Chest)}. Makes a room a storeroom`, category: "structure" },
  { tile: TileType.Shelf, label: "Shelf", key: "", cost: `${buildCostText(TileType.Shelf)}. Makes a room a storeroom. Beauty +${ROOM_BEAUTY_POINTS[TileType.Shelf]}`, category: "structure" },
  { tile: TileType.Hearth, label: "Hearth", key: "", cost: `${buildCostText(TileType.Hearth)}. Needs a Quarry. Warmth +${ROOM_WARMTH_PER_HEARTH} (in a ${ROOM_WARMTH_AREA_TILES}-tile room); with a table: kitchen`, category: "structure" },
  { tile: TileType.Lamp, label: "Lamp", key: "", cost: `${buildCostText(TileType.Lamp)}. Needs an Iron Mine. Warmth +${ROOM_WARMTH_PER_LAMP}, beauty +${ROOM_BEAUTY_POINTS[TileType.Lamp]}`, category: "structure" },
  { tile: TileType.Rug, label: "Rug", key: "", cost: `${buildCostText(TileType.Rug)} per tile. Needs a Sheep Pasture. Beauty +${ROOM_BEAUTY_POINTS[TileType.Rug]}. Drag fills a rectangle`, category: "structure", drag: "rect" },
  { tile: TileType.Workbench, label: "Workbench", key: "", cost: `${buildCostText(TileType.Workbench)}. Makes a room a workshop; stations in it work +${Math.round(ROOM_WORKBENCH_SPEED * 100)}% faster per bench (up to ${ROOM_WORKBENCH_MAX})`, category: "structure" },
  { tile: TileType.Statue, label: "Statue", key: "", cost: `${buildCostText(TileType.Statue)}. Needs a Quarry. Beauty +${ROOM_BEAUTY_POINTS[TileType.Statue]}`, category: "structure" },
  { tile: TileType.WeaponRack, label: "Weapon Rack", key: "", cost: `${buildCostText(TileType.WeaponRack)}. Needs an Iron Mine. ${ROOM_BARRACKS_MIN_BEDS}+ beds and a rack in a room = barracks (soldiers' morale)`, category: "structure" },
  // Gap closure G1: 2-tile furniture (R turns it) and the infirmary's medicine chest.
  { tile: TileType.LongTable, label: "Long Table", key: "", cost: `${buildCostText(TileType.LongTable)}. 2 tiles (R turns it). Counts as a table (kitchen, hall). Beauty +${ROOM_BEAUTY_POINTS[TileType.LongTable]}`, category: "structure" },
  { tile: TileType.Wardrobe, label: "Wardrobe", key: "", cost: `${buildCostText(TileType.Wardrobe)}. 2 tiles (R turns it). Storage (a storeroom piece). Beauty +${ROOM_BEAUTY_POINTS[TileType.Wardrobe]}`, category: "structure" },
  { tile: TileType.MedicineChest, label: "Medicine Chest", key: "", cost: `${buildCostText(TileType.MedicineChest)}. Needs a Forager's Hut. Beds + a medicine chest in a room = infirmary (the hurt heal faster; herbs help)`, category: "structure" },
  // Modular building phase 3 (shared/src/zones.ts): zones. Drag paints a rectangle (Shift: erases).
  { tile: ZONE_TOOL_WHEAT as TileType, label: "Wheat field", key: "", cost: `Growing zone, free. Idle villagers / Barn farmers till, sow, tend and harvest each tile; 4 tiles grow what a Farm Plot did (${CROP_LABEL.wheat})`, category: "zones", drag: "rect" },
  { tile: ZONE_TOOL_HEMP as TileType, label: "Hemp field", key: "", cost: `Growing zone, free: hemp for cloth (4 tiles = an old Hemp Field)`, category: "zones", drag: "rect" },
  { tile: ZONE_TOOL_STOCKPILE as TileType, label: "Stockpile", key: "", cost: `Storage zone, free: haulers bring loose goods (harvests) to the nearest stockpile whose filters take them and that has room (${STOCKPILE_CAPACITY_PER_TILE} per tile, x${STOCKPILE_STOREROOM_CAPACITY_MULT} inside a storeroom, +${Math.round(STOCKPILE_POT_BONUS_PER_POT * 100)}% per clay pot in store up to +${Math.round(STOCKPILE_POT_BONUS_MAX * 100)}%; full: the next one, else the Town Center). Set filters in the zone list`, category: "zones", drag: "rect" },
  { tile: ZONE_TOOL_HOME as TileType, label: "Home area", key: "", cost: "Idle villagers stroll here instead of round the Town Center", category: "zones", drag: "rect" },
  { tile: ZONE_TOOL_ANIMAL as TileType, label: "Animal area", key: "", cost: "Grazing for nearby coops, barns, sties, sheep pens and stables. Open, the animals wander out round it; closed in with Fences and a Fence Gate (Farming tab) it is a paddock: they stay inside and graze more", category: "zones", drag: "rect" },
  {tile:ZONE_TOOL_ORCHARD as TileType,label:"Orchard zone",key:"",category:"zones",drag:"rect",cost:"Plant alternating rows of fruit trees within reach of an Orchard Lodge."},
  {tile:ZONE_TOOL_WATCH as TileType,label:"Watch patrol",key:"",category:"zones",drag:"rect",cost:"Paint connected roads, gate approaches, building doors and accessible wall walks. The City Watch plans a fixed loop when painted. Assign soldiers from its panel; duty trains experience to level 3."},
  { tile: ZONE_TOOL_ERASE as TileType, label: "Erase zone", key: "", cost: "Drag removes zone tiles (any of your zones; the selected one only, if one is selected)", category: "zones", drag: "rect" },
  // Walls & gates (2026-10-23). Every letter is taken (and [ is the Tower), so the gate uses ].
  {
    tile: TileType.Gate,
    label: "Gate",
    key: "]",
    cost: `${buildCostText(TileType.Gate)}. 450 HP. Opens for your units, closed to monsters (lock it from its info panel); anyone may pass while it's open`,
    category: "combat",
  },
  {tile:TileType.CityWatch,label:"City Watch",key:"",category:"combat",cost:`${buildCostText(TileType.CityWatch)}. 2×2 watch house. Assign up to 12 soldiers to preset Watch patrol zones. Gate stops, road and wall rounds; experience up to level 3.`},
  { tile: TileType.Prison, label: "Prison", key: "", category: "combat", cost: `${buildCostText(TileType.Prison)}. 2×2, ${PRISON.CELLS} cells. Beaten enemies your troops take alive are led here by a guard. Fed from the town stores, each comes over to you in about ${PRISON.CONVERT_DAYS} days, sooner if you talk to them (E at the door), then becomes a worker or a soldier.` },
  {tile:TileType.Rampart,label:"Rampart wall",key:"",cost:`${buildCostText(TileType.Rampart)}. Walkable stone wall. Drag a line; over a wood or stone wall it upgrades it, for less. Enter from a ladder or large gate.`,category:"combat",drag:"line"},
  {tile:TileType.WallLadder,label:"Wall ladder",key:"",cost:`${buildCostText(TileType.WallLadder)}. Place beside a rampart to climb onto or descend from its walkway.`,category:"combat"},
  {tile:TileType.LargeGateH,label:"Large gate · horizontal",key:"",cost:`${buildCostText(TileType.LargeGateH)}. Two connected tiles. Gate controls apply to both halves; connects wall-top walkways.`,category:"combat"},
  {tile:TileType.LargeGateV,label:"Large gate · vertical",key:"",cost:`${buildCostText(TileType.LargeGateV)}. Two connected tiles. Gate controls apply to both halves; connects wall-top walkways.`,category:"combat"},
  {tile:TileType.WideBridgeH,label:"Wide drawbridge · horizontal",key:"",cost:`${buildCostText(TileType.WideBridgeH)}. Two tiles wide. Place on two moat tiles; raises and lowers as one gate.`,category:"combat"},
  {tile:TileType.WideBridgeV,label:"Wide drawbridge · vertical",key:"",cost:`${buildCostText(TileType.WideBridgeV)}. Two tiles wide. Place on two moat tiles; raises and lowers as one gate.`,category:"combat"},
  // Moats & drawbridges (phase H): , and / are free keys. Drag lays a 4-connected moat line.
  {
    tile: TileType.Moat,
    label: "Moat",
    key: ",",
    cost: `${buildCostText(TileType.Moat)} per tile (5 s dig). Water no one can walk through (arrows fly over it); right-drag to dig a line. Demolish fills it`,
    category: "combat",
  },
  {
    tile: TileType.Drawbridge,
    label: "Drawbridge",
    key: "/",
    cost: `${buildCostText(TileType.Drawbridge)}, on a moat tile. 450 HP. A gate over the water: lowers for your units, raised against monsters (lock it from its info panel)`,
    category: "combat",
  },
  { tile: TileType.LumberjackPost, label: "Lumberjack", key: "3", cost: "Free (upgradeable)", category: "industry" },
  { tile: TileType.FarmPlot, label: "Farm", key: "4", cost: `Free. Needs: a Barn nearby (its farmers tend fields within ${BARN_FIELD_RADIUS_TILES} tiles; no workers of its own). Retired: creative mode only (paint a Growing zone)`, category: "farming", legacy: true },
  { tile: TileType.KnightPost, label: "Hall of the Sworn", key: "5", cost: `${buildCostText(TileType.KnightPost)} (upgradeable)`, category: "combat" },
  { tile: TileType.ArcherPost, label: "Archery Range", key: "6", cost: `${buildCostText(TileType.ArcherPost)} (upgradeable)`, category: "combat" },
  // Cavalry & siege (2026-10-27): ; and ' are the last free keys.
  {
    tile: TileType.Stables,
    label: "Stables",
    key: ";",
    cost: `${buildCostText(TileType.Stables)} (upgradeable: 1/2/3 cavalry). Fast riders for the wings; x2 charge after 5 tiles in a straight line`,
    category: "combat",
  },
  {
    tile: TileType.SiegeWorkshop,
    label: "Siege Workshop",
    key: "'",
    cost: `${buildCostText(TileType.SiegeWorkshop)}. Builds battering rams and catapults (info panel), 2 population each, up to 2`,
    category: "combat",
  },
  // Keep (2026-10-28): every letter, digit and the other punctuation keys are taken, so it uses `.`.
  {
    tile: TileType.Keep,
    label: "Keep",
    key: ".",
    cost: `${buildCostText(TileType.Keep)}. One per settlement; needs a Town Center at level 2. Each level (upgradeable to 3) adds +15 to the settlement's population cap and lets it recruit one more hero`,
    category: "civic",
  },
  {
    tile: TileType.Tower,
    label: "Tower",
    key: "[",
    cost: `${buildCostText(TileType.Tower)}. Shoots the nearest monster within 7 tiles and keeps everything within ${VISION_RADIUS_TOWER} tiles in sight on the map; no workers (upgradeable: faster, harder shots)`,
    category: "combat",
  },
  // Layered mines: one Mine on an ore outcrop (iron ore, the one mineral tile); each level is a layer (E at its door,
  // then down the shaft). Mining rework (2026-11-26): mineral outcrops inside give the hero ore by hand.
  { tile: TileType.IronMinePost, label: "Mine", key: "7", cost: "Free. Needs a stone pickaxe in Stockpile and a built Quarry. Only on an ore outcrop (the iron ore tile with rust-red streaks, not plain grey rock): walk within 2 tiles and right-click its ground tile. Place on it to upgrade: each level opens a deeper layer. Level 1 copper, tin, lime; level 2 (bronze pickaxe) iron ore, coal; level 3 (iron pickaxe, vent, pump) gold, lead. Every new layer holds a nest to clear (E at its door, then down the shaft); once clear, E at a mineral outcrop inside mines one ore (regrows in a day)", category: "industry" },
  { tile: TileType.RockMinePost, label: "Quarry", key: "8", cost: "Free. Needs a stone pickaxe in Stockpile. Only on plain grey stone (a rock outcrop): not an ore outcrop (that takes a Mine) and not cave rock. Walk within 2 tiles and right-click the rock’s ground tile. Place on your Quarry again to upgrade; E at the entrance to go inside, where rock outcrops give stone by hand", category: "industry" },
  { tile: TileType.Empty, label: "Demolish", key: "9", cost: "", category: "farming" },
  { tile: TileType.House, label: "Cottage", key: "h", cost: `${buildCostText(TileType.House)} (+1 pop per adjacent house or workplace; upgrade by placing on it)`, category: "civic" },
  { tile: TileType.BarnPost, label: "Barn", key: "b", cost: `${buildCostText(TileType.BarnPost)} (upgradeable). ${BARN_FULLTIME_FARMERS} full-time farmer${BARN_FULLTIME_FARMERS === 1 ? "" : "s"} (free villagers help at planting and harvest): they tend old Farm / Hemp fields within ${BARN_FIELD_RADIUS_TILES} tiles (${BARN_FIELD_SHARES_BY_LEVEL.map((n) => n * FIELDS_PER_FARMER).join(" / ")} by level), else work Growing zones (full speed). Food and cloth are hauled here when no stockpile takes them`, category: "farming" },
  { tile: TileType.ChurchPost, label: "Church", key: "c", cost: `${buildCostText(TileType.ChurchPost)} (upgradeable)`, category: "civic" },
  // w/a/s/d are movement keys, so the farm hotkeys avoid them.
  // Pasture animals (2026-11-06, shared PASTURE_YIELDS): the Pasture is the Cow pasture; pigs have no free hotkey.
  { tile: TileType.Pasture, label: "Cow pasture", key: "p", cost: `${buildCostText(TileType.Pasture)}, 2x2 (the tile you place on is its top-left corner; upgradeable). ${pastureYieldText(TileType.Pasture)}`, category: "farming", legacy: true },
  { tile: TileType.PigPasture, label: "Pig pasture", key: "", cost: `${buildCostText(TileType.PigPasture)}, 2x2 (the tile you place on is its top-left corner; upgradeable). ${pastureYieldText(TileType.PigPasture)}`, category: "farming", legacy: true },
  { tile: TileType.Orchard, label: "Orchard Lodge", key: "o", cost: `${buildCostText(TileType.Orchard)}, 2x2 (the tile you place on is its top-left corner; upgradeable). Paint an Orchard zone round it: its worker picks the trees in reach. They bear more with age: fruit x${ORCHARD_YIELD_BY_AGE.join(" / x")} in years 1 / 2 / 3 / 4+`, category: "farming" },
  { tile: TileType.WoolFarm, label: "Sheep Pasture", key: "f", cost: `${buildCostText(TileType.WoolFarm)}, 2x2 (the tile you place on is its top-left corner; upgradeable). ${pastureYieldText(TileType.WoolFarm)}`, category: "farming", legacy: true },
  { tile: TileType.CottonFarm, label: "Hemp Field", key: "n", cost: `Free; walkable like a Farm Plot. Needs: a Barn nearby (tended by its farmers within ${BARN_FIELD_RADIUS_TILES} tiles). Retired: creative mode only (paint a Growing zone)`, category: "farming", legacy: true },
  // Stardew phase 5d: animals live in buildings (shared/src/animals.ts); pastures are retired (creative only).
  ...ANIMAL_TOOLS,
  {
    tile: TileType.HunterHut,
    label: "Hunter's Hut",
    key: "q",
    cost: `${buildCostText(TileType.HunterHut)} (place on it to upgrade: hunters work faster, more of them can be added). Hunts wild game for meat by day`,
    category: "farming",
  },
  {
    tile: TileType.ForagerHut,
    label: "Forager's Hut",
    key: "y",
    cost: `${buildCostText(TileType.ForagerHut)} (place on it to upgrade: foragers work faster, more of them can be added). Picks wild berries, fruit and mushrooms by day`,
    category: "farming",
  },
  {
    tile: TileType.TailorShop,
    label: "Tailor Shop",
    key: "t",
    cost: `${buildCostText(TileType.TailorShop)} (upgradeable). Weaves 1 Wool + 1 Hemp → 1 Cloth; with seasons on also sews winter coats (2 cloth + 2 wool), boots (2 hides) and wool tunics (1 cloth + 1 wool)`,
    category: "industry",
  },
  {
    tile: TileType.Blacksmith,
    label: "Blacksmith",
    key: "k",
    cost: `${buildCostText(TileType.Blacksmith)} (upgradeable). Needs a bronze Anvil, Hammer & tongs and a Bloomery; its level is the anvil tier (1 bronze, 2 iron: an Iron bloom in store, 3 steel). Tier-1 gear is bronze: ${BRONZE_WEAPON_FORGE_BRONZE} Bronze + 1 Wood a weapon, ${BRONZE_ARMOUR_FORGE_BRONZE} Bronze an armour (no iron); a tier-1 anvil also forges the Bronze pickaxe. Crafts 1 Iron + 1 Wood → 1 Tools, idles at ${BLACKSMITH_TOOLS_STOCK_CAP} tools; at tier 2 with 2 Iron blooms in store it first forges an Iron plow (fields +${Math.round((IRON_PLOW_GROWTH_MULT - 1) * 100)}% growth, +${Math.round((IRON_PLOW_YIELD_MULT - 1) * 100)}% yield)`,
    category: "industry",
  },
  {
    tile: TileType.LuxuryWorkshop,
    label: "Jeweler's Workshop",
    key: "l",
    cost: `${buildCostText(TileType.LuxuryWorkshop)} (upgradeable). Crafts 1 Rock + 1 Fruit → 1 Luxury Item; sets a rough gem in gold dust → jewellery, ${JEWELLERY_LUXURIES} luxury items or more. Plain gold rings to order`,
    category: "industry",
  },
  // Progression tree phase 3: the metal chain (z / x were free).
  {
    tile: TileType.CharcoalBurner,
    label: "Charcoal Burner",
    key: "z",
    cost: `${buildCostText(TileType.CharcoalBurner)} (upgradeable). Burns 6 Wood → 3 Charcoal (slow)`,
    category: "industry",
  },
  {
    tile: TileType.Bloomery,
    label: "Bloomery",
    key: "x",
    cost: `${buildCostText(TileType.Bloomery)} (level 2+: Blast furnace, needs Bellows, a Crucible and a Blacksmith). Needs 2 Charcoal, 8 Bricks and a Charcoal Burner (no iron, no bellows). Smelts every metal: 3 Copper ore + 2 Tin ore + 1 Charcoal (or Coal) → 2 Bronze (3 from Washed tin), 3 Iron + 2 Charcoal → Iron bloom, 2 Lead ore + 1 Charcoal → 2 Lead, 4 Gold ore + 1 Charcoal → 1 Gold dust; casts a bronze Anvil and Hammer & tongs (a Blacksmith needs them) and Bronze tools (hero and miners / woodcutters x${BRONZE_TOOL_SPEED} speed). A Blast furnace with a level-2 smelter makes Steel from 2 Iron blooms + 1 Limestone + 2 Charcoal (or Coal); Fine steel in store forges each piece ${STEEL_FINE_TIER_BONUS} tier better`,
    category: "industry",
  },
  // Clay pit and pottery (no free key: button only).
  {
    tile: TileType.ClayPit,
    label: "Clay Pit",
    key: "",
    cost: `${buildCostText(TileType.ClayPit)} (upgradeable). Needs a wooden shovel. Can go anywhere, but digs much faster with water within ${CLAY_PIT_WATER_RADIUS_TILES} tiles (a pond, river or dug Moat). A digger digs 2 Clay a batch`,
    category: "industry",
  },
  {
    tile: TileType.Kiln,
    label: "Kiln",
    key: "",
    cost: `${buildCostText(TileType.Kiln)} (upgradeable). Needs a Clay Pit. A potter fires Clay + 1 Wood → Bricks, Clay pots (stockpiles hold more), Roof tiles, Tableware (${TABLEWARE_MIN}+: +${TABLEWARE_HAPPINESS} happiness); a level-2 potter fires a Crucible with Charcoal`,
    category: "industry",
  },
  // Industry extras (shared/src/industry.ts; no free key: button only). The Foundry is retired (the Bloomery smelts
  // every metal): no build-menu entry.
  { tile: TileType.CarpentersShop, label: "Carpenter's Shop", key: "", cost: `${buildCostText(TileType.CarpentersShop)}. Keep a stone axe in store to carve a wooden mallet.`, category: "industry" },
  { tile: TileType.MasonsYard, label: "Mason's Yard", key: "", cost: `${buildCostText(TileType.MasonsYard)}. Needs a wooden mallet from the Carpenter to work stone.`, category: "industry" },
  { tile: TileType.Dock, label: "Dock", key: "", cost: `${buildCostText(TileType.Dock)}. Stands right beside a big river, a lake or the sea. A boatwright twists hemp into rope and builds rowboats and fishing boats to order; they are moored at its shore.`, category: "industry" },
  { tile: TileType.Shipyard, label: "Shipyard", key: "", cost: `${buildCostText(TileType.Shipyard)}. Stands on the coast, right beside the sea, and needs a Dock. Builds river barges and sea ships to order from wood, iron and rope.`, category: "industry" },
  { tile: TileType.RiverLock, label: "Lock", key: "", cost: `${buildCostText(TileType.RiverLock)}. Stands on the bank of a big river, right beside rapids. Needs a Dock and Carpenter's tools, but no worker: every boat, sea ships too, then passes the rapids beside it without harm.`, category: "industry" },
  {
    tile: TileType.StampMill,
    label: "Stamp Mill",
    key: "",
    cost: `${buildCostText(TileType.StampMill)} (upgradeable). Needs Carpenter's tools, a Mine and water within ${STAMP_MILL_WATER_RADIUS_TILES} tiles. An ore washer crushes and washes 3 Gold ore → 1 Gold dust, 2 Tin ore → 3 Washed tin (the Bloomery makes 3 Bronze from 2), and 3 Stone → 2 Sand`,
    category: "industry",
  },
  {
    tile: TileType.Glassworks,
    label: "Glassworks",
    key: "",
    cost: `${buildCostText(TileType.Glassworks)} (upgradeable). Needs a Kiln and a Stamp Mill. A glassblower melts 2 Sand + 1 Limestone + 1 Charcoal (or Coal) → 2 Glass, then blows Window glass (${GLAZED_WINDOWS_MIN}+ in store: your rooms' windows are glazed, no heat lost, +beauty) and Bottles (${BOTTLES_MIN}+ with ale: +${BOTTLED_ALE_BONUS} ale happiness)`,
    category: "industry",
  },
  {
    tile: TileType.Mint,
    label: "Mint",
    key: "",
    cost: `${buildCostText(TileType.Mint)} (upgradeable). Needs a Stamp Mill and a Blacksmith. A minter strikes 2 Gold dust + 1 Charcoal (or Coal) → ${MINT_COINS_PER_BATCH} coins, straight into the treasury: ${MINT_COINS_PER_BATCH * MINT_GOLD_PER_COIN} gold (Good x1.25, Fine x1.5)`,
    category: "industry",
  },
  // Agriculture extras (shared/src/agri.ts; no free key: button only).
  {
    tile: TileType.SaltWorks,
    label: "Salt Works",
    key: "",
    cost: `${buildCostText(TileType.SaltWorks)} (upgradeable). Needs 2 Clay pots and water within ${SALT_WORKS_WATER_RADIUS_TILES} tiles (brine). A salter boils 2 Salt from 1 Wood`,
    category: "farming",
  },
  {
    tile: TileType.Smokehouse,
    label: "Smokehouse",
    key: "",
    cost: `${buildCostText(TileType.Smokehouse)} (upgradeable). Needs a Hunter's Hut. 4 Meat + 1 Salt → 4 Salted meat, else 4 Meat + 2 Wood → 4 Smoked meat: keeps, safe (raw meat makes people sick)`,
    category: "farming",
  },
  {
    tile: TileType.Dairy,
    label: "Dairy",
    key: "",
    cost: `${buildCostText(TileType.Dairy)} (upgradeable). Needs a Cattle Barn. 1 Hide → 2 Rennet; 4 Milk + 1 Rennet → 2 Cheese (keeps)`,
    category: "farming",
  },
  {
    tile: TileType.Cellar,
    label: "Cellar",
    key: "",
    cost: `${buildCostText(TileType.Cellar)} (upgradeable). Needs 6 Bricks. No worker: the clan's food spoils ${CELLAR_SPOIL_CUT.map((c) => Math.round(c * 100)).join(" / ")}% slower by its level (raw ${Math.round(SPOIL_PER_DAY.raw * 100)}%, fresh ${Math.round(SPOIL_PER_DAY.fresh * 100)}%, dry ${Math.round(SPOIL_PER_DAY.dry * 100)}% a day; clay pots and storerooms help too)`,
    category: "farming",
  },
  // Phase 4: food. No free key left for these two (key "": button only).
  {
    tile: TileType.Mill,
    label: "Mill",
    key: "",
    cost: `${buildCostText(TileType.Mill)} (upgradeable). Grinds 2 Grain → 2 Flour`,
    category: "farming",
  },
  {
    tile: TileType.Bakery,
    label: "Bakery",
    key: "",
    cost: `${buildCostText(TileType.Bakery)} (upgradeable). Bakes 2 Flour → 2 Flatbread; a level-2 baker cultures a sourdough starter (~3 days), then bakes Bread`,
    category: "farming",
  },
  { tile: TileType.Market, label: "Bazaar", key: "m", cost: buildCostText(TileType.Market), category: "trade" },
  { tile: TileType.GoldShop, label: "Trading Post", key: "g", cost: buildCostText(TileType.GoldShop), category: "trade" },
  {
    tile: TileType.Brewery,
    label: "Brewery",
    key: "r",
    cost: `${buildCostText(TileType.Brewery)} (upgradeable). Brews 2 Grain → 1 Alcohol; with Hops in store (a Growing zone set to Hops) 2 Grain + 1 Hops → 2 Ale (graded: +${ALE_HAPPINESS.join(" / +")} happiness by grade)`,
    category: "industry",
  },
  {
    tile: TileType.Tavern,
    label: "Tavern",
    key: "v",
    cost: `${buildCostText(TileType.Tavern)} (upgradeable). Sells 1 Alcohol → 10 Gold. Raises happiness within 6 tiles`,
    category: "trade",
  },
  { tile: TileType.MilitiaPost, label: "Militia Camp", key: "j", cost: `${buildCostText(TileType.MilitiaPost)} (upgradeable)`, category: "combat" },
  {
    tile: TileType.WardStone,
    label: "Ward Stone",
    key: "u",
    cost: `${buildCostText(TileType.WardStone)}. Its Bishop keeps the Unbroken Watch: nothing within 12 tiles can be targeted by monsters while he stands vigil`,
    category: "civic",
  },
  {
    tile: TileType.BuildersGuild,
    label: "Builders' Guild",
    key: "i",
    cost: `${buildCostText(TileType.BuildersGuild)} (place on it to upgrade: +1 builder per level). Builders raise every new building and upgrade`,
    category: "civic",
  },
  {
    tile: TileType.TownCenter,
    label: "Town Center",
    key: "0",
    cost: `${buildCostText(TileType.TownCenter)}, 12+ tiles from other Town Centers and ruins/camps (place on one to upgrade: +5% output and damage per level). Built at once if none stands`,
    category: "civic",
  },
  // Building templates (shared/src/buildingTemplates.ts): the Blueprints tab's list picks the template.
  { tile: BLUEPRINT_TOOL, label: "Place blueprint", key: "", cost: "Pick a building template in the Blueprints list; right-click orders it (R rotates, M mirrors). Every piece becomes a blueprint your builders raise one by one: the whole cost is paid up front, cancel a piece to refund it", category: "blueprints", legacy: true },
  // Every letter is taken (tools, wasd movement, z/x/e stances), so roads use - and =.
  { tile: TileType.Road, label: "Road", key: "-", cost: `${buildCostText(TileType.Road)}. Colonists and you move 25% faster on roads`, category: "civic" },
  { tile: TileType.CobbleRoad, label: "Cobble Road", key: "=", cost: `${buildCostText(TileType.CobbleRoad)}. A paved road: you and your people move 50% faster on it`, category: "civic" },
  // Q3.0g: right-click any water tile of the crossing; the bridge runs straight across, bank to bank (shared bridgePieces.ts).
  { tile: TileType.RiverBridge, label: "Wooden Bridge", key: "", cost: `${buildCostText(TileType.RiverBridge)} per water tile. Right-click the stream or river: it spans straight across, bank to bank (up to ${BRIDGE_MAX_SPAN} tiles). A big river only at a narrow point (${BRIDGE_BIG_RIVER_MAX_SPAN} tiles or less)`, category: "civic" },
  { tile: TileType.StoneBridge, label: "Stone Bridge", key: "", cost: `${buildCostText(TileType.StoneBridge)} per water tile. Like the wooden bridge, in stone; a long one stands on piers`, category: "civic" },
];
