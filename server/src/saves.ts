
import { llm } from "./llm/client.js";
import { recordLoad } from "./recording.js";
import { isAbbeyClergy } from "./unitKinds.js";
import { sendTo, broadcastToSockets } from "./net.js";
import { draftForSave, restoreDraft } from "./draft.js";
import { recruitForSave, restoreRecruit } from "./recruit/talk.js";
import { townLedgerForSave, restoreTownMarket, restoreTownRecruit } from "./townLedger.js";
import {cleanTalkMemory,cleanPersona} from '@colony/shared/llmTalk';
import { restoreStoreConfigs, storeConfigsForSave } from "./shops.js";
import { lodgersForSave, restoreVisitors } from "./visitors.js";
import { piratesForSave, restorePirates } from "./pirates.js";
import { caravansForSave, journeys, journeysForSave, restoreCaravans, restoreJourneys } from "./onRoad.js";
import { followersInsideForSave, resetFollowers, restoreFollowers } from "./followers.js";
import { battleReservesForSave, battles } from "./battleSize.js";
import { resetPlayerCombat } from "./playerCombat.js";
import { resetDuels } from "./duelCombat.js";
import { generatedRegionPlan, restoreRegionPlan, populateExistingRegionTowns } from "./regionWorld.js";
import {expandKeepFootprints} from './keepFootprints.js';
import {migrateNeutralSpriteHomes} from './settlementMigration.js';
// saves.ts: Save files: snapshot/apply world, migrations, slots, autosave, restart.
// Split out of index.ts (ROADMAP "Server module split"); behaviour unchanged.
import { type LivestockSave, livestockForSave, restoreLivestock } from "./animals.js";
import { applySoloStart, resetHeroLifeSessions } from "./herolife.js";
import { resetMiniSessions } from "./minigames/sessions.js";
import { homeDesignsForSave,restoreHomeDesigns,type InteriorChestsSave, interiorChestsForSave, resetInteriors, restoreInteriorChests } from "./interiors.js";
import {furnitureSave,restoreFurniture} from "./furniture.js";
import { groundItemsForSave, resetGroundItems, restoreGroundItems, type GroundItemsSave } from "./groundItems.js";
import { minesForSave, resetMines, restoreMines } from "./mines.js";
import { orchardsForSave, resetAgri, restoreOrchards } from "./agri.js";
import { topUpCreative } from "./creative.js";
import { type Stats, promises as fsp, mkdirSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { promisify } from "node:util";
import { deflateRaw, gunzip, gzip, gzipSync } from "node:zlib";
import path from "node:path";
import { type SaveSlot, SAVE_SLOTS, TileType, type SaveInfo, autosaveNumber, cleanWorldRules, isSaveSlot, type WorldRules, saveSlotLabel } from "@colony/shared/protocol";
import { forgetPlaces } from "./rejoin.js";
import { scanRooms } from "./structures.js";
import { autosaveFileNumber, autosaveFilesToDelete, nextAutosaveNumber } from "./autosaves.js";
import type {
  Colonist, HearthState, SiteState, HeroRecruit, Mob, Player, RaidGroup, SaveFile, Wildlife, WorldState,
} from "./types.js";
import {
  AUTOSAVE_ENABLED, DAY_TICKS, GAME_DAY_TICKS, LEGACY_DAY_TICKS, LEGACY_NIGHT_TICKS, LUMBERJACK_TREE_INTERVAL_TICKS,
  MAX_WORLD_SIZE, MIN_WORLD_SIZE, NIGHT_TICKS, clampWorldSize, SAVE_DIR, SAVE_VERSION, TREE_RESPAWN_INTERVAL_TICKS, EQUIP_TIERS,
} from "./constants.js";
import {
  type Clan, buildingHp, buildingLevel, houseFurniture, clans, colonists, makeClan, tileClan, constructionSites, farmPlots, forageRegrow, treeChops, forgeAuto, gates, gravestones,
  hearths, heroProfiles, heroRecruits, minesPlacedOnOre, mobs, parkedMobs, mobsWithoutRoute, ownerSiteIds, players, raidGroups,
  regiments, repairPaid, repairQueue, reservedResourceTiles, respawnQueue, state, summonedUntil, tileOwner, towerCooldowns, walledSites, wardStoneLastTended, wardStonesActiveLastTick, wildlife,
  type ClanProgress, startingGear, newClanProgress,
} from "./state.js";
import { progressForSave, resetProgressCache, restoreProgress } from "./progression.js";
import { resetWinterState } from "./winter.js";
import { markTileRegistryStale, setTile, streamingOn, tileIndicesOf } from "./chunks.js";
import { clearOwners, isNightNow, ownerAt, resourceKey, tileIndex } from "./tiles.js";
import { initialStock, markFarmFieldsDirty, newFarmPlot } from "./economy.js";
import { topUpBarnFarmers } from "./construction.js";
import {
  WorldgenCancelled, beginWorldJob, endWorldJob, generateWorld, sendLoadProgress, setWorldSize, worldJob, worldgenProgress,
} from "./worldgen.js";
import { LOADING_SCREEN_MIN_WORLD_TILES } from "@colony/shared/streaming";
import { chronicleForSave, restoreChronicle } from "./chronicle.js";
import { restoreVillage, villageForSave } from "./village.js";
import { restoreTidings, tidingsForSave } from "./tidings.js";
import { resetThreads } from "./conversation.js";
import { resetRunners } from "./runners.js";
import { courtForSave, restoreCourt } from "./court.js";
import { festivalsForSave, restoreFestivals } from "./festivals.js";
import { restoreRooms, roomsForSave } from "./structures.js";
import { type ZonesSave, restoreZones, zonesForSave } from "./zones.js";
import { jobTargetsForSave, restoreWork, workForSave } from "./work.js";
import {
  type TileDiffs, deflateBase64, diffTilesForSave, prepareDiffSave, ensureBaseCacheFile, expandTiles, forgetWorldSeed, inflateBase64, loadBase, pruneBaseFiles, regeneratedBaseMatches, baseFileNameOf,
} from "./worldbase.js";
import { civilianPopulationUsed, getColonistsAtPost, releaseToVillage, isPersonKind, newPerson, settlementOf, spawnPointNearTownCenter } from "./colonists.js";
import { ensurePersonStats } from "./personStats.js";
import { guardStats } from "./units.js";
import { isDifficulty } from "./mobs.js";
import { clearPlayerMorale } from "./tactics.js";
import { backfillHearths } from "./hearths.js";
import { restoreSites, sitesForSave } from "./sites.js";
import { questsForSave, restoreQuests } from "./quests.js";
import { restoreWagons, wagonsForSave } from "./wagons.js";
import { restoreWarbands, warbandsForSave } from "./warbands.js";
import { bandLootForSave, restoreBandLoot } from "./bandLoot.js";
import { restoreThreat, threatForSave } from "./threat.js";
import { prowlersForSave, restoreProwlers } from "./prowlers.js";
import { crierForSave, restoreCrier } from "./crier.js";
import { abstractForSave, clearAbstractWorld, restoreAbstract } from "./abstract.js";
import { evaluateGoals, refreshGoalSnapshot } from "./goals.js";
import { playerMaxHp, resetEquipment, restoreHeroProfiles, serializeHeroProfiles } from "./heroes.js";
import { clearSpellState, unslowedSpeed } from "./spells.js";
import { clearOrderGroups } from "./orders.js";
import { broadcastEvent, clearFights, packExplored, sendWelcome } from "./net.js";
import { clanById, clanIdAt, clanOf, resetClan, withClan } from "./clans.js";
import { migrateSave } from "./saveMigrations.js";

// Clans: a restart / load is clan 0's world again (every founded clan is dropped, every player rejoins clan 0).
export function resetClans() {
  clans.length = 1;
  tileClan.clear();
  state.clanTilesVersion++;
  resetClan();
  for (const p of players.values()) p.clan = 0;
}

// creative: the new world's creative flag (a restart without it is a normal game; handleSetDifficulty's
// regeneration keeps the current one). Async since the loading screen: generation yields between stages (the
// world job in worldgen.ts holds the sim and queues messages meanwhile); runs after any save / load in flight.
// A world of LOADING_SCREEN_MIN_WORLD_TILES+ can be cancelled (`cancelLoad`): a small stand-in world is made instead.
export function resetWorld(nextDifficulty?: unknown, nextSize?: unknown, creative = false, solo = false, rules: unknown = undefined): Promise<void> {
  worldJob.pending++;
  return serialized(async () => {
    const prevSize = state.WORLD_TILES_X;
    const size = typeof nextSize === "number" && Number.isFinite(nextSize) ? clampWorldSize(nextSize) : prevSize;
    beginWorldJob("new", size, size >= LOADING_SCREEN_MIN_WORLD_TILES);
    try {
      await resetWorldOnce(nextDifficulty, nextSize, creative, solo, rules);
    } catch (err) {
      if (!(err instanceof WorldgenCancelled)) throw err;
      console.log(`[world] ${size}x${size} generation cancelled`);
      broadcastToSockets({ type: "loadProgress", stage: "cancelled", pct: worldJob.pct, size, kind: "new" });
      // The stand-in: the previous size if that was small, else the default (its progress is its own small job's).
      const standIn = prevSize < LOADING_SCREEN_MIN_WORLD_TILES ? prevSize : 160;
      Object.assign(worldJob, { cancellable: false, size: standIn, pct: 0, sent: "" });
      await resetWorldOnce(nextDifficulty, standIn, creative, solo, rules);
    } finally {
      endWorldJob();
      worldJob.pending--;
    }
  });
}

async function resetWorldOnce(nextDifficulty: unknown, nextSize: unknown, creative: boolean, solo: boolean, rules: unknown) {
  const wasCreative = state.creative;
  state.creative = creative;
  const start = creative ? undefined : cleanWorldRules(rules).start;
  state.solo = (solo || start === "wanderer" || start === "knight") && !creative;
  const { hardcore, ...others } = cleanWorldRules(rules);
  state.hardcore = hardcore === true;
  if (creative) delete others.start;
  state.rules = others;
  state.soloSpawn = null;
  state.creativeAllowAttack = false;
  state.creativeUnlockAll = true;
  if (creative) state.instantBuild = true;
  else if (wasCreative) state.instantBuild = process.env.COLONY_INSTANT_BUILD === "1";
  resetClans();
  withClan(clans[0], () => resetWorldBefore(nextDifficulty, nextSize));
  await generateWorld(undefined, (fn) => withClan(clans[0], fn));
  // Made: from here on a cancel would only throw a finished world away.
  worldJob.cancellable = false;
  if (streamingOn()) {
    await worldgenProgress("cache", 0);
    await ensureBaseCacheFile();
  }
  sendLoadProgress("starting", 1);
  withClan(clans[0], () => resetWorldAfter());
  restoreQuests(undefined);
}

function resetWorldBefore(nextDifficulty?: unknown, nextSize?: unknown) {
  resetPlayerCombat();resetDuels();
  // A restart reopens the difficulty claim; a value sent with the restart claims it straight away.
  state.difficultyClaimed = false;
  if (isDifficulty(nextDifficulty)) {
    state.difficulty = nextDifficulty;
    state.difficultyClaimed = true;
  }
  // mobs/colonists must be cleared before generateWorld, which spawns the fresh POI guardians and
  // Abbey clergy.
  colonists.clear();
  mobs.clear();
  wildlife.clear();
  // A different size re-allocates the world arrays (live regeneration, no server restart).
  if (typeof nextSize === "number" && Number.isFinite(nextSize)) setWorldSize(nextSize);
  // Before generateWorld: it tops up the starting builders, counting queued builder respawns.
  respawnQueue.length = 0;
}

// How the story begins: starts.ts puts the start scenarios (Q6.5) here.
export const newWorldStart = { run: () => { if (state.solo) applySoloStart(); } };
function resetWorldAfter() {
  resetPlayerCombat();resetDuels();
  respawnQueue.length = 0;
  farmPlots.clear();
  minesPlacedOnOre.clear();
  buildingLevel.clear();
  houseFurniture.clear();
  towerCooldowns.clear();
  buildingHp.clear();
  repairPaid.clear();
  repairQueue.length = 0;
  state.buildingTargetsDirty = true;
  reservedResourceTiles.clear();
  state.taskForces.clear();
  state.taskForceMax.clear();
  state.taskForceOwners.clear();
  clearOrderGroups();
  restoreWagons(undefined);
  restoreStoreConfigs(undefined);
  restoreVisitors(undefined);
  restoreWarbands(undefined);
  restoreProwlers(undefined);
  restoreThreat(undefined);
  clearAbstractWorld();
  restoreChronicle(undefined);
  restoreVillage(undefined);
  restoreTidings();
  resetThreads();
  resetRunners();
  restoreDraft();
  restoreRecruit(undefined);
  restoreTownRecruit(undefined);
  restoreTownMarket(undefined);
  restoreCourt(undefined);
  restoreFestivals(undefined);
  restoreRooms(undefined);
  restoreZones(undefined);
  restoreWork(undefined);
  restoreLivestock(undefined);
  clearPlayerMorale();
  wardStonesActiveLastTick.clear();
  wardStoneLastTended.clear();
  gravestones.length = 0;
  restoreBandLoot(undefined);
  state.wardPriestId = null;
  state.wardPriestTendTicks = 0;
  state.wardPriestRespawnTicks = -1;
  state.pendingEffects = [];
  // Hero phase 4: statuses, cooldowns and summons are transient.
  clearSpellState();

  Object.assign(state.stock, initialStock());
  // Progression tree: a new game starts with the starter kit and nothing unlocked.
  state.progress = newClanProgress();
  resetProgressCache();
  resetWinterState();
  resetEquipment();
  state.equipment.armour = startingGear();
  state.equipment.weapon = startingGear();
  if (state.creative) topUpCreative();
  heroProfiles.clear();
  resetHeroLifeSessions();
  resetMiniSessions();
  // Stardew phase 5c: chest contents (interiors themselves are never saved).
  resetInteriors();
  // Inventory 2026-11-26: no dropped stacks in a new world.
  resetGroundItems();
  // Deep mines: no mines in a new world.
  resetMines();
  // Companions: nobody inside with a hero, knocked out or measured.
  resetFollowers();
  journeys.clear();
  restoreCaravans(undefined);
  restorePirates();
  // Q3.0c: no fights over the battle size limit.
  battles.clear();
  // Agriculture extras: no orchards planted yet.
  resetAgri();
  heroRecruits.length = 0;
  state.heroRosterVersion++;
  state.marketBuilt = false;
  state.goldShopBuilt = false;
  state.colonyHappiness = 100;

  constructionSites.clear();
  gates.clear();
  state.gateTilesDirty = true;
  mobsWithoutRoute.clear();
  treeChops.clear();

  state.cycleTick = 0;
  state.wasNight = false;
  state.calendarOffset = 0;
  state.calendarLastDay = -1;
  state.weatherOverride = null;
  raidGroups.clear();
  regiments.clear();
  walledSites.clear();
  state.raidSpawnedForDay = -1;
  state.treeRespawnCooldown = TREE_RESPAWN_INTERVAL_TICKS;
  state.lumberjackTreeGrowCooldown = LUMBERJACK_TREE_INTERVAL_TICKS;
  state.isPaused = false;
  state.pausedBy = null;
  state.planPause = false;
  state.timeScale = 1;
  state.timeScaleBy = null;
  state.simAccum = 0;

  // Solo hero phase 4: no Town Center or people of your own, a few tools, near a settlement.
  newWorldStart.run();
  respawnPlayersAndWelcome();
}

// After the world is replaced (restart or load): every connected player respawns at a Town Center
// and gets the whole new world in a fresh welcome.
export function respawnPlayersAndWelcome() {
  clearFights();
  forgetPlaces();
  for (const player of players.values()) {
    const spawn = withClan(clanOf(player), () => spawnPointNearTownCenter());
    player.x = spawn.x;
    player.y = spawn.y;
    player.hp = playerMaxHp(player);
    player.profileSentVersion = -1;
    player.heroesSentVersion = -1;
    player.attackCooldownTicks = 0;
    player.poisonTicksRemaining = 0;
    player.poisonDamagePerTick = 0;
    player.input = { dx: 0, dy: 0 };
    player.dead = false;
    player.heirPending = false;
    player.downed = undefined;
    player.onRoad = undefined;
    // Stardew phase 5c: everyone starts a new / loaded world outside.
    player.interior = undefined;
  }

  scanRooms();
  for (const player of players.values()) {
    sendWelcome(player);
  }
}

export function serialized<T>(fn: () => Promise<T>): Promise<T> {
  const run = state.saveLoadQueue.then(fn, fn);
  state.saveLoadQueue = run.catch(() => undefined);
  return run;
}

export { isSaveSlot };

export function savePath(slot: SaveSlot): string {
  // The slot names the file: only the fixed slots and canonical autosave-<n> (never a path of the caller's).
  if (!isSaveSlot(slot)) throw new Error(`Not a save slot: ${String(slot)}`);
  return path.join(SAVE_DIR, `${slot}.json${autosaveNumber(slot) !== null ? ".gz" : ""}`);
}

// Where a slot's save is now: autosaves from before 2026-12-16 are plain .json files.
function savedPath(slot: SaveSlot): string {
  const file = savePath(slot);
  if (!file.endsWith(".gz")) return file;
  // Both: someone went back to an older version for a while, and it counted on from there. The later one is the game.
  const plain = file.slice(0, -3), at = (f: string) => statSync(f, { throwIfNoEntry: false })?.mtimeMs ?? -1;
  return at(plain) > at(file) ? plain : file;
}

// Compressing and unpacking run off the main thread.
const gzipAsync = promisify(gzip);
const gunzipAsync = promisify(gunzip);
const deflateAsync = promisify(deflateRaw);
async function readSaveText(file: string): Promise<string> {
  const raw = await fsp.readFile(file);
  return (file.endsWith(".gz") ? await gunzipAsync(raw) : raw).toString("utf8");
}

// Plain-object view of the world. Serialized right away (JSON.stringify), so live objects are
// referenced rather than copied. Raid groups' Maps become entry arrays.
// diffLayer: a streamed save (saveFileFor) replaces tiles / biomes / explored, so they are not encoded at all.
export function snapshotWorld(diffLayer = false) {
  return withClan(clans[0], () => snapshotWorldInner(diffLayer));
}

// A number Map's [key, value] pairs as one flat array, in the Map's order (what Array.from(map).flat() gives,
// without an array per entry: the NPC tile owners of a 1024 world are ~90k pairs).
function flatPairs(map: Map<number, number>): number[] {
  const out = new Array<number>(map.size * 2);
  let i = 0;
  for (const [k, v] of map) {
    out[i++] = k;
    out[i++] = v;
  }
  return out;
}

// Clan 0 is saved in the top-level fields (as before clans); clans 1+ in `clans`, their tiles in `tileClans`.
export function snapshotClan(c: Clan) {
  return {
    id: c.id, name: c.name, color: c.color, foundedDay: c.foundedDay, relations: c.relations,
    stock: { ...c.stock },
    equipment: { armour: [...c.equipment.armour], weapon: [...c.equipment.weapon] },
    goals: { goalIndex: c.goalIndex, castleCleared: c.castleCleared, campsDestroyed: c.campsDestroyed },
    marketBuilt: c.marketBuilt, goldShopBuilt: c.goldShopBuilt, colonyHappiness: c.colonyHappiness,
    taskForces: Array.from(c.taskForces),
    taskForceOwners: Array.from(c.taskForceOwners),
    // Progression tree (optional: older saves are grandfathered).
    progress: progressForSave(c) as ClanProgress | undefined,
  };
}

function snapshotWorldInner(diffLayer: boolean) {
  return {
    clans: clans.slice(1).map(snapshotClan) as ReturnType<typeof snapshotClan>[] | undefined,
    tileClans: flatPairs(tileClan) as number[] | undefined,
    // World streaming phase 4: a streamed save drops tiles / biomes / explored for the fields below
    // (saveFileFor); the old full arrays stay the format of every other save.
    tiles: (diffLayer ? undefined : Buffer.from(state.tiles).toString("base64")) as string | undefined,
    biomes: (diffLayer ? undefined : Buffer.from(state.biomes).toString("base64")) as string | undefined,
    explored: (diffLayer ? undefined : packExplored()) as string | undefined,
    seed: undefined as number | undefined,
    worldgenVersion: undefined as number | undefined,
    baseSum: undefined as number | undefined,
    tileDiffs: undefined as TileDiffs["tileDiffs"] | undefined,
    // Raw-deflated explored bitset, base64.
    exploredZ: undefined as string | undefined,
    regionPlan: generatedRegionPlan ?? undefined,
    worldNoiseSalt: state.worldNoiseSalt,
    abbeyCenter: state.abbeyCenter,
    castleRuinCenter: state.castleRuinCenter,
    goals: { goalIndex: state.goalIndex, castleCleared: state.castleCleared, campsDestroyed: state.campsDestroyed },
    // Forts phase D: clan 0's relations by site number (clans 1+ keep theirs in `clans`; optional).
    relations: { ...clans[0].relations } as Record<number, number> | undefined,
    hearths: Array.from(hearths.values()),
    // Forts phase A: NPC tile owners as flattened [tile index, site number] pairs + the site ids they
    // name (optional: saves without them have every tile the colony's).
    // Written by saveText, not here.
    owners: undefined as number[] | undefined,
    ownerSites: [...ownerSiteIds] as string[] | undefined,
    // Forts phase B: SiteState per stamped fort (optional: old saves have no forts).
    sites: sitesForSave() as SiteState[] | undefined,
    // Forts phase D2: open settlement quests (optional: older saves have none).
    // Q4b.2: hosts on the road.
    // Left out while there are none, not kept as undefined: data-templates-test hashes the fields.
    ...(journeys.size ? { journeys: journeysForSave() } : {}),
    ...(caravansForSave().length ? { supplyCaravans: caravansForSave() } : {}),
    ...(piratesForSave().length ? { pirates: piratesForSave() } : {}),
    quests: questsForSave() as ReturnType<typeof questsForSave> | undefined,
    // Forts phase E: Trading Posts (auto-send, rebuild timers) and recent raid anchors (optional; the wagons
    // themselves are colonists).
    tradingPosts: wagonsForSave() as ReturnType<typeof wagonsForSave> | undefined,
    // Worker shops phase B: own stores' shelf settings / ledgers and the lodgers at the taverns (optional).
    shops: { configs: storeConfigsForSave(), lodgers: lodgersForSave() } as { configs: unknown; lodgers: unknown } | undefined,
    // Forts phase G: warbands on the move (abstract) and the spawn timer (optional: older saves have none).
    warbands: warbandsForSave() as ReturnType<typeof warbandsForSave> | undefined,
    // Q3b.3: what each enemy band took from the colony's side (optional: older saves have none).
    bandLoot: bandLootForSave() as ReturnType<typeof bandLootForSave> | undefined,
    // Difficulty scaling: each clan's smoothed threat and the prowler packs / ambush cooldowns (optional: older saves
    // start their threat at their current power and get packs from the spawner).
    threat: threatForSave() as ReturnType<typeof threatForSave> | undefined,
    prowlers: prowlersForSave() as ReturnType<typeof prowlersForSave> | undefined,
    // Town crier (CRIER-2026-11-29.md): waiting calls, today's news, dedupe keys, the threat level last called
    // (optional: older saves start with a quiet crier).
    crier: crierForSave() as ReturnType<typeof crierForSave> | undefined,
    // World streaming phase 3: COLD chunk records (animal counts, since ticks); optional.
    abstractWorld: abstractForSave() as ReturnType<typeof abstractForSave> | undefined,
    // World streaming phase 5: the chronicle and each profile's read mark (optional).
    chronicle: chronicleForSave() as ReturnType<typeof chronicleForSave> | undefined,
    // Village people: open villager requests and the last finished ones (optional; named villagers are Person.village).
    village: villageForSave() as ReturnType<typeof villageForSave> | undefined,
    tidings: tidingsForSave() as ReturnType<typeof tidingsForSave> | undefined,
    // Holding court (COURT-2026-11-29.md): reputation, the waiting case, past cases, recent deaths (optional: older
    // saves start with an empty court).
    draft: draftForSave() as ReturnType<typeof draftForSave> | undefined,
    recruit: recruitForSave() as unknown,
    ...townLedgerForSave(),
    court: courtForSave() as ReturnType<typeof courtForSave> | undefined,
    // Festivals (FESTIVALS-2026-11-30.md): the running festival (props, contestants, market), the season's call,
    // moods, past outcomes (optional: older saves have none).
    festivals: festivalsForSave() as ReturnType<typeof festivalsForSave> | undefined,
    // Modular building phase 2: [room id, dirt] of every dirty room (optional).
    roomDirt: roomsForSave() as [number, number][] | undefined,
    // Modular building phase 3 (optional).
    zones: zonesForSave() as ZonesSave | undefined,
    // Stardew phase 5c: [building anchor "x,y", goods] per non-empty interior chest (optional: older saves have none).
    furniture:furnitureSave(),
    // Inventory 2026-11-26: the stacks dropped on the ground (optional).
    groundItems: groundItemsForSave() as GroundItemsSave | undefined,
    homeDesigns:homeDesignsForSave(),
    interiorChests: interiorChestsForSave() as InteriorChestsSave | undefined,
    // Deep mines: every own mine's status, monsters and hazards (optional: older saves have none; their mines start
    // clear at their level).
    mines: minesForSave() as ReturnType<typeof minesForSave> | undefined,
    // Agriculture extras: [orchard tile index, calendar day planted] (optional: older saves' orchards count as grown).
    orchards: orchardsForSave() as [number, number][] | undefined,
    // Modular building phase 4: the clans in manual work-priority mode (optional: older saves are all default mode;
    // the priorities themselves are Person.work, saved with the colonists).
    workManual: workForSave() as number[] | undefined,
    // Q3.17: job group targets per clan (optional: older saves have none).
    workTargets: jobTargetsForSave() as ReturnType<typeof jobTargetsForSave>,
    // Stardew phase 5d: animal houses (feed / water / products waiting) and every animal (optional: older saves none).
    livestock: livestockForSave() as LivestockSave | undefined,
    stock: { ...state.stock },
    // Armour & weapons (forge queues are not saved: a load starts every Blacksmith idle).
    equipment: { armour: [...state.equipment.armour], weapon: [...state.equipment.weapon] },
    // Gear tiers 2026-12-10: how many gear tiers this save counts in (missing: an older save with 3 tiers, bronze / iron /
    // steel, which loads shifted up one: gearTierShift).
    gearTiers: EQUIP_TIERS as number | undefined,
    // Forge autocraft (2026-10-30): [Blacksmith key, target] per Blacksmith with autocraft on (optional).
    forgeAuto: Array.from(forgeAuto) as [string, number][] | undefined,
    // Hero phases 1-2: every player profile (gear, inventory, XP).
    heroProfiles: serializeHeroProfiles() as unknown,
    // Hero phase 3: heroes still being recruited (the heroes themselves are colonists / respawn entries).
    heroRecruits: heroRecruits.map((r) => ({ ...r })),
    marketBuilt: state.marketBuilt,
    goldShopBuilt: state.goldShopBuilt,
    colonyHappiness: state.colonyHappiness,
    difficulty: state.difficulty,
    cycleTick: state.cycleTick,
    // Long days: the cycle this cycleTick was counted in (saves without it are the old 1200 + 800).
    dayTicks: DAY_TICKS as number,
    nightTicks: NIGHT_TICKS as number,
    wasNight: state.wasNight,
    // Stardew phase 5b: the calendar offset and a creative weather override (optional: older saves = 0 / none).
    calendar: { offset: state.calendarOffset, ...(state.weatherOverride ? { weather: state.weatherOverride } : {}) } as
      { offset: number; weather?: { kind: string; day: number } } | undefined,
    raidSpawnedForDay: state.raidSpawnedForDay,
    treeRespawnCooldown: state.treeRespawnCooldown,
    lumberjackTreeGrowCooldown: state.lumberjackTreeGrowCooldown,
    wildlifeRespawnCooldown: state.wildlifeRespawnCooldown,
    nextWildlifeId: state.nextWildlifeId,
    wardPriestId: state.wardPriestId,
    wardPriestTendTicks: state.wardPriestTendTicks,
    wardPriestRespawnTicks: state.wardPriestRespawnTicks,
    townCenters: state.townCenters,
    // Hero phase 4: summons aren't saved; a slowed mob is saved at its own speed.
    // Companions: followers inside a building (at the door) and knocked-out ones (`knockedOut`) are off the map.
    colonists: [...Array.from(colonists.values()).filter((c) => !summonedUntil.has(c.id)), ...followersInsideForSave(), ...battleReservesForSave().colonists],
    // World streaming phase 3: parked (COLD chunk) mobs are saved with the live ones and re-parked after a load.
    mobs: [...Array.from([...mobs.values()].filter((m) => !m.deck), (m) => (unslowedSpeed(m) === m.speed ? m : { ...m, speed: unslowedSpeed(m) })), ...parkedMobs.values(), ...battleReservesForSave().mobs],
    wildlife: Array.from(wildlife.values()),
    respawnQueue,
    farmPlots: Array.from(farmPlots),
    forageRegrow: Array.from(forageRegrow),
    // Felling: [tree tile index, [chops so far, tick of the last chop]] (optional).
    treeChops: Array.from(treeChops) as [number, [number, number]][] | undefined,
    minesPlacedOnOre: Array.from(minesPlacedOnOre),
    buildingLevel: Array.from(buildingLevel),
    // Crafting plan step 4: [house key, furniture item ids] (optional: older saves' houses have none).
    houseFurniture: Array.from(houseFurniture) as [string, string[]][] | undefined,
    buildingHp: Array.from(buildingHp),
    repairPaid: Array.from(repairPaid),
    repairQueue,
    taskForces: Array.from(state.taskForces),
    // Q3.0b: [slot, owner] per task force (saves from version 3 on; saveMigrations.ts fills older ones).
    taskForceOwners: Array.from(state.taskForceOwners),
    reservedResourceTiles: Array.from(reservedResourceTiles),
    wardStoneLastTended: Array.from(wardStoneLastTended),
    wardStonesActiveLastTick: Array.from(wardStonesActiveLastTick),
    gravestones,
    constructionSites: Array.from(constructionSites),
    gates: Array.from(gates),
    raidGroups: Array.from(raidGroups.values()).map((g) => ({
      ...g,
      homes: Array.from(g.homes),
      offsets: Array.from(g.offsets),
    })),
    flags: {
      testForceDeserterRoll: state.testForceDeserterRoll,
      testHoldRaidAggro: state.testHoldRaidAggro,
      testRaidsDisabled: state.testRaidsDisabled,
      testWarbandsEnabled: state.testWarbandsEnabled as boolean | undefined,
      testWildlifeRespawnDisabled: state.testWildlifeRespawnDisabled,
      testForceMarkChance: state.testForceMarkChance,
      instantBuild: state.instantBuild,
      testPlayersIgnored: state.testPlayersIgnored,
    },
    // Creative mode (optional: older saves are normal games).
    creative: state.creative as boolean | undefined,
    creativeAllowAttack: state.creativeAllowAttack as boolean | undefined,
    creativeUnlockAll: state.creativeUnlockAll as boolean | undefined,
    // Solo hero phase 4 (optional: older saves are settlement games).
    solo: state.solo as boolean | undefined,
    hardcore: state.hardcore as boolean | undefined,
    ...(Object.keys(state.rules).length ? { rules: state.rules } : {}) as { rules?: WorldRules & { seat?: string } },
    soloSpawn: state.soloSpawn as { x: number; y: number } | null | undefined,
    // Progression tree: clan 0's items and unlocked types (optional: older saves are grandfathered).
    progress: progressForSave(clans[0]) as ClanProgress | undefined,
  };
}

export function refill<K, V>(map: Map<K, V>, entries: [K, V][]) {
  map.clear();
  for (const [k, v] of entries) map.set(k, v);
}

// Gear tiers 2026-12-10: a save from before the four gear tiers counts bronze / iron / steel as tiers 1-3; they are 2-4
// now. Its stock, every unit's worn tiers, the trainees' taken gear and the companions' kit move up one, once: the
// world saves `gearTiers` from then on.
function gearTierShift(s: WorldState): number {
  return s.gearTiers === undefined || s.gearTiers < EQUIP_TIERS ? EQUIP_TIERS - (s.gearTiers ?? 3) : 0;
}
function loadGearStock(v: number[] | undefined, shift: number): number[] {
  return Array.from({ length: EQUIP_TIERS }, (_, i) => (i - shift >= 0 ? v?.[i - shift] ?? 0 : 0));
}
function shiftWornGear(c: { armourTier?: number; weaponTier?: number; training?: { armourTier?: number; weaponTier?: number } }, shift: number) {
  const up = (t: number | undefined) => (t && t > 0 ? Math.min(EQUIP_TIERS, t + shift) : t);
  c.armourTier = up(c.armourTier);
  c.weaponTier = up(c.weaponTier);
  if (c.training) {
    c.training.armourTier = up(c.training.armourTier);
    c.training.weaponTier = up(c.training.weaponTier);
  }
}

export function applyWorld(s: WorldState) {
  resetPlayerCombat();resetDuels();
  resetClans();
  withClan(clans[0], () => applyWorldInner(s));
  // Clans 1+ (saves from before clans have none: everything is clan 0's).
  for (const sc of s.clans ?? []) {
    const c = makeClan(clans.length, sc.name, sc.color, sc.foundedDay ?? 0);
    c.relations = sc.relations ?? {};
    state.relationsVersion++;
    Object.assign(c.stock, sc.stock);
    c.equipment.armour = loadGearStock(sc.equipment?.armour, gearTierShift(s));
    c.equipment.weapon = loadGearStock(sc.equipment?.weapon, gearTierShift(s));
    c.goalIndex = sc.goals?.goalIndex ?? 0;
    c.castleCleared = sc.goals?.castleCleared ?? false;
    c.campsDestroyed = sc.goals?.campsDestroyed ?? 0;
    c.marketBuilt = sc.marketBuilt;
    c.goldShopBuilt = sc.goldShopBuilt;
    c.colonyHappiness = sc.colonyHappiness;
    refill(c.taskForces, sc.taskForces ?? []);
    refill(c.taskForceOwners, sc.taskForceOwners ?? []);
    clans.push(c);
  }
  const owned = s.tileClans ?? [];
  for (let i = 0; i + 1 < owned.length; i += 2) {
    if (owned[i] < state.tiles.length && owned[i + 1] > 0 && owned[i + 1] < clans.length) tileClan.set(owned[i], owned[i + 1]);
  }
  // Forts phase D2: after the sites and clans (quests of missing ones are dropped).
  restoreQuests(s.quests);
  restoreWagons(s.tradingPosts);
  restoreStoreConfigs(s.shops?.configs);
  // Progression tree: after the tiles and clan tiles (grandfathering looks at what each clan owns).
  resetProgressCache();
  resetWinterState();
  restoreProgress(clans[0], s.progress);
  (s.clans ?? []).forEach((sc, i) => clans[i + 1] && restoreProgress(clans[i + 1], sc.progress));
  // Goals last, on the save's own progress. A save from before goals catches up silently; what else is due comes with the
  // first second of play (sim.ts), once.
  for (const clan of clans) withClan(clan, () => (clan.id > 0 || !s.goals ? evaluateGoals(true) : refreshGoalSnapshot()));
}

function applyWorldInner(s: WorldState) {
  // readSave expanded a streamed save's diffs into full arrays first (expandStreamedSave).
  state.tiles.set(Buffer.from(s.tiles!, "base64"));
  markTileRegistryStale();
  state.biomes.set(Buffer.from(s.biomes!, "base64"));
  const bits = s.exploredZ ? Buffer.from(inflateBase64(s.exploredZ)) : Buffer.from(s.explored!, "base64");
  for (let i = 0; i < state.explored.length; i++) state.explored[i] = (bits[i >> 3] >> (i & 7)) & 1;
  restoreRegionPlan(s.regionPlan);
  state.worldNoiseSalt = s.worldNoiseSalt;
  state.abbeyCenter = s.abbeyCenter;
  // `?? null` / missing `goals`: saves from before Phase 5 have no Castle Ruin, and their goal track
  // catches up silently (below, once the rest of the world is in place).
  state.castleRuinCenter = s.castleRuinCenter ?? null;
  state.goalIndex = s.goals?.goalIndex ?? 0;
  state.castleCleared = s.goals?.castleCleared ?? false;
  state.campsDestroyed = s.goals?.campsDestroyed ?? 0;
  clans[0].relations = { ...(s.relations ?? {}) };
  state.relationsVersion++;
  Object.assign(state.stock, s.stock);
  // `?? zeros`: saves from before Armour & weapons have an empty stock (units without tiers fight as tier 0).
  resetEquipment();
  const gearShift = gearTierShift(s);
  state.equipment.armour = loadGearStock(s.equipment?.armour, gearShift);
  state.equipment.weapon = loadGearStock(s.equipment?.weapon, gearShift);
  // Saves from before forge autocraft: every Blacksmith's autocraft off.
  refill(forgeAuto, s.forgeAuto ?? []);
  // Saves from before Hero phases 1-2: no profiles (everyone starts with an empty pack, level 1).
  restoreHeroProfiles(s.heroProfiles);
  // Saves from before hero phase 3: no heroes, nobody being recruited.
  heroRecruits.length = 0;
  heroRecruits.push(...((s.heroRecruits ?? []) as HeroRecruit[]));
  state.heroRosterVersion++;
  state.marketBuilt = s.marketBuilt;
  state.goldShopBuilt = s.goldShopBuilt;
  state.colonyHappiness = s.colonyHappiness;
  state.difficulty = s.difficulty;
  // The loaded world's difficulty is settled: joining clients' setDifficulty must not override it.
  state.difficultyClaimed = true;
  state.cycleTick = s.cycleTick;
  state.wasNight = s.wasNight;
  state.calendarOffset = Math.floor(s.calendar?.offset ?? 0);
  state.weatherOverride = s.calendar?.weather ?? null;
  // A load is not a new day (no daily water reset / frost from the jump).
  state.calendarLastDay = -1;
  state.raidSpawnedForDay = s.raidSpawnedForDay;
  state.treeRespawnCooldown = s.treeRespawnCooldown;
  state.lumberjackTreeGrowCooldown = s.lumberjackTreeGrowCooldown;
  state.wildlifeRespawnCooldown = s.wildlifeRespawnCooldown;
  state.nextWildlifeId = s.nextWildlifeId;
  state.wardPriestId = s.wardPriestId;
  state.wardPriestTendTicks = s.wardPriestTendTicks;
  state.wardPriestRespawnTicks = s.wardPriestRespawnTicks;
  state.townCenters = s.townCenters;
  refill(colonists, s.colonists.map((c): [string, Colonist] => [c.id, c]));
  if (gearShift) {
    // Units (knocked-out followers included) and the companions kept on hero profiles (a separate copy when saved).
    const seen = new Set<object>();
    for (const c of [...colonists.values(), ...[...heroProfiles.values()].map((p) => p.companion?.actor)]) {
      if (!c || seen.has(c)) continue;
      seen.add(c);
      shiftWornGear(c, gearShift);
    }
  }
  // Companions section 2: knocked-out followers back off the map into their list.
  restoreFollowers();
  restoreJourneys(s.journeys);
  restoreCaravans(s.supplyCaravans);
  restorePirates(s.pirates);
  // Q3.0c: a fight's waiting units were saved with the live ones and are on the map now.
  battles.clear();
  // Saves from before settlements: attach every unit to the Town Center nearest its post (never rejects).
  for (const c of colonists.values()) {
    settlementOf(c);
    if(c.person?.llmTalk)c.person.llmTalk=cleanTalkMemory(c.person.llmTalk);
    if(c.person?.persona){const persona=cleanPersona(c.person.persona);if(persona)c.person.persona=persona;else delete c.person.persona;}
    // Village life: saves from before people: every civilian / bishop / soldier becomes a person (an adult).
    if (!c.person && isPersonKind(c.kind) && !c.levyOf && !c.creativeSpawned && !summonedUntil.has(c.id) && !isAbbeyClergy(c)) {
      c.person = newPerson("migrated");
    }
  }
  // NPC stats: saved ones made safe, people from before them rolled once.
  ensurePersonStats();
  refill(mobs, s.mobs.map((m): [string, Mob] => [m.id, m]));
  for(const m of mobs.values())if(m.llmTalk)m.llmTalk=cleanTalkMemory(m.llmTalk);
  refill(wildlife, s.wildlife.map((a): [number, Wildlife] => [a.id, a]));
  respawnQueue.length = 0;
  respawnQueue.push(...s.respawnQueue);
  refill(farmPlots, s.farmPlots);
  refill(forageRegrow, s.forageRegrow);
  refill(treeChops, s.treeChops ?? []);
  minesPlacedOnOre.clear();
  for (const key of s.minesPlacedOnOre) minesPlacedOnOre.add(key);
  refill(buildingLevel, s.buildingLevel);
  houseFurniture.clear();
  for (const row of Array.isArray(s.houseFurniture) ? s.houseFurniture : []) {
    if (Array.isArray(row) && typeof row[0] === "string" && Array.isArray(row[1])) houseFurniture.set(row[0], row[1].filter((id) => typeof id === "string").slice(0, 20));
  }
  // `?? []`: saves from before building HP load with every building at full HP.
  refill(buildingHp, s.buildingHp ?? []);
  refill(repairPaid, s.repairPaid ?? []);
  migrateArcherTowers();
  repairQueue.length = 0;
  repairQueue.push(...(s.repairQueue ?? []));
  state.buildingTargetsDirty = true;
  refill(state.taskForces, s.taskForces);
  refill(state.taskForceOwners, s.taskForceOwners ?? []);
  state.taskForceMax.clear();
  clearOrderGroups();
  clearPlayerMorale();
  refill(reservedResourceTiles, s.reservedResourceTiles);
  refill(wardStoneLastTended, s.wardStoneLastTended);
  wardStonesActiveLastTick.clear();
  for (const key of s.wardStonesActiveLastTick) wardStonesActiveLastTick.add(key);
  gravestones.length = 0;
  gravestones.push(...s.gravestones);
  refill(constructionSites, s.constructionSites);
  // `?? []`: saves from before gates (none on the map); gate tiles without a record start closed / auto.
  refill(gates, s.gates ?? []);
  state.gateTilesDirty = true;
  mobsWithoutRoute.clear();
  refill(
    raidGroups,
    s.raidGroups.map((g): [string, RaidGroup] => [g.id, { ...g, homes: new Map(g.homes), offsets: new Map(g.offsets) }])
  );
  // Monster tactics state is not saved: regiments start fresh (morale 100) from the restored mobs.
  regiments.clear();
  // Camp hearths (destroyed ones included); saves from before them, or sites without one, get a
  // full-HP hearth on their campfire.
  refill(hearths, (s.hearths ?? []).map((h): [string, HearthState] => [h.siteId, h]));
  clearOwners();
  ownerSiteIds.push(...(s.ownerSites ?? []));
  const owners = s.owners ?? [];
  for (let i = 0; i + 1 < owners.length; i += 2) if (owners[i] < state.tiles.length && owners[i + 1] > 0) tileOwner.set(owners[i], owners[i + 1]);
  // Forts phase B: stamped forts (saves without them have none). After the owners (site numbers).
  restoreSites(s.sites);
  // After the owners (2026-11-29): Barn top-ups skip NPC-owned Barns (see migrateFarmLabour).
  migrateFarmLabour();
  migrateNeutralSpriteHomes();
  // Region worlds already resolved their footprints at generation time.
  if(!s.regionPlan)expandKeepFootprints();
  // Forts phase G: after the mobs (warband bodies are dropped; warbands come back abstract).
  restoreWarbands(s.warbands);
  restoreBandLoot(s.bandLoot);
  // Worker shops phase B: after the mobs (visitors on the road ride on them).
  restoreVisitors(s.shops?.lodgers);
  // Difficulty scaling: after the mobs (prowler members are saved mobs) and the clans.
  restoreProwlers(s.prowlers);
  restoreThreat(s.threat);
  restoreCrier(s.crier);
  // World streaming phase 3: after the mobs / wildlife (saves without it: no COLD records).
  restoreAbstract(s.abstractWorld);
  restoreChronicle(s.chronicle);
  restoreVillage(s.village);
  restoreTidings(s.tidings);
  resetThreads();
  resetRunners();
  restoreDraft(s.draft);
  restoreRecruit((s as { recruit?: unknown }).recruit);
  restoreTownRecruit((s as { townRecruit?: unknown }).townRecruit);
  restoreTownMarket((s as { townMarket?: unknown }).townMarket);
  restoreCourt(s.court);
  restoreFestivals(s.festivals);
  // Modular building phase 2: room dirt by room id (optional: older saves have clean rooms).
  restoreRooms(s.roomDirt);
  // Modular building phase 3: zones, crops, loose goods (optional: older saves have none).
  restoreZones(s.zones);
  // Stardew phase 5c: interior chests (optional).
  restoreInteriorChests(s.interiorChests);
  restoreHomeDesigns(s.homeDesigns);
  restoreFurniture(s.furniture);
  restoreGroundItems(s.groundItems);
  populateExistingRegionTowns();
  // Deep mines (optional).
  restoreMines(s.mines);
  restoreOrchards(s.orchards);
  // Modular building phase 4: work mode (runtime jobs are re-decided).
  restoreWork(s.workManual, s.workTargets);
  // Stardew phase 5d: after the tiles (houses are re-found from them).
  restoreLivestock(s.livestock);
  // After the owners: a fort's campfires (owned tiles) never get a backfilled hearth.
  backfillHearths();
  state.testForceDeserterRoll = s.flags.testForceDeserterRoll;
  state.testHoldRaidAggro = s.flags.testHoldRaidAggro;
  state.testRaidsDisabled = s.flags.testRaidsDisabled;
  state.testWarbandsEnabled = s.flags.testWarbandsEnabled ?? false;
  state.testWildlifeRespawnDisabled = s.flags.testWildlifeRespawnDisabled;
  state.testForceMarkChance = s.flags.testForceMarkChance;
  state.instantBuild = s.flags.instantBuild;
  state.testPlayersIgnored = s.flags.testPlayersIgnored ?? false;
  state.creative = s.creative ?? false;
  state.creativeAllowAttack = s.creativeAllowAttack ?? false;
  state.creativeUnlockAll = s.creativeUnlockAll ?? true;
  state.solo = s.solo ?? false;
  state.hardcore = s.hardcore ?? false;
  { const { hardcore: _, ...rules } = cleanWorldRules(s.rules); state.rules = { ...rules, ...(typeof s.rules?.seat === "string" ? { seat: s.rules.seat } : {}) }; }
  state.soloSpawn = s.soloSpawn ?? null;
  towerCooldowns.clear();
  migrateSaveDayLength(s.dayTicks ?? LEGACY_DAY_TICKS, s.nightTicks ?? LEGACY_NIGHT_TICKS);
  // Transients: nothing in flight survives a load; everyone re-stamps vision from scratch.
  state.pendingEffects = [];
  // Hero phase 4: statuses, cooldowns and summons are transient.
  clearSpellState();
  state.pendingExplored = [];
  state.visionTile = new WeakMap();
  state.isPaused = false;
  state.pausedBy = null;
  state.planPause = false;
  state.timeScale = 1;
  state.timeScaleBy = null;
  state.simAccum = 0;
}

// Farm labour (2026-11-06): Hemp Fields lose their farmhand (released to the village) and become Barn-tended fields
// (a fresh hemp record each); every Barn is topped up to its level's farmers (vacancies, filled by free villagers).
// Grain plots keep their records: economy.ts assignFieldsToBarns re-picks their Barn on the next tick.
export function migrateFarmLabour() {
  for (const c of Array.from(colonists.values())) {
    if (c.kind !== "farmhand" || (state.tiles[tileIndex(c.postX, c.postY)] as TileType) !== TileType.CottonFarm) continue;
    releaseToVillage(c);
  }
  for (const i of tileIndicesOf(TileType.CottonFarm)) {
    const key = resourceKey(i % state.WORLD_TILES_X, Math.floor(i / state.WORLD_TILES_X));
    if (!farmPlots.has(key)) farmPlots.set(key, newFarmPlot("hemp"));
  }
  // 2026-11-29: only the clans' own Barns. NPC settlements' Barns (owned tiles) are not staffed by the colony; they
  // used to queue ~2 farmer vacancies each on every load (574 phantom "open posts" on a 1024 map). Vacancies an
  // older load left on owned tiles are dropped.
  for (let k = respawnQueue.length - 1; k >= 0; k--) {
    const q = respawnQueue[k];
    if (!q.hero && ownerAt(tileIndex(q.tx, q.ty)) !== 0) respawnQueue.splice(k, 1);
  }
  for (const i of tileIndicesOf(TileType.BarnPost)) {
    if (ownerAt(i) !== 0) continue;
    const x = i % state.WORLD_TILES_X;
    const y = Math.floor(i / state.WORLD_TILES_X);
    withClan(clanById(clanIdAt(x, y)), () => topUpBarnFarmers(x, y));
  }
  markFarmFieldsDirty();
}

// The wall-mounted Archer Tower is gone: an old save's ArcherTower tile becomes a plain Archery Range
// (its archers keep their post). One tile cannot hold both post and wall, so the wall the old tower
// replaced is not restored.
export function migrateArcherTowers() {
  for (let ty = 0; ty < state.WORLD_TILES_Y; ty++) {
    for (let tx = 0; tx < state.WORLD_TILES_X; tx++) {
      if ((state.tiles[tileIndex(tx, ty)] as TileType) !== TileType.ArcherTower) continue;
      setTile(tileIndex(tx, ty), TileType.ArcherPost);
      for (const c of getColonistsAtPost(tx, ty)) {
        if (c.kind !== "archer") continue;
        const stats = guardStats("archer", c.castleLevel);
        c.maxHp = stats.maxHp;
        c.hp = Math.min(c.hp, stats.maxHp);
      }
    }
  }
}

// Long days: a save counted in another cycle length (every save from before 2026-10-23 is 1200 + 800)
// keeps its day number and its place in the day/night (same fraction of the day or of the night).
// Absolute tick stamps move by the same delta, so their elapsed times (ward grace, fury, deserter
// age, raid aggro) are unchanged.
export function migrateSaveDayLength(oldDay: number, oldNight: number) {
  if (oldDay === DAY_TICKS && oldNight === NIGHT_TICKS) return;
  const oldCycle = oldDay + oldNight;
  const day = Math.floor(state.cycleTick / oldCycle);
  const pos = state.cycleTick % oldCycle;
  const newPos =
    pos < oldDay
      ? Math.floor((pos * DAY_TICKS) / oldDay)
      : DAY_TICKS + Math.floor(((pos - oldDay) * NIGHT_TICKS) / oldNight);
  const delta = day * GAME_DAY_TICKS + newPos - state.cycleTick;
  state.cycleTick += delta;
  state.wasNight = isNightNow();
  for (const m of mobs.values()) {
    m.lastDamagedTick += delta;
    m.furyUntilTick += delta;
    m.withdrawUntilTick += delta;
    m.feintUntilTick += delta;
    m.deserterSinceTick += delta;
  }
  for (const g of raidGroups.values()) {
    g.aggroTick += delta;
    if (g.engagedTick !== undefined && g.engagedTick !== null) g.engagedTick += delta;
  }
  for (const [key, t] of wardStoneLastTended) wardStoneLastTended.set(key, t + delta);
  console.log(`[load] day length ${oldDay}+${oldNight} -> ${DAY_TICKS}+${NIGHT_TICKS} ticks: cycleTick moved by ${delta}`);
}

export function saveFileFor(slot: SaveSlot, layer: TileDiffs | null = null, exploredZ?: string): SaveFile {
  const world = snapshotWorld(!!layer);
  if (layer) Object.assign(world, layer, { exploredZ: exploredZ ?? deflateBase64(Buffer.from(packExplored(), "base64")) });
  return {
    version: SAVE_VERSION,
    savedAt: new Date().toISOString(),
    dayIndex: Math.floor(state.cycleTick / GAME_DAY_TICKS),
    population: civilianPopulationUsed(),
    difficulty: state.difficulty,
    worldSize: state.WORLD_TILES_X,
    label: saveSlotLabel(slot),
    ...(state.creative ? { creative: true } : {}),
    state: world,
  };
}

// The NPC towns' tiles are by far the longest list of a big world's save and hardly ever change: their text is kept until
// they do, and put into the save as it is.
let ownersText: { version: number; size: number; text: string } | null = null;
function ownersJson(): string {
  if (ownersText?.version !== state.ownerVersion || ownersText.size !== tileOwner.size) ownersText = { version: state.ownerVersion, size: tileOwner.size, text: JSON.stringify(flatPairs(tileOwner)) };
  return ownersText.text;
}
export function saveText(file: SaveFile): string {
  if (Object.keys(file).at(-1) !== "state") return JSON.stringify({ ...file, state: { ...file.state, owners: flatPairs(tileOwner) } });
  return `${JSON.stringify(file).slice(0, -2)},"owners":${ownersJson()}}}`;
}

// Snapshot + stringify run synchronously inside one tick (so the sim is effectively paused for them
// and the save is a consistent instant); only the disk write is async (temp file + rename).
export function saveToSlot(slot: SaveSlot): Promise<string | null> {
  return serialized(() => writeSave(slot));
}

export async function writeSave(slot: SaveSlot): Promise<string | null> {
  try {
    const t0 = performance.now();
    // World streaming phase 4: streamed worlds with a seeded base save diffs (writes the base cache file once).
    if (streamingOn()) await prepareDiffSave();
    // What has been seen of the map is packed beforehand: a moment older than the rest does no harm, and loads and new
    // worlds wait for this save (serialized).
    const exploredZ = streamingOn() ? (await deflateAsync(Buffer.from(packExplored(), "base64"))).toString("base64") : undefined;
    ownersJson();
    await new Promise((r) => setImmediate(r));
    // From here to the write nothing else runs (the sim waits): diff + snapshot + stringify are the tick's stall.
    const tSync = performance.now();
    const layer = streamingOn() ? diffTilesForSave() : null;
    const file = saveFileFor(slot, layer, exploredZ);
    const json = saveText(file);
    const syncMs = performance.now() - tSync;
    await fsp.mkdir(SAVE_DIR, { recursive: true });
    const to = savePath(slot);
    const tmp = `${to}.tmp`;
    await fsp.writeFile(tmp, to.endsWith(".gz") ? await gzipAsync(json) : json);
    await fsp.rename(tmp, to);
    await rememberSaveMeta(to, file);
    // Rotating autosaves: thin the history once save n is safely on disk.
    const n = autosaveNumber(slot);
    const dropped = n !== null ? await dropOldAutosaves(n) : 0;
    // A dropped autosave may have been the last save naming a base cache file.
    if (layer || dropped) await pruneBaseFiles(await referencedBaseFiles());
    console.log(
      `[save] ${slot}: ${(json.length / 1024).toFixed(1)} KiB${layer ? ` (${layer.tileDiffs.length} diff chunks)` : ""}, diff+snapshot+stringify ${syncMs.toFixed(1)} ms (blocks the tick), total ${(performance.now() - t0).toFixed(1)} ms${dropped ? `, ${dropped} old autosave(s) removed` : ""}`
    );
    return null;
  } catch (err) {
    console.error(`[save] ${slot} failed:`, err);
    return `Save failed: ${(err as Error).message}`;
  }
}

export function loadFromSlot(slot: SaveSlot): Promise<string | null> {
  worldJob.pending++;
  return serialized(() => readSave(slot)).finally(() => worldJob.pending--);
}

// `replaying`: the file of a recorded game (recording.ts), and what seeds the dice when the world is put in place.
export async function readSave(slot: SaveSlot, replaying?: { file: string; seed: () => void }): Promise<string | null> {
  state.simHeldForLoad = true;
  // Loading screen: a load is a world job too (not cancellable: by the time the size is known the old world is
  // going); its size is filled in once the file is read.
  beginWorldJob("load", 0, false);
  try {
    const t0 = performance.now();
    let file: SaveFile;
    try {
      file = JSON.parse(await readSaveText(replaying?.file ?? savedPath(slot)));
    } catch (err) {
      return (err as NodeJS.ErrnoException).code === "ENOENT" ? `${saveSlotLabel(slot)} is empty` : `Save file is unreadable`;
    }
    const migrateError = migrateSave(file, SAVE_VERSION);
    if (migrateError) return migrateError;
    // The save brings its own map size (saves from before sizes were chosen stored the size they ran at).
    if (!Number.isInteger(file.worldSize) || file.worldSize < MIN_WORLD_SIZE || file.worldSize > MAX_WORLD_SIZE) {
      return `Save has an unsupported world size (${file.worldSize})`;
    }
    worldJob.size = file.worldSize;
    await worldgenProgress("read", 1);
    if (file.worldSize !== state.WORLD_TILES_X) {
      colonists.clear();
      mobs.clear();
      wildlife.clear();
      setWorldSize(file.worldSize);
    }
    const expandError = await expandStreamedSave(file);
    if (expandError) return expandError;
    if (!file.state.tileDiffs) forgetWorldSeed();
    sendLoadProgress("starting", 1);
    if (replaying) replaying.seed();
    else recordLoad(savedPath(slot), llm.getMode() !== "off");
    applyWorld(file.state);
    respawnPlayersAndWelcome();
    broadcastEvent("build", "Game loaded");
    console.log(`[load] ${slot}: day ${file.dayIndex + 1}, ${(performance.now() - t0).toFixed(1)} ms`);
    return null;
  } finally {
    endWorldJob();
    state.simHeldForLoad = false;
  }
}

// World streaming phase 4: a diff save's base comes from memory / the cache file, else from regenerating the
// seed (whose side effects the following applyWorld overwrites). Fills file.state.tiles / biomes in place.
async function expandStreamedSave(file: SaveFile): Promise<string | null> {
  const s = file.state;
  if (!s.tileDiffs || s.seed === undefined || s.baseSum === undefined) return null;
  let b = await loadBase(s.seed, file.worldSize, s.baseSum, s.worldgenVersion);
  if (!b) {
    const t0 = performance.now();
    colonists.clear();
    mobs.clear();
    wildlife.clear();
    await generateWorld(s.seed, fn => fn(), s.worldgenVersion ?? 11);
    if (!regeneratedBaseMatches(s.seed, s.baseSum)) return "Save's base world could not be rebuilt (its cache file is missing and worldgen has changed)";
    console.log(`[load] base world regenerated from seed ${s.seed} in ${(performance.now() - t0).toFixed(0)} ms`);
    await worldgenProgress("cache", 0);
    b = await loadBase(s.seed, file.worldSize, s.baseSum);
    if (!b) return "Save's base world could not be rebuilt";
  }
  Object.assign(s, expandTiles(b, s.tileDiffs));
  return null;
}

// The saves on disk: numbered autosaves newest first, then the fixed slots (the old "autosave" first).
async function saveSlotsOnDisk(): Promise<SaveSlot[]> {
  let names: string[];
  try {
    names = await fsp.readdir(SAVE_DIR);
  } catch {
    return []; // no save dir yet
  }
  const numbered = names.map(autosaveFileNumber).filter((n): n is number => n !== null).sort((a, b) => b - a);
  return [...numbered.map((n): SaveSlot => `autosave-${n}`), ...SAVE_SLOTS.filter((s) => names.includes(`${s}.json`))];
}

// A save file's list entry and the base cache file it needs, cached per file (inode + size + mtime): listing the
// saves or pruning base files re-reads (JSON.parse, which blocks the tick) only files that changed. A save this
// server writes is remembered from the object it stringified, so autosaves never parse anything.
interface SaveMeta {
  info: Omit<SaveInfo, "slot">;
  base: string | null;
}
const saveMetaCache = new Map<string, { stamp: string; meta: SaveMeta | null }>();
const statStamp = (st: Stats) => `${st.ino}:${st.size}:${st.mtimeMs}`;

function metaOf(file: SaveFile): SaveMeta {
  return {
    info: {
      label: file.label,
      savedAt: file.savedAt,
      dayIndex: file.dayIndex,
      population: file.population,
      difficulty: file.difficulty,
      ...(file.creative ? { creative: true } : {}),
    },
    base: baseFileNameOf(file),
  };
}

async function readSaveMeta(file: string): Promise<SaveMeta | null> {
  let st: Stats;
  try {
    st = await fsp.stat(file);
  } catch {
    saveMetaCache.delete(file);
    return null; // empty slot
  }
  const stamp = statStamp(st);
  const hit = saveMetaCache.get(file);
  if (hit && hit.stamp === stamp) return hit.meta;
  let meta: SaveMeta | null = null;
  try {
    meta = metaOf(JSON.parse(await readSaveText(file)));
  } catch {
    /* unreadable: not listed, names no base */
  }
  saveMetaCache.set(file, { stamp, meta });
  return meta;
}

async function rememberSaveMeta(file: string, save: SaveFile) {
  try {
    saveMetaCache.set(file, { stamp: statStamp(await fsp.stat(file)), meta: metaOf(save) });
  } catch {
    /* gone already: the next read finds out */
  }
}

// Rotating autosaves: deletes the autosave-<k>.json files the keep rule drops after save n (nothing else).
async function dropOldAutosaves(n: number): Promise<number> {
  const drop = autosaveFilesToDelete(n, await fsp.readdir(SAVE_DIR));
  for (const name of drop) {
    const file = path.join(SAVE_DIR, name);
    await fsp.rm(file, { force: true });
    saveMetaCache.delete(file);
  }
  return drop.length;
}

// The base cache files every save on disk (all slots and every kept autosave) still needs.
async function referencedBaseFiles(): Promise<Set<string>> {
  const out = new Set<string>();
  for (const slot of await saveSlotsOnDisk()) {
    const base = (await readSaveMeta(savedPath(slot)))?.base;
    if (base) out.add(base);
  }
  return out;
}

export async function listSaves(): Promise<SaveInfo[]> {
  const out: SaveInfo[] = [];
  for (const slot of await saveSlotsOnDisk()) {
    const meta = await readSaveMeta(savedPath(slot));
    if (!meta) continue; // unreadable: not listed
    const n = autosaveNumber(slot);
    // The old single autosave file is listed as "Autosave (old)".
    out.push({ slot, ...meta.info, ...(n !== null ? { autosave: n } : {}), ...(slot === "autosave" ? { label: saveSlotLabel(slot) } : {}) });
  }
  return out;
}

// Creative mode: every save (auto or manual) of a creative game goes to the "creative" slot, so it can never
// overwrite a normal game's save; a normal game never writes there.
export function slotForSave(slot: SaveSlot): SaveSlot {
  return state.creative ? "creative" : slot;
}

export async function handleSaveGame(player: Player, slot: unknown) {
  // Autosave slots (old and numbered) are the server's own.
  if (!isSaveSlot(slot) || slot === "autosave" || autosaveNumber(slot) !== null || (slot === "creative" && !state.creative)) return;
  const to = slotForSave(slot);
  const error = await saveToSlot(to);
  sendTo(player, { type: "saveResult", ok: !error, ...(error ? { error } : {}), slot: to, action: "save" });
  sendTo(player, { type: "saveList", saves: await listSaves() });
}

export async function handleLoadGame(player: Player, slot: unknown) {
  if (!isSaveSlot(slot)) return;
  const error = await loadFromSlot(slot);
  sendTo(player, { type: "saveResult", ok: !error, ...(error ? { error } : {}), slot, action: "load" });
}

// The started autosave's promise (the forceAutosave test hook waits on it), else null.
export function runDueAutosave(): Promise<string | null> | null {
  if (!state.autosaveDue) return null;
  state.autosaveDue = false;
  // Debounced: never more than one autosave queued or writing.
  if (!AUTOSAVE_ENABLED || !state.anyPlayerSinceBoot || state.autosaveQueued) return null;
  state.autosaveQueued = true;
  return saveToSlot(nextAutosaveSlot()).finally(() => (state.autosaveQueued = false));
}

// The slot the next autosave writes: a creative game's own slot, else the next numbered autosave of the series.
function nextAutosaveSlot(): SaveSlot {
  return state.creative ? "creative" : `autosave-${nextAutosaveNumber(SAVE_DIR)}`;
}
export function saveOnShutdown(signal: string) {
  if (state.shuttingDown) return;
  state.shuttingDown = true;
  if (AUTOSAVE_ENABLED && state.anyPlayerSinceBoot && !state.simHeldForLoad) {
    try {
      const t0 = performance.now();
      mkdirSync(SAVE_DIR, { recursive: true });
      const slot = nextAutosaveSlot();
      const file = savePath(slot);
      const json = saveText(saveFileFor(slot));
      writeFileSync(`${file}.tmp`, file.endsWith(".gz") ? gzipSync(json) : json);
      renameSync(`${file}.tmp`, file);
      // Same rotation as a dawn autosave (base cache files are pruned by the next streamed save).
      const n = autosaveNumber(slot);
      if (n !== null) for (const name of autosaveFilesToDelete(n, readdirSync(SAVE_DIR))) unlinkSync(path.join(SAVE_DIR, name));
      console.log(`[save] autosave on ${signal} (${slot}): ${(performance.now() - t0).toFixed(1)} ms`);
    } catch (err) {
      console.error(`[save] autosave on ${signal} failed:`, err);
    }
  }
  process.exit(0);
}

export const loadForReplay = (file: string, seed: () => void) => serialized(() => readSave("slot1", { file, seed }));
