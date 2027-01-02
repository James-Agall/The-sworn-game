// RimWorld / Stardew art (2026-11-09, SPRITES.md #90-#97): files made from the sliced ChatGPT atlases by
// art-sources/rimworld-stardew/wire_sprites.py into client/public/sprites/<group>/. Every file here is OPTIONAL:
// the structure art loads through loadOptionalTextures (a missing png keeps the procedural stand-in in
// structureArt.ts), icons are <img>s that hide themselves if missing, and STAGED art is not loaded at all until a
// later phase asks for it (loadStaged).
import { FISH_IDS } from "@colony/shared/fish";
import {COMPLETED_ITEM_ICONS} from './completedArt';
import { loadTexture } from "./atlas";
import { Assets, Texture } from "pixi.js";
import { TileType } from "@colony/shared/protocol";

const S = "/sprites/structure/";

// ---- wired: modular building structure art ----
// Doors / windows are baked onto the wood / stone wall straights (same canvas and WALL_ART_PX_PER_TILE scale as
// the connected wall pieces); floors, rug and roofs are 64x64 tiles; furniture is upright art at 64 px per tile,
// drawn bottom-centred on its tile.
export const STRUCTURE_ART_PX_PER_TILE = 64;
export const structureDoorUrl = (stone: boolean, horizontal: boolean, open: boolean) =>
  `${S}door_${stone ? "stone" : "wood"}_${horizontal ? "h" : "v"}_${open ? "open" : "closed"}.png`;
export const structureWindowUrl = (stone: boolean, horizontal: boolean) =>
  `${S}window_${stone ? "stone" : "wood"}_${horizontal ? "h" : "v"}.png`;
export const FLOOR_VARIANTS = 3;
export const structureFloorUrl = (stone: boolean, variant: number) => `${S}floor_${stone ? "stone" : "wood"}_${variant + 1}.png`;
// Wood rooms: thatch; stone rooms: clay tile. Slate is staged (roof_slate.png) for a later roof choice.
export const structureRoofUrl = (stone: boolean) => `${S}roof_${stone ? "tile" : "thatch"}.png`;
export const STRUCTURE_FURNITURE_ART: Partial<Record<TileType, string>> = {
  [TileType.Bed]: `${S}bed.png`,
  [TileType.Table]: `${S}table.png`,
  [TileType.Chair]: `${S}chair.png`,
  [TileType.Chest]: `${S}chest.png`,
  [TileType.Shelf]: `${S}shelf.png`,
  [TileType.Hearth]: `${S}hearth.png`,
  [TileType.Lamp]: `${S}lamp.png`,
  [TileType.Rug]: `${S}rug.png`,
  [TileType.Workbench]: `${S}workbench.png`,
  [TileType.Statue]: `${S}statue.png`,
  [TileType.WeaponRack]: `${S}weapon_rack.png`,
  [TileType.LongTable]: `${S}extra/table_long.png`,
  [TileType.Wardrobe]: `${S}extra/wardrobe.png`,
  [TileType.MedicineChest]: `${S}medicine_chest.png`,
};
export const STRUCTURE_ART_URLS: string[] = [
  ...[false, true].flatMap((stone) => [
    ...[false, true].flatMap((h) => [structureDoorUrl(stone, h, false), structureDoorUrl(stone, h, true), structureWindowUrl(stone, h)]),
    ...Array.from({ length: FLOOR_VARIANTS }, (_, v) => structureFloorUrl(stone, v)),
    structureRoofUrl(stone),
  ]),
  ...(Object.values(STRUCTURE_FURNITURE_ART) as string[]),
];

// ---- wired: HUD icons (32x32, shown at 14-18 px) ----
export const iconUrl = (name: string) => `/sprites/icons/${name}.png`;
// Room panel: role badge (RoomRole; "room" = no role has none) and the four stat icons.
export const roomRoleIconUrl = (role: string): string | undefined => (role === "room" ? undefined : iconUrl(`room_${role}`));
export const ROOM_STAT_ICON: Record<string, string> = {
  Size: iconUrl("stat_size"), Beauty: iconUrl("stat_beauty"), Cleanliness: iconUrl("stat_cleanliness"), Warmth: iconUrl("stat_warmth"),
};
// Zones panel stockpile filters (StockCategory; "other" has none).
// The goods as painted, without the framed tiles of the stock_* set: those turn to brown blots at list size.
const STOCK_CATEGORY_ICON: Record<string, string> = {
  wood: "/sprites/icon-wood.png", stone: "/sprites/icon-rock.png", metal: "/sprites/icon-iron.png", ore: iconUrl("item_ironBloom"), food: iconUrl("stock_bread"), gold: "/sprites/icon-gold.png",
  cloth: "/sprites/icon-clothes.png", tools: "/sprites/icon-tools.png", medicine: iconUrl("item_herbs"), weapons: iconUrl("gear/stock_weapon_t3"), armour: iconUrl("gear/stock_armour_t3"),
};
export const stockIconUrl = (category: string): string | undefined => (category === "other" ? undefined : STOCK_CATEGORY_ICON[category] ?? iconUrl(`stock_${category}`));
// One of the basic goods (GoodKey). The resource is Hemp; its key stayed "cotton".
export const goodIconUrl = (good: string): string => `/sprites/icon-${good === "cotton" ? "hemp" : good}.png`;
// Resources panel: items and gear that have a fitting icon (the rest keep the lettered chip).
export const ITEM_ICON: Record<string, string> = {
  "item:stoneKnife": iconUrl("item_stoneKnife"),
  "item:timberProps": iconUrl("item_timberProps"),
  "item:hide": iconUrl("item_hide"),
  "item:bellows": iconUrl("item_bellows"),
  "item:charcoal": iconUrl("item_charcoal"),
  "item:ironBloom": iconUrl("item_ironBloom"),
  "item:anvil": iconUrl("item_anvil"),
  "item:woodenPlow": iconUrl("item_woodenPlow"),
  "item:millstone": iconUrl("item_millstone"),
  "item:clayOven": iconUrl("item_clayOven"),
  "item:gruel": iconUrl("item_gruel"),
  "item:flatbread": iconUrl("item_flatbread"),
  "item:sourdoughStarter": iconUrl("item_sourdoughStarter"),
  "item:bread": iconUrl("item_bread"),
  "item:herbs": iconUrl("item_herbs"),

  "item:stoneAxe": iconUrl("tool_axe"),
  "item:stonePick": iconUrl("tool_pickaxe"),
  "item:smithTools": iconUrl("item_smithTools"),
  "item:flour": iconUrl("item_flour"),
  // Stardew phase 5a: the hero's farming tools and seed bags.
  "item:hoe": iconUrl("tool_hoe"),
  "item:wateringCan": iconUrl("tool_watering_can"),
  "item:scythe": iconUrl("tool_scythe"),
  "item:wheatSeeds": iconUrl("seed_wheat"),
  "item:hempSeeds": iconUrl("seed_hemp"),
  // Hero's garden + cooking stand-ins (SPRITES.md #117): seed bag for rare seeds, crop / food icons for produce and dishes.
  "item:goldenBeetSeeds": iconUrl("tool_seedbag"), "item:saffronBulbs": iconUrl("tool_seedbag"), "item:honeyMelonSeeds": iconUrl("tool_seedbag"),
  "item:goldenBeet": "/sprites/crops/crop_root_turnip.png", "item:saffron": iconUrl("item_herbs"), "item:honeyMelon": "/sprites/crops/crop_berry_orange.png",
  // Q7.4: one picture for every fish, a tool's for the rod and net (stand-ins, ART-OWED)
  ...Object.fromEntries([...FISH_IDS, "fishCatch"].map((f) => ["item:" + f, "/sprites/icon-fish.png"])), "item:fishingRod": iconUrl("tool_hoe"), "item:mineCart": "/sprites/cart.png", "item:jewellery": "/sprites/icon-luxuryItems.png", "item:fishingNet": "/sprites/trades/foragingBasket.png",
  // Q7.1 (stand-ins, for Q7.2)
  "item:peas": "/sprites/crops/crop_veg_leafy.png", "item:turnip": "/sprites/crops/crop_root_turnip.png", "item:pumpkin": "/sprites/crops/crop_berry_orange.png",
  "item:meatPie": iconUrl("item_flatbread"), "item:peasePottage": iconUrl("item_gruel"), "item:turnipStew": iconUrl("work_cooking"), "item:pumpkinBread": iconUrl("item_flatbread"), "item:fruitTart": iconUrl("item_flatbread"),
  "item:beetStew": iconUrl("work_cooking"), "item:saffronBroth": iconUrl("item_gruel"), "item:melonTart": iconUrl("item_flatbread"),
  // Stardew phase 5d: animal feed and products.
  "item:hay": iconUrl("item_hay_bale"),
  "item:egg": iconUrl("item_egg"),
  "item:milk": iconUrl("item_milk_bucket"),
  "item:carpenterTools": iconUrl("item_carpenterTools"),
  // Dedicated animal-care item icons.
  "item:shears": iconUrl("item_shears"),
  "item:milkPail": iconUrl("item_milk_pail"),
  "item:manure": iconUrl("item_manure"),
  ...COMPLETED_ITEM_ICONS,
  ...Object.fromEntries(["pitchfork","smelterTools","potterTools","brewingVat","smokingRacks","foragingBasket","jewelerTools","blowpipe","coinDies","woodenMallet"].map(id=>["item:"+id,"/sprites/trades/"+id+".png"])),
  // Goods whose own picture was drawn for another part of the game.
  "item:ironAxe": iconUrl("tool_axe"), "item:ironScythe": iconUrl("tool_scythe"), "item:ironShears": iconUrl("item_shears"), "item:ironShovel": "/sprites/resources-complete/woodenShovel.png",
  "item:rope": "/sprites/minigames/bells/rope.png", "item:truffles": "/sprites/minigames/truffles/truffle.png",
  "item:woodenSpear": iconUrl("gear/spear_t1"), "item:leatherArmour": iconUrl("gear/stock_armour_t1"),
  ...Object.fromEntries(["rowboat","fishingBoat","riverBarge","seaShip"].map(id=>["item:"+id,"/sprites/boats/"+id+".png"])),
  // Furniture (crafting plan step 4): the house interior's own furniture art, front view.
  ...Object.fromEntries(["bed","table","chair","chest","shelf"].map(id=>["item:"+id,`/sprites/interiors-v2/${id}_s.png`])),
  ...Object.fromEntries([1, 2, 3, 4].flatMap((t) => [[`gear:weapon:${t}`, iconUrl(`gear/stock_weapon_t${t}`)], [`gear:armour:${t}`, iconUrl(`gear/stock_armour_t${t}`)]])),
};
// An <img> for a small HUD icon that removes itself if the file is missing.
// Work tab (modular building phase 4): a column icon per work type (WorkType), priority badges 1-4 / off.
export const WORK_ICON: Record<string, string> = {
  building: iconUrl("work_building"), farming: iconUrl("work_farming"), woodcutting: iconUrl("work_woodcutting"), mining: iconUrl("work_mining"),
  hunting: iconUrl("work_hunting"), cooking: iconUrl("work_cooking"), crafting: iconUrl("work_crafting"), animals: iconUrl("item_egg"), hauling: iconUrl("work_hauling"),
  fighting: iconUrl("work_fighting"),
};
export const priorityIconUrl = (p: number): string => iconUrl(p > 0 ? `priority_${p}` : "priority_off");
export function iconImg(src: string, px: number, title = ""): HTMLImageElement {
  const img = document.createElement("img");
  img.src = src;
  img.alt = "";
  img.title = title;
  img.style.cssText = `width: ${px}px; height: ${px}px; vertical-align: middle; image-rendering: auto;`;
  img.addEventListener("error", () => img.remove());
  return img;
}

// ---- wired (Stardew phase 5d): livestock, one pose each (bob / flip while moving; SPRITES.md #96) ----
const A = "/sprites/animals/";
export const LIVESTOCK_ART: Record<string, { adult: string; male?: string; baby: string; size: number }> = {
  chicken: { adult: `${A}animal_chicken_hen.png`, male: `${A}animal_chicken_rooster.png`, baby: `${A}animal_chick_a.png`, size: 14 },
  cow: { adult: `${A}animal_cow.png`, baby: `${A}animal_foal_or_calf.png`, size: 30 },
  pig: { adult: `${A}animal_pig.png`, baby: `${A}animal_pig.png`, size: 22 },
  sheep: { adult: `${A}animal_sheep_a.png`, male: `${A}animal_sheep_b.png`, baby: `${A}animal_sheep_a.png`, size: 22 },
  horse: { adult: `${A}animal_horse_brown.png`, male: `${A}animal_horse_gray.png`, baby: `${A}animal_pony_brown.png`, size: 32 },
};
export const NEED_ICON = { hungry: iconUrl("need_hungry"), thirst: iconUrl("need_thirst"), happy: iconUrl("need_happy"), sick: iconUrl("need_sick") };

// ---- staged: copied, not used yet (later phases) ----
// Load on demand: `await loadStaged(STAGED.villager.sow)` -> textures in frame order (missing files are skipped).
const frames = (group: string, prefix: string, n: number) => Array.from({ length: n }, (_, i) => `/sprites/${group}/${prefix}_${i + 1}.png`);
export const STAGED = {
  // Single facing (3/4 front-right), one shared canvas per set, feet bottom-aligned (README "villager" atlas).
  villager: {
    sow: frames("villager", "sow", 5), water: frames("villager", "water", 5), harvest: frames("villager", "harvest", 5),
    haulSack: frames("villager", "haul_sack", 5), hammer: frames("villager", "hammer", 5), chop: frames("villager", "chop", 3),
    mine: frames("villager", "mine", 2), cook: frames("villager", "cook", 3), sleepBed: frames("villager", "sleep_bed", 2),
    eatTableA: frames("villager", "eat_table_a", 3), eatTableB: frames("villager", "eat_table_b", 3), sit: frames("villager", "sit", 2),
    bowlCarry: frames("villager", "bowl_carry", 5),
    // The straw-hat farmer of the builder atlas (a different character).
    farmerHaulA: frames("villager", "farmer_haul_a", 5), farmerHaulB: frames("villager", "farmer_haul_b", 5),
  },
  ui: { staminaBar: "/sprites/ui/stamina_bar.png", hotbarA: "/sprites/ui/hotbar_a.png", hotbarB: "/sprites/ui/hotbar_b.png" },
  // Seasons (#94): trees, ground tiles, water; weather overlays are OPAQUE baked tiles (reference only).
  seasons: ["tree_spring_blossom", "tree_summer_green", "tree_autumn_orange", "tree_winter_snow", "ground_spring_flowers", "ground_summer_grass", "ground_autumn_leaves", "ground_winter_snow", "tile_water_frozen_or_water"].map((n) => `/sprites/seasons/${n}.png`),
  weather: ["rain", "snow", "fog", "storm"].map((n) => `/sprites/weather/weather_${n}.png`),
  // Animals (#96): single pose each; buildings occupied-only.
  animals: ["animal_chicken_hen", "animal_chicken_rooster", "animal_chick_a", "animal_chick_b", "animal_cow", "animal_cow_and_calf_pair", "animal_pig", "animal_sheep_a", "animal_sheep_b", "animal_horse_brown", "animal_horse_gray", "animal_pony_brown", "animal_foal_or_calf", "animal_dog_brown", "animal_dog_gray", "animal_cat_dark", "animal_cat_orange", "building_chicken_coop", "building_barn_cows", "building_pig_sty", "building_sheep_pen"].map((n) => `/sprites/animals/${n}.png`),
  // Crops / soil (#93): opaque tiles (soil, crops on soil) plus props (scarecrow, sprinkler, fence).
  crops: "/sprites/crops/",
  // Extra furniture, doors, windows, roof pieces, floors (#90 / #91): /sprites/structure/extra/<atlas name>.png.
  structureExtra: "/sprites/structure/extra/",
  roofSlate: `${S}roof_slate.png`,
  // Icons staged for phase 4-5 (work priorities, tools, needs, seasons): /sprites/icons/<name>.png, see wire_sprites.py ICONS.
} as const;

export async function loadStaged(urls: string[]): Promise<Texture[]> {
  const out: Texture[] = [];
  for (const url of urls) {
    try {
      const t = await loadTexture(url);
      if (t) out.push(t);
    } catch {
      // Missing: skipped.
    }
  }
  return out;
}
