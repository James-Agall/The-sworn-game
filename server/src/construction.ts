import { wallCrossings } from "@colony/shared/wallGates";
import { perkHooks } from "./perkHooks.js";
import { perkInfo } from "./perks.js";
import { prisonHooks } from "./prisonStore.js";
import { noteHome } from "./minigames/save.js";
import { clockMs } from "./repeatable.js";
import { itemCount, takeBestItem, takeItem } from "./items.js";
import { siteByNum } from "./siteLookup.js";
import { isAbbeyClergy, isMilitiaLineKind } from "./unitKinds.js";
import { canAfford, spend } from "./costs.js";
import { withSeeds } from "./cooking.js";
import { colonyStoreAt, colonyStoreLine } from "./shops.js";
import { churchReviveInfo } from "./followers.js";
import { noteVillageChurchBuilt } from "./village.js";
import { isFortification, isFortPart, isWideBridge, fortPartner, fortAnchor } from "@colony/shared/fortifications";
// construction.ts: Placement rules and costs, construction sites, upgrades, demolition, building info panel.
// Split out of index.ts (ROADMAP "Server module split"); behaviour unchanged.
import { NEW_ANIMAL_HOUSE_TILES, houseKindOfTile } from "@colony/shared/animals";
import { animalHouseInfo } from "./animals.js";
import { tradingPostInfo } from "./wagons.js";
import {
  TileType, isGateTile, isSolidTile, isWaterTile, TICK_RATE, type GameEventCategory, type ServerMessage, type BuildingInfo, TILE_SIZE, Biome,
  isRoadTile, isBridgeTile, RELATION_TIER_NAMES,
} from "@colony/shared/protocol";
import { bridgeSpanFrom, type BridgeAxis } from "@colony/shared/bridgePieces";
import { BUILD_COSTS, FOOD_OUTPUT_MULT, footprintOf, footprintPartOffsets, PASTURE_YIELDS } from "@colony/shared/buildings";
import type { ConstructionSiteState, Cost, Player, ResourceKey, TileCoord, TownCenter } from "./types.js";
import { GAME_DAY_TICKS,
  ABBEY_GROUNDS_RADIUS, ARCHER_WOOD_COST, BARN_FARM_RADIUS_TILES, BARN_WOOD_COST, BIG_BUILD_TILES, BLACKSMITH_TOOLS_STOCK_CAP,
  BREAKABLE_TILES, BUILD_SECONDS_BRIDGE_TILE, BUILDERS_GUILD_WOOD_COST, BUILDER_MAX_PER_SITE, BUILDING_NAMES, BUILD_SECONDS_BIG,
  BUILD_SECONDS_COBBLE_ROAD, BUILD_SECONDS_DEFAULT, BUILD_SECONDS_DRAWBRIDGE, BUILD_SECONDS_GATE, BUILD_SECONDS_MOAT, BUILD_SECONDS_HOUSE, BUILD_SECONDS_ROAD,
  BUILD_SECONDS_TOWN_CENTER, BUILD_SECONDS_WALL, BUILD_SECONDS_BED, BUILD_SECONDS_FURNITURE, BUILD_SECONDS_DOOR, BUILD_SECONDS_FLOOR, BUILD_SECONDS_WINDOW, CATAPULT_RANGE, CAVALRY_CHARGE_MULT, CAVALRY_CHARGE_TILES,
  COBBLE_ROAD_ROCK_COST, CRAFT_BUILDING_IRON_COST, CRAFT_BUILDING_TILES, CRAFT_BUILDING_WOOD_COST,
  FOOD_HUT_WOOD_COST, GATE_ROCK_COST, GATE_WOOD_COST, HERO_POPULATION_COST, HOUSE_ROCK_COST, HOUSE_UPGRADE_COSTS,
  HOUSE_WOOD_COST,
  INDUSTRIAL_TILES, IN_PLACE_UPGRADE_TILES, KEEP_COSTS, KEEP_MIN_TOWN_CENTER_LEVEL, KEEP_POPULATION_PER_LEVEL,
  KNIGHT_IRON_COST, KNIGHT_ROCK_COST, MILITIA_IRON_COST, MILITIA_WOOD_COST, NEIGHBOURS_8,
  NO_COLONIST_TILES, ORCHARD_WOOD_COST, PASTURE_WOOD_COST, PIG_PASTURE_WOOD_COST, PLACEABLE_TILES, SHEEP_PASTURE_WOOD_COST, FOOTPRINT_YIELD_PER_TILE, POI_TILES, POPULATION_GATED_TILES, RAM_UNIT_MULT, REACH, ROAD_ROCK_COST,
  SHOP_WOOD_COST, SIEGE_BUILDING_MULT, SIEGE_BUILD_TICKS, SIEGE_POPULATION_COST, SIEGE_WORKSHOP_CAP,
  SIEGE_WORKSHOP_COST, STABLES_COSTS, STONE_WALL_COST, TAVERN_ROCK_COST, TAVERN_WOOD_COST,
  TOWN_CENTER_BASE_POPULATION, TOWN_CENTER_COST, TOWN_CENTER_EXTRA_POPULATION, TOWN_CENTER_LEVEL_BONUS_PER_STEP,
  TOWN_CENTER_LEVEL_POPULATION_BONUS, TOWN_CENTER_MIN_SPACING_TILES, TOWN_CENTER_POI_CLEARANCE_TILES,
  TOWN_CENTER_UPGRADE_COSTS, TRADING_POST_UPGRADE_COSTS, UPGRADE_NAMES, WARD_STONE_TOOLS_COST, WARD_STONE_WOOD_COST, WOOD_WALL_COST, pct,
  RELATION_ALLIED_MIN, RELATION_VASSAL_KEEP,
} from "./constants.js";
import {
  buildingHp, buildingLevel, colonists, constructionSites, farmPlots, gates, minesPlacedOnOre, players, repairPaid,
  repairQueue, respawnQueue, siegeWorkshops, state, towerCooldowns, hearths, mobs, parkedMobs, houseFurniture, wildlife,
} from "./state.js";
import { setTile } from "./chunks.js";
import {
  anchorOfTile, biomeAt, biomeProductionFactor, getBuildingLevel, inBounds, levelBonus, ownerAt, placedFootprint,
  resourceKey, setOwner, tileAtOrNone, tileIndex, tileOfPixel, tileToPixelCenter,
} from "./tiles.js";
import { findAdjacentWalkable, isWalkableTile } from "./pathfinding.js";
import {
  armyDamageMultiplier, barnFarmerCap, barnFarmerCount, barnFieldRoom, farmPlotCountForBarn, fieldStatus, industrialSynergyMultiplier, markFarmFieldsDirty, newFarmPlot, } from "./economy.js";
import {
  anyBuilderAlive, anyoneToBuild, findTownCenterAt, getColonistsAtPost, happinessSpeedMultiplier,
  highestTownCenterLevel, houseCapacity, houseOccupancy, isHouseTile, isMilitaryTile,
  isSynergyBuilding, productionSpeedMultiplier, removeColonistForPost, repairCost,
  settlementKeyNear, settlementStats, settlementTierCap, siteBuilderCount, staffPost, vacancyCountAt,
  colonyChurches, spawnExtraGuards, tilesOfType, topUpTownCenterBuilders, townCenterBonus, townCenterMaxHp,
  unpaidRepairHp,
  updateWardPriestPresence,
} from "./colonists.js";
import {
  guardStats, healAmountFor, militiaCountForLevel, militiaKindForLevel,
  troopsAtPost, unitBuildingSlots,
} from "./units.js";
import {
  gateAt, isTowerTile, resolveTowerPlacement, structureHp, towerCostForLevel, towerInfoLines,
} from "./combat.js";
import { siegeUnitsAt, siegeWorkshopInfo } from "./siege.js";
import { blacksmithForgeInfo, keepHeroInfo } from "./heroes.js";
import { churchSpellShop } from "./spells.js";
import { START_VISION_OFFSETS, broadcastEvent, broadcastTileUpdate, revealAround } from "./net.js";
import { tierOf, tradeInfoFor } from "./diplomacy.js";
import { clanPower, sitePower, vassalInfoFor } from "./vassals.js";
import { HOLD_DAYS, townTaken } from "./townTaken.js";
import { captureSite, isInSiteGrounds, nearSiteGrounds, rebuildKeepBlocker, relationOf, siteAtKeep, } from "./sites.js";
import { SITE_TEMPLATES } from "./siteTemplates.js";
import { clanById, clanIdAt, clanTownCenters, enterClan, isForeignClanTile, makeTownCenter, resetClan, setTileClan, townCentersOfClan, withClan } from "./clans.js";
import { trainInfo, villageLevyInfo } from "./people.js";
import { festivalHallInfo, marketTradeInfo } from "./festivals.js";
import {watchInfoFor} from './watch.js';
import { buildingPostsInfo } from "./work.js";
import { stationOrdersAt, markUnlocked, progressionBlocker, progressionInfo, gatesOpen, houseFurnitureRows, } from "./progression.js";
import { BUILDING_LEVEL_WORK_BONUS, CLAY_PIT_DRY_SECONDS_MULT, CLAY_PIT_WATER_RADIUS_TILES, HOUSE_UPGRADE_FURNITURE, PROGRESSION, type ItemId } from "@colony/shared/progression";
import { AGRI_BUILDING_TILES, SALT_WORKS_WATER_RADIUS_TILES } from "@colony/shared/agri";
import { isBoatYard } from "@colony/shared/boats";
import { yardShoreProblem } from "./boats.js";
import { lockShoreProblem } from "./locks.js";
import { ANVIL_TIER_TEXT, INDUSTRY_STATION_TILES, STAMP_MILL_WATER_RADIUS_TILES } from "@colony/shared/industry";
import { noteOrchardPlanted } from "./agri.js";
import { mineInfo } from "./mines.js";
import {
  STRUCTURE_ORDER_MAX_TILES, STRUCTURE_ORDER_RANGE_TILES, isDoorTile, isFloorTile, isFurnitureTile, isRoomStationTile, isStructureTile,
  isWindowTile, structurePlacementOk, FURNITURE_FOOTPRINT, furnitureFootprint, furniturePartCells, furniturePieceAt, isFurniturePartTile,
} from "@colony/shared/structures";
import { ROOM_REQUIRED_STATIONS } from "@colony/shared/rooms";
import { roomAt, roomInfoAt, roomInfoLines } from "./structures.js";

export function upgradeKnightAt(tx: number, ty: number, level: number) {
  const stats = guardStats("knight", level);
  for (const c of getColonistsAtPost(tx, ty)) {
    if (c.kind !== "knight") continue;
    c.castleLevel = level;
    c.maxHp = stats.maxHp;
    c.hp = stats.maxHp;
  }
  spawnExtraGuards(tx, ty, "knight", level);
}

export function upgradeArcherAt(tx: number, ty: number, level: number) {
  for (const c of getColonistsAtPost(tx, ty)) {
    if (c.kind !== "archer") continue;
    c.castleLevel = level;
    const stats = guardStats("archer", level);
    c.maxHp = stats.maxHp;
    c.hp = stats.maxHp;
  }
  spawnExtraGuards(tx, ty, "archer", level);
}

// Stables: 1 / 2 / 3 riders per level (plus the house bonus, see syncGuardBonusAt).
export function cavalryCountForLevel(level: number): number {
  return Math.min(Math.max(level, 1), 3);
}

export function resolveStablesPlacement(tx: number, ty: number) {
  if (state.tiles[tileIndex(tx, ty)] === TileType.Stables) {
    const level = getBuildingLevel(tx, ty) + 1;
    buildingLevel.set(resourceKey(tx, ty), level);
    const stats = guardStats("cavalry", level);
    for (const c of getColonistsAtPost(tx, ty)) {
      if (c.kind !== "cavalry") continue;
      c.castleLevel = level;
      c.maxHp = stats.maxHp;
      c.hp = stats.maxHp;
    }
    let have = getColonistsAtPost(tx, ty).filter((c) => c.kind === "cavalry").length + vacancyCountAt(tx, ty);
    for (; have < cavalryCountForLevel(level); have++) staffPost(tx, ty, "cavalry", level);
    announceUpgrade(TileType.Stables, level);
    return;
  }
  setTile(tileIndex(tx, ty), TileType.Stables);
  broadcastTileUpdate(tx, ty, TileType.Stables);
  staffPost(tx, ty, "cavalry", 1);
}

export function upgradeMilitiaAt(tx: number, ty: number, level: number) {
  const newKind = militiaKindForLevel(level);
  const stats = guardStats(newKind, level);
  for (const c of getColonistsAtPost(tx, ty)) {
    if (!isMilitiaLineKind(c.kind)) continue;
    c.kind = newKind;
    c.castleLevel = level;
    c.maxHp = stats.maxHp;
    c.hp = stats.maxHp;
  }
  const targetCount = militiaCountForLevel(level);
  let currentCount = 0;
  for (const c of colonists.values()) {
    if (isMilitiaLineKind(c.kind) && c.postX === tx && c.postY === ty) currentCount++;
  }
  currentCount += vacancyCountAt(tx, ty);
  for (let i = currentCount; i < targetCount; i++) {
    staffPost(tx, ty, newKind, level);
  }
}

export function announceUpgrade(baseType: TileType, level: number) {
  broadcastEvent("upgrade", `${UPGRADE_NAMES[baseType] ?? "A building"} upgraded to level ${level}`);
}

export function tryLevelUpInPlace(tx: number, ty: number, matchTypes: TileType[]): TileCoord | null {
  const current = state.tiles[tileIndex(tx, ty)] as TileType;
  if (!matchTypes.includes(current)) return null;
  const currentLevel = getBuildingLevel(tx, ty);
  if (currentLevel >= 3) return null;
  buildingLevel.set(resourceKey(tx, ty), currentLevel + 1);
  announceUpgrade(current, currentLevel + 1);
  return { x: tx, y: ty };
}

export function canAffordHouseUpgrade(current: TileType): boolean {
  if (current === TileType.BigHouse) {
    return state.stock.wood >= HOUSE_UPGRADE_COSTS[1].wood! && state.stock.rock >= HOUSE_UPGRADE_COSTS[1].rock! && state.stock.clothes >= HOUSE_UPGRADE_COSTS[1].clothes!;
  }
  return state.stock.wood >= HOUSE_UPGRADE_COSTS[0].wood! && state.stock.rock >= HOUSE_UPGRADE_COSTS[0].rock!;
}

// Crafting plan step 4: the furniture upgrading the house `current` uses up (undefined: not a house upgrade).
function houseUpgradeFurniture(current: TileType): Partial<Record<ItemId, number>> | undefined {
  return current === TileType.House ? HOUSE_UPGRADE_FURNITURE[0] : current === TileType.BigHouse ? HOUSE_UPGRADE_FURNITURE[1] : undefined;
}
// "2 Bed, 1 Table" still missing from the store for upgrading `current` ("" = none; creative and unlock-all need none).
export function missingHouseFurniture(current: TileType): string {
  const need = houseUpgradeFurniture(current);
  if (!need || state.creative || gatesOpen()) return "";
  return (Object.entries(need) as [ItemId, number][]).filter(([id, n]) => itemCount(id) < n)
    .map(([id, n]) => `${n - itemCount(id)} ${PROGRESSION.items[id].label}`).join(", ");
}

// The upgrade goods are charged at placement (placementCost), so a queued upgrade can't overdraw later. The furniture
// used up then is set into the house now (houseFurniture: drawn inside, interiors.ts); a new house starts bare.
export function resolveHousePlacement(tx: number, ty: number) {
  const current = state.tiles[tileIndex(tx, ty)] as TileType;
  const key = resourceKey(tx, ty), pieces = houseUpgradeFurniture(current);
  if (pieces) houseFurniture.set(key, [...(houseFurniture.get(key) ?? []), ...Object.entries(pieces).flatMap(([id, n]) => Array<string>(n ?? 0).fill(id))]);
  else houseFurniture.delete(key);
  if (current === TileType.BigHouse) {
    setTile(tileIndex(tx, ty), TileType.HouseLevel2);
    broadcastTileUpdate(tx, ty, TileType.HouseLevel2);
    announceUpgrade(TileType.House, 3);
    return;
  }
  if (current === TileType.House) {
    setTile(tileIndex(tx, ty), TileType.BigHouse);
    broadcastTileUpdate(tx, ty, TileType.BigHouse);
    announceUpgrade(TileType.House, 2);
    return;
  }
  setTile(tileIndex(tx, ty), TileType.House);
  broadcastTileUpdate(tx, ty, TileType.House);
}

export function resolveKnightPlacement(tx: number, ty: number) {
  const current = state.tiles[tileIndex(tx, ty)] as TileType;
  if (current === TileType.CastleLevel2) {
    setTile(tileIndex(tx, ty), TileType.CastleLevel3);
    broadcastTileUpdate(tx, ty, TileType.CastleLevel3);
    upgradeKnightAt(tx, ty, 3);
    announceUpgrade(TileType.KnightPost, 3);
    return;
  }
  if (current === TileType.KnightPost) {
    setTile(tileIndex(tx, ty), TileType.CastleLevel2);
    broadcastTileUpdate(tx, ty, TileType.CastleLevel2);
    upgradeKnightAt(tx, ty, 2);
    announceUpgrade(TileType.KnightPost, 2);
    return;
  }
  setTile(tileIndex(tx, ty), TileType.KnightPost);
  broadcastTileUpdate(tx, ty, TileType.KnightPost);
  staffPost(tx, ty, "knight", 1);
}

export function resolveMilitiaPlacement(tx: number, ty: number) {
  const current = state.tiles[tileIndex(tx, ty)] as TileType;
  if (current === TileType.MilitiaCamp2) {
    setTile(tileIndex(tx, ty), TileType.MilitiaCamp3);
    broadcastTileUpdate(tx, ty, TileType.MilitiaCamp3);
    upgradeMilitiaAt(tx, ty, 3);
    announceUpgrade(TileType.MilitiaPost, 3);
    return;
  }
  if (current === TileType.MilitiaPost) {
    setTile(tileIndex(tx, ty), TileType.MilitiaCamp2);
    broadcastTileUpdate(tx, ty, TileType.MilitiaCamp2);
    upgradeMilitiaAt(tx, ty, 2);
    announceUpgrade(TileType.MilitiaPost, 2);
    return;
  }
  setTile(tileIndex(tx, ty), TileType.MilitiaPost);
  broadcastTileUpdate(tx, ty, TileType.MilitiaPost);
  staffPost(tx, ty, "militia", 1);
  staffPost(tx, ty, "militia", 1);
}

export function resolveArcherPlacement(tx: number, ty: number) {
  const here = state.tiles[tileIndex(tx, ty)] as TileType;
  if (here === TileType.ArcherPost) {
    const newLevel = getBuildingLevel(tx, ty) + 1;
    buildingLevel.set(resourceKey(tx, ty), newLevel);
    upgradeArcherAt(tx, ty, newLevel);
    announceUpgrade(here, newLevel);
    return;
  }
  setTile(tileIndex(tx, ty), TileType.ArcherPost);
  broadcastTileUpdate(tx, ty, TileType.ArcherPost);
  staffPost(tx, ty, "archer", 1);
}

export function resolveMinePlacement(
  tx: number,
  ty: number,
  mineType: TileType,
  oreType: TileType,
  minerKind: "ironMiner" | "rockMiner"
) {
  const current = state.tiles[tileIndex(tx, ty)] as TileType;
  if (current === mineType) {
    const currentLevel = getBuildingLevel(tx, ty);
    buildingLevel.set(resourceKey(tx, ty), currentLevel + 1);
    announceUpgrade(mineType, currentLevel + 1);
    // Several workers per work building (2026-12-11): a level-up speeds every worker up and adds places the player
    // fills (work.ts); nobody new comes by themselves (the older one-post suites, legacyStaff, keep +1 per level).
    if (state.legacyStaff) staffPost(tx, ty, minerKind);
    return;
  }
  setTile(tileIndex(tx, ty), mineType);
  broadcastTileUpdate(tx, ty, mineType);
  // Remembered (saved) so a demolished Mine gives its iron ore back and a Quarry its rock.
  if (current === oreType) minesPlacedOnOre.add(resourceKey(tx, ty));
  staffPost(tx, ty, minerKind);
}

export function resolveLumberjackPlacement(tx: number, ty: number) {
  const upgraded = tryLevelUpInPlace(tx, ty, [TileType.LumberjackPost]);
  if (upgraded) return;
  setTile(tileIndex(tx, ty), TileType.LumberjackPost);
  broadcastTileUpdate(tx, ty, TileType.LumberjackPost);
  staffPost(tx, ty, "lumberjack");
}

// Farm labour (2026-11-06): a Barn employs BARN_FIELD_SHARES_BY_LEVEL farmers (a level-up adds the difference).
export function resolveBarnPlacement(tx: number, ty: number) {
  const upgraded = tryLevelUpInPlace(tx, ty, [TileType.BarnPost]);
  if (!upgraded) {
    setTile(tileIndex(tx, ty), TileType.BarnPost);
    broadcastTileUpdate(tx, ty, TileType.BarnPost);
  }
  topUpBarnFarmers(tx, ty);
  markFarmFieldsDirty();
}

// Queues (or staffs) farmers until the Barn's farmers plus the vacancies queued for it reach its level's count.
export function topUpBarnFarmers(tx: number, ty: number) {
  const queued = respawnQueue.filter((q) => q.kind === "farmer" && q.tx === tx && q.ty === ty).length;
  for (let n = barnFarmerCount(tx, ty) + queued; n < barnFarmerCap(tx, ty); n++) staffPost(tx, ty, "farmer");
}

export function resolveChurchPlacement(tx: number, ty: number) {
  const upgraded = tryLevelUpInPlace(tx, ty, [TileType.ChurchPost]);
  if (upgraded) return;
  setTile(tileIndex(tx, ty), TileType.ChurchPost);
  broadcastTileUpdate(tx, ty, TileType.ChurchPost);
  staffPost(tx, ty, "bishop");
}

export function resolvePasturePlacement(tx: number, ty: number) {
  const upgraded = tryLevelUpInPlace(tx, ty, [TileType.Pasture]);
  if (upgraded) return;
  setTile(tileIndex(tx, ty), TileType.Pasture);
  broadcastTileUpdate(tx, ty, TileType.Pasture);
  staffPost(tx, ty, "farmhand");
}

export function resolvePigPasturePlacement(tx: number, ty: number) {
  const upgraded = tryLevelUpInPlace(tx, ty, [TileType.PigPasture]);
  if (upgraded) return;
  setTile(tileIndex(tx, ty), TileType.PigPasture);
  broadcastTileUpdate(tx, ty, TileType.PigPasture);
  staffPost(tx, ty, "farmhand");
}

export function resolveOrchardPlacement(tx: number, ty: number) {
  const upgraded = tryLevelUpInPlace(tx, ty, [TileType.Orchard]);
  // Several workers per work building: no new orchardist by itself (see resolveMinePlacement).
  if (upgraded) { if (state.legacyStaff) staffPost(tx, ty, "farmhand"); return; }
  setTile(tileIndex(tx, ty), TileType.Orchard);
  // Agriculture extras: a new orchard is a sapling (its age counts from today).
  noteOrchardPlanted(tx, ty);
  broadcastTileUpdate(tx, ty, TileType.Orchard);
  staffPost(tx, ty, "farmhand");
}

export function resolveWoolFarmPlacement(tx: number, ty: number) {
  const upgraded = tryLevelUpInPlace(tx, ty, [TileType.WoolFarm]);
  if (upgraded) return;
  setTile(tileIndex(tx, ty), TileType.WoolFarm);
  broadcastTileUpdate(tx, ty, TileType.WoolFarm);
  staffPost(tx, ty, "farmhand");
}

// Farm labour (2026-11-06): a Hemp Field is a field like a Farm Plot: no farmhand of its own, tended by a Barn's
// farmers (economy.ts assignFieldsToBarns). It has no levels.
export function resolveCottonFarmPlacement(tx: number, ty: number) {
  if (state.tiles[tileIndex(tx, ty)] === TileType.CottonFarm) return;
  setTile(tileIndex(tx, ty), TileType.CottonFarm);
  broadcastTileUpdate(tx, ty, TileType.CottonFarm);
  farmPlots.set(resourceKey(tx, ty), newFarmPlot("hemp"));
  markFarmFieldsDirty();
}

export function resolveTailorShopPlacement(tx: number, ty: number) {
  const upgraded = tryLevelUpInPlace(tx, ty, [TileType.TailorShop]);
  if (upgraded) return;
  setTile(tileIndex(tx, ty), TileType.TailorShop);
  broadcastTileUpdate(tx, ty, TileType.TailorShop);
  staffPost(tx, ty, "artisan");
}

export function resolveBlacksmithPlacement(tx: number, ty: number) {
  const upgraded = tryLevelUpInPlace(tx, ty, [TileType.Blacksmith]);
  if (upgraded) return;
  setTile(tileIndex(tx, ty), TileType.Blacksmith);
  broadcastTileUpdate(tx, ty, TileType.Blacksmith);
  staffPost(tx, ty, "artisan");
}

export function resolveLuxuryWorkshopPlacement(tx: number, ty: number) {
  const upgraded = tryLevelUpInPlace(tx, ty, [TileType.LuxuryWorkshop]);
  if (upgraded) return;
  setTile(tileIndex(tx, ty), TileType.LuxuryWorkshop);
  broadcastTileUpdate(tx, ty, TileType.LuxuryWorkshop);
  staffPost(tx, ty, "artisan");
}

export function resolveBreweryPlacement(tx: number, ty: number) {
  const upgraded = tryLevelUpInPlace(tx, ty, [TileType.Brewery]);
  if (upgraded) return;
  setTile(tileIndex(tx, ty), TileType.Brewery);
  broadcastTileUpdate(tx, ty, TileType.Brewery);
  staffPost(tx, ty, "artisan");
}

// Progression tree phase 3: the metal chain's artisan stations (Charcoal Burner, Bloomery).
// Seconds multiplier for a station's batch: a Clay Pit away from water digs slower (1 beside water).
export function clayDigSecondsMult(tile: TileType, tx: number, ty: number): number {
  return tile === TileType.ClayPit && !clayPitWaterNear(tx, ty) ? CLAY_PIT_DRY_SECONDS_MULT : 1;
}

export function clayPitWaterNear(tx: number, ty: number, r = CLAY_PIT_WATER_RADIUS_TILES): boolean {
  for (let y = ty - r; y <= ty + r; y++) {
    for (let x = tx - r; x <= tx + r; x++) {
      const t = tileAtOrNone(x, y);
      if (isWaterTile(t) || t === TileType.Moat) return true;
    }
  }
  return false;
}

export function resolveStationPlacement(tx: number, ty: number, tile: TileType) {
  const upgraded = tryLevelUpInPlace(tx, ty, [tile]);
  if (upgraded) return;
  setTile(tileIndex(tx, ty), tile);
  broadcastTileUpdate(tx, ty, tile);
  // Agriculture extras: the Cellar has no worker.
  if (tile !== TileType.Cellar) staffPost(tx, ty, "artisan");
}

export function resolveTavernPlacement(tx: number, ty: number) {
  const upgraded = tryLevelUpInPlace(tx, ty, [TileType.Tavern]);
  if (upgraded) return;
  setTile(tileIndex(tx, ty), TileType.Tavern);
  broadcastTileUpdate(tx, ty, TileType.Tavern);
  staffPost(tx, ty, "artisan");
}

// Hunter's Hut / Forager's Hut: a level-up speeds its workers and adds places the player fills (like a mine).
// The Builders' Guild adds one builder per level.
export function resolveFoodHutPlacement(tx: number, ty: number, hutType: TileType, kind: "hunter" | "forager" | "builder") {
  const current = state.tiles[tileIndex(tx, ty)] as TileType;
  if (current === hutType) {
    const currentLevel = getBuildingLevel(tx, ty);
    buildingLevel.set(resourceKey(tx, ty), currentLevel + 1);
    announceUpgrade(hutType, currentLevel + 1);
    if (kind === "builder" || state.legacyStaff) staffPost(tx, ty, kind);
    return;
  }
  setTile(tileIndex(tx, ty), hutType);
  broadcastTileUpdate(tx, ty, hutType);
  staffPost(tx, ty, kind);
}

// A new Town Center (instant when none stands or no builder is alive; see handleSetTileInner), or a
// level-up of an existing one: the level raises its max HP (and heals by the difference).
// `profile`: the player who made it, when known (Q3.0b owner.profile; a builder-finished site has none recorded).
export function resolveTownCenterPlacement(tx: number, ty: number, profile?: string) {
  const existing = findTownCenterAt(tx, ty);
  if (existing) {
    if (existing.level >= 3) return;
    const oldMax = townCenterMaxHp(existing.level);
    existing.level++;
    existing.hp = Math.min(townCenterMaxHp(existing.level), existing.hp + townCenterMaxHp(existing.level) - oldMax);
    announceUpgrade(TileType.TownCenter, existing.level);
    topUpTownCenterBuilders(existing);
    return;
  }
  setTile(tileIndex(tx, ty), TileType.TownCenter);
  const tc = makeTownCenter(tx, ty, townCenterMaxHp(1), clanIdAt(tx, ty), profile);
  // Forts phase B: a Town Center on a razed fort's keep tile captures the fort (its outpost).
  const fort = siteAtKeep(tx, ty);
  if (fort && fort.cleared && !fort.captured) tc.name = captureSite(fort, tc.owner!);
  // A Solo hero's first Town Center, however it was placed: they are settled, and the normal goal track starts from its
  // first goal. Later ones (Q4.4: a new town after the old one fell) change neither.
  if (state.solo && state.progress.settledDay === undefined && clanTownCenters().length === 0) {
    state.progress.settledDay = Math.floor(state.cycleTick / GAME_DAY_TICKS);
    state.goalIndex = 0;
  }
  state.townCenters.push(tc);
  broadcastTileUpdate(tx, ty, TileType.TownCenter);
  revealAround(tx, ty, START_VISION_OFFSETS);
  topUpTownCenterBuilders(tc);
  // Q4.11: a town, not a camp: its people and stores come with it.
  if (fort?.captured && fort.faction === "human" && tc.name) return townTaken.run(fort, tc);
  broadcastEvent("build", tc.name ? `${tc.name} stands: the fort is yours` : "A new Town Center stands");
}

// Mob damage brought it down: it is removed for good (a new one can be placed).
export function destroyTownCenter(tc: TownCenter) {
  state.townCenters = state.townCenters.filter((t) => t !== tc);
  const key = resourceKey(tc.x, tc.y);
  constructionSites.delete(key);
  setTile(tileIndex(tc.x, tc.y), TileType.Empty);
  broadcastTileUpdate(tc.x, tc.y, TileType.Empty);
  broadcastEvent(
    "death",
    townCentersOfClan(tc.clan).length > 0 ? "A Town Center has been destroyed" : "The last Town Center has been destroyed. You carry on: found a new town wherever you like, or raise a Town Center on the ruined keep of a cleared fort"
  );
}

// True when placing `tile` on the existing `current` building upgrades it in place.
export function isInPlaceUpgrade(tile: TileType, current: TileType, tx: number, ty: number): boolean {
  if (tile === TileType.House) {
    return (current === TileType.House || current === TileType.BigHouse) && canAffordHouseUpgrade(current);
  }
  if (tile === TileType.KnightPost) return current === TileType.KnightPost || current === TileType.CastleLevel2;
  if (tile === TileType.MilitiaPost) return current === TileType.MilitiaPost || current === TileType.MilitiaCamp2;
  if (tile === TileType.ArcherPost || tile === TileType.Stables) {
    return current === tile && getBuildingLevel(tx, ty) < 3;
  }
  if (tile === TileType.TownCenter) return current === TileType.TownCenter && (findTownCenterAt(tx, ty)?.level ?? 3) < 3;
  return tile === current && IN_PLACE_UPGRADE_TILES.includes(tile) && getBuildingLevel(tx, ty) < 3;
}

// Extra guards from living next to houses: +1 per adjacent house, diagonals included (at most 7,
// since placement always keeps one orthogonal tile free for the units to spawn onto).
export function adjacentHouseCount(tx: number, ty: number): number {
  let n = 0;
  for (const [dx, dy] of NEIGHBOURS_8) {
    const nx = tx + dx;
    const ny = ty + dy;
    if (inBounds(nx, ny) && isHouseTile(state.tiles[tileIndex(nx, ny)] as TileType)) n++;
  }
  return n;
}

// Open one unit building's tier-headcount posts (unitBuildingSlots.base) as vacancies "Train unit" fills (staffed at
// once in legacy test mode). Never removes units; soldiers trained past it stay (Q3.2: no troop cap).
export function syncGuardBonusAt(tx: number, ty: number) {
  const slots = unitBuildingSlots(tx, ty);
  if (!slots) return;
  let have = troopsAtPost(tx, ty, slots.kind);
  for (const q of respawnQueue) if (q.tx === tx && q.ty === ty) have++;
  for (let i = have; i < slots.base; i++) staffPost(tx, ty, slots.kind, slots.level);
}

export function walkableNeighbourCount(tx: number, ty: number, ignoreX: number, ignoreY: number): number {
  let n = 0;
  for (const [nx, ny] of [[tx + 1, ty], [tx - 1, ty], [tx, ty + 1], [tx, ty - 1]] as const) {
    if (nx === ignoreX && ny === ignoreY) continue;
    // (A blueprint is open only for now.)
    if (isWalkableTile(nx, ny) && !constructionSites.has(resourceKey(nx, ny))) n++;
  }
  return n;
}

// A unit building must keep at least one open neighbouring tile for its units to spawn onto.
// Refuse any solid placement that would seal one in (or a unit building with no open side).
export function sealsInSpawner(tx: number, ty: number, tile: TileType): boolean {
  if (!isSolidTile(tile)) return false;
  if (isMilitaryTile(tile) && walkableNeighbourCount(tx, ty, -1, -1) === 0) return true;
  for (const [nx, ny] of [[tx + 1, ty], [tx - 1, ty], [tx, ty + 1], [tx, ty - 1]] as const) {
    if (!inBounds(nx, ny) || !isMilitaryTile(state.tiles[tileIndex(nx, ny)] as TileType)) continue;
    if (walkableNeighbourCount(nx, ny, tx, ty) === 0) return true;
  }
  return false;
}

// `blueprint`: a piece of a building template order (buildingTemplates.ts): its station's "needs a roofed room" is
// met by the template's own walls, which are queued in the same order.
// `rot` (gap closure G1): a 2-tile furniture piece's turn (furnitureFootprint; undefined: a Bed stays 1x1).
export function handleSetTile(player: Player, tx: number, ty: number, tile: TileType, skipReach = false, blueprint = false, rot?: number) {
  if (player.dead || isFortPart(tile)) return;
  if (!inBounds(tx, ty)) return;
  if (tile !== TileType.Empty && !PLACEABLE_TILES.includes(tile)) return;
  if (tile !== TileType.Empty && !isSolidTile(state.tiles[tileIndex(tx, ty)] as TileType) && sealsInSpawner(tx, ty, tile)) return refuse(player, "That would wall in the soldiers of the building beside it: leave it a way out");
  handleSetTileInner(player, tx, ty, tile, skipReach, blueprint, rot);
  syncGuardBonusAt(tx, ty);
}

export function placementCost(tile: TileType, current: TileType, tx: number, ty: number): Cost {
  // A wall's own stone (or wood) goes into the rampart raised on it.
  if (tile === TileType.Rampart && (current === TileType.Wall || current === TileType.StoneWall)) {
    const { rock = 0, wood = 0 } = BUILD_COSTS[TileType.Rampart] as Cost;
    return current === TileType.StoneWall ? { rock: Math.max(1, rock - STONE_WALL_COST), wood } : { rock, wood: Math.max(0, wood - WOOD_WALL_COST) };
  }
  if (isFortification(tile)) return { ...BUILD_COSTS[tile as keyof typeof BUILD_COSTS] };
  // Modular building phase 2: furniture (shared BUILD_COSTS).
  if (isFurnitureTile(tile)) return { ...BUILD_COSTS[tile as keyof typeof BUILD_COSTS] };
  // One furnace: the Blacksmith costs no iron (shared BUILD_COSTS); the old craft-building cost for the older suites.
  if (tile === TileType.Blacksmith && !state.testUnlockAll) return { ...BUILD_COSTS[TileType.Blacksmith] };
  switch (tile) {
    case TileType.CityWatch:return {...BUILD_COSTS[TileType.CityWatch]};
    case TileType.Prison: return { ...BUILD_COSTS[TileType.Prison] };
    case TileType.Wall:
      return { wood: WOOD_WALL_COST };
    case TileType.StoneWall:
      return { rock: STONE_WALL_COST };
    case TileType.Gate:
      return { wood: GATE_WOOD_COST, rock: GATE_ROCK_COST };
    case TileType.Moat:
    case TileType.Drawbridge:
    case TileType.PropFence:
    case TileType.FenceGate:
      return { ...BUILD_COSTS[tile] };
    // Modular building phase 1: room pieces (shared BUILD_COSTS).
    case TileType.WoodDoor:
    case TileType.StoneDoor:
    case TileType.WoodWindow:
    case TileType.StoneWindow:
    case TileType.WoodFloor:
    case TileType.StoneFloor:
    case TileType.Bed:
      return { ...BUILD_COSTS[tile] };
    // Progression tree phase 3: an upgrade costs the build cost again (x the new level).
    case TileType.CharcoalBurner:
    case TileType.Bloomery:
    case TileType.Mill:
    case TileType.Bakery:
    case TileType.ClayPit:
    case TileType.Kiln:
    // Deep mines: the coal / copper / tin mines, the same rule.
    case TileType.CoalMine:
    case TileType.CopperMine:
    case TileType.TinMine:
    // Agriculture extras: the same rule.
    case TileType.SaltWorks:
    case TileType.Smokehouse:
    case TileType.Dairy:
    case TileType.Cellar:
    // Industry extras: the same rule.
    case TileType.Foundry:
    case TileType.CarpentersShop:
    case TileType.MasonsYard:
    case TileType.StampMill:
    case TileType.Dock:
    case TileType.Shipyard:
    case TileType.RiverLock:
    case TileType.Glassworks:
    case TileType.Mint:
    case TileType.LimeQuarry:
    case TileType.GoldMine:
    case TileType.LeadMine:
    // Stardew phase 5d: animal houses, the same rule.
    case TileType.ChickenCoop:
    case TileType.LivestockBarn:
    case TileType.PigSty:
    case TileType.SheepPen: {
      const mult = levelAfterPlacement(tile, current, tx, ty);
      return Object.fromEntries(Object.entries(BUILD_COSTS[tile]).map(([k, n]) => [k, n * mult]));
    }
    case TileType.Road:
      return { rock: ROAD_ROCK_COST };
    case TileType.CobbleRoad:
      return { rock: COBBLE_ROAD_ROCK_COST };
    case TileType.ArcherPost:
      return { wood: ARCHER_WOOD_COST };
    case TileType.Tower:
      return towerCostForLevel(levelAfterPlacement(tile, current, tx, ty));
    case TileType.KnightPost:
      return { iron: KNIGHT_IRON_COST, rock: KNIGHT_ROCK_COST };
    case TileType.Stables:
      return STABLES_COSTS[Math.min(Math.max(levelAfterPlacement(tile, current, tx, ty), 1), 3) - 1];
    case TileType.SiegeWorkshop:
      return SIEGE_WORKSHOP_COST;
    case TileType.House:
      if (current === TileType.BigHouse) return { ...HOUSE_UPGRADE_COSTS[1] };
      if (current === TileType.House) return { ...HOUSE_UPGRADE_COSTS[0] };
      return { wood: HOUSE_WOOD_COST, rock: HOUSE_ROCK_COST };
    case TileType.BarnPost:
      return { wood: BARN_WOOD_COST };
    // 2x2 pastures: the new paddock pays its fencing; levelling one up (or a legacy 1x1) stays free.
    case TileType.Pasture:
      return current === tile ? {} : { wood: PASTURE_WOOD_COST };
    case TileType.WoolFarm:
      return current === tile ? {} : { wood: SHEEP_PASTURE_WOOD_COST };
    case TileType.PigPasture:
      return current === tile ? {} : { wood: PIG_PASTURE_WOOD_COST };
    // 2x2 orchards (2026-11-06), like the pastures.
    case TileType.Orchard:
      return current === tile ? {} : { wood: ORCHARD_WOOD_COST };
    case TileType.ChurchPost:
      return { ...BUILD_COSTS[TileType.ChurchPost] };
    case TileType.WardStone:
      return { wood: WARD_STONE_WOOD_COST, tools: WARD_STONE_TOOLS_COST };
    case TileType.Market:
      return { wood: SHOP_WOOD_COST };
    // Forts phase E: levelling a Trading Post up costs TRADING_POST_UPGRADE_COSTS.
    case TileType.GoldShop:
      return current === tile ? TRADING_POST_UPGRADE_COSTS[Math.min(getBuildingLevel(tx, ty), 2) - 1] : { wood: SHOP_WOOD_COST };
    case TileType.Tavern:
      return { wood: TAVERN_WOOD_COST, rock: TAVERN_ROCK_COST };
    case TileType.MilitiaPost:
      return { wood: MILITIA_WOOD_COST, iron: MILITIA_IRON_COST };
    case TileType.HunterHut:
    case TileType.ForagerHut:
      return { wood: FOOD_HUT_WOOD_COST };
    case TileType.BuildersGuild:
      return { wood: BUILDERS_GUILD_WOOD_COST };
    case TileType.Keep:
      return KEEP_COSTS[Math.min(Math.max(levelAfterPlacement(tile, current, tx, ty), 1), 3) - 1];
    case TileType.TownCenter: {
      const tc = current === TileType.TownCenter ? findTownCenterAt(tx, ty) : undefined;
      return tc ? TOWN_CENTER_UPGRADE_COSTS[Math.min(tc.level, 2) - 1] : TOWN_CENTER_COST;
    }
  }
  if (CRAFT_BUILDING_TILES.includes(tile)) return { wood: CRAFT_BUILDING_WOOD_COST, iron: CRAFT_BUILDING_IRON_COST };
  return {};
}

export function formatCost(cost: Cost): string {
  const parts = Object.entries(cost).map(([key, amount]) => `${amount} ${key === "luxuryItems" ? "luxury items" : key === "cotton" ? "hemp" : key}`);
  return parts.length > 0 ? parts.join(" + ") : "Free";
}

// A new Town Center keeps its distance from every other one (built or under construction), from the
// Abbey and from ruins / encampments.
// True when (tx, ty) is closer than TOWN_CENTER_MIN_SPACING_TILES to a Town Center or a queued one.
export function townCenterTooClose(tx: number, ty: number): boolean {
  for (const tc of state.townCenters) {
    if (Math.hypot(tc.x - tx, tc.y - ty) < TOWN_CENTER_MIN_SPACING_TILES) return true;
  }
  for (const site of constructionSites.values()) {
    if (site.target === TileType.TownCenter && Math.hypot(site.tx - tx, site.ty - ty) < TOWN_CENTER_MIN_SPACING_TILES) return true;
  }
  return false;
}

export function townCenterSpotOk(tx: number, ty: number): boolean {
  if (townCenterTooClose(tx, ty)) return false;
  if (state.abbeyCenter && Math.hypot(state.abbeyCenter.x - tx, state.abbeyCenter.y - ty) < ABBEY_GROUNDS_RADIUS + TOWN_CENTER_POI_CLEARANCE_TILES) return false;
  // Forts phase B: not next to a fort's reserved grounds either.
  if (nearSiteGrounds(tx, ty, TOWN_CENTER_POI_CLEARANCE_TILES)) return false;
  const r = TOWN_CENTER_POI_CLEARANCE_TILES;
  for (let y = ty - r; y <= ty + r; y++) {
    for (let x = tx - r; x <= tx + r; x++) {
      if (inBounds(x, y) && POI_TILES.has(state.tiles[tileIndex(x, y)] as TileType)) return false;
    }
  }
  return findAdjacentWalkable(tx, ty) !== null;
}

// The level a building will have once `tile` placed on `current` resolves (1 for a new building).
export function levelAfterPlacement(tile: TileType, current: TileType, tx: number, ty: number): number {
  if (current === TileType.Empty || !isInPlaceUpgrade(tile, current, tx, ty)) return 1;
  return currentBuildingLevel(tx, ty, current) + 1;
}

export function currentBuildingLevel(tx: number, ty: number, t: TileType): number {
  if (t === TileType.BigHouse || t === TileType.CastleLevel2 || t === TileType.MilitiaCamp2) return 2;
  if (t === TileType.HouseLevel2 || t === TileType.CastleLevel3 || t === TileType.MilitiaCamp3) return 3;
  if (t === TileType.House || t === TileType.KnightPost || t === TileType.MilitiaPost) return 1;
  if (t === TileType.TownCenter) return findTownCenterAt(tx, ty)?.level ?? 1;
  return getBuildingLevel(tx, ty);
}

export function buildTicksFor(tile: TileType, level: number): number {
  const base =
    isFurnitureTile(tile)
      ? BUILD_SECONDS_FURNITURE
      : isFloorTile(tile)
      ? BUILD_SECONDS_FLOOR
      : isDoorTile(tile)
      ? BUILD_SECONDS_DOOR
      : isWindowTile(tile)
      ? BUILD_SECONDS_WINDOW
      : tile === TileType.Bed
      ? BUILD_SECONDS_BED
      : tile === TileType.Road
      ? BUILD_SECONDS_ROAD
      : tile === TileType.CobbleRoad
        ? BUILD_SECONDS_COBBLE_ROAD
        : tile === TileType.Wall || tile === TileType.StoneWall || tile === TileType.PropFence
      ? BUILD_SECONDS_WALL
      : tile === TileType.FenceGate
      ? BUILD_SECONDS_DOOR
      : tile === TileType.Gate
      ? BUILD_SECONDS_GATE
      : tile === TileType.Moat
      ? BUILD_SECONDS_MOAT
      : tile === TileType.Drawbridge
      ? BUILD_SECONDS_DRAWBRIDGE
      : tile === TileType.House
        ? BUILD_SECONDS_HOUSE
        : tile === TileType.TownCenter
          ? BUILD_SECONDS_TOWN_CENTER
          : BIG_BUILD_TILES.has(tile)
            ? BUILD_SECONDS_BIG
            : BUILD_SECONDS_DEFAULT;
  return Math.round(base * TICK_RATE * Math.max(1, level));
}

export function startConstruction(tx: number, ty: number, tile: TileType, current: TileType, upgrade: boolean) {
  const site: ConstructionSiteState = {
    tx,
    ty,
    target: tile,
    prevTile: current,
    upgrade,
    progress: 0,
    totalTicks: buildTicksFor(tile, levelAfterPlacement(tile, current, tx, ty)),
  };
  constructionSites.set(resourceKey(tx, ty), site);
  if (!upgrade) {
    setTile(tileIndex(tx, ty), TileType.ConstructionSite);
    broadcastTileUpdate(tx, ty, TileType.ConstructionSite);
  }
}

export function completeConstruction(key: string, site: ConstructionSiteState) {
  constructionSites.delete(key);
  const index = tileIndex(site.tx, site.ty);
  if (site.upgrade) {
    // The building changed under a queued upgrade (destroyed or replaced): nothing left to upgrade.
    if (state.tiles[index] !== site.prevTile) return;
  } else {
    if (state.tiles[index] !== TileType.ConstructionSite) return;
    setTile(index, site.prevTile);
  }
  if (site.axis) bridgeAxes.set(key, site.axis);
  resolvePlacement(site.tx, site.ty, site.target, site.prevTile);
  if (site.target === TileType.Rampart) buildingHp.delete(key);
  makeWay(site.tx, site.ty);
  syncGuardBonusAt(site.tx, site.ty);
  if (!site.upgrade) perkHooks.done(site.target, BUILDING_NAMES[site.target] ?? "A building");
  // Village people: devout villagers are glad of a new (or bigger) Church.
  if (state.tiles[index] === TileType.ChurchPost && ownerAt(index) === 0) noteVillageChurchBuilt(site.tx, site.ty);
}

// People may walk over a blueprint: whoever stands where the finished building is now steps out to the nearest open tile.
function makeWay(tx: number, ty: number) {
  const size = placedFootprint(tx, ty), half = fortPartner(state.tiles[tileIndex(tx, ty)]);
  const covers = (x: number, y: number) => (x >= tx && y >= ty && x < tx + size.w && y < ty + size.h) || (!!half && x === tx + half.dx && y === ty + half.dy);
  const open = (x: number, y: number) => inBounds(x, y) && !covers(x, y) && state.tiles[tileIndex(x, y)] !== TileType.Rampart && isWalkableTile(x, y);
  for (const bodies of [colonists, players, mobs, wildlife]) for (const b of bodies.values() as Iterable<{ x: number; y: number; path?: unknown[] }>) {
    const t = tileOfPixel(b.x, b.y);
    if (!covers(t.x, t.y) || (isWalkableTile(t.x, t.y) && state.tiles[tileIndex(t.x, t.y)] !== TileType.Rampart)) continue;
    let best: { x: number; y: number } | null = null, near = Infinity;
    for (let r = 1; r <= 6 && !best; r++) for (let y = t.y - r; y <= t.y + r; y++) for (let x = t.x - r; x <= t.x + r; x++) {
      if (Math.max(Math.abs(x - t.x), Math.abs(y - t.y)) !== r || !open(x, y)) continue;
      const at = tileToPixelCenter({ x, y }), d = Math.hypot(at.x - b.x, at.y - b.y);
      if (d < near) { near = d; best = at; }
    }
    if (!best) continue;
    b.x = best.x;
    b.y = best.y;
    if (b.path) b.path = [];
  }
}

// Once per tick, after the builders have worked.
export function updateConstructionSites() {
  for (const [key, site] of Array.from(constructionSites)) {
    const index = tileIndex(site.tx, site.ty);
    // Cleared some other way (e.g. a test rewriting the tile): drop the record.
    if (!site.upgrade && state.tiles[index] !== TileType.ConstructionSite) {
      constructionSites.delete(key);
      continue;
    }
    if (site.progress >= site.totalTicks) {
      // Clans: the finished building resolves in its own clan (costs, toasts, new workers).
      enterClan(clanIdAt(site.tx, site.ty));
      completeConstruction(key, site);
      resetClan();
    }
  }
}

// Flattened [tile index, target, progress 0-1000, upgrade 0/1, builders working] per site.
export function constructionSitesForSnapshot(): number[] {
  const out: number[] = [];
  for (const [key, site] of constructionSites) {
    out.push(
      tileIndex(site.tx, site.ty),
      site.target,
      Math.min(1000, Math.floor((site.progress / site.totalTicks) * 1000)),
      site.upgrade ? 1 : 0,
      siteBuilderCount(key, true)
    );
  }
  return out;
}

// Flattened [tile index, level] for every building above level 1 (Town Centers included).
export function buildingLevelsForSnapshot(): number[] {
  const out: number[] = [];
  for (const [key, level] of buildingLevel) {
    if (level <= 1) continue;
    const [tx, ty] = key.split(",").map(Number);
    out.push(tileIndex(tx, ty), level);
  }
  for (const tc of state.townCenters) if (tc.level > 1) out.push(tileIndex(tc.x, tc.y), tc.level);
  return out;
}

export function sendEvent(player: Player, category: GameEventCategory, text: string) {
  if (player.socket.readyState === player.socket.OPEN) {
    player.socket.send(JSON.stringify({ type: "event", category, text } satisfies ServerMessage));
  }
}

// Removes the building (or site, road, forage) at a tile: its posted workers, level, farm plot, site,
// HP records; mines revert to the ore under them. Player demolish and mob
// destruction (damageBuilding) both end here.
export function demolishTile(tx: number, ty: number, current: TileType) {
  if(isFortPart(current)){const a=fortAnchor(tileAtOrNone,tx,ty);tx=a.x;ty=a.y;current=tileAtOrNone(tx,ty) as TileType;}
  const fortType=current===TileType.ConstructionSite?constructionSites.get(resourceKey(tx,ty))?.target??current:current;
  const partner=fortPartner(fortType);
  if(partner){const x=tx+partner.dx,y=ty+partner.dy;if(tileAtOrNone(x,y)===partner.tile){const revert=isWideBridge(fortType)?TileType.Moat:TileType.Empty;setTile(tileIndex(x,y),revert);broadcastTileUpdate(x,y,revert);gates.delete(tileIndex(x,y));buildingHp.delete(resourceKey(x,y));}}

  // A multi-tile building (or its construction site) takes its whole block with it.
  clearFootprintParts(tx, ty);
  // Gap closure G1: so does a 2-tile furniture piece (its part tiles point at this anchor).
  clearFurnitureParts(tx, ty);
  const siteKey = resourceKey(tx, ty);
  buildingHp.delete(siteKey);
  repairPaid.delete(siteKey);
  // A queued construction or upgrade here is dropped with the tile (no refund).
  const site = constructionSites.get(siteKey);
  constructionSites.delete(siteKey);
  if (current === TileType.ConstructionSite) {
    // Ore / rock under an unfinished mine comes back.
    const revert = site && !site.upgrade ? site.prevTile : TileType.Empty;
    setTile(tileIndex(tx, ty), revert);
    broadcastTileUpdate(tx, ty, revert);
    return;
  }
  // A Ward Stone has no colonist of its own; the Ward Priest merely targets it, and retargets.
  if (!NO_COLONIST_TILES.includes(current) && current !== TileType.WardStone) {
    removeColonistForPost(tx, ty);
  }
  buildingLevel.delete(resourceKey(tx, ty));
  if (isGateTile(current)) gates.delete(tileIndex(tx, ty));
  // Phase H: a drawbridge comes down (demolished or destroyed) to the moat it spanned.
  if (current === TileType.Drawbridge || isWideBridge(current)) {
    setTile(tileIndex(tx, ty), TileType.Moat);
    broadcastTileUpdate(tx, ty, TileType.Moat);
    return;
  }
  if (current === TileType.SiegeWorkshop) siegeWorkshops.delete(resourceKey(tx, ty));
  if (current === TileType.FarmPlot || current === TileType.CottonFarm) {
    farmPlots.delete(resourceKey(tx, ty));
  }
  if (current === TileType.IronMinePost || current === TileType.RockMinePost) {
    const key = resourceKey(tx, ty);
    const revert = !minesPlacedOnOre.has(key) ? TileType.Empty : current === TileType.IronMinePost ? TileType.IronOre : TileType.Rock;
    minesPlacedOnOre.delete(key);
    setTile(tileIndex(tx, ty), revert);
    broadcastTileUpdate(tx, ty, revert);
    return;
  }
  if (isTowerTile(current)) towerCooldowns.delete(resourceKey(tx, ty));
  setTile(tileIndex(tx, ty), TileType.Empty);
  broadcastTileUpdate(tx, ty, TileType.Empty);
}

// ---- Gap closure G1: 2-tile furniture (shared FURNITURE_FOOTPRINT): the anchor holds the piece ----
// Clears the part tiles that point at the anchor (tx, ty).
export function clearFurnitureParts(tx: number, ty: number) {
  for (const [x, y, part] of [[tx + 1, ty, TileType.FurniturePartW], [tx, ty + 1, TileType.FurniturePartN]] as const) {
    if (!inBounds(x, y) || state.tiles[tileIndex(x, y)] !== part) continue;
    setTile(tileIndex(x, y), TileType.Empty);
    broadcastTileUpdate(x, y, TileType.Empty);
  }
}
// Why a 2-tile `tile` turned `rot` can't take its part tile with its anchor at (tx, ty) ("" = it can): on the map,
// open ground or a floor, not a fort's / another clan's, no construction site, nobody standing on it.
function furnitureBlocker(player: Player, tile: TileType, tx: number, ty: number, rot: number | undefined): string {
  for (const [x, y] of furniturePartCells(tx, ty, furnitureFootprint(tile, rot))) {
    const bad = !inBounds(x, y) || !structurePlacementOk(tile, state.tiles[tileIndex(x, y)]) || ownerAt(tileIndex(x, y)) !== 0 ||
      isForeignClanTile(x, y, player.clan) || constructionSites.has(resourceKey(x, y));
    if (!bad && someoneStandsOn(x, y)) return "Someone is standing there. Try again once they move";
    if (bad) return `${BUILDING_NAMES[tile] ?? "This piece"} needs 2 clear tiles (the one you place on and the one ${x > tx ? "east" : "south"} of it; R turns it)`;
  }
  return "";
}

// ---- Multi-tile footprints (FOOTPRINT_BY_TILE): the anchor is the placed (top-left) tile ----
// Clears the part tiles of the complete block anchored at (tx, ty) (none for a 1x1 / legacy building).
export function clearFootprintParts(tx: number, ty: number) {
  const fp = placedFootprint(tx, ty);
  if (fp.w === 1 && fp.h === 1) return;
  for (const [dx, dy] of footprintPartOffsets(fp)) {
    setTile(tileIndex(tx + dx, ty + dy), TileType.Empty);
    broadcastTileUpdate(tx + dx, ty + dy, TileType.Empty);
  }
}

// Why a new `tile` can't take its footprint's part tiles with its anchor at (tx, ty) ("" = it can): each must
// be on the map, Empty, not an NPC fort's, not under construction, and nobody may stand on it.
export function footprintBlocker(tile: TileType, tx: number, ty: number): string {
  const fp = footprintOf(tile);
  for (const [dx, dy] of footprintPartOffsets(fp)) {
    const x = tx + dx;
    const y = ty + dy;
    const bad =
      !inBounds(x, y) || state.tiles[tileIndex(x, y)] !== TileType.Empty || ownerAt(tileIndex(x, y)) !== 0 ||
      constructionSites.has(resourceKey(x, y));
    if (!bad && someoneStandsOn(x, y)) return "Someone is standing there. Try again once they move";
    if (bad) return `${BUILDING_NAMES[tile] ?? "This building"} needs a clear ${fp.w}x${fp.h} block (the tile you place on is its top-left corner)`;
  }
  return "";
}

const toldStanding = new WeakMap<Player, number>();

export function someoneStandsOn(x: number, y: number): boolean {
  for (const other of players.values()) {
    const t = tileOfPixel(other.x, other.y);
    if (t.x === x && t.y === y) return true;
  }
  for (const c of colonists.values()) {
    const t = tileOfPixel(c.x, c.y);
    if (t.x === x && t.y === y) return true;
  }
  return false;
}

// Stamps the part tiles of a new `tile` anchored at (tx, ty) (checked free by footprintBlocker) for clanId.
export function stampFootprintParts(tile: TileType, tx: number, ty: number, clanId: number) {
  for (const [dx, dy] of footprintPartOffsets(footprintOf(tile))) {
    const i = tileIndex(tx + dx, ty + dy);
    buildingHp.delete(resourceKey(tx + dx, ty + dy));
    setTile(i, TileType.BuildingPart);
    setTileClan(i, clanId);
    broadcastTileUpdate(tx + dx, ty + dy, TileType.BuildingPart);
  }
}

// Produce multiplier of the farm anchored at (tx, ty): its footprint's tile count (1 for a legacy 1x1).
export function footprintYieldMult(tx: number, ty: number): number {
  const fp = placedFootprint(tx, ty);
  return fp.w * fp.h * FOOTPRINT_YIELD_PER_TILE;
}

// "" when a new Keep may go up near (tx, ty): its settlement's Town Center is at level 2+ and has no
// Keep (built or queued) yet; else why not.
export function keepPlacementBlocker(tx: number, ty: number): string {
  const key = settlementKeyNear(tx, ty);
  const tc = state.townCenters.find((t) => resourceKey(t.x, t.y) === key);
  if (!tc || tc.level < KEEP_MIN_TOWN_CENTER_LEVEL) return `Keep needs a Town Center at level ${KEEP_MIN_TOWN_CENTER_LEVEL}`;
  const has = (x: number, y: number) => settlementKeyNear(x, y) === key;
  for (const k of tilesOfType(TileType.Keep)) if (clanIdAt(k.x, k.y) === state.clan.id && has(k.x, k.y)) return "This settlement already has a Keep";
  for (const site of constructionSites.values()) {
    if (site.target === TileType.Keep && !site.upgrade && has(site.tx, site.ty)) return "This settlement already has a Keep";
  }
  return "";
}

export function handleSetTileInner(player: Player, tx: number, ty: number, tile: TileType, skipReach = false, blueprint = false, rot?: number) {
  if (!inBounds(tx, ty)) return;
  if (tile !== TileType.Empty && !PLACEABLE_TILES.includes(tile)) return;

  const tileCenter = tileToPixelCenter({ x: tx, y: ty });
  const dist = Math.hypot(player.x - tileCenter.x, player.y - tileCenter.y);
  // Strategy view (the client's setView): orders reach as far as wall blueprints do, round the hero or a Town Center.
  const remote = !!player.view;
  if (!skipReach && (remote ? !inOrderRange(player, tx, ty) : dist > REACH)) {
    refuse(player, remote ? TOO_FAR_ORDER
      : tile === TileType.RockMinePost || tile === TileType.IronMinePost ? "Walk within 2 tiles of the deposit, then click it to place this building"
      : "Too far: walk within 2 tiles, or press Tab and build from strategy view");
    return;
  }
  // Multi-tile buildings: a part tile stands for its anchor (demolish / upgrade / build-over all act there).
  if (state.tiles[tileIndex(tx, ty)] === TileType.BuildingPart) {
    const anchor = anchorOfTile(tx, ty);
    if (anchor.x === tx && anchor.y === ty) {
      // An orphan part (its anchor is gone some other way): demolishing clears it.
      if (tile === TileType.Empty && ownerAt(tileIndex(tx, ty)) === 0 && !isForeignClanTile(tx, ty, player.clan)) {
        setTile(tileIndex(tx, ty), TileType.Empty);
        broadcastTileUpdate(tx, ty, TileType.Empty);
      }
      return;
    }
    tx = anchor.x;
    ty = anchor.y;
  }
  // Gap closure G1: a 2-tile furniture piece's part tile stands for its anchor too (an orphan part just clears).
  if (isFurniturePartTile(state.tiles[tileIndex(tx, ty)])) {
    const a = furniturePieceAt(tileAtOrNone, tx, ty);
    const at = tileAtOrNone(a.x, a.y);
    if (at !== TileType.ConstructionSite && FURNITURE_FOOTPRINT[at as TileType] === undefined) {
      if (tile === TileType.Empty && ownerAt(tileIndex(tx, ty)) === 0 && !isForeignClanTile(tx, ty, player.clan)) {
        setTile(tileIndex(tx, ty), TileType.Empty);
        broadcastTileUpdate(tx, ty, TileType.Empty);
      }
      return;
    }
    if (tile !== TileType.Empty) return;
    tx = a.x;
    ty = a.y;
  }

  if (isFortPart(state.tiles[tileIndex(tx,ty)])) {if(tile!==TileType.Empty)return;const a=fortAnchor(tileAtOrNone,tx,ty);tx=a.x;ty=a.y;}
  // Q3.0g: a bridge ordered on any water tile of a crossing is one site on the span's end tile nearest the player (a
  // builder works it from the bank); the whole bank-to-bank line is checked and paid now and laid when it is done.
  let bridge: { axis: BridgeAxis; tiles: [number, number][] } | undefined;
  if (isBridgeTile(tile)) {
    const span = bridgeSpanFrom(tileAtOrNone, tx, ty);
    if (!span.ok) { refuse(player, span.reason); return; }
    if (span.tiles.some(([x, y]) => ownerAt(tileIndex(x, y)) !== 0 || isInSiteGrounds(x, y) || isForeignClanTile(x, y, player.clan) || constructionSites.has(resourceKey(x, y)))) {
      refuse(player, "Part of that crossing belongs to another settlement or is already being built");
      return;
    }
    const p = tileOfPixel(player.x, player.y), a = span.tiles[0], b = span.tiles[span.tiles.length - 1];
    [tx, ty] = Math.hypot(a[0] - p.x, a[1] - p.y) <= Math.hypot(b[0] - p.x, b[1] - p.y) ? a : b;
    bridge = span;
  }
  const current = state.tiles[tileIndex(tx, ty)] as TileType;
  const siteKey = resourceKey(tx, ty);
  // Forts phase A: an NPC site's tile can be neither demolished nor built on / upgraded.
  if (ownerAt(tileIndex(tx, ty)) !== 0) {
    sendEvent(player, "build", "That land belongs to another settlement");
    return;
  }
  // Forts phase B: nothing is built inside a fort's reserved grounds (template rectangle + apron).
  if (tile !== TileType.Empty && isInSiteGrounds(tx, ty)) {
    sendEvent(player, "build", "This ground is reserved by another settlement; choose unclaimed land outside it");
    return;
  }
  // Clans: another clan's buildings are theirs alone.
  if (isForeignClanTile(tx, ty, player.clan)) {
    sendEvent(player, "build", `That belongs to ${clanById(clanIdAt(tx, ty)).name}`);
    return;
  }

  if (tile === TileType.Empty) {
    if (!BREAKABLE_TILES.includes(current)) return;
    // From afar only what was built comes down: trees and rock would hand out materials without anyone walking there.
    if (!skipReach && dist > REACH && current !== TileType.ConstructionSite && !PLACEABLE_TILES.includes(current) && !isFurniturePartTile(current)) {
      refuse(player, "Walk there (or send a worker) to clear that");
      return;
    }
    // Modular building phase 1: cancelling a structure blueprint gives its materials back.
    const site = current === TileType.ConstructionSite ? constructionSites.get(siteKey) : undefined;
    if (site && !site.upgrade && site.paid && isStructureTile(site.target)) refund(site.paid);
    demolishTile(tx, ty, current);
    return;
  }

  // One construction (or upgrade) per tile at a time.
  if (constructionSites.has(siteKey)) {
    if (!blueprint && !skipReach) refuse(player, "Already being built there");
    return;
  }

  const upgradeInPlace = isInPlaceUpgrade(tile, current, tx, ty);

  if (upgradeInPlace) {
    // Placing on top of an existing building upgrades it; nothing else to validate here.
  } else if (tile === TileType.IronMinePost) {
    // Mining rework (2026-11-26): a Mine only on an iron ore outcrop (the one mineral tile).
    if (current !== TileType.IronOre) {
      sendEvent(player, "build", current === TileType.Rock
        ? "That is plain grey stone: it takes a Quarry. A Mine must be sunk on an ore outcrop (the iron ore tile with rust-red streaks)"
        : "A Mine must be sunk on an ore outcrop (the iron ore tile with rust-red streaks). Select Mine, walk within 2 tiles and click the ore's ground tile");
      return;
    }
  } else if (tile === TileType.RockMinePost) {
    if (current !== TileType.Rock) {
      sendEvent(player, "build", current === TileType.IronOre
        ? "That is an ore outcrop: it takes a Mine, not a Quarry. A Quarry needs plain grey stone (a rock outcrop)"
        : current === TileType.CaveRock || current === TileType.CaveCliff
          ? "Cave rock cannot take a Quarry. A Quarry needs a plain grey stone outcrop in the open"
          : "A Quarry needs a plain grey stone outcrop (rock): not ore, cave rock or empty ground. Select Quarry, walk within 2 tiles, then click the rock's ground tile");
      return;
    }
  } else if (tile === TileType.FarmPlot) {
    if (current !== TileType.Empty) return refuse(player, "Something is already there");
  } else if (tile === TileType.ArcherPost) {
    if (current !== TileType.Empty) return refuse(player, "Something is already there");
  } else if (tile === TileType.WardStone) {
    if (current !== TileType.Empty) return refuse(player, "Something is already there");
    // Clans: one Ward Priest per world, clan 0's (see ROADMAP "Clans — landed").
    if (player.clan !== 0) {
      sendEvent(player, "build", "Only the colony (the first clan) can raise Ward Stones");
      return;
    }
    if (colonyChurches().length === 0) return refuse(player, "A Ward Stone needs a Church first");
  } else if (bridge) {
    // Q3.0g: the crossing was checked above.
  } else if (tile === TileType.Drawbridge || isWideBridge(tile)) {
    // Phase H: a drawbridge spans a moat tile.
    if (current !== TileType.Moat) {
      sendEvent(player, "build", "A drawbridge goes on a moat tile");
      return;
    }
  } else if (tile === TileType.Moat) {
    if (current !== TileType.Empty) return refuse(player, "Something is already there");
    if (state.townCenters.some((tc) => Math.max(Math.abs(tc.x - tx), Math.abs(tc.y - ty)) <= 1)) {
      sendEvent(player, "build", "Too close to the Town Center for a moat");
      return;
    }
  } else if (tile === TileType.TownCenter) {
    if (current !== TileType.Empty) return refuse(player, "Something is already there");
    if (townCenterTooClose(tx, ty)) {
      sendEvent(player, "build", `A new Town Center must stand at least ${TOWN_CENTER_MIN_SPACING_TILES} tiles from another`);
      return;
    }
    if (!townCenterSpotOk(tx, ty)) return refuse(player, "Too close to a ruin, a camp or another settlement for a Town Center");
  } else if (tile === TileType.Keep) {
    if (current !== TileType.Empty) return refuse(player, "Something is already there");
    const keepBlock = keepPlacementBlocker(tx, ty);
    if (keepBlock) {
      sendEvent(player, "build", keepBlock);
      return;
    }
  } else if (isStructureTile(tile)) {
    // Modular building phase 1: on bare ground or a floor; a door / window may replace a wall.
    if (!structurePlacementOk(tile, current)) return refuse(player, "Something is already there");
  } else {
    // Modular building phase 2: a station that may stand in a room may go on a floor too (the floor goes).
    // F20: a gate may stand on a road.
    if (current !== TileType.Empty && !(tile === TileType.Gate && isRoadTile(current) && !isBridgeTile(current)) && !(isFloorTile(current) && isRoomStationTile(tile))) {
      if (!skipReach) refuse(player, "Something is already there");
      return;
    }
  }

  // Modular building phase 3: new Farm Plots / Hemp Fields are retired (growing zones replace them; old ones keep
  // working). Creative mode still places them.
  if (!upgradeInPlace && (tile === TileType.FarmPlot || tile === TileType.CottonFarm) && !state.creative && !state.legacyBuild) {
    sendEvent(player, "build", "Farm Plots and Hemp Fields are retired: paint a Growing zone instead (Build menu, Zones tab)");
    return;
  }
  // Stardew phase 5d: new pastures are retired (animals live in coops, barns, sties and pens now; old pastures keep
  // working). Creative mode still places them.
  if (!upgradeInPlace && (tile === TileType.Pasture || tile === TileType.PigPasture || tile === TileType.WoolFarm) && !state.creative && !state.legacyBuild) {
    sendEvent(player, "build", "Pastures are retired: build a Chicken Coop, Livestock Barn, Pig Sty or Sheep Pen and buy animals for it");
    return;
  }
  // Modular building phase 2: "needs a roofed room" (shared ROOM_REQUIRED_STATIONS) for NEW stations; creative mode,
  // upgrades in place and old buildings are exempt.
  if (!upgradeInPlace && !blueprint && ROOM_REQUIRED_STATIONS.includes(tile) && !state.creative && !state.legacyBuild && !roomAt(tx, ty)) {
    sendEvent(player, "build", `${BUILDING_NAMES[tile] ?? "This"} needs a roofed room: build walls and a door round the spot first (up to 144 tiles inside)`);
    return;
  }

  // Clay pit and pottery: a Clay Pit can go anywhere (the Bloomery chain must never soft-lock on a dry map); water within
  // CLAY_PIT_WATER_RADIUS_TILES only makes it faster (see clayDigSecondsMult).
  // Agriculture extras: a new Salt Works boils brine: water within SALT_WORKS_WATER_RADIUS_TILES.
  if (!upgradeInPlace && tile === TileType.SaltWorks && !state.creative && !clayPitWaterNear(tx, ty, SALT_WORKS_WATER_RADIUS_TILES)) {
    sendEvent(player, "build", `A Salt Works needs water within ${SALT_WORKS_WATER_RADIUS_TILES} tiles: a pond, a river or a dug Moat (brine)`);
    return;
  }

  // Industry extras: a new Stamp Mill washes its ore: water within STAMP_MILL_WATER_RADIUS_TILES.
  if (!upgradeInPlace && tile === TileType.StampMill && !state.creative && !clayPitWaterNear(tx, ty, STAMP_MILL_WATER_RADIUS_TILES)) {
    sendEvent(player, "build", `A Stamp Mill needs water within ${STAMP_MILL_WATER_RADIUS_TILES} tiles to wash its ore: a pond, a river or a dug Moat`);
    return;
  }

  // Q4c.1: a boat yard needs its shore, in creative mode too (its boats must reach the water).
  if (!upgradeInPlace && (isBoatYard(tile) || tile === TileType.RiverLock)) {
    const problem = tile === TileType.RiverLock ? lockShoreProblem(tx, ty) : yardShoreProblem(tx, ty, tile);
    if (problem) {
      sendEvent(player, "build", problem);
      return;
    }
  }

  // Progression tree: tools, buildings and (phase 2) worker levels gate new buildings and upgrades.
  const locked = progressionBlocker(tile, current, tx, ty, upgradeInPlace);
  if (locked) {
    sendEvent(player, "build", locked);
    return;
  }
  // Crafting plan step 4: a house upgrade uses up furniture from the Carpenter.
  const furnitureShort = upgradeInPlace && tile === TileType.House ? missingHouseFurniture(current) : "";
  if (furnitureShort) {
    sendEvent(player, "build", `Level ${currentBuildingLevel(tx, ty, current) + 1} house needs furniture: ${furnitureShort}. Click the house to order it from the Carpenter`);
    return;
  }

  const partner=fortPartner(tile);
  if(partner){const x=tx+partner.dx,y=ty+partner.dy,expected=isWideBridge(tile)?TileType.Moat:TileType.Empty;
    if(!inBounds(x,y)||tileAtOrNone(x,y)!==expected||ownerAt(tileIndex(x,y))!==0||isForeignClanTile(x,y,player.clan)||isInSiteGrounds(x,y)||constructionSites.has(resourceKey(x,y))||someoneStandsOn(x,y)){sendEvent(player,"build",isWideBridge(tile)?"A wide drawbridge needs two clear moat tiles":"A large gate needs two clear tiles");return;}}
  if(tile===TileType.WallLadder&&![[tx-1,ty],[tx+1,ty],[tx,ty-1],[tx,ty+1]].some(([x,y])=>tileAtOrNone(x,y)===TileType.Rampart||constructionSites.get(resourceKey(x,y))?.target===TileType.Rampart)){sendEvent(player,"build","Place a ladder beside a rampart");return;}
  const cost = bridge
    ? Object.fromEntries(Object.entries(BUILD_COSTS[tile as TileType.RiverBridge | TileType.StoneBridge]).map(([k, n]) => [k, n * bridge!.tiles.length])) as Cost
    : placementCost(tile, current, tx, ty);
  if (!canAfford(cost)) {
    if (!skipReach) refuse(player, `Not enough materials: needs ${Object.entries(cost).map(([k, n]) => `${n} ${k}`).join(", ")}`);
    return;
  }
  // Village life: a workplace no longer needs population room (its worker is an existing person, or it waits).
  // Multi-tile buildings (a new one, not a level-up): every part tile must be free.
  const multiTile = !upgradeInPlace && footprintPartOffsets(footprintOf(tile)).length > 0;
  if (multiTile) {
    const blocked = footprintBlocker(tile, tx, ty);
    if (blocked) {
      sendEvent(player, "build", blocked);
      return;
    }
  }
  // Gap closure G1: a 2-tile furniture piece needs its second tile clear too (it is one piece: one cost, one site).
  const furnParts = !upgradeInPlace && isStructureTile(tile) ? furniturePartCells(tx, ty, furnitureFootprint(tile, rot)) : [];
  if (furnParts.length > 0) {
    const blocked = furnitureBlocker(player, tile, tx, ty, rot);
    if (blocked) {
      sendEvent(player, "build", blocked);
      return;
    }
  }

  if (tile !== TileType.FarmPlot && !upgradeInPlace && someoneStandsOn(tx, ty)) {
    // Once every couple of seconds: dragging a wall can ask for many tiles at once.
    if (clockMs() - (toldStanding.get(player) ?? 0) > 2000) {
      toldStanding.set(player, clockMs());
      sendEvent(player, "build", "Someone is standing there. Try again once they move");
    }
    return;
  }

  // A Town Center goes up at once when none stands or no builder is left, so a colony that lost both
  // can always start over.
  const instant =
    state.instantBuild ||
    tile === TileType.FarmPlot ||
    (tile === TileType.TownCenter && (clanTownCenters().length === 0 || !anyBuilderAlive()));
  if (!instant && !anyoneToBuild()) {
    sendEvent(player, "build", "No builders available");
    return;
  }
  if (!instant && !anyBuilderAlive()) refuse(player, NOBODY_FREE);

  spend(cost);
  if (upgradeInPlace && tile === TileType.House && !state.creative && !gatesOpen()) {
    // Q7b.24: the best pieces go in; their quality is the home's comfort.
    noteHome(siteKey, (Object.entries(houseUpgradeFurniture(current) ?? {}) as [ItemId, number][]).flatMap(([id, n]) => Array.from({ length: n }, () => takeBestItem(id) || 1)));
  }
  markUnlocked(tile);
  // A new building (e.g. a house over a cleared, damaged tile) starts at full HP.
  if (!upgradeInPlace) {
    buildingHp.delete(siteKey);
    repairPaid.delete(siteKey);
    // Clans: the new building is the placing player's clan's.
    setTileClan(tileIndex(tx, ty), player.clan);
  }
  if(partner){const x=tx+partner.dx,y=ty+partner.dy;setTile(tileIndex(x,y),partner.tile);setTileClan(tileIndex(x,y),player.clan);broadcastTileUpdate(x,y,partner.tile);}
  if (multiTile) stampFootprintParts(tile, tx, ty, player.clan);
  for (const [x, y, part] of furnParts) {
    setTile(tileIndex(x, y), part);
    setTileClan(tileIndex(x, y), player.clan);
    broadcastTileUpdate(x, y, part);
  }
  if (instant) {
    if (bridge) bridgeAxes.set(siteKey, bridge.axis);
    resolvePlacement(tx, ty, tile, current);
  } else {
    // (A wall stands until the rampart is done.)
    startConstruction(tx, ty, tile, current, upgradeInPlace || (tile === TileType.Rampart && current !== TileType.Empty));
    const site = constructionSites.get(siteKey);
    if (site && !state.creative) site.paid = cost;
    if (site && bridge) {
      site.axis = bridge.axis;
      site.totalTicks = Math.round(BUILD_SECONDS_BRIDGE_TILE * TICK_RATE * bridge.tiles.length);
    }
  }
}

function refund(cost: Cost) {
  if (state.creative) return;
  for (const [key, amount] of Object.entries(cost)) state.stock[key as ResourceKey] += amount ?? 0;
}

// ---- Modular building phase 1: blueprint orders ----
const TOO_FAR_ORDER = `Too far: order within ${STRUCTURE_ORDER_RANGE_TILES} tiles of your hero or a Town Center`;
const toldRefused = new WeakMap<Player, { text: string; at: number }>();
const NOBODY_FREE = "Everyone has a job: nobody is free to build. Hold E beside the site to build it yourself, or take someone off their work (click a workplace)";
// Why an order was refused, once every couple of seconds per reason (a drag asks for many tiles at once).
function refuse(player: Player, text: string) {
  const last = toldRefused.get(player);
  if (last && last.text === text && clockMs() - last.at < 2000) return;
  toldRefused.set(player, { text, at: clockMs() });
  sendEvent(player, "build", text);
}

// True when (tx, ty) is close enough to the player (or one of its clan's Town Centers) for a blueprint order.
export function inOrderRange(player: Player, tx: number, ty: number): boolean {
  const r = STRUCTURE_ORDER_RANGE_TILES;
  const p = tileOfPixel(player.x, player.y);
  if (Math.max(Math.abs(p.x - tx), Math.abs(p.y - ty)) <= r) return true;
  return townCentersOfClan(player.clan).some((tc) => Math.max(Math.abs(tc.x - tx), Math.abs(tc.y - ty)) <= r);
}

// placeStructure: one piece (or Empty: cancel / clear) on many tiles. Each tile follows the setTile rules; one
// summary toast says how many blueprints went down.
export function handlePlaceStructure(player: Player, tile: unknown, flat: unknown, rotIn?: unknown) {
  if (player.dead || typeof tile !== "number" || !Array.isArray(flat)) return;
  const rot = rotIn === 0 || rotIn === 1 ? rotIn : undefined;
  if (tile !== TileType.Empty && !isStructureTile(tile)) return;
  const n = Math.min(flat.length >> 1, STRUCTURE_ORDER_MAX_TILES);
  let placed = 0;
  let gatesMade = 0;
  let tried = 0;
  let tooFar = 0;
  // F20: where a wall crosses a road the tile becomes a gate.
  const crossings = new Set<number>();
  if (tile === TileType.Wall || tile === TileType.StoneWall) {
    const line = Array.from({ length: n }, (_, k) => ({ x: flat[2 * k], y: flat[2 * k + 1] })).filter((t) => Number.isInteger(t.x) && Number.isInteger(t.y) && inBounds(t.x, t.y));
    for (const g of wallCrossings(line, (x, y) => { const t = tileAtOrNone(x, y); return isRoadTile(t as TileType) && !isBridgeTile(t); })) crossings.add(tileIndex(g.x, g.y));
  }
  for (let k = 0; k < n; k++) {
    const tx = flat[2 * k];
    const ty = flat[2 * k + 1];
    if (!Number.isInteger(tx) || !Number.isInteger(ty) || !inBounds(tx, ty)) continue;
    if (!inOrderRange(player, tx, ty)) { tooFar++; continue; }
    const before = state.tiles[tileIndex(tx, ty)], sites = constructionSites.size;
    if (tile === TileType.Empty) {
      // Clearing: blueprints and structure pieces only (a drag never sweeps up other buildings).
      if (before !== TileType.ConstructionSite && !isStructureTile(before) && !isFurniturePartTile(before)) continue;
      if (before === TileType.ConstructionSite && !isStructureTile(constructionSites.get(resourceKey(tx, ty))?.target ?? -1)) continue;
    } else if (before === tile) continue;
    tried++;
    const gate = crossings.has(tileIndex(tx, ty));
    handleSetTile(player, tx, ty, gate ? TileType.Gate : tile as TileType, true, false, rot);
    if (state.tiles[tileIndex(tx, ty)] !== before || constructionSites.size > sites) { placed++; if (gate) gatesMade++; }
  }
  if (tooFar > 0) refuse(player, TOO_FAR_ORDER);
  if (tried > 1 || (tried === 1 && placed === 0)) {
    const what = tile === TileType.Empty ? "cleared" : state.instantBuild ? "built" : "blueprints placed";
    sendEvent(player, "build", `${BUILDING_NAMES[tile as TileType] ?? "Structure"}: ${placed} ${what}${placed < tried ? `, ${tried - placed} refused (cost, ground, tree or locked)` : ""}${gatesMade ? `. Where it crosses the road: ${gatesMade === 1 ? "a gate" : `${gatesMade} gates`}` : ""}`);
  }
}

// siteOrder: priority toggle / cancel on a construction site.
export function handleSiteOrder(player: Player, tx: unknown, ty: unknown, action: unknown) {
  if (!Number.isInteger(tx) || !Number.isInteger(ty) || !inBounds(tx as number, ty as number)) return;
  const site = constructionSites.get(resourceKey(tx as number, ty as number));
  if (!site || isForeignClanTile(site.tx, site.ty, player.clan) || ownerAt(tileIndex(site.tx, site.ty)) !== 0) return;
  if (action === "priority") {
    site.priority = !site.priority;
  } else if (action === "cancel" && !site.upgrade) {
    handleSetTileInner(player, site.tx, site.ty, TileType.Empty, true);
  }
}

// Q3.0g: the line each bridge site was ordered with, read once when it resolves.
const bridgeAxes = new Map<string, BridgeAxis>();
// Turns an accepted placement into the building (instantly, or when its construction completes).
// `current` is what the tile held when the placement was accepted.
export function resolvePlacement(tx: number, ty: number, tile: TileType, current: TileType) {
  if (isBridgeTile(tile)) {
    const key = resourceKey(tx, ty), axis = bridgeAxes.get(key);
    bridgeAxes.delete(key);
    // The whole line, bank to bank; if the water changed meanwhile, at least the site's own tile.
    const span = bridgeSpanFrom(tileAtOrNone, tx, ty, axis);
    const clan = clanIdAt(tx, ty);
    for (const [x, y] of span.ok ? span.tiles : [[tx, ty]]) {
      setTile(tileIndex(x, y), tile);
      setTileClan(tileIndex(x, y), clan);
      broadcastTileUpdate(x, y, tile);
    }
    return;
  }
  if (tile === TileType.House) {
    resolveHousePlacement(tx, ty);
    return;
  }
  if (tile === TileType.KnightPost) {
    resolveKnightPlacement(tx, ty);
    return;
  }
  if (tile === TileType.MilitiaPost) {
    resolveMilitiaPlacement(tx, ty);
    return;
  }
  if (tile === TileType.ArcherPost) {
    resolveArcherPlacement(tx, ty);
    return;
  }
  if (tile === TileType.Stables) {
    resolveStablesPlacement(tx, ty);
    return;
  }
  if (tile === TileType.Tower) {
    resolveTowerPlacement(tx, ty);
    return;
  }
  if (tile === TileType.Keep) {
    if (current === TileType.Keep) {
      tryLevelUpInPlace(tx, ty, [TileType.Keep]);
      return;
    }
    setTile(tileIndex(tx, ty), TileType.Keep);
    broadcastTileUpdate(tx, ty, TileType.Keep);
    return;
  }
  if (tile === TileType.IronMinePost) {
    resolveMinePlacement(tx, ty, TileType.IronMinePost, TileType.IronOre, "ironMiner");
    return;
  }
  if (tile === TileType.RockMinePost) {
    resolveMinePlacement(tx, ty, TileType.RockMinePost, TileType.Rock, "rockMiner");
    return;
  }
  if (tile === TileType.FarmPlot) {
    // Farm labour (2026-11-06): a field may go anywhere; it grows while a staffed Barn in range tends it.
    setTile(tileIndex(tx, ty), tile);
    broadcastTileUpdate(tx, ty, tile);
    farmPlots.set(resourceKey(tx, ty), newFarmPlot());
    markFarmFieldsDirty();
    return;
  }
  if (tile === TileType.BarnPost) {
    resolveBarnPlacement(tx, ty);
    return;
  }
  if (tile === TileType.LumberjackPost) {
    resolveLumberjackPlacement(tx, ty);
    return;
  }
  if (tile === TileType.ChurchPost) {
    resolveChurchPlacement(tx, ty);
    return;
  }
  if (tile === TileType.WardStone) {
    setTile(tileIndex(tx, ty), tile);
    broadcastTileUpdate(tx, ty, tile);
    if (state.wardPriestId === null && state.wardPriestRespawnTicks < 0) updateWardPriestPresence();
    return;
  }
  if (tile === TileType.Pasture) {
    resolvePasturePlacement(tx, ty);
    return;
  }
  if (tile === TileType.PigPasture) {
    resolvePigPasturePlacement(tx, ty);
    return;
  }
  if (tile === TileType.Orchard) {
    resolveOrchardPlacement(tx, ty);
    return;
  }
  if (tile === TileType.WoolFarm) {
    resolveWoolFarmPlacement(tx, ty);
    return;
  }
  if (tile === TileType.CottonFarm) {
    resolveCottonFarmPlacement(tx, ty);
    return;
  }
  if (tile === TileType.TailorShop) {
    resolveTailorShopPlacement(tx, ty);
    return;
  }
  if (tile === TileType.Blacksmith) {
    resolveBlacksmithPlacement(tx, ty);
    return;
  }
  if (tile === TileType.LuxuryWorkshop) {
    resolveLuxuryWorkshopPlacement(tx, ty);
    return;
  }
  if (tile === TileType.Brewery) {
    resolveBreweryPlacement(tx, ty);
    return;
  }
  if (tile === TileType.Tavern) {
    resolveTavernPlacement(tx, ty);
    return;
  }
  if (tile === TileType.CharcoalBurner || tile === TileType.Bloomery || tile === TileType.Mill || tile === TileType.Bakery || tile === TileType.ClayPit || tile === TileType.Kiln ||
    AGRI_BUILDING_TILES.includes(tile) || INDUSTRY_STATION_TILES.includes(tile)) {
    resolveStationPlacement(tx, ty, tile);
    return;
  }
  // Stardew phase 5d: an animal house (level up in place, else its Animal Keeper post).
  if (NEW_ANIMAL_HOUSE_TILES.includes(tile)) {
    if (tryLevelUpInPlace(tx, ty, [tile])) return;
    setTile(tileIndex(tx, ty), tile);
    broadcastTileUpdate(tx, ty, tile);
    staffPost(tx, ty, "farmhand");
    return;
  }
  if (tile === TileType.HunterHut) {
    resolveFoodHutPlacement(tx, ty, TileType.HunterHut, "hunter");
    return;
  }
  if (tile === TileType.ForagerHut) {
    resolveFoodHutPlacement(tx, ty, TileType.ForagerHut, "forager");
    return;
  }
  if (tile === TileType.BuildersGuild) {
    resolveFoodHutPlacement(tx, ty, TileType.BuildersGuild, "builder");
    return;
  }
  if (tile === TileType.TownCenter) {
    resolveTownCenterPlacement(tx, ty);
    return;
  }
  if (tile === TileType.Market) {
    setTile(tileIndex(tx, ty), tile);
    broadcastTileUpdate(tx, ty, tile);
    state.marketBuilt = true;
    return;
  }
  if (tile === TileType.GoldShop) {
    if (state.tiles[tileIndex(tx, ty)] === TileType.GoldShop) {
      tryLevelUpInPlace(tx, ty, [TileType.GoldShop]);
      return;
    }
    setTile(tileIndex(tx, ty), tile);
    broadcastTileUpdate(tx, ty, tile);
    state.goldShopBuilt = true;
    return;
  }

  setTile(tileIndex(tx, ty), tile);
  broadcastTileUpdate(tx, ty, tile);
}

// ---- Building info panel (client left-click) and its Upgrade button ----

// The tile to "place on itself" to upgrade the building at `t` in place (null: not upgradeable).
export function upgradePlacementTile(t: TileType): TileType | null {
  if (t === TileType.House || t === TileType.BigHouse) return TileType.House;
  if (t === TileType.KnightPost || t === TileType.CastleLevel2) return TileType.KnightPost;
  if (t === TileType.MilitiaPost || t === TileType.MilitiaCamp2) return TileType.MilitiaPost;
  if (t === TileType.ArcherPost) return TileType.ArcherPost;
  if (t === TileType.Stables) return TileType.Stables;
  if (t === TileType.TownCenter) return TileType.TownCenter;
  return IN_PLACE_UPGRADE_TILES.includes(t) ? t : null;
}

// Forts phase B: rebuild a razed fort's RuinedKeep as the sender clan's outpost (a Town Center
// construction on the keep tile, the template's rebuildCost). Bypasses the fort-grounds and "no Town
// Center near a fort" refusals for this one tile; still keeps the Town Center spacing.
export function handleRebuildKeep(player: Player, tx: number, ty: number) {
  if (!inBounds(tx, ty) || state.tiles[tileIndex(tx, ty)] !== TileType.RuinedKeep) return;
  const s = siteAtKeep(tx, ty);
  if (!s) return;
  const problem = rebuildKeepProblem(s.id, tx, ty, player);
  if (problem) {
    sendEvent(player, "build", problem);
    return;
  }
  const cost = SITE_TEMPLATES[s.template].rebuildCost;
  spend(cost);
  clearFootprintParts(tx,ty);
  setOwner(tileIndex(tx, ty), 0);
  setTileClan(tileIndex(tx, ty), player.clan);
  buildingHp.delete(resourceKey(tx, ty));
  if (state.instantBuild) {
    setTile(tileIndex(tx, ty), TileType.Empty);
    resolvePlacement(tx, ty, TileType.TownCenter, TileType.Empty);
  } else {
    startConstruction(tx, ty, TileType.TownCenter, TileType.RuinedKeep, false);
    sendEvent(player, "build", `Builders are on their way to rebuild ${s.name}'s keep`);
  }
}

// Why the player can't rebuild this RuinedKeep now (null = they can).
function rebuildKeepProblem(siteId: string, tx: number, ty: number, player?: Player): string | null {
  const s = siteAtKeep(tx, ty);
  if (!s || s.id !== siteId) return "Not a fort's keep";
  const blocker = rebuildKeepBlocker(s);
  if (blocker) return blocker;
  if (constructionSites.has(resourceKey(tx, ty))) return "Rebuilding";
  if (player) {
    const c = tileToPixelCenter({ x: tx, y: ty });
    if (Math.hypot(player.x - c.x, player.y - c.y) > REACH * 3) return "Walk up to the keep";
  }
  if (townCenterTooClose(tx, ty)) return `Too close to a Town Center (${TOWN_CENTER_MIN_SPACING_TILES} tiles)`;
  if (!canAfford(SITE_TEMPLATES[s.template].rebuildCost)) return "Not enough materials";
  if (!state.instantBuild && !anyoneToBuild()) return "No builders available";
  return null;
}

// Building info for a tile an NPC fort owns ("Grakkar Stockade: Wall"), with the Rebuild button on a
// razed fort's RuinedKeep.
function siteTileInfo(tx: number, ty: number, t: TileType, forPlayer?: Player): BuildingInfo | null {
  const s = siteByNum(ownerAt(tileIndex(tx, ty))) ?? (t === TileType.RuinedKeep ? siteAtKeep(tx, ty) : undefined);
  if (!s) return null;
  const label = t === TileType.SiteKeep ? "Keep" : t === TileType.RuinedKeep ? "Ruined keep" : t === TileType.Tent ? "Tent" : BUILDING_NAMES[t] ?? "Wall";
  const hearth = t === TileType.SiteKeep ? hearths.get(s.id) : undefined;
  const hp = hearth ? { hp: Math.max(0, Math.round(hearth.hp)), max: hearth.maxHp } : structureHp(tx, ty);
  const living = s.garrison.filter((id) => mobs.has(id) || parkedMobs.has(id)).length;
  const human = s.faction === "human";
  const noun = SITE_TEMPLATES[s.template].noun ?? "village";
  const bonuses = [
    human ? `${label} of the ${noun} of ${s.name}` : `${s.faction === "orc" ? "Orc stockade" : "Bandit palisade"}, tier ${s.tier}`,
    s.captured ? "Captured" : s.cleared ? "Cleared: the keep is razed" : `Garrison ${living}/${s.garrisonMax}${s.awake ? "" : " (asleep)"}`,
  ];
  // Forts phase C: neutral until attacked; phase D: the clan's relation tier and the trade panel.
  const trade = human ? withSeeds(tradeInfoFor(s, forPlayer)) : undefined;
  // Forts phase F: the clan's vassal: call to arms / tribute (BuildingInfo.vassal).
  const vassal = human ? vassalInfoFor(s, forPlayer) : undefined;
  if (human && !s.captured) {
    const myClan = forPlayer?.clan ?? 0;
    const tier = tierOf(myClan, s);
    const rel = Math.round(relationOf(myClan, s.id));
    bonuses.push(`Relation ${rel}: ${RELATION_TIER_NAMES[tier]}${tier === "vassal" ? ` (sworn to you; free again below ${RELATION_VASSAL_KEEP})` : ""}`);
    if (s.vassalOf != null && s.vassalOf !== myClan) bonuses.push(`Vassal of ${clanById(s.vassalOf).name}`);
    else if (s.vassalOf == null && !s.cleared && rel >= RELATION_ALLIED_MIN) bonuses.push(`At relation 100 it swears fealty if your army's power is at least its own (yours ${clanPower(myClan)}, theirs ${sitePower(s)})`);
    if (!s.cleared) bonuses.push(s.provoked ? "Hostile: you attacked them. Their guards and towers fight until they calm down" : "Neutral: gates open by day, guards and towers leave you alone unless you attack");
  }
  let keep: BuildingInfo["keep"];
  if (t === TileType.RuinedKeep && !s.captured) {
    const reason = rebuildKeepProblem(s.id, tx, ty, forPlayer) ?? "";
    keep = { cost: formatCost(SITE_TEMPLATES[s.template].rebuildCost), enabled: reason === "", reason };
    if (human) bonuses.push(`Rebuild it to take ${s.name}: a level-1 Town Center; its houses, shops, fields and walls become yours, and about half of its people stay. Then hold it with a garrison for ${HOLD_DAYS} days`);
    else bonuses.push(`Rebuild it as your outpost: a level-1 Town Center named "${s.name} Outpost" with its own population cap; the walls, gates and towers become yours`);
  }
  const title = human && !s.captured && !s.cleared ? `${s.provoked ? "Hostile" : "Neutral"} settlement: ${s.name}` : `${s.name}: ${label}`;
  return {
    name: title, tile: t, level: 1, maxLevel: 1, hp: hp ? Math.round(hp.hp) : null, maxHp: hp?.max ?? null,
    staffing: s.captured ? "" : human && !s.provoked ? "Neutral" : "Hostile", bonuses, upgrade: null, construction: null, repair: null, ...(keep ? { keep } : {}), ...(trade ? { trade } : {}), ...(vassal ? { vassal } : {}),
  };
}

export function buildingInfoFor(tx: number, ty: number, forPlayer?: Player): BuildingInfo | null {
  if (!inBounds(tx, ty)) return null;
  ({ x: tx, y: ty } = anchorOfTile(tx, ty));
  const t = state.tiles[tileIndex(tx, ty)] as TileType;
  if (ownerAt(tileIndex(tx, ty)) !== 0 || t === TileType.RuinedKeep) {
    const info = siteTileInfo(tx, ty, t, forPlayer);
    if (info) return info;
  }
  const key = resourceKey(tx, ty);
  const site = constructionSites.get(key);
  if (t === TileType.ConstructionSite) {
    if (!site) return null;
    const level = levelAfterPlacement(site.target, site.prevTile, tx, ty);
    return {
      name: `Construction: ${BUILDING_NAMES[site.target] ?? "Building"}`,
      tile: t,
      level,
      maxLevel: 3,
      hp: null,
      maxHp: null,
      staffing: `Builders ${siteBuilderCount(key)}/${BUILDER_MAX_PER_SITE}`,
      bonuses: [`Build speed x${productionSpeedMultiplier().toFixed(2)} per builder (happiness, Town Center)`],
      upgrade: null,
      construction: Math.min(1, site.progress / site.totalTicks),
      repair: null,
      ...(!site.upgrade
        ? { blueprint: { priority: !!site.priority, refund: site.paid && isStructureTile(site.target) ? formatCost(site.paid) : "Nothing" } }
        : {}),
      ...(roomAt(tx, ty) ? { room: roomInfoAt(tx, ty)! } : {}),
    };
  }
  const name = BUILDING_NAMES[t];
  const roomInfo = roomInfoAt(tx, ty);
  // Modular building phase 2: bare ground / a road inside a room opens the Room panel.
  if (!name) {
    if (!roomInfo) return null;
    return {
      name: roomInfo.roleLabel, tile: t, level: 1, maxLevel: 1, hp: null, maxHp: null, staffing: `${roomInfo.tier} room`,
      bonuses: [], upgrade: null, construction: null, repair: null, room: roomInfo,
    };
  }
  const level = currentBuildingLevel(tx, ty, t);
  const tc = t === TileType.TownCenter ? findTownCenterAt(tx, ty) : undefined;
  const posted = Array.from(colonists.values()).filter((c) => c.postX === tx && c.postY === ty && !isAbbeyClergy(c));
  const bonuses: string[] = [];
  let staffing = posted.length > 0 ? `Workers ${posted.length}` : "No workers";

  if (tc) {
    const stat = settlementStats().find((x) => x.tc === tc);
    staffing = `Population ${stat?.used ?? 0}/${stat?.cap ?? 0}`;
    bonuses.push(
      `Lv${tc.level}: +${pct(levelBonus(tc.level, TOWN_CENTER_LEVEL_BONUS_PER_STEP))} productivity and unit damage (colony-wide; the highest Town Center counts)`
    );
    bonuses.push(`Settlement population cap ${stat?.cap ?? 0}: housing ${stat?.housingCap ?? 0} (${TOWN_CENTER_BASE_POPULATION} base, +${TOWN_CENTER_EXTRA_POPULATION} per extra Town Center, +${TOWN_CENTER_LEVEL_POPULATION_BONUS} per level, houses, Keep), tier ceiling ${stat?.tierCap ?? 0}${stat && stat.keepBonus > 0 ? ` + Keep ${stat.keepBonus}` : ""}`);
    bonuses.push(`Troops ${stat?.troops ?? 0} (not population; no cap: food and wages keep an army)`);
    bonuses.push(`${tc.level} builder${tc.level === 1 ? "" : "s"} (one per level)`);
  } else if (isHouseTile(t)) {
    staffing = `Beds ${houseOccupancy(tx, ty)}/${houseCapacity(t)}`;
    let neighbours = 0;
    for (const [dx, dy] of NEIGHBOURS_8) {
      if (!inBounds(tx + dx, ty + dy)) continue;
      const n = state.tiles[tileIndex(tx + dx, ty + dy)] as TileType;
      if (isSynergyBuilding(n) || isHouseTile(n)) neighbours++;
    }
    bonuses.push(`+${houseCapacity(t)} population (tier ${level})`);
    if (neighbours > 0) bonuses.push(`+${neighbours} population from adjacent houses / workplaces / barracks`);
  } else if (level > 1 && !isMilitaryTile(t) && !isTowerTile(t) && t !== TileType.Keep) {
    bonuses.push(`Lv${level}: ${pct(levelBonus(level))} shorter work cycles`);
  }

  bonuses.push(...perkInfo(clanIdAt(tx, ty), t));
  if (isMilitaryTile(t)) {
    const army = armyDamageMultiplier(tx, ty) - 1;
    if (army > 0) bonuses.push(`Unit damage +${pct(army)} (adjacent army buildings / Blacksmith, Town Center level)`);
    const slots = unitBuildingSlots(tx, ty);
    if (slots) staffing = `Troops ${troopsAtPost(tx, ty, slots.kind)}`;
  }
  if (t === TileType.ChurchPost) bonuses.push(`Heals ${healAmountFor(tx, ty)} per prayer`);
  // Modular building phase 1: room pieces (and anything in a room) say which room they make.
  if (isStructureTile(t) || roomAt(tx, ty)) bonuses.push(...roomInfoLines(tx, ty));
  // Farm labour (2026-11-06): a Barn's farmers tend the fields within its radius; a field shows who tends it.
  if (t === TileType.BarnPost) {
    const farmers = barnFarmerCount(tx, ty);
    staffing = `Farmers ${farmers}/${barnFarmerCap(tx, ty)}`;
    bonuses.push(`Tends Farm Plots and Hemp Fields within ${BARN_FARM_RADIUS_TILES} tiles: ${farmPlotCountForBarn(tx, ty)}/${barnFieldRoom(tx, ty)} fields`);
  }
  if (t === TileType.FarmPlot || t === TileType.CottonFarm) {
    const plot = farmPlots.get(resourceKey(tx, ty));
    const why = fieldStatus(tx, ty);
    staffing = why || (plot ? `Tended by the Barn at (${plot.barnX}, ${plot.barnY})` : "No barn in range");
    bonuses.push(`Needs a staffed Barn within ${BARN_FARM_RADIUS_TILES} tiles (the Barn's farmers tend it)`);
  }
  if (t === TileType.Pasture || t === TileType.WoolFarm || t === TileType.PigPasture) {
    const fp = placedFootprint(tx, ty);
    bonuses.push(fp.w > 1 ? `${fp.w}x${fp.h} paddock: x${footprintYieldMult(tx, ty)} produce per batch` : "Old 1x1 pasture: x1 produce (new pastures are 2x2, x4)");
    const y = PASTURE_YIELDS[t];
    if (y) {
      const m = footprintYieldMult(tx, ty);
      const n = (v: number) => Math.round(v * m * FOOD_OUTPUT_MULT);
      const parts = [`${n(y.meat)} meat`, ...(y.wool ? [`${n(y.wool)} wool`] : []), ...(y.hide ? [`${n(y.hide)} hide`] : [])];
      bonuses.push(`Each batch: ${parts.join(" + ")}`);
    }
  }
  if (t === TileType.Orchard) {
    bonuses.push(`${level * 6}-tile picking radius. Summer plums and autumn apples go to the fruit stockpile.`);
  }
  if (t === TileType.BuildersGuild) bonuses.push(`${level} builder${level === 1 ? "" : "s"} (one per level)`);
  if (t === TileType.Stables) {
    bonuses.push(`Lv${level}: ${cavalryCountForLevel(level)} cavalry (fast, wings), charge x${CAVALRY_CHARGE_MULT} after ${CAVALRY_CHARGE_TILES} tiles in a straight line`);
  }
  if (t === TileType.Keep) {
    const stat = settlementStats().find((x) => resourceKey(x.tc.x, x.tc.y) === settlementKeyNear(tx, ty));
    staffing = `Population ${stat?.used ?? 0}/${stat?.cap ?? 0}`;
    bonuses.push(`Keep Lv ${level}: +${KEEP_POPULATION_PER_LEVEL * level} population`);
    bonuses.push(`Recruits up to ${level} hero${level === 1 ? "" : "es"} (one per Keep level), ${HERO_POPULATION_COST} population each`);
  }
  if (t === TileType.Blacksmith) {
    bonuses.push(`Crafts tools until the colony holds ${BLACKSMITH_TOOLS_STOCK_CAP}, then idles (saves wood and iron)`);
    bonuses.push(`Forges tier-${level} armour / weapons (tier = level) for knights, spearmen, pikemen and cavalry`);
    // Layered mines: the anvil tier is the Blacksmith's level.
    bonuses.push(`Anvil tier ${level} (${ANVIL_TIER_TEXT[Math.min(3, Math.max(1, level)) - 1]})`);
  }
  if (t === TileType.SiegeWorkshop) {
    staffing = `Engines ${siegeUnitsAt(tx, ty)}/${SIEGE_WORKSHOP_CAP}`;
    bonuses.push(`Builds one engine at a time (${SIEGE_BUILD_TICKS / TICK_RATE}s each), ${SIEGE_POPULATION_COST} population each`);
    bonuses.push(`Ram: x${SIEGE_BUILDING_MULT} vs buildings, x${RAM_UNIT_MULT} vs units. Catapult: ${CATAPULT_RANGE / TILE_SIZE}-tile boulders, splash`);
  }
  if (isTowerTile(t)) {
    staffing = "No workers needed";
    bonuses.push(...towerInfoLines(level));
  }
  if (INDUSTRIAL_TILES.includes(t)) {
    const synergy = industrialSynergyMultiplier(tx, ty) - 1;
    bonuses.push(`Industrial synergy +${pct(synergy)} (+5% per industrial building within 5 tiles)`);
  }
  if (isSynergyBuilding(t)) {
    const houses = adjacentHouseCount(tx, ty);
    if (houses > 0 && !isMilitaryTile(t)) bonuses.push(`${houses} adjacent house${houses === 1 ? "" : "s"}: +${houses} population`);
  }
  const biome = biomeProductionFactor(tx, ty);
  if (biome < 1) bonuses.push(`${biomeAt(tx, ty) === Biome.Hills ? "Hills" : "Plains"} biome: ${pct(1 - biome)} shorter cycles`);
  if (POPULATION_GATED_TILES.includes(t) || INDUSTRIAL_TILES.includes(t)) {
    bonuses.push(`Happiness ${state.colonyHappiness}%: work speed x${happinessSpeedMultiplier().toFixed(2)}`);
    if (townCenterBonus() > 0) bonuses.push(`Town Center Lv${highestTownCenterLevel()}: +${pct(townCenterBonus())} productivity`);
  }

  let upgrade: BuildingInfo["upgrade"] = null;
  const placeTile = upgradePlacementTile(t);
  if (placeTile !== null) {
    if (level >= 3) {
      upgrade = { cost: "Max level", enabled: false, reason: "Already at level 3" };
    } else {
      const cost = placementCost(placeTile, t, tx, ty);
      let reason = "";
      const treeBlock = isInPlaceUpgrade(placeTile, t, tx, ty) ? progressionBlocker(placeTile, t, tx, ty, true) : "";
      // Crafting plan step 4: a house's furniture, listed with what is in store and on order.
      const furnitureNeed = placeTile === TileType.House && !state.creative && !gatesOpen() ? houseUpgradeFurniture(t) : undefined;
      const furniture = furnitureNeed ? houseFurnitureRows(furnitureNeed) : undefined;
      if (site) reason = "Upgrade under way";
      else if (treeBlock) reason = treeBlock;
      else if (!canAfford(cost)) reason = "Not enough resources";
      else if (!isInPlaceUpgrade(placeTile, t, tx, ty)) reason = "Can't upgrade yet";
      else if (furniture?.rows.some((r) => r.have < r.need)) reason = "Missing furniture: order it below";
      else if (!state.instantBuild && !anyoneToBuild() && placeTile !== TileType.TownCenter) reason = "No builders available";
      const tierNote =
        t === TileType.TownCenter
          ? ` (max pop ${settlementTierCap(level + 1)})`
          : t === TileType.Keep
            ? ` (+${KEEP_POPULATION_PER_LEVEL * (level + 1)} population)`
            : "";
      const furnitureText = furniture ? " + " + furniture.rows.map((r) => `${r.need} ${r.label}`).join(", ") : "";
      upgrade = {
        cost: `Lv${level + 1}: ${formatCost(cost)}${furnitureText}${tierNote}`, enabled: reason === "", reason,
        // Under way: the pieces are already used up, so no have / need rows or Order buttons.
        ...(furniture && !site ? { furniture: furniture.rows, furnitureNote: furniture.note } : {}),
      };
    }
  }

  const hpState = structureHp(tx, ty);
  let repair: BuildingInfo["repair"] = null;
  if (hpState && hpState.hp < hpState.max) {
    const cost = repairCost(tx, ty, unpaidRepairHp(tx, ty));
    let reason = "";
    if (repairQueue.includes(key)) reason = "Repair under way";
    else if (!canAfford(cost)) reason = "Not enough resources";
    else if (!anyBuilderAlive()) reason = "No builders available";
    repair = { cost: formatCost(cost), enabled: reason === "", reason };
  }

  // Forts phase A: an NPC site's building: labelled as theirs, no upgrade / repair / gate lock / shop.
  if (ownerAt(tileIndex(tx, ty)) !== 0) {
    return {
      name: `Enemy fort: ${name}`, tile: t, level, maxLevel: 1,
      hp: hpState ? Math.ceil(hpState.hp) : null, maxHp: hpState ? hpState.max : null,
      staffing: "", bonuses: ["Belongs to an enemy fort: right-click with soldiers selected to attack it"],
      upgrade: null, construction: null, repair: null,
    };
  }

  // Clans: another clan's building: labelled as theirs, no upgrade / repair / gate lock / shop.
  if (forPlayer && isForeignClanTile(tx, ty, forPlayer.clan)) {
    // Worker shops phase B: their workplace's store (you may buy there).
    const foreign = withClan(clanById(clanIdAt(tx, ty)), () => colonyStoreAt(tx, ty, false));
    return {
      ...(foreign ? { store: foreign } : {}),
      name: `${clanById(clanIdAt(tx, ty)).name}: ${name}`, tile: t, level, maxLevel: level,
      hp: hpState ? Math.ceil(hpState.hp) : null, maxHp: hpState ? hpState.max : null,
      staffing: "", bonuses: ["Belongs to another clan (neutral)"],
      upgrade: null, construction: null, repair: null,
    };
  }

  // Gap closure G3: the building's work posts (assign / unassign workers by hand).
  const posts = forPlayer ? buildingPostsInfo(forPlayer.clan ?? 0, tx, ty) : undefined;
  // Several workers per work building: "Workers 2/6" (places at this level), and what the level adds.
  if (posts?.cap !== undefined) {
    staffing = `${t === TileType.BarnPost ? "Farmers" : "Workers"} ${posts.workers.length}/${posts.cap}`;
    if (!state.testUnlockAll) bonuses.push(level > 1 ? `Lv${level}: every worker ${pct(BUILDING_LEVEL_WORK_BONUS * (level - 1))} faster; up to ${posts.cap} workers` : `Up to ${posts.cap} workers (add them here); each level makes every worker ${pct(BUILDING_LEVEL_WORK_BONUS)} faster`);
  }
  // Worker shops (shops.ts): a workplace is its keeper's store (no buyers until visitors come).
  const store = colonyStoreAt(tx, ty);
  return {
    ...(store ? { store } : {}),
    ...(roomInfo ? { room: roomInfo } : {}),
    ...(posts ? { posts } : {}),
    ...(forPlayer && t === TileType.Prison && clanIdAt(tx, ty) === (forPlayer.clan ?? 0) ? { prison: prisonHooks.info(forPlayer.clan ?? 0) } : {}),
    ...(forPlayer && t === TileType.TownCenter && clanIdAt(tx, ty) === (forPlayer.clan ?? 0) && prisonHooks.info(forPlayer.clan ?? 0, true)?.held.length ? { prison: prisonHooks.info(forPlayer.clan ?? 0, true) } : {}),
    ...(forPlayer&&t===TileType.CityWatch?{watch:watchInfoFor(forPlayer,tx,ty)}:{}),
    name: tc?.name ?? name,
    tile: t,
    level,
    maxLevel: t === TileType.CityWatch || t === TileType.Prison || t === TileType.Wall || t === TileType.StoneWall || isStructureTile(t) || isGateTile(t) || t === TileType.Moat || t === TileType.SiegeWorkshop || t === TileType.Market || t === TileType.WardStone || t === TileType.FarmPlot || t === TileType.CottonFarm || isRoadTile(t) ? 1 : 3,
    hp: hpState ? Math.ceil(hpState.hp) : null,
    maxHp: hpState ? hpState.max : null,
    staffing,
    bonuses: store ? [...bonuses, colonyStoreLine(store)] : bonuses,
    upgrade,
    construction: site ? Math.min(1, site.progress / site.totalTicks) : null,
    repair,
    ...(isGateTile(t) ? { gate: (({ open, lock, overrun }) => ({ open, lock, overrun }))(gateAt(tileIndex(tx, ty))) } : {}),
    ...(t === TileType.SiegeWorkshop ? { siege: siegeWorkshopInfo(tx, ty) } : {}),
    ...(t === TileType.Blacksmith ? { forge: blacksmithForgeInfo(tx, ty) } : {}),
    ...((unitBuildingSlots(tx,ty)||t===TileType.Stables)?{armyStables:tilesOfType(TileType.Stables).filter(k=>ownerAt(tileIndex(k.x,k.y))===0&&clanIdAt(k.x,k.y)===state.clan.id).sort((a,b)=>Math.hypot(a.x-tx,a.y-ty)-Math.hypot(b.x-tx,b.y-ty)).slice(0,8)}:{}),
    ...(unitBuildingSlots(tx, ty) ? { train: trainInfo(tx, ty)! } : {}),
    ...(t === TileType.TownCenter && villageLevyInfo(tx, ty) ? { levy: villageLevyInfo(tx, ty)! } : {}),
    ...(t === TileType.Keep ? { heroes: keepHeroInfo(tx, ty) } : {}),
    ...(t === TileType.ChurchPost ? { spellShop: churchSpellShop(forPlayer) } : {}),
    // Companions section 2: the requesting hero's knocked-out followers, revived here.
    ...(t === TileType.ChurchPost && churchReviveInfo(forPlayer).length ? { revive: churchReviveInfo(forPlayer) } : {}),
    ...(houseKindOfTile(t) && animalHouseInfo(tx, ty, forPlayer) ? { animals: animalHouseInfo(tx, ty, forPlayer)! } : {}),
    ...(t === TileType.GoldShop ? { tradingPost: tradingPostInfo(tx, ty) } : {}),
    stationOrders:stationOrdersAt(tx,ty,t),
    ...(progressionInfo(tx, ty, t) ? { progression: progressionInfo(tx, ty, t)! } : {}),
    ...(mineInfo(tx, ty) ? { mine: mineInfo(tx, ty)! } : {}),
    // Festivals: an own hall's festival row, and the visiting traders on market day.
    ...(festivalHallInfo(tx, ty, state.clan.id) ? { festival: festivalHallInfo(tx, ty, state.clan.id)! } : {}),
    ...(marketTradeInfo(tx, ty, state.clan.id) ? { trade: withSeeds(marketTradeInfo(tx, ty, state.clan.id))! } : {}),
  };
}

export function handleUpgradeBuilding(player: Player, tx: number, ty: number) {
  if (!inBounds(tx, ty)) return;
  const placeTile = upgradePlacementTile(state.tiles[tileIndex(tx, ty)] as TileType);
  if (placeTile === null) return;
  handleSetTile(player, tx, ty, placeTile, true);
}
