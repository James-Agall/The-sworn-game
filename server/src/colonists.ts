import { feedPrisoners, prisonFood } from "./prisonStore.js";
import { carvingHappiness, homeComfortHappiness, miniEffect } from "./minigames/save.js";
import { taxMood } from "./stewardWords.js";
import { modHappiness } from "./modBuildings.js";
import { hired } from "./townLedger.js";
import { clockMs } from "./repeatable.js";
import { newId } from "./repeatable.js";
import { orchardFruitsNow, winterNow } from "./today.js";
import { addItem } from "./items.js";
import { canAfford, spend } from "./costs.js";
import { biomeSpeedMultiplier, roadSpeedMultiplier, coldSpeedMult } from "./groundSpeed.js";
import { TOWN_CENTER_TILE } from "./tiles.js";
import { practiseRole } from "./companionRoles.js";
import { armySoldiers, fleet, isAway, packMeal, soldierRation } from "./armyUpkeep.js";
import { isWardPriest, isAbbeyClergy, isGuardOrMilitiaKind, isMilitiaLineKind, isSoldierKind, isDormantGuardian, isSiegeKind } from "./unitKinds.js";
import {conversationHeld} from './conversationHold.js';
// colonists.ts: Colonists: workers, builders, repair, farmers, housing/shelter, population, settlements, town centers, respawn windows, food, ward priest, the colonist tick.
// Split out of index.ts (ROADMAP "Server module split"); behaviour unchanged.
import { mealWorkMult } from "./cooking.js";
import { moodWorkMult } from "./moodMult.js";
import { perkHooks, workPerk } from "./perkHooks.js";
import { followStep, followersInsideForSave, removeFollower } from "./followers.js";
import { leaveRoad, roadUnits, unitOnRoad } from "./onRoad.js";
import { coupleEveningTarget, weddingStep } from "./romance.js";
import { friendsHappiness, walkStep } from "./village.js";
import { newsStep } from "./runners.js";
import { courtDesertionMult, courtHappiness } from "./court.js";
import { festivalHappiness } from "./festivals.js";
import { NEW_ANIMAL_HOUSE_TILES } from "@colony/shared/animals";
import { isAnimalHouseTile, updateAnimalKeeper } from "./animals.js";
import { CREATIVE_CAP } from "./creative.js";
import { TileType, type ColonistKind, TILE_SIZE, TICK_RATE } from "@colony/shared/protocol";
import { familyNameOf, uniqueName } from "@colony/shared/personNames";
import type {
  Colonist, ConstructionSiteState, Cost, Mob, Person, Player, ResourceKey, RespawnWindow, SettlementStat, TileCoord,
  TownCenter,
} from "./types.js";
import {
  BISHOP_MAX_HP, BISHOP_SPEED, BUILDER_IDLE_RETRY_TICKS, BUILDER_MAX_PER_SITE, BUILDER_ROUTE_CANDIDATES,
  BUILDER_WORK_RANGE_PX, CIVILIAN_MAX_HP, COLONIST_SPEED, CRAFT_RECIPES,
  FARMER_PLOT_DWELL_TICKS, FARMHAND_YIELD_PER_CYCLE, FOOD_FARM_TILES, FOOD_OUTPUT_MULT, FARM_PRODUCE_BY_TILE, FOOD_PER_COLONIST_PER_DAY, GAME_DAY_TICKS, QM_XP_PER_SOLDIER, UNFED_DAYS_BEFORE_LEAVING, DESERT_SHARE, DESERT_SHARE_STEP, STARVE_FROM_DAY, STARVE_FRAC,
  GARRISON_LOITER_PX, GATHER_RESOURCE_TILE, HAPPINESS_DESERTION_CHANCE, HAPPINESS_DESERTION_THRESHOLD,
  HAPPINESS_MUTINY_THRESHOLD, HAPPINESS_SCENERY_TREE_BASELINE, HERO_POPULATION_COST, IDLE_RETRY_TICKS,
  KEEP_POPULATION_PER_LEVEL, MOB_ATTACK_RANGE, MOB_DAMAGE, MOB_KIND_CONFIG,
  LUMBERJACK_WOOD_PER_TRIP, LUMBERJACK_WOOD_TREE_MULT, MOB_MARK_DEFAULTS, MOB_SPEED, NEIGHBOURS_8, POPULATION_GATED_TILES, PRODUCTION_HAPPINESS_FLOOR, QUARRY_SPEED,
  REPAIR_COST_FRACTION, REPAIR_MOB_CLEARANCE_TILES, REPAIR_SECONDS_FULL, REPAIR_SHORT_TOAST_TICKS, RESPAWN_FOOD_COST,
  SETTLEMENT_POP_CAP_BY_TIER, SIEGE_POPULATION_COST, STARVATION_DAMAGE, TAVERN_HAPPINESS_RADIUS_TILES,
  TOWN_CENTER_BASE_POPULATION, TOWN_CENTER_EXTRA_POPULATION, TOWN_CENTER_LEVEL_BONUS_PER_STEP,
  TOWN_CENTER_LEVEL_POPULATION_BONUS, TOWN_CENTER_MAX_HP_BY_LEVEL, WARD_GRACE_TICKS, WARD_RADIUS_TILES,
  WARD_TEND_TICKS, VILLAGER_BUILD_RATE, ZONE_FARMER_WORK_RATE, ZONE_HOME_WANDER_TILES, CHILD_MATURE_DAYS, STARTING_PEOPLE, VACANCY_FILL_INTERVAL_TICKS,
} from "./constants.js";
import {
  buildingHp, colonists, constructionSites, farmPlots, heroProfiles, mobs, repairPaid, repairQueue, reservedResourceTiles,
  clans, respawnQueue, state, summonedUntil, tileClan, wardStoneLastTended, wardStonesActiveLastTick, players,
} from "./state.js";
import { tileMutationVersion, byColumn, tileCountOf, tileIndicesOf, tileIndicesOfAny, tileTypesWhere } from "./chunks.js";
import {
  getBuildingLevel, inBounds, isNightNow, levelBonus, ownerAt, resourceKey,
  tileIndex, tileOfPixel, tileToPixelCenter, dayTicksAt,
} from "./tiles.js";
import { isCampStructure } from "./hearths.js";
import { crowdSearchTurn, advanceAlongPath, findAdjacentWalkable, findPath, isWalkableTile } from "./pathfinding.js";
import {
  chopTree, depositGatheredResource, effectiveChopTicks, effectiveCraftTicks, effectiveFarmhandCycleTicks,
  barnFarmerCap, barnFarmerCount, heldByRaiders, industrialSynergyMultiplier, releaseResourceReservation, } from "./economy.js";
import { updateForager, updateHunter } from "./wildlife.js";
import {
  guardStats, militiaKindForLevel,
  militiaLevelForTile, returnToRally,
  updateBishopColonist, updateGuardColonist,
} from "./units.js";
import { damageColonist, healStructure, structureHp } from "./combat.js";
import { keyToTile } from "./mobs.js";
import {
  currentBuildingLevel, footprintYieldMult, placementCost, sendEvent, upgradePlacementTile,
} from "./construction.js";
import { equipNewUnit, heroRespawnFee, heroTestEvent, isEquippedKind, spawnHeroColonist } from "./heroes.js";
import { broadcastEvent } from "./net.js";
import { clanById, clanIdAt, clanIdAtIndex, clanTownCenters, enterClan, inClan, resetClan, townCentersOfClan, withClan } from "./clans.js";
import { mineBatch, minerFlees, mineWorkMult } from "./mines.js";
import { aleHappinessBonus, drinkAle, eatPreservedFood, foodSickness, orchardYieldMult, sicknessPenalty } from "./agri.js";
import { labourMult, newPersonStats, passionHappiness } from "./personStats.js";
import { missingTradeTool,depositBonus, depositExtra, eatFoodItems, foodHappinessBonus, tablewareHappinessBonus, updateStationWork, workSpeed } from "./progression.js";
import { stationRecipes } from "@colony/shared/progression";
import { FOOD_LOW_DAYS, foodDays, type FoodSnapshot } from "@colony/shared/food";
import { PASTURE_YIELDS } from "@colony/shared/buildings";
import { bestHallOf, infirmaryBedNear, isDuskNow, isUsableBed, roomHappinessBonus, usableBedIndices, warmRoomAt } from "./structures.js";
import { ROOM_HALL_GATHER_CHANCE, ROOM_HALL_GATHER_RANGE_TILES, ROOM_INFIRMARY_SEEK_HP_FRAC, ROOM_INFIRMARY_SEEK_RANGE_TILES } from "@colony/shared/rooms";
import { cancelZoneJob, hasZoneJob, homeAreaTileNear, updateZoneWorker } from "./zones.js";
import { chooseWorkerFor, releaseVillagerForPost, skillSpeed, teachJob, startPriorityShift, updateVillagerWork, workPriority } from "./work.js";
import { coveredBy, dropRound, roundsOn, stationRemoved, tryJoinRound, wantsVacancy } from "./rounds.js";

import { tavernCheerHappiness } from "./herolife.js";
import { WINTER_COLD_HAPPINESS } from "@colony/shared/calendar";
import { coldHomePenalty, coldWorkMult } from "./winter.js";

export function townCenterMaxHp(level: number): number {
  return TOWN_CENTER_MAX_HP_BY_LEVEL[Math.min(Math.max(level, 1), 3) - 1];
}

export function findTownCenterAt(tx: number, ty: number): TownCenter | undefined {
  return state.townCenters.find((tc) => tc.x === tx && tc.y === ty);
}

// Nearest Town Center among `list` (default: every clan's; colony code passes clanTownCenters()).
export function nearestTownCenter(px: number, py: number, list: TownCenter[] = state.townCenters): TownCenter | null {
  let best: TownCenter | null = null;
  let bestD = Infinity;
  for (const tc of list) {
    const c = tileToPixelCenter(tc);
    const d = Math.hypot(c.x - px, c.y - py);
    if (d < bestD) {
      bestD = d;
      best = tc;
    }
  }
  return best;
}

// The colony-wide Town Center bonuses use the highest level among the standing ones (0 with none).
export function highestTownCenterLevel(): number {
  return clanTownCenters().reduce((max, tc) => Math.max(max, tc.level), 0);
}

export function townCenterBonus(): number {
  return levelBonus(highestTownCenterLevel(), TOWN_CENTER_LEVEL_BONUS_PER_STEP);
}

// Next to the Town Center nearest `near` (default: the starting spot), or the starting spot itself
// when none stands.
export function spawnPointNearTownCenter(near?: { x: number; y: number; clan?: number }): { x: number; y: number } {
  // Clans: a player respawns at its own clan's Town Centers (else the active clan's).
  const list = near?.clan !== undefined ? townCentersOfClan(near.clan) : clanTownCenters();
  const tc = near ? nearestTownCenter(near.x, near.y, list) : list[0] ?? null;
  // Solo hero phase 4: before a camp is founded the hero spawns at the Solo start spot.
  const tile = tc ?? state.soloSpawn ?? TOWN_CENTER_TILE;
  const approach = findAdjacentWalkable(tile.x, tile.y);
  return tileToPixelCenter(approach ?? tile);
}

export function countTilesOfType(tileType: TileType): number {
  return tileCountOf(tileType);
}

export function computeColonyHappiness(): number {
  const h = colonyHappinessParts();
  const happiness = h.taxes + h.foodVariety + h.scenery + h.tavern + h.food + h.tableware + h.rooms + h.drink + h.ale + h.friends + h.court + h.festival + h.passion + h.comfort + h.carvings + h.bells + h.mods + h.perks - h.winterCold - h.coldHomes - h.sickness;
  return Math.max(0, Math.min(100, Math.round(happiness)));
}

// The weighted terms of colony happiness (computeColonyHappiness sums them; the balanceState test hook reports them).
export function colonyHappinessParts() {
  // Agriculture extras: smoked / salted meat counts as meat (a Smokehouse turns the raw meat into it).
  const preservedMeat = (["smokedMeat", "saltedMeat"] as const).some((id) => (state.progress.items[id] ?? []).some((n) => n > 0));
  const foodTypesAvailable = (["grain", "meat", "fruit"] as const).filter((k) => state.stock[k] > 0 || (k === "meat" && preservedMeat)).length;
  const foodVarietyScore = (foodTypesAvailable / 3) * 100;

  const treeCount = countTilesOfType(TileType.Tree);
  const sceneryScore = Math.min(100, (treeCount / HAPPINESS_SCENERY_TREE_BASELINE) * 100);

  const posts = new Set<string>();
  for (const c of colonists.values()) {
    if (!isAbbeyClergy(c) && inClan(c)) posts.add(resourceKey(c.postX, c.postY));
  }

  const tavernTiles: TileCoord[] = [];
  for (const i of byColumn(tileIndicesOf(TileType.Tavern))) {
    const tx = i % state.WORLD_TILES_X;
    const ty = Math.floor(i / state.WORLD_TILES_X);
    if (clanIdAt(tx, ty) === state.clan.id) tavernTiles.push({ x: tx, y: ty });
  }
  let tavernCoverageScore = 0;
  if (posts.size > 0 && tavernTiles.length > 0) {
    let covered = 0;
    for (const postKey of posts) {
      const [px, py] = postKey.split(",").map(Number);
      if (tavernTiles.some((t) => Math.hypot(t.x - px, t.y - py) <= TAVERN_HAPPINESS_RADIUS_TILES)) covered++;
    }
    tavernCoverageScore = (covered / posts.size) * 100;
  }

  // Modular building phase 2: bedrooms (residents' sleep) and the best kitchen (meals), shared/src/rooms.ts.
  return {
    mods: modHappiness(), // Q7.12
    perks: perkHooks.of(state.clan.id).mood, // F23
    // Q4b.4: the steward taxing the households.
    taxes: taxMood(state.clan.progress.steward),
    // Q7b.24 / Q7b.25: well furnished homes, carvings in the town.
    comfort: homeComfortHappiness(), carvings: carvingHappiness(),
    // Q7b.35: well rung bells.
    bells: miniEffect("bells"),
    foodVariety: foodVarietyScore * 0.4, scenery: sceneryScore * 0.3, tavern: tavernCoverageScore * 0.3,
    food: foodHappinessBonus(), tableware: tablewareHappinessBonus(), rooms: roomHappinessBonus(), winterCold: winterColdPenalty(),
    // Winter (winter.ts): homes left without fuel today.
    coldHomes: coldHomePenalty(),
    // Gap closure G5: a drink bought at a tavern (herolife.ts).
    drink: tavernCheerHappiness(state.clan.id),
    // Agriculture extras (agri.ts): hopped ale in store; people sick from bad food.
    ale: aleHappinessBonus(),
    sickness: sicknessPenalty(),
    // Village people (village.ts): people with a friend nearby.
    friends: friendsHappiness(state.clan.id),
    // Holding court (court.ts): rulings' moods for a couple of days, minus a harsh reputation's weight.
    court: courtHappiness(state.clan.id),
    // Festivals (festivals.ts): a festival's cheer for a few days after it is called.
    festival: festivalHappiness(state.clan.id),
    // NPC stats (personStats.ts): people at the work they love.
    passion: passionHappiness(state.clan.id),
  };
}

// Stardew phase 5b: on a winter night, up to WINTER_COLD_HAPPINESS points x the share of the clan's people neither
// with a home bed in a warm room nor sheltered (in a house / the Town Center). Mild: happiness only.
function winterColdPenalty(): number {
  if (!winterNow() || !isNightNow()) return 0;
  const clan = state.clan.id;
  let people = 0;
  let cold = 0;
  for (const c of colonists.values()) {
    if (!c.person || (c.clan ?? 0) !== clan) continue;
    people++;
    if (!warmRoomAt(c.person.homeX, c.person.homeY) && !isAtShelter(c)) cold++;
  }
  return people > 0 ? (WINTER_COLD_HAPPINESS * cold) / people : 0;
}

export function happinessSpeedMultiplier(): number {
  return PRODUCTION_HAPPINESS_FLOOR + (1 - PRODUCTION_HAPPINESS_FLOOR) * (state.colonyHappiness / 100);
}

// Every production timer (and builders' work rate) divides by this: happiness times the Town Center bonus.
export function productionSpeedMultiplier(): number {
  return happinessSpeedMultiplier() * (1 + townCenterBonus());
}

export function isStationaryMinerKind(kind: ColonistKind): boolean {
  return kind === "ironMiner" || kind === "rockMiner";
}

export function isStationaryWorkerKind(kind: ColonistKind): boolean {
  return kind === "farmer" || kind === "farmhand" || kind === "artisan" || isStationaryMinerKind(kind);
}

export function castleLevelForTile(t: TileType): number {
  if (t === TileType.CastleLevel2) return 2;
  if (t === TileType.CastleLevel3) return 3;
  return 1;
}

export function isValidPostTile(kind: ColonistKind, t: TileType): boolean {
  if (kind === "knight") {
    return t === TileType.KnightPost || t === TileType.CastleLevel2 || t === TileType.CastleLevel3;
  }
  if (kind === "archer") {
    return t === TileType.ArcherPost;
  }
  if (kind === "cavalry") return t === TileType.Stables;
  if (isSiegeKind(kind)) return t === TileType.SiegeWorkshop;
  if (isMilitiaLineKind(kind)) return t === TileType.MilitiaPost || t === TileType.MilitiaCamp2 || t === TileType.MilitiaCamp3;
  if (kind === "lumberjack") return t === TileType.LumberjackPost;
  if (kind === "farmer") return t === TileType.BarnPost;
  if (kind === "ironMiner") return t === TileType.IronMinePost;
  if (kind === "rockMiner") return t === TileType.RockMinePost;
  // Not AbbeyHall: Abbey clergy are world-gen residents and never go through the respawn queue.
  // Not WardStone: the Ward Priest respawns through updateWardPriestPresence instead.
  if (kind === "bishop") return t === TileType.ChurchPost;
  // Stardew phase 5d: a farmhand posted at an animal house is its Animal Keeper.
  if (kind === "farmhand") return FARM_PRODUCE_BY_TILE[t] !== undefined || NEW_ANIMAL_HOUSE_TILES.includes(t);
  if (kind === "artisan") return CRAFT_RECIPES[t] !== undefined || stationRecipes(t).length > 0;
  if (kind === "hunter") return t === TileType.HunterHut;
  if (kind === "forager") return t === TileType.ForagerHut;
  // The colony's starting builders are posted at a Town Center, the rest at a Builders' Guild.
  if (kind === "builder") return t === TileType.BuildersGuild || t === TileType.TownCenter;
  return false;
}

export function isCivilianKind(kind: ColonistKind): boolean {
  return (
    kind === "lumberjack" ||
    kind === "farmer" ||
    kind === "ironMiner" ||
    kind === "rockMiner" ||
    kind === "farmhand" ||
    kind === "artisan" ||
    kind === "hunter" ||
    kind === "forager" ||
    kind === "builder" ||
    kind === "villager"
  );
}

// Civilians, bishops and (village life, 2026-11-03: every soldier is a person again) soldiers count toward their
// settlement's population; siege engines and heroes at their cost (populationCostOf), Abbey clergy not at all.
export function consumesPopulation(kind: ColonistKind): boolean {
  return isPersonKind(kind);
}

// ---- Village life phase 1 (2026-11-03): people ----
// Every civilian, bishop and soldier is a person (Colonist.person). Nobody is spawned on demand: staffPost fills a
// post from the clan's free villagers (kind "villager", posted at a Town Center) or leaves a vacancy in respawnQueue;
// processRespawnQueue fills vacancies as villagers come free; a dead person stays dead. Creative mode spawns freely.
export function isPersonKind(kind: ColonistKind): boolean {
  return isCivilianKind(kind) || kind === "bishop" || isSoldierKind(kind);
}

export function isFreeVillager(c: Colonist): boolean {
  return c.kind === "villager" && !c.person?.child && !c.training && !c.creativeDummy && !c.levyOf;
}

// The clan's free adult villager nearest a tile (any settlement).
export function freeVillagerFor(clanId: number, tx: number, ty: number): Colonist | undefined {
  let best: Colonist | undefined;
  let bestD = Infinity;
  for (const c of colonists.values()) {
    if ((c.clan ?? 0) !== clanId || !isFreeVillager(c)) continue;
    const d = (c.postX - tx) ** 2 + (c.postY - ty) ** 2;
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

// Q1.1: the full names of everyone alive (the clan's people and the heroes' followers), so a new one is not repeated.
export function livingNames(): Set<string> {
  const out = new Set<string>();
  // Followers inside a building are off the colonists list; the heroes are named in their profiles.
  for (const c of [...colonists.values(), ...followersInsideForSave()]) {
    if (c.hp <= 0) continue;
    if (c.person?.name) out.add(c.person.name);
    if (c.heroName) out.add(c.heroName);
  }
  for (const prof of heroProfiles.values()) if (prof.life?.family?.name) out.add(prof.life.family.name);
  return out;
}

// `family`: a child's family name (a parent's); `first`: a first name already known (an Elder's kin).
export function newPerson(origin: Person["origin"], born = state.cycleTick - (CHILD_MATURE_DAYS + Math.floor(Math.random() * 30)) * GAME_DAY_TICKS, family?: string, first?: string): Person {
  const name = uniqueName(livingNames(), Math.random, family, first);
  return { name, born, homeX: -1, homeY: -1, origin, stats: newPersonStats() };
}

export function personAgeDays(p: Person): number {
  return (state.cycleTick - p.born) / GAME_DAY_TICKS;
}

export function spawnVillager(tc: { x: number; y: number }, person: Person): Colonist {
  const c = spawnColonistForPost(tc.x, tc.y, "villager");
  c.person = person;
  return c;
}

// The person `from` (deleted) becomes the freshly made unit `to`: same id, person, position and hp share.
export function transplantPerson(from: Colonist, to: Colonist) {
  releaseResourceReservation(from);
  colonists.delete(from.id);
  colonists.delete(to.id);
  to.id = from.id;
  to.person = from.person;
  to.x = from.x;
  to.y = from.y;
  if (from.maxHp > 0) to.hp = Math.max(1, Math.round((to.maxHp * from.hp) / from.maxHp));
  colonists.set(to.id, to);
  teachJob(from, to);
}

// The world's first Town Center (and a new clan's): its builder plus free villagers, STARTING_PEOPLE in all.
export function spawnStartingPeople(tc: TownCenter) {
  const b = spawnColonistForPost(tc.x, tc.y, "builder");
  b.person = newPerson("start");
  if (state.legacyStaff) return;
  for (let i = 1; i < STARTING_PEOPLE; i++) spawnVillager(tc, newPerson("start"));
}

// Fill a post with a free villager of its clan, or leave a vacancy (filled later by processRespawnQueue). Non-people
// (engines, heroes, wagons) and creative mode spawn as before.
export function staffPost(tx: number, ty: number, kind: ColonistKind, castleLevel = 1): Colonist | null {
  // Creative mode fills every other post for free, but soldiers always come from training (a vacancy waits for "Train unit").
  if (state.legacyStaff || (state.creative && !isSoldierKind(kind)) || !isPersonKind(kind) || kind === "villager") return spawnColonistForPost(tx, ty, kind, castleLevel);
  const clan = clanIdAt(tx, ty);
  const already = roundsOn() ? coveredBy(tx, ty) : undefined;
  if (already) return already;
  // Phase 3: a soldier post is never staffed for free; it waits for "Train unit" (people.ts).
  // Modular building phase 4: the free villager with the best priority (then skill, then distance) for its work type.
  const v = isSoldierKind(kind) ? undefined : chooseWorkerFor(clan, tx, ty, kind);
  if (!v) {
    // Rounds: with nobody free, a worker of the same field with room takes the station on.
    const covering = tryJoinRound(tx, ty, kind);
    if (covering) return covering;
    respawnQueue.push({ tx, ty, kind, ticksRemaining: 0, ...(clan ? { clan } : {}) });
    return null;
  }
  releaseVillagerForPost(v);
  const c = spawnColonistForPost(tx, ty, kind, castleLevel);
  transplantPerson(v, c);
  startPriorityShift(v, c);
  return c;
}

// A person whose post is gone goes back to the village (a free villager at the nearest Town Center of its clan),
// handing equipped gear back to the stock; with no Town Center left they leave.
export function releaseToVillage(c: Colonist) {
  dropRound(c);
  const tc = nearestTownCenter(c.x, c.y, townCentersOfClan(c.clan ?? 0));
  if (c.armourTier || c.weaponTier) {
    withClan(clanById(c.clan ?? 0), () => {
      if (c.armourTier) state.equipment.armour[c.armourTier - 1]++;
      if (c.weaponTier) state.equipment.weapon[c.weaponTier - 1]++;
    });
  }
  if (!tc) {
    releaseResourceReservation(c);
    colonists.delete(c.id);
    return;
  }
  const v = spawnColonistForPost(tc.x, tc.y, "villager");
  const person = c.person ?? newPerson("migrated");
  transplantPerson(c, v);
  v.person = person;
  // Gap closure G3: off its post, so no longer hand-assigned.
  delete person.pinned;
}

// The snapshot's `people` (protocol PeopleSnapshot), for the active clan.
export function peopleSnapshot() {
  const out = { free: 0, children: 0, training: 0, vacancies: 0 };
  for (const c of colonists.values()) {
    if (c.kind !== "villager" || !inClan(c)) continue;
    if (c.person?.child) out.children++;
    else if (c.training) out.training++;
    else out.free++;
  }
  // NPC-owned tiles (other settlements' posts) are never the colony's vacancies.
  for (const q of respawnQueue) if (!q.hero && ownerAt(tileIndex(q.tx, q.ty)) === 0 && (q.clan ?? clanIdAt(q.tx, q.ty)) === state.clan.id) out.vacancies++;
  return out;
}

export function vacancyCountAt(tx: number, ty: number): number {
  let n = 0;
  for (const q of respawnQueue) if (q.tx === tx && q.ty === ty && !q.hero) n++;
  return n;
}

// What one unit counts for in population: civilians/bishops 1 (not Abbey clergy), siege engines and heroes
// their cost, soldiers 0 (housed by their unit building).
export function populationCostOf(c: Colonist): number {
  // Forts phase F: a vassal's levy counts nowhere (settlementStats skips it too; the snapshot's population counted it).
  // Soldiers hired from towns are a war band on wages: they take no bed (they still eat).
  if (c.levyOf || hired.has(c.id)) return 0;
  if (isSiegeKind(c.kind)) return SIEGE_POPULATION_COST;
  if (c.kind === "hero") return HERO_POPULATION_COST;
  // Q3.2: soldiers take no bed either, so the population cap (villagers) never limits an army.
  if (isSoldierKind(c.kind)) return 0;
  // Hero phase 4: summoned skeletons count for nothing.
  if (summonedUntil.has(c.id)) return 0;
  return consumesPopulation(c.kind) && !isAbbeyClergy(c) ? 1 : 0;
}

export function civilianPopulationUsed(): number {
  let count = 0;
  for (const c of colonists.values()) if (inClan(c)) count += populationCostOf(c);
  return count;
}

export function settlementTierCap(level: number): number {
  return SETTLEMENT_POP_CAP_BY_TIER[Math.min(Math.max(level, 1), SETTLEMENT_POP_CAP_BY_TIER.length) - 1];
}

// The settlement key (Town Center "x,y") of clan `clanId` (default: the active clan) nearest a tile; ""
// with no Town Center.
export function settlementKeyNear(tx: number, ty: number, clanId = state.clan.id): string {
  const p = tileToPixelCenter({ x: tx, y: ty });
  const tc = nearestTownCenter(p.x, p.y, townCentersOfClan(clanId));
  return tc ? resourceKey(tc.x, tc.y) : "";
}

// The Town Center a unit counts toward: its stored settlement, or (old save / that one fell) the one
// nearest its post, which is then stored.
export function settlementOf(c: Colonist): TownCenter | null {
  const tc = c.settlementId ? state.townCenters.find((t) => resourceKey(t.x, t.y) === c.settlementId) : undefined;
  if (tc) return tc;
  c.settlementId = settlementKeyNear(c.postX, c.postY, c.clan ?? 0);
  return state.townCenters.find((t) => resourceKey(t.x, t.y) === c.settlementId) ?? null;
}

// Per-settlement population of the active clan (see settlementStatsAll).
export function settlementStats(): SettlementStat[] {
  return settlementStatsAll().get(state.clan.id) ?? [];
}

// Per-settlement population of every clan in one map pass (clan id -> its settlements, numbered 1.. per
// clan): units by stored settlement, queued worker slots, and the cap = the housing-derived capacity (base +
// houses + neighbourhood bonus nearest to it, among the tile's own clan's Town Centers) clamped by the tier cap.
let STAT_TILES: TileType[] | null = null;
export function settlementStatsAll(): Map<number, SettlementStat[]> {
  const byClan = new Map<number, SettlementStat[]>();
  const numberIn = new Map<number, number>();
  const stats: SettlementStat[] = state.townCenters.map((tc) => ({
    tc,
    number: 0,
    used: 0,
    pending: 0,
    housingCap:
      TOWN_CENTER_BASE_POPULATION +
      TOWN_CENTER_LEVEL_POPULATION_BONUS * (tc.level - 1),
    tierCap: settlementTierCap(tc.level),
    keepBonus: 0,
    cap: 0,
    troops: 0,
  }));
  // Numbered within each clan; every settlement after a clan's first gets the extra base population.
  for (const s of stats) {
    const clanId = s.tc.clan ?? 0;
    const n = (numberIn.get(clanId) ?? 0) + 1;
    numberIn.set(clanId, n);
    s.number = n;
    if (n > 1) s.housingCap += TOWN_CENTER_EXTRA_POPULATION;
    let list = byClan.get(clanId);
    if (!list) byClan.set(clanId, (list = []));
    list.push(s);
  }
  if (stats.length === 0) return byClan;
  const statOf = new Map(stats.map((s) => [s.tc, s]));
  const centersByClan = new Map(Array.from(byClan, ([id, group]) => [id, group.map(s => s.tc)]));
  const centersByKey = new Map<string, TownCenter>();
  for (const tc of state.townCenters) { const key = resourceKey(tc.x, tc.y); if (!centersByKey.has(key)) centersByKey.set(key, tc); }
  const statNear = (tx: number, ty: number, clanId = clanIdAt(tx, ty)): SettlementStat | undefined => {
    const p = tileToPixelCenter({ x: tx, y: ty });
    const tc = nearestTownCenter(p.x, p.y, clans.length === 1 ? state.townCenters : centersByClan.get(clanId) ?? []);
    return tc ? statOf.get(tc) : undefined;
  };
  STAT_TILES ??= tileTypesWhere((t) => isHouseTile(t) || t === TileType.Keep);
  for (const i of tileIndicesOfAny(STAT_TILES)) {
    const t = state.tiles[i] as TileType;
    // Forts phase C: an NPC settlement's houses / keep house nobody of a clan (until captured).
    if (ownerAt(i) !== 0) continue;
    const w = t === TileType.House ? 1 : t === TileType.BigHouse ? 3 : t === TileType.HouseLevel2 ? 5 : 0;
    if (w) {
      const s = statNear(i % state.WORLD_TILES_X, Math.floor(i / state.WORLD_TILES_X), clanIdAtIndex(i));
      if (s) s.housingCap += w;
    } else if (t === TileType.Keep) {
      const x = i % state.WORLD_TILES_X;
      const y = Math.floor(i / state.WORLD_TILES_X);
      const s = statNear(x, y, clanIdAtIndex(i));
      if (s) {
        const bonus = KEEP_POPULATION_PER_LEVEL * getBuildingLevel(x, y);
        s.keepBonus += bonus;
        s.housingCap += bonus;
      }
    }
  }
  neighbourhoodPopulationBonus((tx, ty) => {
    const s = statNear(tx, ty);
    if (s) s.housingCap++;
  });
  // Modular building phase 1: every bed in a roofed room (a built bedroom) is one more home.
  for (const i of usableBedIndices()) {
    const s = statNear(i % state.WORLD_TILES_X, Math.floor(i / state.WORLD_TILES_X), clanIdAtIndex(i));
    if (s) s.housingCap++;
  }
  for (const c of colonists.values()) {
    // Forts phase F: a vassal's levy counts nowhere (not population, not troops).
    if (c.levyOf) continue;
    // Hired soldiers belong to no settlement.
    if (hired.has(c.id)) continue;
    const soldier = isSoldierKind(c.kind) && !summonedUntil.has(c.id);
    const cost = populationCostOf(c);
    if (!cost && !soldier) continue;
    let tc = c.settlementId ? centersByKey.get(c.settlementId) : undefined;
    if (!tc) {
      c.settlementId = settlementKeyNear(c.postX, c.postY, c.clan ?? 0);
      tc = centersByKey.get(c.settlementId);
    }
    const s = tc ? statOf.get(tc) : undefined;
    if (!s) continue;
    s.used += cost;
    if (soldier) s.troops++;
  }
  for (const s of stats) s.cap = Math.min(s.housingCap, s.tierCap + s.keepBonus);
  // Creative mode: no population cap.
  if (state.creative) for (const s of stats) s.cap = CREATIVE_CAP;
  return byClan;
}

// "" when the settlement nearest (tx, ty) can take `cost` more population (counting queued worker
// slots), else why not.
export function settlementBlocker(tx: number, ty: number, cost = 1): string {
  const stats = settlementStats();
  if (stats.length === 0) return "No Town Center standing";
  const key = settlementKeyNear(tx, ty);
  const s = stats.find((x) => resourceKey(x.tc.x, x.tc.y) === key);
  if (!s || s.used + s.pending + cost <= s.cap) return "";
  const hint = s.housingCap < s.tierCap + s.keepBonus ? "build more houses" : "upgrade the Town Center or build a Keep";
  return `Settlement ${s.number} full (${s.used + s.pending}/${s.cap}) — ${hint}`;
}

// Whole-colony population cap: the settlements' effective caps added up.
export function populationCap(): number {
  return settlementStats().reduce((n, s) => n + s.cap, 0);
}

export function isHouseTile(t: TileType): boolean {
  return t === TileType.House || t === TileType.BigHouse || t === TileType.HouseLevel2;
}
const HOUSE_TILES = [TileType.House, TileType.BigHouse, TileType.HouseLevel2];

export function isMilitaryTile(t: TileType): boolean {
  return (
    t === TileType.KnightPost ||
    t === TileType.CastleLevel2 ||
    t === TileType.CastleLevel3 ||
    t === TileType.ArcherPost ||
    t === TileType.MilitiaPost ||
    t === TileType.MilitiaCamp2 ||
    t === TileType.MilitiaCamp3 ||
    t === TileType.Stables
  );
}

// Buildings that gain from standing next to houses: workplaces and unit buildings.
export function isSynergyBuilding(t: TileType): boolean {
  return POPULATION_GATED_TILES.includes(t) || isMilitaryTile(t);
}

// Neighbourhood synergy: +1 population for every adjacent (8-neighbour) pair of (house, house) or
// (house, any other staffed/unit building). Houses clustered with workplaces and barracks grow
// the colony faster, so neighbourhoods are worth building.
let neighbourhoodCache: { tiles: number; clans: number; bonuses: number[] } | undefined;
export function neighbourhoodPopulationBonus(onBonus?: (tx: number, ty: number) => void): number {
  const tiles = tileMutationVersion(), clanVersion = state.clanTilesVersion;
  if (neighbourhoodCache?.tiles === tiles && neighbourhoodCache.clans === clanVersion) {
    if (onBonus) for (const i of neighbourhoodCache.bonuses) onBonus(i % state.WORLD_TILES_X, Math.floor(i / state.WORLD_TILES_X));
    return neighbourhoodCache.bonuses.length;
  }
  const bonuses: number[] = [];
  let bonus = 0;
  for (const i of tileIndicesOfAny(HOUSE_TILES)) {
    const tx = i % state.WORLD_TILES_X;
    const ty = Math.floor(i / state.WORLD_TILES_X);
    for (const [dx, dy] of NEIGHBOURS_8) {
      const nx = tx + dx;
      const ny = ty + dy;
      if (!inBounds(nx, ny)) continue;
      const n = state.tiles[tileIndex(nx, ny)] as TileType;
      // Clans: a pair only counts inside one clan.
      if (tileClan.size > 0 && clanIdAt(nx, ny) !== clanIdAt(tx, ty)) continue;
      // Village life: military buildings no longer add housing (houses + Town Centers + Keeps only).
      if (isSynergyBuilding(n) && !isMilitaryTile(n)) {
        bonus++;
        bonuses.push(i);
      }
      // House-house pairs are seen from both ends; count each once (the "later" tile in scan order).
      else if (isHouseTile(n) && (dy > 0 || (dy === 0 && dx > 0))) {
        bonus++;
        bonuses.push(i);
      }
    }
  }
  neighbourhoodCache = { tiles, clans: clanVersion, bonuses };
  if (onBonus) for (const i of bonuses) onBonus(i % state.WORLD_TILES_X, Math.floor(i / state.WORLD_TILES_X));
  return bonus;
}

// Upgrades happen by placing the same building on top of an existing one, not next to it.
export function findUpgradeTargetFor(tx: number, ty: number, type: TileType): TileCoord | null {
  if (state.tiles[tileIndex(tx, ty)] !== type) return null;
  return getBuildingLevel(tx, ty) < 3 ? { x: tx, y: ty } : null;
}

export function placementNeedsNewWorkerSlot(tile: TileType, tx: number, ty: number): boolean {
  if (tile === TileType.LumberjackPost) return findUpgradeTargetFor(tx, ty, TileType.LumberjackPost) === null;
  if (tile === TileType.BarnPost) return findUpgradeTargetFor(tx, ty, TileType.BarnPost) === null;
  if (tile === TileType.ChurchPost) return findUpgradeTargetFor(tx, ty, TileType.ChurchPost) === null;
  if (tile === TileType.WardStone) return state.wardPriestId === null;
  if (FARM_PRODUCE_BY_TILE[tile] !== undefined || NEW_ANIMAL_HOUSE_TILES.includes(tile) || CRAFT_RECIPES[tile] !== undefined || stationRecipes(tile).length > 0) {
    return findUpgradeTargetFor(tx, ty, tile) === null;
  }
  return true;
}

export function spawnColonistForPost(
  tx: number,
  ty: number,
  kind: ColonistKind,
  castleLevel = 1,
  // Village life phase 3: a trained soldier brings its own gear (no stock draw).
  noEquip = false
): Colonist {
  const isGuard = isGuardOrMilitiaKind(kind);
  const stationary = isStationaryMinerKind(kind) || kind === "farmhand";
  const orchardist = kind === "farmhand" && state.tiles[tileIndex(tx,ty)] === TileType.Orchard;
  const spawnTile = isStationaryWorkerKind(kind) && !orchardist ? { x: tx, y: ty } : findAdjacentWalkable(tx, ty) ?? { x: tx, y: ty };
  const center = tileToPixelCenter(spawnTile);
  const stats = isGuard ? guardStats(kind, castleLevel) : null;
  const maxHp = stats ? stats.maxHp : kind === "bishop" ? BISHOP_MAX_HP : CIVILIAN_MAX_HP;
  const colonist: Colonist = {
    id: newId(),
    kind,
    postX: tx,
    postY: ty,
    x: center.x,
    y: center.y,
    state: "idle",
    path: [],
    targetResourceX: -1,
    targetResourceY: -1,
    chopTicksRemaining: kind === "farmhand"
      ? effectiveFarmhandCycleTicks(tx, ty)
      : stationary
      ? effectiveChopTicks(tx, ty)
      : kind === "artisan"
      ? effectiveCraftTicks(tx, ty)
      : 0,
    idleCooldown: 0,
    growTicksRemaining: 0,
    harvestTicksRemaining: 0,
    hp: maxHp,
    maxHp,
    attackCooldownTicks: 0,
    targetMobId: null,
    repathCooldown: 0,
    sheltering: false,
    shelterAssigned: false,
    homeTileX: -1,
    homeTileY: -1,
    castleLevel,
    settlementId: settlementKeyNear(tx, ty, clanIdAt(tx, ty)),
    ...(clanIdAt(tx, ty) ? { clan: clanIdAt(tx, ty) } : {}),
    healTargetType: null,
    healTargetId: null,
    rallyTileX: tx,
    rallyTileY: ty,
    rallyX: tx * TILE_SIZE + TILE_SIZE / 2,
    rallyY: ty * TILE_SIZE + TILE_SIZE / 2,
    stance: "normal",
    poisonTicksRemaining: 0,
    poisonDamagePerTick: 0,
    targetWildlifeId: null,
    carryAmount: 0,
    buildSiteKey: null,
    repairKey: null,
    cycleTicksTotal: 0,
  };
  colonist.cycleTicksTotal = colonist.chopTicksRemaining;
  colonists.set(colonist.id, colonist);
  if (isEquippedKind(kind) && !noEquip) equipNewUnit(colonist);
  return colonist;
}

export function queueRespawn(c: Colonist) {
  // Rounds: the other stations they looked after need someone too.
  if (!c.callUp) dropRound(c);
  // Village life: a dead villager leaves no vacancy; a dead worker / soldier leaves one (filled by another person).
  if (c.kind === "villager") return;
  // Phase 4: a levied civilian killed in the fight leaves its old job open (none if it was a free villager).
  if (c.callUp) {
    dropRound(c, c.callUp);
    if (c.callUp.kind !== "villager" && wantsVacancy(c.callUp.postX, c.callUp.postY, c.id)) respawnQueue.push({ tx: c.callUp.postX, ty: c.callUp.postY, kind: c.callUp.kind, ticksRemaining: 0, ...(c.clan ? { clan: c.clan } : {}) });
    return;
  }
  // Several workers per work building: a place the player added is not refilled by itself (wantsVacancy).
  if (c.kind !== "hero" && !wantsVacancy(c.postX, c.postY, c.id)) return;
  // ticksRemaining is unused since dawn/dusk respawn windows (kept so old and new saves share a shape).
  respawnQueue.push({
    tx: c.postX, ty: c.postY, kind: c.kind, ticksRemaining: 0, ...(c.clan ? { clan: c.clan } : {}),
    ...(c.kind === "hero" && c.heroClass ? { hero: { id: c.id, name: c.heroName ?? "Hero", heroClass: c.heroClass } } : {}),
  });
}

export function removeColonistForPost(tx: number, ty: number) {
  const movedOn = stationRemoved(tx, ty);
  for (const [id, c] of colonists) {
    if (movedOn.has(id)) continue;
    // Heroes never despawn: a lost Keep leaves them posted at its tile (they respawn there too).
    if (c.postX === tx && c.postY === ty && c.kind !== "hero") {
      // Village life: its people go back to the village (a villager posted at this Town Center stays put).
      if (c.kind === "villager") continue;
      if (c.person && !state.creative) {
        releaseToVillage(c);
        continue;
      }
      releaseResourceReservation(c);
      colonists.delete(id);
    }
  }
  for (let i = respawnQueue.length - 1; i >= 0; i--) {
    if (respawnQueue[i].tx === tx && respawnQueue[i].ty === ty && !respawnQueue[i].hero) {
      respawnQueue.splice(i, 1);
    }
  }
}

export function getColonistAtPost(tx: number, ty: number): Colonist | undefined {
  for (const c of colonists.values()) {
    if (c.postX === tx && c.postY === ty) return c;
  }
  return undefined;
}

export function getColonistsAtPost(tx: number, ty: number): Colonist[] {
  const result: Colonist[] = [];
  for (const c of colonists.values()) {
    if (c.postX === tx && c.postY === ty) result.push(c);
  }
  return result;
}

export function guardCountForLevel(level: number): number {
  if (level >= 3) return 5;
  if (level >= 2) return 3;
  return 1;
}

export function spawnExtraGuards(
  tx: number,
  ty: number,
  kind: "knight" | "archer" | "cavalry",
  newLevel: number
) {
  const targetCount = guardCountForLevel(newLevel);
  let currentCount = 0;
  for (const c of colonists.values()) {
    if (c.kind === kind && c.postX === tx && c.postY === ty) currentCount++;
  }
  currentCount += vacancyCountAt(tx, ty);
  for (let i = currentCount; i < targetCount; i++) {
    staffPost(tx, ty, kind, newLevel);
  }
}
// Each Town Center keeps one builder per level (1 / 2 / 3) posted at it; the colony starts with one.
// Tops that Town Center's builders (alive or queued to respawn there) back up to its level. Runs at
// world-gen, whenever a Town Center is built or upgraded, so a colony that lost its Town Center and its
// builders can rebuild. (Builders' Guild builders are separate: one per Guild level.)
export function topUpTownCenterBuilders(tc: TownCenter) {
  let have = 0;
  for (const c of colonists.values()) if (c.kind === "builder" && c.postX === tc.x && c.postY === tc.y) have++;
  for (const q of respawnQueue) if (q.kind === "builder" && q.tx === tc.x && q.ty === tc.y) have++;
  for (let i = have; i < tc.level; i++) staffPost(tc.x, tc.y, "builder");
}

// Gap closure G4: dusk = the last tick of that day's seasonal daylight (= DUSK_RESPAWN_CYCLE_TICK with seasons off).
function duskTickOf(tick: number): number {
  return dayTicksAt(tick) - 1;
}
export function respawnWindowAt(tick: number): RespawnWindow | null {
  const t = tick % GAME_DAY_TICKS;
  return t === 0 ? "dawn" : t === duskTickOf(tick) ? "dusk" : null;
}

// The first window strictly after `tick`, and how many ticks away it is.
export function nextRespawnWindow(tick: number): { window: RespawnWindow; ticks: number } {
  const t = tick % GAME_DAY_TICKS;
  const dusk = duskTickOf(tick);
  return t < dusk ? { window: "dusk", ticks: dusk - t } : { window: "dawn", ticks: GAME_DAY_TICKS - t };
}

// The snapshot's `respawn` (protocol RespawnWindowSnapshot).
export function respawnWindowSnapshot() {
  const next = nextRespawnWindow(state.cycleTick);
  return {
    // Clans: the active clan's dead only (the Ward Priest is clan 0's).
    waiting:
      (clans.length === 1 ? respawnQueue.length : respawnQueue.filter((q) => (q.clan ?? clanIdAt(q.tx, q.ty)) === state.clan.id).length) +
      (state.wardPriestAwaitingWindow && state.clan.id === 0 ? 1 : 0),
    nextWindow: next.window,
    ticksToWindow: next.ticks,
    dayTicks: dayTicksAt(),
    nightTicks: GAME_DAY_TICKS - dayTicksAt(),
  };
}

export function processRespawnQueue() {
  // Replacements only arrive by day (both windows are daylight ticks); the queue waits out the night.
  if (isNightNow()) return;
  const windowNow = respawnWindowAt(state.cycleTick);
  for (let i = respawnQueue.length - 1; i >= 0; i--) {
    const req = respawnQueue[i];
    // Clans: each entry is served from its own clan's stock and settlements.
    enterClan(req.clan ?? clanIdAt(req.tx, req.ty));
    // Hero phase 3: a fallen hero is never dropped; it comes back at a window when its settlement has room
    // (2 population) and the gold fee can be paid, else it waits for the next one.
    if (req.hero) {
      if (!windowNow) continue;
      if (settlementBlocker(req.tx, req.ty, HERO_POPULATION_COST) !== "") continue;
      const fee = heroRespawnFee(req.hero.id);
      if (state.stock.gold < fee) {
        heroTestEvent({ type: "respawnWait", id: req.hero.id, amount: fee });
        broadcastEvent("build", `${req.hero.name} waits for ${fee} gold to return at the next dawn or dusk`);
        continue;
      }
      state.stock.gold -= fee;
      state.respawnWindowSpawned++;
      spawnHeroColonist(req.hero.id, req.hero.name, req.hero.heroClass, req.tx, req.ty);
      heroTestEvent({ type: "respawn", id: req.hero.id, amount: fee, detail: windowNow });
      respawnQueue.splice(i, 1);
      continue;
    }
    // A builder whose Town Center fell respawns at the nearest one still standing.
    if (req.kind === "builder" && !isValidPostTile("builder", state.tiles[tileIndex(req.tx, req.ty)] as TileType)) {
      const p = tileToPixelCenter({ x: req.tx, y: req.ty });
      const tc = nearestTownCenter(p.x, p.y, clanTownCenters());
      if (tc) {
        req.tx = tc.x;
        req.ty = tc.y;
      }
    }
    const currentTile = state.tiles[tileIndex(req.tx, req.ty)] as TileType;
    if (!isValidPostTile(req.kind, currentTile)) {
      respawnQueue.splice(i, 1);
      continue;
    }
    // Farm labour (2026-11-06): a barn employs barnFarmerCap farmers: drop a queued one beyond that.
    if (req.kind === "farmer" && barnFarmerCount(req.tx, req.ty) >= barnFarmerCap(req.tx, req.ty)) {
      respawnQueue.splice(i, 1);
      continue;
    }
    // Village life: a vacancy is filled by a free villager of its clan (checked once a second), never respawned.
    if (state.cycleTick % VACANCY_FILL_INTERVAL_TICKS !== 0) continue;
    // Rounds: a station someone already covers needs nobody new.
    if (roundsOn() && coveredBy(req.tx, req.ty)) {
      respawnQueue.splice(i, 1);
      continue;
    }
    // Phase 3: soldier posts are filled by training only (people.ts), not by a passing villager.
    const free = state.legacyStaff || (state.creative && !isSoldierKind(req.kind));
    if (!free && isSoldierKind(req.kind)) continue;
    // Modular building phase 4: by work priority (chooseWorkerFor), not just the nearest free villager.
    const villager = free ? undefined : chooseWorkerFor(req.clan ?? clanIdAt(req.tx, req.ty), req.tx, req.ty, req.kind);
    // Rounds: a free villager first; with nobody free, a worker of the same field with room takes the station on.
    if (!free && !villager && tryJoinRound(req.tx, req.ty, req.kind)) {
      respawnQueue.splice(i, 1);
      continue;
    }
    if (free || villager) {
      const castleLevel =
        req.kind === "knight"
          ? castleLevelForTile(currentTile)
          : req.kind === "archer" || req.kind === "cavalry"
          ? getBuildingLevel(req.tx, req.ty)
          : isMilitiaLineKind(req.kind)
          ? militiaLevelForTile(currentTile)
          : 1;
      const spawnKind = isMilitiaLineKind(req.kind) ? militiaKindForLevel(castleLevel) : req.kind;
      if (villager) releaseVillagerForPost(villager);
      const unit = spawnColonistForPost(req.tx, req.ty, spawnKind, castleLevel);
      if (villager) {
        transplantPerson(villager, unit);
        startPriorityShift(villager, unit);
      }
      respawnQueue.splice(i, 1);
    }
  }
  resetClan();
}

export function trySpendFood(amount: number): boolean {
  if (state.stock.grain + state.stock.meat + state.stock.fruit < amount) return false;
  let remaining = amount;
  for (const key of ["grain", "meat", "fruit"] as const) {
    if (remaining <= 0) break;
    const take = Math.min(state.stock[key], remaining);
    state.stock[key] -= take;
    remaining -= take;
  }
  return true;
}

// ---- food days (shared/src/food.ts) ----
// Per clan: the stock after the last dawn meal (the trend's base) and the game day "Food is low" last fired.
const foodDawnTotal = new Map<number, number>();
const foodWarnedDay = new Map<number, number>();
const foodSnapCache = new Map<number, { at: number; snap: FoodSnapshot }>();
const foodStockNow = () => Math.max(0, state.stock.grain) + Math.max(0, state.stock.meat) + Math.max(0, state.stock.fruit);
// The Abbey provisions its own clergy: they neither eat the colony's food nor starve with it.
// Q3.4: soldiers away from home eat from the army's pack instead (armyUpkeep.ts packMeal).
const foodEaters = () => Array.from(colonists.values()).filter((c) => !isAbbeyClergy(c) && inClan(c) && !(isSoldierKind(c.kind) && isAway(c)));
const armyOf = (eaters: Colonist[]) => eaters.filter((c) => isSoldierKind(c.kind)).length;
// Q3.4: a soldier eats its ration (by kind, less the quartermaster's saving: armyUpkeep.ts soldierRation).
const foodPerDay = (eaters: Colonist[]) => Math.ceil(eaters.reduce((n, c) => n + (isSoldierKind(c.kind) ? soldierRation(c) : FOOD_PER_COLONIST_PER_DAY), 0));

// The active clan's food days (cached by wall time: a paused game still shows stock changes within a second).
export function foodSnapshot(): FoodSnapshot {
  const hit = foodSnapCache.get(state.clan.id);
  const now = clockMs();
  if (hit && now - hit.at < 1000) return hit.snap;
  const stock = foodStockNow();
  const perDay = foodPerDay(foodEaters()) + Math.ceil(fleet.food()) + prisonFood();
  const snap: FoodSnapshot = { stock, perDay, days: foodDays(stock, perDay), trend: stock - (foodDawnTotal.get(state.clan.id) ?? stock) };
  foodSnapCache.set(state.clan.id, { at: now, snap });
  return snap;
}

// Whole days the active clan's stores last, counted now (null: nobody eats).
export const foodDaysNow = () => foodDays(foodStockNow(), foodPerDay(foodEaters()) + Math.ceil(fleet.food()) + prisonFood());

// Food the stores hold beyond `days` days of meals (what a caravan may carry off).
export const foodBeyond = (days: number) => Math.max(0, foodStockNow() - days * (foodPerDay(foodEaters()) + prisonFood()));

export function applyDailyFoodConsumption() {
  const consumers = foodEaters();
  const consumerCount = consumers.length;
  if (consumerCount === 0) return armyFoodDawn(false);
  // Progression tree phase 4: bread / flatbread / gruel first.
  const want = foodPerDay(consumers);
  // Food days: warn (once per game day) when the stock before this meal lasts under FOOD_LOW_DAYS.
  const day = Math.floor(state.cycleTick / GAME_DAY_TICKS);
  const daysBefore = foodDays(foodStockNow(), want);
  if (daysBefore !== null && daysBefore < FOOD_LOW_DAYS && foodWarnedDay.get(state.clan.id) !== day) {
    foodWarnedDay.set(state.clan.id, day);
    broadcastEvent("build", `Food is low: about ${daysBefore} day${daysBefore === 1 ? "" : "s"} of food left (${foodStockNow()} for ${consumerCount} people)`);
  }
  let needed = eatFoodItems(want);
  // Safe food first (2026-11-29, James: people must not eat bad food while good food is there): baked food above,
  // then grain and fruit in proportion to their stock (Phase 6: a big fruit store must not leave the grain at 0),
  // then the preserved foods (smoked / salted meat, cheese), and raw meat only when all of that ran out. Meat left
  // in store still counts for food variety.
  const eatInProportion = (kinds: readonly ("grain" | "meat" | "fruit")[]) => {
    const total = kinds.reduce((n, k) => n + Math.max(0, state.stock[k]), 0);
    if (total <= 0 || needed <= 0) return;
    const share = Math.min(needed, total);
    let left = share;
    for (const key of kinds) {
      const take = Math.min(state.stock[key], Math.floor((share * Math.max(0, state.stock[key])) / total));
      state.stock[key] -= take;
      left -= take;
    }
    // Rounding leftovers from the biggest store first.
    for (const key of [...kinds].sort((a, b) => state.stock[b] - state.stock[a])) {
      if (left <= 0) break;
      const take = Math.min(state.stock[key], left);
      state.stock[key] -= take;
      left -= take;
    }
    needed -= share - left;
  };
  eatInProportion(["grain", "fruit"]);
  needed = Math.ceil(eatPreservedFood(needed));
  const meat0 = state.stock.meat;
  eatInProportion(["meat"]);
  // Agriculture extras (agri.ts): the raw meat eaten, ale, and sickness. Spoiled stores only make people sick when
  // the good food did not cover the meal (they scraped the spoiled food).
  const rawMeat = Math.max(0, meat0 - state.stock.meat);
  drinkAle(consumers.filter((c) => c.person).length);
  foodSickness(Math.max(0, want - needed), rawMeat, rawMeat > 0 || needed > 0);
  // Q3.14: a fed army is practice for its quartermaster.
  if (needed <= 0) practiseRole("quartermaster", armyOf(consumers) * QM_XP_PER_SOLDIER);
  if (needed > 0) {
    for (const c of consumers) {
      damageColonist(c, STARVATION_DAMAGE);
    }
  }
  // F12: the prisoners after the town; what the stores lack they go without.
  feedPrisoners((n) => trySpendFood(eatFoodItems(n)));
  armyFoodDawn(needed > 0);
}

// Q3.4, after the home meal (`homeShort`: it fell short): soldiers away eat from the army's pack and the pack refills
// from the stores. Q4b.6: a soldier unfed goes through three stages (HUNGER_MORALE in constants.ts): morale first, then a
// share of the unfed leave each dawn (a mercenary goes home, your own desert), then those left starve.
function armyFoodDawn(homeShort: boolean) {
  const soldiers = armySoldiers(roadUnits()), away = soldiers.filter((c) => isAway(c));
  const { unfed: unfedAway, out } = packMeal(away, soldiers);
  if (out.length) broadcastEvent("build", `The army is out of ${out.join(" and ")}`);
  const here = (c: Colonist) => colonists.has(c.id) || !!unitOnRoad(c.id);
  const unfed: Colonist[] = [];
  for (const c of soldiers) {
    if (!unfedAway.has(c) && !(homeShort && !away.includes(c))) { delete c.unfedDays; continue; }
    c.unfedDays = (c.unfedDays ?? 0) + 1;
    if (c.hp > 0 && here(c)) unfed.push(c);
  }
  const days = unfed.reduce((n, c) => Math.max(n, c.unfedDays!), 0), men = (n: number) => `${n} soldier${n === 1 ? "" : "s"}`;
  if (days) broadcastEvent("build", `${unfedAway.size ? "The army's pack is empty" : "The stores are empty"}: ${men(unfed.length)} went unfed, and morale falls${days === UNFED_DAYS_BEFORE_LEAVING - 1 ? ". Some will leave at the next dawn unless fed" : ""}`);
  // The second stage: the longest unfed first, hired ones before your own.
  const ready = unfed.filter((c) => c.unfedDays! >= UNFED_DAYS_BEFORE_LEAVING).sort((a, b) => b.unfedDays! - a.unfedDays! || Number(hired.has(b.id)) - Number(hired.has(a.id)));
  const gone = ready.slice(0, Math.ceil(ready.length * Math.min(1, DESERT_SHARE + DESERT_SHARE_STEP * (days - UNFED_DAYS_BEFORE_LEAVING))));
  for (const c of gone) {
    leaveRoad(c.id);
    if (hired.delete(c.id)) removeFollower(c.id);
    else desertColonist(c);
  }
  if (gone.length) broadcastEvent("build", `${men(gone.length)} left the army: no food for ${days} days. ${unfed.length - gone.length} hungry soldier${unfed.length - gone.length === 1 ? " stays" : "s stay"}`);
  // The third.
  const starving = unfed.filter((c) => c.unfedDays! >= STARVE_FROM_DAY && !gone.includes(c));
  let dead = 0;
  for (const c of starving) {
    // No blow: armour is no help against it.
    if (c.hp > c.maxHp * STARVE_FRAC) c.hp -= c.maxHp * STARVE_FRAC;
    else damageColonist(c, 1e6);
    if (c.hp <= 0) { dead++; leaveRoad(c.id); }
  }
  if (starving.length) broadcastEvent("death", `The army starves: ${men(starving.length)} ${starving.length === 1 ? "weakens" : "weaken"} from hunger${dead ? `, ${dead} died` : ""}`);
  foodDawnTotal.set(state.clan.id, foodStockNow());
  foodSnapCache.delete(state.clan.id);
}

export function desertColonist(c: Colonist) {
  // Rounds: a levied worker who deserts leaves their other stations open.
  if (c.callUp) dropRound(c, c.callUp);
  releaseResourceReservation(c);
  const mob: Mob = {
    id: newId(),
    kind: "goblin",
    x: c.x,
    y: c.y,
    hp: c.maxHp,
    maxHp: c.maxHp,
    path: [],
    repathCooldown: 0,
    targetType: null,
    targetId: null,
    attackCooldownTicks: 0,
    damage: c.maxHp > 0 ? Math.max(1, Math.round(c.maxHp / 5)) : MOB_DAMAGE,
    speed: MOB_SPEED,
    range: MOB_ATTACK_RANGE,
    melee: true,
    lastDamagedTick: 0,
    healCooldownTicks: 0,
    isDeserter: true,
    deserterActive: false,
    deserterSinceTick: state.cycleTick,
    siteId: null,
    siteKind: null,
    guardianActive: false,
    groupId: null,
    passive: false,
    ...MOB_MARK_DEFAULTS,
  };
  mobs.set(mob.id, mob);
  colonists.delete(c.id);
}

export function applyMoraleCheck() {
  if (state.colonyHappiness < HAPPINESS_MUTINY_THRESHOLD) {
    for (const c of Array.from(colonists.values())) {
      if (isSoldierKind(c.kind) && inClan(c)) desertColonist(c);
    }
  } else if (state.colonyHappiness < HAPPINESS_DESERTION_THRESHOLD) {
    for (const c of Array.from(colonists.values())) {
      if (isSoldierKind(c.kind) && inClan(c) && Math.random() < HAPPINESS_DESERTION_CHANCE * courtDesertionMult(state.clan.id)) desertColonist(c);
    }
  }
}

const RESOURCE_RING_TILES = 16;
export function planRouteToNearestResource(
  c: Colonist,
  resourceTile: TileType
): { path: TileCoord[]; resX: number; resY: number } | null {
  // Nearest first (ties: column, then row), ring by ring: a big map has tens of thousands of trees and the first few
  // are nearly always enough, so the whole list is only sorted when nothing nearer can be reached.
  const W = state.WORLD_TILES_X;
  const px = c.x / TILE_SIZE;
  const py = c.y / TILE_SIZE;
  const indices = tileIndicesOf(resourceTile);
  const start = tileOfPixel(c.x, c.y);
  let beyond = -1;
  for (let radius = RESOURCE_RING_TILES; ; radius *= 4) {
    const last = radius > W + state.WORLD_TILES_Y;
    const within = last ? Infinity : radius * radius;
    const ring: { x: number; y: number; d: number }[] = [];
    for (const i of indices) {
      const x = i % W;
      const y = (i - x) / W;
      const d = (x - px) ** 2 + (y - py) ** 2;
      if (d > beyond && d <= within) ring.push({ x, y, d });
    }
    ring.sort((a, b) => a.d - b.d || a.x - b.x || a.y - b.y);
    for (const spot of ring) {
      if (reservedResourceTiles.has(resourceKey(spot.x, spot.y))) continue;
      const approach = findAdjacentWalkable(spot.x, spot.y);
      if (!approach) continue;
      const path = findPath(start, approach);
      if (path) return { path, resX: spot.x, resY: spot.y };
    }
    if (last) return null;
    beyond = within;
  }
}

export function updateStationaryMiner(c: Colonist, dt: number) {
  // Deep mines: closed (infested, a cave-in, a flood) mines yield nothing; bad air halves the pace.
  const mult = mineWorkMult(c.postX, c.postY);
  if (mult <= 0) {
    c.state = "idle";
    return;
  }
  c.state = "mining";
  c.chopTicksRemaining -= workSpeed(c) * mult * (c.kind === "rockMiner" ? QUARRY_SPEED : 1);
  if (c.chopTicksRemaining <= 0) {
    // Layered mines: a Mine's miner digs its open layers' resources in turn (the deposit bonus on top); under
    // COLONY_UNLOCK_ALL (and off a Mine) the legacy iron / rock.
    if (c.kind !== "ironMiner" || !mineBatch(c, depositExtra(c))) {
      depositGatheredResource(c.kind);
      // Progression tree phase 3: a prospected fair / rich deposit yields more.
      depositBonus(c, c.kind === "ironMiner" ? "iron" : "rock");
    }
    c.chopTicksRemaining = effectiveChopTicks(c.postX, c.postY);
  }
}
export function updateFarmer(c: Colonist, dt: number) {
  // Modular building phase 3: a farmer busy with a growing-zone job finishes it (away from the Barn meanwhile).
  // Phase 4: farm jobs always (it is a farmer), hauling only with hauling on; skill speeds farm work.
  const zoneFilter = { farm: true, haul: workPriority(c, "hauling") > 0 };
  const zoneRate = ZONE_FARMER_WORK_RATE * skillSpeed(c, "farming") * labourMult(c) * moodWorkMult(c);
  if (hasZoneJob(c)) {
    c.farmTouring = updateZoneWorker(c, dt, zoneRate, zoneFilter) && hasZoneJob(c);
    return;
  }
  if (c.farmPlotKey) {
    const plotTile = keyToTile(c.farmPlotKey);
    if (!plotTile || !farmPlots.has(c.farmPlotKey)) {
      c.farmPlotKey = null;
      c.state = "idle";
      return;
    }
    if (c.path.length > 0) {
      c.state = "idle";
      advanceAlongPath(c, dt, COLONIST_SPEED);
      return;
    }
    c.state = "farming";
    if ((c.farmDwellTicks ?? 0) <= 0) c.farmDwellTicks = FARMER_PLOT_DWELL_TICKS;
    if (--c.farmDwellTicks! <= 0) {
      c.farmPlotKey = null;
      c.state = "idle";
    }
    return;
  }
  c.state = "idle";
  if (c.idleCooldown > 0) {
    c.idleCooldown--;
    return;
  }
  const keys: string[] = [];
  for (const [key, plot] of farmPlots) if (plot.barnX === c.postX && plot.barnY === c.postY) keys.push(key);
  if (keys.length === 0) {
    c.farmTouring = false;
    // Modular building phase 3: no old field to tend: the Barn's farmer works the clan's growing zones (and hauls).
    if (updateZoneWorker(c, dt, zoneRate, zoneFilter)) {
      c.farmTouring = hasZoneJob(c);
      return;
    }
    // Crafting plan step 1: nothing to do: walk home (its house, else the Barn) and wait there until work appears.
    waitAtHome(c, dt);
    return;
  }
  keys.sort();
  const start = tileOfPixel(c.x, c.y);
  for (let i = 0; i < keys.length; i++) {
    const idx = ((c.farmNextIdx ?? 0) + i) % keys.length;
    const tile = keyToTile(keys[idx]);
    const path = tile ? findPath(start, tile) : null;
    if (!tile || !path) continue;
    c.farmNextIdx = idx + 1;
    c.farmPlotKey = keys[idx];
    c.farmTouring = true;
    c.farmDwellTicks = 0;
    c.path = path;
    return;
  }
  c.farmTouring = false;
  c.idleCooldown = BUILDER_IDLE_RETRY_TICKS * 5; // none reachable: stay at the barn, retry later
}

// An idle farmer's way home: its own house while it stands, else its Barn; walks there and stands by.
function waitAtHome(c: Colonist, dt: number) {
  if (c.path.length > 0) {
    advanceAlongPath(c, dt, COLONIST_SPEED);
    return;
  }
  const p = c.person;
  const ownHouse = !!p && p.homeX >= 0 && inBounds(p.homeX, p.homeY) && clanIdAt(p.homeX, p.homeY) === (c.clan ?? 0) && houseCapacity(state.tiles[tileIndex(p.homeX, p.homeY)] as TileType) > 0;
  const home = ownHouse ? { x: p!.homeX, y: p!.homeY } : { x: c.postX, y: c.postY };
  const at = tileOfPixel(c.x, c.y);
  if (Math.max(Math.abs(at.x - home.x), Math.abs(at.y - home.y)) <= 1) return;
  const approach = findAdjacentWalkable(home.x, home.y);
  const path = approach ? findPath(at, approach) : null;
  if (path && path.length > 0) c.path = path;
  else c.idleCooldown = BUILDER_IDLE_RETRY_TICKS * 5; // no way home: stay put, try again later
}

// chopTicksRemaining counts down the current FARMHAND_CYCLE_TICKS cycle, one tick per tick of tending
// (daytime only: farmhands shelter at night), and the whole batch lands when it runs out.
export function updateFarmhand(c: Colonist) {
  const resource = FARM_PRODUCE_BY_TILE[state.tiles[tileIndex(c.postX, c.postY)] as TileType];
  if (!resource) return;
  c.state = "farming";
  // Stardew phase 5b: orchards bear only in summer / autumn, the old Hemp Field stops in winter (the cycle waits).
  const farmTile = state.tiles[tileIndex(c.postX, c.postY)] as TileType;
  if ((farmTile === TileType.Orchard && !orchardFruitsNow()) || (farmTile === TileType.CottonFarm && winterNow())) return;
  // Siege (economy.ts heldByRaiders): raiders on the farm stop its work; the farms they do not hold go on.
  if (heldByRaiders(c.postX, c.postY)) {
    c.state = "idle";
    return;
  }
  c.chopTicksRemaining -= workSpeed(c);
  if (c.chopTicksRemaining <= 0) {
    // 2x2 farms yield per tile of their footprint (footprintYieldMult; legacy 1x1 = x1).
    const mult = footprintYieldMult(c.postX, c.postY);
    // Pasture animals (2026-11-06, shared PASTURE_YIELDS): cows meat + hide, pigs the most meat, sheep wool + meat.
    const tile = state.tiles[tileIndex(c.postX, c.postY)] as TileType;
    // Food balance (2026-11-06): food farms deliver FOOD_OUTPUT_MULT of the batch (hemp is not food).
    // Agriculture extras: an orchard's batch by its age (saplings bear little).
    const age = tile === TileType.Orchard ? orchardYieldMult(c.postX, c.postY) : 1;
    const out = (n: number) => Math.round(n * mult * age * (FOOD_FARM_TILES.has(tile) ? FOOD_OUTPUT_MULT : 1));
    const animals = PASTURE_YIELDS[tile];
    if (animals) {
      state.stock.meat += out(animals.meat);
      if (animals.wool) state.stock.wool += out(animals.wool);
      if (animals.hide) addItem("hide", out(animals.hide));
    } else {
      state.stock[resource] += out(FARMHAND_YIELD_PER_CYCLE[resource]);
    }
    c.chopTicksRemaining = effectiveFarmhandCycleTicks(c.postX, c.postY);
    c.cycleTicksTotal = c.chopTicksRemaining;
  }
}

export function updateArtisan(c: Colonist) {
  // Progression tree phase 3: a station of the tree works its PROGRESSION recipes instead.
  if (updateStationWork(c)) return;
  const recipe = CRAFT_RECIPES[state.tiles[tileIndex(c.postX, c.postY)] as TileType];
  if (!recipe) return;
  const inputsReady = Object.entries(recipe.inputs).every(
    ([key, amount]) => state.stock[key as ResourceKey] >= (amount ?? 0) + (recipe.keep?.[key as ResourceKey] ?? 0)
  );
  // Waiting on materials, or enough in store: the timer stands still and nothing is learnt (updateWorkerXp).
  if (!inputsReady || (recipe.stockCap !== undefined && state.stock[recipe.output] >= recipe.stockCap)) {
    c.state = "idle";
    return;
  }
  c.state = "crafting";
  c.chopTicksRemaining -= workSpeed(c);
  if (c.chopTicksRemaining <= 0) {
    for (const [key, amount] of Object.entries(recipe.inputs)) {
      state.stock[key as ResourceKey] -= amount ?? 0;
    }
    state.stock[recipe.output] += recipe.outputAmount ?? 1;
    c.chopTicksRemaining = effectiveCraftTicks(c.postX, c.postY);
  }
}

export function updateGathererColonist(c: Colonist, dt: number) {
  const resourceTile = GATHER_RESOURCE_TILE[c.kind]!;
  switch (c.state) {
    case "idle": {
      if (c.idleCooldown > 0) {
        c.idleCooldown--;
        break;
      }
      const route = planRouteToNearestResource(c, resourceTile);
      if (route) {
        c.path = route.path;
        c.targetResourceX = route.resX;
        c.targetResourceY = route.resY;
        reservedResourceTiles.set(resourceKey(route.resX, route.resY), c.id);
        c.state = "toResource";
      } else {
        c.idleCooldown = IDLE_RETRY_TICKS;
      }
      break;
    }
    case "toResource": {
      advanceAlongPath(c, dt, COLONIST_SPEED);
      if (c.path.length === 0) {
        c.state = "gathering";
        c.chopTicksRemaining = effectiveChopTicks(c.postX, c.postY);
      }
      break;
    }
    case "gathering": {
      c.chopTicksRemaining -= workSpeed(c);
      if (c.chopTicksRemaining <= 0) {
        if (c.kind === "lumberjack") {
          // Felling (2026-11-19): each strike is one chop; the lumberjack keeps chopping until the tree falls and
          // carries home only the felling chop's wood (none if someone else felled it first).
          const hit = chopTree(c.targetResourceX, c.targetResourceY);
          if (hit.wood === 0 && hit.chops > 0) {
            c.chopTicksRemaining = effectiveChopTicks(c.postX, c.postY);
            break;
          }
          c.timberLoad = hit.wood * LUMBERJACK_WOOD_TREE_MULT;
        }
        releaseResourceReservation(c);
        c.targetResourceX = -1;
        c.targetResourceY = -1;
        const approach = findAdjacentWalkable(c.postX, c.postY);
        const start = tileOfPixel(c.x, c.y);
        const path = approach ? findPath(start, approach) : null;
        c.path = path ?? [];
        c.state = "toPost";
      }
      break;
    }
    case "toPost": {
      advanceAlongPath(c, dt, COLONIST_SPEED);
      if (c.path.length === 0) {
        if(c.kind === "lumberjack") { state.stock.wood += c.timberLoad ?? LUMBERJACK_WOOD_PER_TRIP; c.timberLoad=undefined; }
        else depositGatheredResource(c.kind);
        c.state = "idle";
      }
      break;
    }
    default: {
      c.state = "idle";
      break;
    }
  }
}

export function anyBuilderAlive(): boolean {
  // Village life phase 4: a free adult villager can build too (at VILLAGER_BUILD_RATE).
  for (const c of colonists.values()) if ((c.kind === "builder" || isFreeVillager(c)) && inClan(c)) return true;
  return false;
}

// Someone to put up a new site: a builder or free villager, or (since Q5.12) the clan's hero with his own hands.
export function anyoneToBuild(): boolean {
  return anyBuilderAlive() || Array.from(players.values()).some((p) => !p.dead && (p.clan ?? 0) === state.clan.id);
}

export function siteBuilderCount(key: string, onlyWorking = false): number {
  let n = 0;
  for (const c of colonists.values()) {
    if (c.buildSiteKey === key && (!onlyWorking || c.state === "building")) n++;
  }
  return n;
}

// Progress a builder adds per tick (a site needs `totalTicks` of it): happiness and the Town Center
// bonus, plus its Guild's level and industrial synergy for a Guild builder.
export function builderRate(c: Colonist): number {
  let rate = productionSpeedMultiplier();
  // Village life phase 4: a free villager lends a hand at reduced speed.
  if (c.kind === "villager") rate *= VILLAGER_BUILD_RATE;
  // Winter: out in the cold without warm clothes, or a cold home.
  rate *= coldWorkMult(c) * mealWorkMult(c.clan ?? 0);
  // NPC stats: Strength.
  rate *= labourMult(c) * moodWorkMult(c) * workPerk(c.clan ?? 0, "building");
  if (state.tiles[tileIndex(c.postX, c.postY)] === TileType.BuildersGuild) {
    rate *= (1 + levelBonus(getBuildingLevel(c.postX, c.postY))) * industrialSynergyMultiplier(c.postX, c.postY);
  }
  return rate;
}

export function planBuildSite(c: Colonist): { key: string; path: TileCoord[] } | null {
  const candidates: { key: string; site: ConstructionSiteState; d: number; n: number }[] = [];
  for (const [key, site] of constructionSites) {
    // Clans: builders only work on their own clan's sites.
    if (clanIdAt(site.tx, site.ty) !== (c.clan ?? 0)) continue;
    const n = siteBuilderCount(key);
    if (n >= BUILDER_MAX_PER_SITE) continue;
    const center = tileToPixelCenter({ x: site.tx, y: site.ty });
    candidates.push({ key, site, d: Math.hypot(center.x - c.x, center.y - c.y), n });
  }
  // Spread out: the site with the fewest builders already on it first, ties nearest. Modular building phase 1:
  // the player's priority blueprints come before all others.
  candidates.sort((p, q) => (q.site.priority ? 1 : 0) - (p.site.priority ? 1 : 0) || p.n - q.n || p.d - q.d);
  const start = tileOfPixel(c.x, c.y);
  for (const { key, site } of candidates.slice(0, BUILDER_ROUTE_CANDIDATES)) {
    const center = tileToPixelCenter({ x: site.tx, y: site.ty });
    if (Math.hypot(center.x - c.x, center.y - c.y) <= BUILDER_WORK_RANGE_PX) return { key, path: [] };
    const approach = findAdjacentWalkable(site.tx, site.ty);
    if (!approach) continue;
    const path = findPath(start, approach);
    if (path) return { key, path };
  }
  return null;
}

export function updateBuilder(c: Colonist, dt: number) {
  // Its Town Center fell: report to the nearest one still standing.
  if (!isValidPostTile("builder", state.tiles[tileIndex(c.postX, c.postY)] as TileType)) {
    const tc = nearestTownCenter(c.x, c.y, townCentersOfClan(c.clan));
    if (tc) {
      c.postX = tc.x;
      c.postY = tc.y;
    }
  }
  const site = c.buildSiteKey ? constructionSites.get(c.buildSiteKey) : undefined;
  if (c.buildSiteKey && !site) {
    // Finished, or demolished under it.
    c.buildSiteKey = null;
    c.path = [];
    c.state = "idle";
  }
  switch (c.state) {
    case "carrying": {
      if (!site) return;
      advanceAlongPath(c, dt, COLONIST_SPEED);
      if (c.path.length > 0) return;
      const center = tileToPixelCenter({ x: site.tx, y: site.ty });
      if (Math.hypot(center.x - c.x, center.y - c.y) <= BUILDER_WORK_RANGE_PX) {
        c.state = "building";
      } else {
        c.buildSiteKey = null;
        c.state = "idle";
        c.idleCooldown = BUILDER_IDLE_RETRY_TICKS;
      }
      return;
    }
    case "building":
      if (site) site.progress += builderRate(c);
      return;
    case "toRepair":
    case "repairing":
      if (updateRepair(c, dt)) return;
      break;
    case "toPost":
      advanceAlongPath(c, dt, COLONIST_SPEED);
      if (c.path.length === 0) c.state = "idle";
      // Keep looking for work on the way home.
      if (c.idleCooldown > 0) c.idleCooldown--;
      if (c.idleCooldown > 0) return;
      break;
    default:
      c.state = "idle";
      if (c.idleCooldown > 0) {
        c.idleCooldown--;
        return;
      }
  }
  c.idleCooldown = BUILDER_IDLE_RETRY_TICKS;
  const plan = planBuildSite(c);
  if (plan) {
    c.buildSiteKey = plan.key;
    c.path = plan.path;
    c.state = "carrying";
    return;
  }
  // Nothing to build: repair (manual requests first, then the most damaged building).
  const repair = planRepair(c);
  if (repair) {
    c.repairKey = repair.key;
    c.path = repair.path;
    c.state = "toRepair";
    return;
  }
  if (c.state === "toPost") return;
  const post = tileToPixelCenter({ x: c.postX, y: c.postY });
  if (Math.hypot(post.x - c.x, post.y - c.y) > TILE_SIZE * 1.6) {
    const approach = findAdjacentWalkable(c.postX, c.postY);
    const path = approach ? findPath(tileOfPixel(c.x, c.y), approach) : null;
    if (path && path.length > 0) {
      c.path = path;
      c.state = "toPost";
    }
  }
}

export function announceRepairShort() {
  if (state.cycleTick - state.lastRepairShortToastTick < REPAIR_SHORT_TOAST_TICKS && state.cycleTick >= state.lastRepairShortToastTick) return;
  state.lastRepairShortToastTick = state.cycleTick;
  broadcastEvent("build", "Not enough materials to repair");
}

// Materials for `hp` HP of repair at a tile: REPAIR_COST_FRACTION of the building's placement cost
// (times its level) pro rata to hp / max HP, each resource rounded up.
export function repairCost(tx: number, ty: number, hp: number): Cost {
  const s = structureHp(tx, ty);
  if (!s || hp <= 0) return {};
  const t = state.tiles[tileIndex(tx, ty)] as TileType;
  const base = placementCost(upgradePlacementTile(t) ?? t, TileType.Empty, tx, ty);
  const fraction = REPAIR_COST_FRACTION * currentBuildingLevel(tx, ty, t) * Math.min(1, hp / s.max);
  const cost: Cost = {};
  for (const [key, amount] of Object.entries(base)) {
    if (amount) cost[key as ResourceKey] = Math.ceil(amount * fraction - 1e-9);
  }
  return cost;
}

// HP still to be paid for before the building at a tile is back to full.
export function unpaidRepairHp(tx: number, ty: number): number {
  const s = structureHp(tx, ty);
  return s ? Math.max(0, s.max - s.hp - (repairPaid.get(resourceKey(tx, ty)) ?? 0)) : 0;
}

export function mobNearTile(tile: TileCoord, rangeTiles: number): boolean {
  const c = tileToPixelCenter(tile);
  const r = rangeTiles * TILE_SIZE;
  for (const m of mobs.values()) {
    if (isDormantGuardian(m) || m.passive || (m.isDeserter && !m.deserterActive)) continue;
    if (Math.hypot(m.x - c.x, m.y - c.y) <= r) return true;
  }
  return false;
}

export function repairBuilderCount(key: string): number {
  let n = 0;
  for (const c of colonists.values()) if (c.repairKey === key) n++;
  return n;
}

// The repair job for an idle builder: manual Repair requests first (in request order), then the most
// damaged building (lowest HP fraction). Skips jobs with a mob nearby, full crews, unaffordable ones
// (announced) and unreachable ones.
export function planRepair(c: Colonist): { key: string; path: TileCoord[] } | null {
  // Drop manual requests for buildings that are gone or already back to full.
  for (let i = repairQueue.length - 1; i >= 0; i--) {
    const tile = keyToTile(repairQueue[i]);
    const s = tile ? structureHp(tile.x, tile.y) : null;
    if (!s || s.hp >= s.max) repairQueue.splice(i, 1);
  }
  const jobs: { key: string; tile: TileCoord; rank: number; n: number }[] = repairQueue.map((key, i) => ({ key, tile: keyToTile(key)!, rank: i - repairQueue.length, n: 0 }));
  const auto = Array.from(buildingHp.keys()).concat(state.townCenters.map((tc) => resourceKey(tc.x, tc.y)));
  for (const key of auto) {
    if (repairQueue.includes(key)) continue;
    const tile = keyToTile(key);
    // Clans: builders only repair their own clan's buildings.
    if (tile && clanIdAt(tile.x, tile.y) !== (c.clan ?? 0)) continue;
    // Forts phase A: builders never repair an NPC site's buildings.
    if (tile && ownerAt(tileIndex(tile.x, tile.y)) !== 0) continue;
    // Nor a bandit camp's tents / palisades (standing or fallen): they are the camp's, not the colony's.
    if (tile && isCampStructure(tile.x, tile.y, true)) continue;
    const s = tile ? structureHp(tile.x, tile.y) : null;
    if (tile && s && s.hp < s.max) jobs.push({ key, tile, rank: s.hp / s.max, n: 0 });
  }
  for (const job of jobs) job.n = repairBuilderCount(job.key);
  // Spread out: fewest builders already assigned first, then manual requests / lowest HP fraction.
  jobs.sort((p, q) => p.n - q.n || p.rank - q.rank);
  const start = tileOfPixel(c.x, c.y);
  let tried = 0;
  let short = false;
  for (const job of jobs) {
    if (tried >= BUILDER_ROUTE_CANDIDATES) break;
    if (job.n >= BUILDER_MAX_PER_SITE || mobNearTile(job.tile, REPAIR_MOB_CLEARANCE_TILES)) continue;
    if (!canAfford(repairCost(job.tile.x, job.tile.y, unpaidRepairHp(job.tile.x, job.tile.y)))) {
      short = true;
      continue;
    }
    tried++;
    const center = tileToPixelCenter(job.tile);
    if (Math.hypot(center.x - c.x, center.y - c.y) <= BUILDER_WORK_RANGE_PX) return { key: job.key, path: [] };
    const approach = findAdjacentWalkable(job.tile.x, job.tile.y);
    const path = approach ? findPath(start, approach) : null;
    if (path) return { key: job.key, path };
  }
  if (short) announceRepairShort();
  return null;
}

// A builder's "toRepair" (walking) / "repairing" (healing) step. False when the job ended this tick
// and the builder should look for new work right away.
export function updateRepair(c: Colonist, dt: number): boolean {
  const key = c.repairKey ?? null;
  const tile = key ? keyToTile(key) : null;
  const s = tile ? structureHp(tile.x, tile.y) : null;
  const endJob = () => {
    c.repairKey = null;
    c.path = [];
    c.state = "idle";
  };
  if (!key || !tile || !s || s.hp >= s.max || mobNearTile(tile, REPAIR_MOB_CLEARANCE_TILES)) {
    endJob();
    return false;
  }
  if (c.state === "toRepair") {
    advanceAlongPath(c, dt, COLONIST_SPEED);
    if (c.path.length > 0) return true;
    const center = tileToPixelCenter(tile);
    if (Math.hypot(center.x - c.x, center.y - c.y) > BUILDER_WORK_RANGE_PX) {
      endJob();
      c.idleCooldown = BUILDER_IDLE_RETRY_TICKS;
      return true;
    }
    c.state = "repairing";
    return true;
  }
  // Construction comes first: a newly opened site pulls the builder off its repair (paid HP is kept).
  if (state.cycleTick % BUILDER_IDLE_RETRY_TICKS === 0) {
    const plan = planBuildSite(c);
    if (plan) {
      endJob();
      c.buildSiteKey = plan.key;
      c.path = plan.path;
      c.state = "carrying";
      return true;
    }
  }
  const missing = s.max - s.hp;
  let paid = repairPaid.get(key) ?? 0;
  if (paid <= 1e-6) {
    const cost = repairCost(tile.x, tile.y, missing);
    if (!canAfford(cost)) {
      announceRepairShort();
      endJob();
      c.idleCooldown = BUILDER_IDLE_RETRY_TICKS;
      return true;
    }
    spend(cost);
    paid = missing;
  }
  const heal = Math.min(paid, missing, (s.max / (REPAIR_SECONDS_FULL * TICK_RATE)) * builderRate(c));
  healStructure(tile.x, tile.y, heal);
  paid -= heal;
  if (heal >= missing - 1e-6) {
    repairPaid.delete(key);
    const queued = repairQueue.indexOf(key);
    if (queued >= 0) repairQueue.splice(queued, 1);
    endJob();
    return true;
  }
  if (paid > 1e-6) repairPaid.set(key, paid);
  else repairPaid.delete(key);
  return true;
}

// Manual Repair (building info panel): pays for the missing HP now and puts the building at the front
// of the builders' repair work (served by day, like all builder work).
export function handleRepairBuilding(player: Player, tx: number, ty: number) {
  if (player.dead || (inBounds(tx, ty) && ownerAt(tileIndex(tx, ty)) !== 0)) return;
  const s = structureHp(tx, ty);
  const key = resourceKey(tx, ty);
  if (!s || s.hp >= s.max || repairQueue.includes(key)) return;
  const unpaid = unpaidRepairHp(tx, ty);
  if (unpaid > 0) {
    const cost = repairCost(tx, ty, unpaid);
    if (!canAfford(cost)) {
      sendEvent(player, "build", "Not enough materials to repair");
      return;
    }
    spend(cost);
    repairPaid.set(key, (repairPaid.get(key) ?? 0) + unpaid);
  }
  repairQueue.push(key);
}

export function houseCapacity(t: TileType): number {
  return t === TileType.HouseLevel2 ? 5 : t === TileType.BigHouse ? 3 : t === TileType.House ? 1 : 0;
}

export function houseOccupancy(tx: number, ty: number): number {
  let n = 0;
  for (const o of colonists.values()) {
    if (o.shelterAssigned && o.homeTileX === tx && o.homeTileY === ty) n++;
  }
  return n;
}

// Each civilian sleeps in the nearest house with a free bed; anyone left over (or with no house
// at all) uses the nearest standing Town Center (with none, they just wait where they are). Beds are a house's tier capacity (1 / 3 / 5).
// Village life phase 4: a person sleeps in its own bed (person.homeX/Y from people.ts assignHomes: a house, Keep or
// Town Center) while that home stands; the nearest-free-bed search below is the fallback.
function isHomeTile(c: Colonist, tx: number, ty: number): boolean {
  if (!inBounds(tx, ty) || clanIdAt(tx, ty) !== (c.clan ?? 0)) return false;
  const t = state.tiles[tileIndex(tx, ty)] as TileType;
  return houseCapacity(t) > 0 || t === TileType.Keep || t === TileType.TownCenter || isUsableBed(tx, ty);
}

export function assignShelter(c: Colonist) {
  c.shelterAssigned = true;
  c.homeTileX = -1;
  c.homeTileY = -1;
  const home = c.person;
  if (home && home.homeX >= 0 && isHomeTile(c, home.homeX, home.homeY)) {
    c.homeTileX = home.homeX;
    c.homeTileY = home.homeY;
    return;
  }
  let bestD = Infinity;
  // Modular building phase 1: a bed in a roofed room sleeps one.
  for (const i of [...tileIndicesOfAny(HOUSE_TILES), ...usableBedIndices()]) {
    const tx = i % state.WORLD_TILES_X;
    const ty = Math.floor(i / state.WORLD_TILES_X);
    const cap = state.tiles[i] === TileType.Bed ? 1 : houseCapacity(state.tiles[i] as TileType);
    if (cap === 0) continue;
    if (clanIdAt(tx, ty) !== (c.clan ?? 0)) continue;
    const center = tileToPixelCenter({ x: tx, y: ty });
    const d = Math.hypot(c.x - center.x, c.y - center.y);
    if (d >= bestD) continue;
    if (houseOccupancy(tx, ty) >= cap) continue;
    bestD = d;
    c.homeTileX = tx;
    c.homeTileY = ty;
  }
}

// Night shelter (2026-11-06): with no bed, the nearest own Town Center or Keep; with neither (a solo hero's
// people before a camp), the nearest campfire within NIGHT_CAMPFIRE_RADIUS_TILES (they sleep out by the fire).
const NIGHT_CAMPFIRE_RADIUS_TILES = 40;
function nearestOwnTile(c: Colonist, types: TileType[], maxTiles = Infinity, anyClan = false): TileCoord | null {
  let best: TileCoord | null = null;
  let bestD = maxTiles * TILE_SIZE;
  for (const i of tileIndicesOfAny(types)) {
    const tx = i % state.WORLD_TILES_X;
    const ty = Math.floor(i / state.WORLD_TILES_X);
    if (!anyClan && clanIdAt(tx, ty) !== (c.clan ?? 0)) continue;
    const center = tileToPixelCenter({ x: tx, y: ty });
    const d = Math.hypot(c.x - center.x, c.y - center.y);
    if (d >= bestD) continue;
    bestD = d;
    best = { x: tx, y: ty };
  }
  return best;
}

export function shelterTileFor(c: Colonist): TileCoord | null {
  if (c.homeTileX >= 0) return { x: c.homeTileX, y: c.homeTileY };
  const tc = nearestTownCenter(c.x, c.y, townCentersOfClan(c.clan));
  const keep = nearestOwnTile(c, [TileType.Keep]);
  if (tc && keep) {
    const a = tileToPixelCenter(tc);
    const b = tileToPixelCenter(keep);
    return Math.hypot(c.x - a.x, c.y - a.y) <= Math.hypot(c.x - b.x, c.y - b.y) ? { x: tc.x, y: tc.y } : keep;
  }
  if (tc) return { x: tc.x, y: tc.y };
  if (keep) return keep;
  return nearestOwnTile(c, [TileType.PropCampfire], NIGHT_CAMPFIRE_RADIUS_TILES, true);
}

// True while the shelter is a building (a bed, Town Center or Keep): the person is indoors (hidden on the
// client). A campfire is slept out by in the open.
function shelterIsIndoors(t: TileCoord): boolean {
  return state.tiles[tileIndex(t.x, t.y)] !== TileType.PropCampfire;
}

export function isAtShelter(c: Colonist): boolean {
  if (!c.sheltering || !c.shelterAssigned) return false;
  const shelter = shelterTileFor(c);
  if (!shelter || !shelterIsIndoors(shelter)) return false;
  const center = tileToPixelCenter(shelter);
  return Math.hypot(c.x - center.x, c.y - center.y) <= TILE_SIZE * 1.5;
}

// A path to any walkable tile around (tx, ty) (the 4 sides first, then the corners: all within the 1.5-tile
// arrival radius), or null when none can be reached.
function pathToAround(c: Colonist, tx: number, ty: number): TileCoord[] | null {
  const start = tileOfPixel(c.x, c.y);
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const n = { x: tx + dx, y: ty + dy };
    if (!inBounds(n.x, n.y) || !isWalkableTile(n.x, n.y)) continue;
    const path = findPath(start, n);
    if (path && path.length > 0) return path;
  }
  return null;
}

export function updateShelteringCivilian(c: Colonist, dt: number) {
  // (Re)assign on first night tick, and if the house was demolished or replaced mid-night.
  if (!c.shelterAssigned || (c.homeTileX >= 0 && !isHomeTile(c, c.homeTileX, c.homeTileY))) {
    if (!crowdSearchTurn()) return;
    assignShelter(c);
    c.path = [];
  }
  const target = shelterTileFor(c);
  if (!target) return;
  const center = tileToPixelCenter(target);
  const dist = Math.hypot(c.x - center.x, c.y - center.y);
  if (dist > TILE_SIZE * 1.5) {
    if (c.path.length === 0) {
      if (!crowdSearchTurn()) return;
      c.path = pathToAround(c, target.x, target.y) ?? [];
      if (c.path.length === 0 && c.homeTileX >= 0) {
        // Can't reach the house: fall back to the Town Center / Keep.
        c.homeTileX = -1;
        c.homeTileY = -1;
        return;
      }
      if (c.path.length === 0) {
        // Walled off from every shelter (or standing on a building): rather than idle outside all night, it
        // finds its way in. Put on the shelter's centre; at dawn it steps out to a free tile (leaveShelter).
        c.x = center.x;
        c.y = center.y;
        return;
      }
    }
    advanceAlongPath(c, dt, COLONIST_SPEED);
  }
}

// Dawn: a person put inside a building (updateShelteringCivilian) steps out onto a walkable tile beside it.
export function leaveShelter(c: Colonist) {
  const t = tileOfPixel(c.x, c.y);
  if (!inBounds(t.x, t.y) || isWalkableTile(t.x, t.y)) return;
  for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    if (!inBounds(t.x + dx, t.y + dy) || !isWalkableTile(t.x + dx, t.y + dy)) continue;
    const p = tileToPixelCenter({ x: t.x + dx, y: t.y + dy });
    c.x = p.x;
    c.y = p.y;
    return;
  }
}

// A worker who finds no way to the post tries again after a while. Without the wait four of them would use up every turn
// (crowdSearchTurn) on every tick, and nobody behind them in the list would ever walk.
const POST_RETRY_TICKS = 2 * TICK_RATE;
const postRetryAt = new WeakMap<Colonist, number>();

export function updateStationaryWorkerReturning(c: Colonist, dt: number) {
  const postCenter = tileToPixelCenter({ x: c.postX, y: c.postY });
  if (c.path.length > 0) {
    advanceAlongPath(c, dt, COLONIST_SPEED);
    return;
  }
  const dist = Math.hypot(c.x - postCenter.x, c.y - postCenter.y);
  if (dist <= 2) return;
  if (dist > TILE_SIZE * 1.2) {
    const retry = (postRetryAt.get(c) ?? 0) - state.cycleTick;
    // (More than the wait: the clock was set back.)
    if (retry > 0 && retry <= POST_RETRY_TICKS) return;
    if (!crowdSearchTurn()) return;
    const approach = findAdjacentWalkable(c.postX, c.postY);
    const start = tileOfPixel(c.x, c.y);
    const path = approach ? findPath(start, approach) : null;
    c.path = path ?? [];
    if (c.path.length > 0) advanceAlongPath(c, dt, COLONIST_SPEED);
    else postRetryAt.set(c, state.cycleTick + POST_RETRY_TICKS);
  } else {
    const ddx = postCenter.x - c.x;
    const ddy = postCenter.y - c.y;
    const step = COLONIST_SPEED * biomeSpeedMultiplier(c.x, c.y, ddx, ddy) * roadSpeedMultiplier(c.x, c.y) * coldSpeedMult(c.id) * dt;
    if (dist <= step) {
      c.x = postCenter.x;
      c.y = postCenter.y;
    } else {
      c.x += (ddx / dist) * step;
      c.y += (ddy / dist) * step;
    }
  }
}

export function tilesOfType(type: TileType): TileCoord[] {
  return tileIndicesOf(type).map((i) => ({ x: i % state.WORLD_TILES_X, y: Math.floor(i / state.WORLD_TILES_X) }));
}

// The colony's own Churches (clan 0, no NPC owner): a human settlement's church (forts phase C) or another
// clan's does not summon the Ward Priest or allow a Ward Stone.
export function colonyChurches(): TileCoord[] {
  return tilesOfType(TileType.ChurchPost).filter((t) => ownerAt(tileIndex(t.x, t.y)) === 0 && clanIdAt(t.x, t.y) === 0);
}

// Least-recently tended first (never-tended counts as oldest), nearest breaks ties.
export function nextWardStoneFor(c: Colonist, stones: TileCoord[], skip: TileCoord | null = null): TileCoord | null {
  let best: TileCoord | null = null;
  let bestTended = Infinity;
  let bestDist = Infinity;
  for (const s of stones) {
    if (skip && s.x === skip.x && s.y === skip.y) continue;
    const tended = wardStoneLastTended.get(resourceKey(s.x, s.y)) ?? -Infinity;
    const center = tileToPixelCenter(s);
    const d = Math.hypot(c.x - center.x, c.y - center.y);
    if (tended < bestTended || (tended === bestTended && d < bestDist)) {
      best = s;
      bestTended = tended;
      bestDist = d;
    }
  }
  return best;
}

export function assignWardPriestTarget(c: Colonist, stone: TileCoord) {
  c.postX = stone.x;
  c.postY = stone.y;
  c.rallyTileX = stone.x;
  c.rallyTileY = stone.y;
  const center = tileToPixelCenter(stone);
  c.rallyX = center.x;
  c.rallyY = center.y;
  c.path = [];
  state.wardPriestTendTicks = 0;
}

// Once per tick: forget tend records of demolished stones, then keep exactly one Ward Priest alive
// while a Church and at least one Ward Stone exist (dismissed otherwise). A first priest, or one
// re-summoned after a dismissal, appears at once; one that died waits for the next dawn/dusk respawn
// window and pays RESPAWN_FOOD_COST, matching processRespawnQueue. Village life phase 4: outside creative the
// priest is always a free villager taking the post (by day, no food), and goes back to the village when dismissed.
export function updateWardPriestPresence() {
  for (const key of wardStoneLastTended.keys()) {
    const [tx, ty] = key.split(",").map(Number);
    if (state.tiles[tileIndex(tx, ty)] !== TileType.WardStone) wardStoneLastTended.delete(key);
  }
  const stones = tilesOfType(TileType.WardStone);
  const church = colonyChurches()[0] ?? null;
  const priest = state.wardPriestId ? colonists.get(state.wardPriestId) : undefined;
  if (state.wardPriestId && !priest) {
    state.wardPriestId = null;
    // >= 0 = died, due back at a respawn window (0 since the windows; old saves may hold a countdown).
    state.wardPriestRespawnTicks = 0;
  }
  state.wardPriestAwaitingWindow = false;
  if (priest && (stones.length === 0 || !church)) {
    // Village life phase 4: a dismissed priest goes back to the village (creative: just leaves).
    if (state.creative || !priest.person) colonists.delete(priest.id);
    else releaseToVillage(priest);
    state.wardPriestId = null;
    return;
  }
  if (priest || stones.length === 0 || !church) return;
  state.wardPriestAwaitingWindow = state.wardPriestRespawnTicks >= 0;
  // A fresh priest (creative) needs population room; a villager taking the post is already counted.
  if (state.creative && settlementBlocker(church.x, church.y) !== "") return;
  // Village life phase 4: outside creative the Ward Priest is a free villager of the clan taking the post (by day,
  // no food, no respawn window); with none free the post waits.
  const v = state.creative ? undefined : freeVillagerFor(clanIdAt(church.x, church.y), church.x, church.y);
  if (!state.creative && (!v || isNightNow())) return;
  if (state.creative && state.wardPriestRespawnTicks >= 0) {
    if (isNightNow() || !respawnWindowAt(state.cycleTick) || !trySpendFood(RESPAWN_FOOD_COST)) return;
    state.wardPriestAwaitingWindow = false;
    state.respawnWindowSpawned++;
  }
  state.wardPriestAwaitingWindow = false;
  const spawned = spawnColonistForPost(church.x, church.y, "bishop");
  if (v) transplantPerson(v, spawned);
  state.wardPriestId = spawned.id;
  state.wardPriestRespawnTicks = -1;
  assignWardPriestTarget(spawned, nextWardStoneFor(spawned, stones)!);
}

export function updateWardPriest(c: Colonist, dt: number) {
  if (state.tiles[tileIndex(c.postX, c.postY)] !== TileType.WardStone) {
    const next = nextWardStoneFor(c, tilesOfType(TileType.WardStone));
    if (!next) {
      c.state = "idle";
      return;
    }
    assignWardPriestTarget(c, next);
  }
  const post = tileToPixelCenter({ x: c.postX, y: c.postY });
  if (Math.hypot(c.x - post.x, c.y - post.y) > GARRISON_LOITER_PX) {
    returnToRally(c, dt, BISHOP_SPEED);
    if (c.state === "returning") {
      c.state = "patrolling";
    } else if (c.state === "idle") {
      // No path to this stone (walled in): try another rather than stalling here forever.
      const other = nextWardStoneFor(c, tilesOfType(TileType.WardStone), { x: c.postX, y: c.postY });
      if (other) assignWardPriestTarget(c, other);
    }
    return;
  }
  c.path = [];
  c.state = "warding";
  state.wardPriestTendTicks++;
  if (state.wardPriestTendTicks < WARD_TEND_TICKS) return;
  wardStoneLastTended.set(resourceKey(c.postX, c.postY), state.cycleTick);
  const next = nextWardStoneFor(c, tilesOfType(TileType.WardStone));
  if (!next) return;
  if (next.x !== c.postX || next.y !== c.postY) c.state = "patrolling";
  assignWardPriestTarget(c, next);
}

// Every position currently under a ward: the Abbey (always) plus each Ward Stone the Ward Priest
// finished tending within the last WARD_GRACE_TICKS.
export function activeWardSources(): TileCoord[] {
  const sources: TileCoord[] = state.abbeyCenter ? [state.abbeyCenter] : [];
  for (const [key, tended] of wardStoneLastTended) {
    if (state.cycleTick - tended > WARD_GRACE_TICKS) continue;
    const [tx, ty] = key.split(",").map(Number);
    if (state.tiles[tileIndex(tx, ty)] === TileType.WardStone) sources.push({ x: tx, y: ty });
  }
  return sources;
}

export function isWarded(px: number, py: number, sources: TileCoord[]): boolean {
  const radiusPx = WARD_RADIUS_TILES * TILE_SIZE;
  return sources.some((s) => {
    const center = tileToPixelCenter(s);
    return Math.hypot(px - center.x, py - center.y) <= radiusPx;
  });
}

// Once per tick: any Ward Stone whose ward was up last tick and is down now has just lapsed, and a
// Half-Latch slips through at the stone. A stone that stays lapsed tick after tick triggers nothing
// more; it only re-arms once the Ward Priest tends it again. A stone that was
// demolished (no longer a WardStone tile) was removed, not left to lapse, so it spawns nothing.
export function checkWardStoneLapses() {
  const activeNow = new Set<string>();
  for (const s of activeWardSources()) {
    if (state.tiles[tileIndex(s.x, s.y)] === TileType.WardStone) activeNow.add(resourceKey(s.x, s.y));
  }
  for (const key of wardStonesActiveLastTick) {
    if (activeNow.has(key)) continue;
    const [tx, ty] = key.split(",").map(Number);
    if (state.tiles[tileIndex(tx, ty)] === TileType.WardStone) {
      spawnHalfLatch({ x: tx, y: ty });
      broadcastEvent("ward", "A Ward Stone's ward has lapsed — something slipped through");
    }
  }
  wardStonesActiveLastTick.clear();
  for (const key of activeNow) wardStonesActiveLastTick.add(key);
}

// Same Mob shape as createRaidMob/spawnGuardian, but no siteId: never dormant, it seeks a target via
// pickMobTarget on its very first updateMob.
export function spawnHalfLatch(tile: TileCoord) {
  const config = MOB_KIND_CONFIG.halfLatch;
  const center = tileToPixelCenter(tile);
  const mob: Mob = {
    id: newId(),
    kind: "halfLatch",
    x: center.x,
    y: center.y,
    hp: config.maxHp,
    maxHp: config.maxHp,
    path: [],
    repathCooldown: 0,
    targetType: null,
    targetId: null,
    attackCooldownTicks: 0,
    damage: config.damage,
    speed: config.speed,
    range: config.range,
    melee: config.melee,
    lastDamagedTick: 0,
    healCooldownTicks: 0,
    isDeserter: false,
    deserterActive: false,
    deserterSinceTick: 0,
    siteId: null,
    siteKind: null,
    guardianActive: false,
    groupId: null,
    passive: false,
    ...MOB_MARK_DEFAULTS,
  };
  mobs.set(mob.id, mob);
}

// A free villager (or child) idles about its Town Center, strolling to a nearby tile now and then.
export function updateVillager(c: Colonist, dt: number) {
  // Phase 3: a trainee goes to its unit building and trains there (people.ts updateTraining counts it down).
  if (c.training) {
    updateStationaryWorkerReturning(c, dt);
    c.state = c.path.length > 0 ? "returning" : "idle";
    return;
  }
  // Modular building phase 4 (work.ts): an adult takes the best-priority job on offer (building sites at
  // builderRate's reduced speed, growing-zone farming, hauling); checked before the stroll below, which would clobber
  // the job's states. Posts (vacancies) are handed out by chooseWorkerFor.
  if (!c.person?.child && updateVillagerWork(c, dt)) return;
  if (c.path.length > 0) {
    advanceAlongPath(c, dt, COLONIST_SPEED * 0.6);
    c.state = c.path.length > 0 ? "returning" : "idle";
    return;
  }
  c.state = "idle";
  if (c.idleCooldown > 0) {
    c.idleCooldown--;
    return;
  }
  c.idleCooldown = TICK_RATE * (6 + Math.floor(Math.random() * 10));
  // Its Town Center fell: move to the nearest one still standing.
  if (!findTownCenterAt(c.postX, c.postY)) {
    const tc = nearestTownCenter(c.x, c.y, townCentersOfClan(c.clan ?? 0));
    if (tc) {
      c.postX = tc.x;
      c.postY = tc.y;
      c.settlementId = resourceKey(tc.x, tc.y);
    }
  }
  // Gap closure G1: a hurt villager goes to rest in an infirmary bed; at dusk idle villagers gather in the best hall.
  if (c.hp < c.maxHp * ROOM_INFIRMARY_SEEK_HP_FRAC) {
    const bed = infirmaryBedNear(c.clan ?? 0, c.postX, c.postY, ROOM_INFIRMARY_SEEK_RANGE_TILES);
    const path = bed ? findPath(tileOfPixel(c.x, c.y), bed) : null;
    if (path) {
      c.path = path;
      return;
    }
  }
  // Village people (romance.ts): at dusk a free villager spends the evening beside its sweetheart / spouse.
  const mate = coupleEveningTarget(c);
  if (mate) {
    const path = findPath(tileOfPixel(c.x, c.y), mate);
    if (path) {
      c.path = path;
      return;
    }
  }
  if (isDuskNow() && Math.random() < ROOM_HALL_GATHER_CHANCE) {
    const hall = bestHallOf(c.clan ?? 0);
    const W = state.WORLD_TILES_X;
    if (hall && Math.max(Math.abs(hall.x0 - c.postX), Math.abs(hall.y0 - c.postY)) <= ROOM_HALL_GATHER_RANGE_TILES) {
      const i = hall.tiles[Math.floor(Math.random() * hall.tiles.length)];
      const path = isWalkableTile(i % W, Math.floor(i / W)) ? findPath(tileOfPixel(c.x, c.y), { x: i % W, y: Math.floor(i / W) }) : null;
      if (path) {
        c.path = path;
        return;
      }
    }
  }
  // Modular building phase 3: with a home area nearby, idle villagers stroll inside it.
  const home = homeAreaTileNear(c.clan ?? 0, c.postX, c.postY, ZONE_HOME_WANDER_TILES);
  if (home) {
    const path = findPath(tileOfPixel(c.x, c.y), home);
    if (path && path.length <= ZONE_HOME_WANDER_TILES * 2) {
      c.path = path;
      return;
    }
  }
  for (let tries = 0; tries < 4; tries++) {
    const tx = c.postX + Math.floor(Math.random() * 9) - 4;
    const ty = c.postY + Math.floor(Math.random() * 9) - 4;
    if (!inBounds(tx, ty) || !isWalkableTile(tx, ty)) continue;
    const path = findPath(tileOfPixel(c.x, c.y), { x: tx, y: ty });
    if (path && path.length <= 14) {
      c.path = path;
      return;
    }
  }
}

export function updateColonist(c: Colonist, dt: number) {
  if (c.poisonTicksRemaining > 0) {
    c.poisonTicksRemaining--;
    // Tick once per second of poison, not every game tick (TICK_RATE=20/s) — a flat per-tick
    // amount would multiply the intended "light bleed" into a far heavier DPS than designed.
    if (c.poisonTicksRemaining % TICK_RATE === 0) {
      damageColonist(c, c.poisonDamagePerTick);
    }
    if (!colonists.has(c.id)) return;
  }
  if (conversationHeld(c)) {
    walkStep(c, dt, true); // out walking with the hero: they talk as they go
    return;
  }
  // Creative mode: a dummy (Test clan worker / standing soldier) never acts.
  if (c.creativeDummy) {
    c.state = "idle";
    return;
  }
  // Village people (romance.ts): a wedding guest walks to the Church (or Town Center) and waits inside.
  if (weddingStep(c, dt)) return;
  // Companions (followers.ts): a follower keeps to its slot behind its hero (fighting is the guard AI's).
  if (followStep(c, dt)) return;
  // Village favour: walking somewhere with the hero.
  if (walkStep(c, dt)) return;
  // News: running up to the hero with it.
  if (newsStep(c, dt)) return;

  if (isCivilianKind(c.kind)) {
    // Deep mines: the miners of an infested mine flee to shelter by day too, until it is cleared.
    const night = isNightNow() || minerFlees(c);
    const stationaryWorker = isStationaryWorkerKind(c.kind) && !(c.kind === "farmhand" && state.tiles[tileIndex(c.postX,c.postY)] === TileType.Orchard);
    if (night && !c.sheltering) {
      c.sheltering = true;
      if (!stationaryWorker) {
        releaseResourceReservation(c);
        c.targetResourceX = -1;
        c.targetResourceY = -1;
      }
      // Always reset display state to "idle" when sheltering starts, stationary or not: this
      // field drives the client's walk-vs-action animation choice, and a stationary worker's
      // leftover work state (e.g. "mining") is in COLONIST_ACTION_STATES, so leaving it set
      // made them play their static work pose the whole walk home instead of a walk animation -
      // looked exactly like they weren't actually heading to the Town Center.
      c.state = "idle";
      cancelZoneJob(c);
      c.path = [];
      c.farmPlotKey = null;
      c.farmTouring = false;
    } else if (!night && c.sheltering) {
      c.sheltering = false;
      c.shelterAssigned = false;
      c.homeTileX = -1;
      c.homeTileY = -1;
      c.path = [];
      leaveShelter(c);
    }
    if (c.sheltering) {
      updateShelteringCivilian(c, dt);
      return;
    }
    if (stationaryWorker) {
      const postCenter = tileToPixelCenter({ x: c.postX, y: c.postY });
      const distToPost = Math.hypot(c.x - postCenter.x, c.y - postCenter.y);
      if (!c.farmTouring && (c.path.length > 0 || distToPost > 2)) {
        updateStationaryWorkerReturning(c, dt);
        return;
      }
    }
  }

  if(c.postX>=0 && c.postY>=0 && isCivilianKind(c.kind) && missingTradeTool(state.tiles[tileIndex(c.postX,c.postY)] as TileType)){c.state="idle";return;}
  switch (c.kind) {
    case "lumberjack":
      updateGathererColonist(c, dt);
      break;
    case "ironMiner":
    case "rockMiner":
      updateStationaryMiner(c, dt);
      break;
    case "farmhand":
      if (isAnimalHouseTile(state.tiles[tileIndex(c.postX, c.postY)] as TileType)) updateAnimalKeeper(c);
      else if(state.tiles[tileIndex(c.postX,c.postY)]===TileType.Orchard) updateZoneWorker(c,dt,workSpeed(c),{orchard:true,farm:false,haul:false});
      else updateFarmhand(c);
      break;
    case "artisan":
      updateArtisan(c);
      break;
    case "farmer":
      updateFarmer(c, dt);
      break;
    case "hunter":
      updateHunter(c, dt);
      break;
    case "forager":
      updateForager(c, dt);
      break;
    case "builder":
      updateBuilder(c, dt);
      break;
    case "villager":
      updateVillager(c, dt);
      break;
    case "knight":
    case "cavalry":
    case "batteringRam":
    case "catapult":
    case "archer":
    case "militia":
    case "spearman":
    case "pikeman":
    case "hero":
      updateGuardColonist(c, dt);
      break;
    case "bishop":
      if (isWardPriest(c)) updateWardPriest(c, dt);
      else updateBishopColonist(c, dt);
      break;
  }
}
