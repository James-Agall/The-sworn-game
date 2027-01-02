import { prisonAct } from "./prison.js";
import { boundForSnapshot } from "./captives.js";
import { freedForSnapshot } from "./clearing.js";
import { escortHooks } from "./prisonStore.js";
import "./recentLog.js"; // first: keeps the log lines of everything below
import { sendReign } from "./reign.js";
import { modeTipSeen } from "./modeTips.js";
import { noteCoach, startCoach } from "./coach.js";
import { EventEmitter } from "node:events";
import { REPLAY, recordJoin, recordLeave, recordMessage, recordStep, replay } from "./recording.js";
import { calendarSnapshot } from "./today.js";
import { foundClan } from "./clanFounding.js";
import { httpServer, wss } from "./webServer.js";
import { siteByNum } from "./siteLookup.js";
import {handlePartyCommand,handleAssignRole,sendParty} from './partyLife.js';
import { handleStoreAct } from "./shops.js";
import { releaseConversation } from './conversationHold.js';
import {handleTypedTalk,typedTalkFailed} from './herolife.js';
import { llm } from './llm/client.js';
import { startLlm } from './llm/startup.js';
import { chooseDialogueMode } from './llm/remembered.js';
import {handleWatchAction} from './watch.js';
import { handleBuySeed, handleCook } from "./cooking.js";
import { handleFollow, handleReviveFollower, partySnapshot } from "./followers.js";
import { handleCombatInput, playerCombatLive, playerStamina } from "./playerCombat.js";
import { handleHeroOrder, heroInput } from "./heroOrders.js";
import { handlePersonalCraft, handleStockWithdraw } from "./herolife.js";
import { checkMiniSessions, endSession, handleMiniGame } from "./minigames/index.js";
import { handleTavern } from "./taverns.js";
import { handleHeroAppearance, playerVisual } from "./heroes.js";
// index.ts: boot and wiring. Imports every server module in evaluation order (types, constants and state
// first; see ROADMAP "Server module split"), generates the world, starts the HTTP/WebSocket server (net.ts),
// routes client messages, and runs the tick loop (stepSimulation in sim.ts) that sends the snapshots.
import { boatOfHero } from "./boats.js";
import { handleAnimalAction, isMounted, livestockPayloadFor } from "./animals.js";
import { handleHostCamp, hostCampView } from "./hostCamps.js";
import { forageView, handleForage } from "./forage.js";
import { caravanRoutes, handleWagonCommand } from "./wagons.js";
import { handleArmyGarrison } from "./garrison.js";
import { isOverlayKind, strategyOverlay } from "./overlays.js";
import { randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { RawData, WebSocket } from "ws";
import {
  TileType, PLAYER_MAX_HP, type ClientMessage, TIME_SCALES, type ServerMessage, type PlayerSnapshot,
  type TownCenterSnapshot, ENEMY_REGIMENT_REFRESH_TICKS,
  TILE_SIZE, WILDLIFE_SNAPSHOT_STRIDE, TICK_RATE,
} from "@colony/shared/protocol";
import type { Mob, Player } from "./types.js";
import { abstractRaids } from "./abstract.js";
import { warbands } from "./warbands.js";
import {
  PLAYER_COLORS, PORT, SNAPSHOT_CULL_MIN_WORLD, SNAPSHOT_VIEW_TILES, TEST_HOOKS,
  TICK_DURATION_SAMPLES,
  BIG_BATTLE_SNAPSHOT_UNITS, GAME_DAY_TICKS,
} from "./constants.js";
import {
  clans, colonists, gravestones, lap, lapReset, mobs, parkedMobs, players, sites, state, tickDurationsMs, tileOwner,
} from "./state.js";
import { setTile } from "./chunks.js";
import { anchorOfTile, clamp, inBounds, isNightNow, ownerAt, tileIndex, dayTicksAt, TOWN_CENTER_TILE } from "./tiles.js";
import "./pathfinding.js";
import { farmPlotIndices, farmStagesForSnapshot, handleBuyWithGold, handleExchangeResource } from "./economy.js";
import { generateWorld, worldBusy, worldJob } from "./worldgen.js";
import { loadCampTemplates } from "./camps.js";
import { loadMods } from "./mods.js";
import { placeWithMod, withModInfo } from "./modBuildings.js";
import { loadBuildingTemplates } from "./buildingTemplates.js";
import { loadSettlementTemplates } from "./settlementTemplates.js";
import { loadSiteTemplates } from "./siteTemplates.js";
import { loadPoiTemplates } from "./poiTemplates.js";
import { wildlifeForSnapshot } from "./wildlife.js";
import {
  civilianPopulationUsed, handleRepairBuilding, peopleSnapshot, respawnWindowSnapshot,
  settlementStatsAll, spawnPointNearTownCenter, townCenterMaxHp,
} from "./colonists.js";
import { armyRegimentsForSnapshot, pruneTaskForces, taskForcesForSnapshot } from "./units.js";
import { damagedBuildingsForSnapshot, gatesForSnapshot, handlePlayerAttack, handleSetGateLock } from "./combat.js";
import { handleQueueSiege } from "./siege.js";
import { handleSetDifficulty } from "./mobs.js";
import {
  buildingInfoFor, buildingLevelsForSnapshot, handleRebuildKeep, constructionSitesForSnapshot, handleSetTile, handleUpgradeBuilding, handlePlaceStructure, handleSiteOrder,
} from "./construction.js";
import "./tactics.js";
import { raidForecastNow } from "./raids.js";
import { threatSnapshot } from "./threat.js";
import { handleCommandAttackHearth, hearthsForSnapshot } from "./hearths.js";
import { sitesForSnapshot } from "./sites.js";
import { handleTradeWithSite, relationsForSnapshot } from "./diplomacy.js";
import { handleStewardOrder } from "./stewardOrders.js";
import { handleCallToArms, handleSetTax } from "./vassals.js";
import {handleJournal} from './story.js';
import {handleInteriorTalk} from './interiors.js';
import { handleQuestMessage, hasQuestsFor, questsForSnapshot, questsVersion } from "./quests.js";
import { handleZoneEdit, zonesPayloadFor } from "./zones.js";
import { handleUnassignAt } from "./rounds.js";
import { handleAssignWorker, handleJobTarget, handleWorkJob, handleWorkMode, handleWorkPosts, handleWorkSet, sendWorkTab } from "./work.js";
import "./goals.js";
import "./ranks.js";
import "./stewardAdvice.js";
import {
  forgeBusyForSnapshot, handleEquipItem, handleForgeGear, handleQueueForge, handleUseRepairKit, handleSetForgeAuto, handleRecruitHero, handleTakeFromArmoury,
  handleUnequipItem, playerMaxHp, withPlayerHeroes, withPlayerProfile,
} from "./heroes.js";
import { handleCastSpell, handleLearnSpell, handleSetSpellAuto, handleSetSpellSlot, handleUseTome } from "./spells.js";
import {
  enemyRegimentsNow, handleAssignTaskForce, handleCommandAttack, handleCommandMove, handleCommandStance,
  handleRegimentOrder, handleRegimentSettings, orderGroupsForSnapshot,
} from "./orders.js";
import { stepSimulation } from "./sim.js";
import { scanRooms } from "./structures.js";
import { rememberPlace, sessionFrom, takePlace } from "./rejoin.js";
import { armySnapshot, handleArmyMarch, handleTownDismiss, handleTownHire, handleTownLogistics, handleTownPromote, townProblem, townsSnapshot } from "./townRecruit.js";
import { handleTownBoat, havens } from "./ports.js";
import { piratesPayloadFor } from "./seaFight.js";
import { beastsPayloadFor } from "./seaBeasts.js";
import { handleBoatCrew } from "./crews.js";
import { handleBoatTrade } from "./barges.js";
import { handleBoatFerry } from "./ferries.js";
import { boatsPayloadFor, handleBoatOrder } from "./sailing.js";
import { HOST_ONLY_MESSAGES, LISTEN_HOST, accessNote, isHostRequest } from "./access.js";

import { winterSnapshot } from "./winter.js";
import { foodSnapshot } from "./colonists.js";
import { agriSnapshot } from "./agri.js";
import { colonistRows, mobRows } from "./unitRows.js";
import { encodeDeltaSnapshot, newPlayerDeltaState, pruneDeltaNums, resetDeltaJsonCache } from "./snapshotDelta.js";
import {
  handleLoadGame, handleSaveGame, listSaves, resetWorld, runDueAutosave, saveOnShutdown, loadForReplay,
} from "./saves.js";
import { markChronicleSeen } from "./chronicle.js";
import { broadcastEvent, flushExplored, handleSetView, sendChunks, sendWelcome, towerTiles, updateVision, withPlayerFights, sendTo } from "./net.js";
import { handleTestHook } from "./testhooks.js";
import { handleCreativeSet, handleCreativeSpawn, isSleepingNeutral, topUpCreative } from "./creative.js";
import { clanOf, clanTilesForSnapshot, clanTownCenters, forEachClan, isForeignClanTile, withClan } from "./clans.js";
import { downedSnapshot, handleDowned } from "./downed.js";
import { handleTownTalk } from "./treaties.js";
import { worldMapSnapshot } from "./worldMap.js";
import { handleHostTravel, travelView } from "./hostTravel.js";
import { handleCallVillagers, handleChooseHeir, handleTrainUnit, heirChoicesFor } from "./people.js";
import { setStationOrder, setTradeOrder, handleCraftItem, handleProspect, progressionSnapshot } from "./progression.js";
import { handleMineAssault } from "./mines.js";
import { closeTalk, handleDepositGear, handleDialogueChoice, handleGatherStop, handleHeroAction, handleHeroTool, handleInteract, nearOwnStore, withPlayerLife } from "./herolife.js";
import { handleInteriorEdit,handleInteriorUse,handleInteriorExit, playerInside } from "./interiors.js";
import { groundPayloadFor, handleDropGear, handleDropGood, handlePickupGround } from "./groundItems.js";
import { handleLootAct } from "./spoils.js";
import { reignGoal } from "./starts.js";
import { callFestival, festivalPayloadFor, handleMarketTrade } from "./festivals.js";
import { handleQuickOrder, troopsWith } from "./quickOrder.js";

const sendWorldMap = (player: Player, to?: unknown) => sendTo(player, { type: "worldMap", ...worldMapSnapshot(player), ...travelView(player, to), ...withClan(clanOf(player), () => ({ forage: forageView(player), camp: hostCampView(player) })) });

setTile(tileIndex(TOWN_CENTER_TILE.x, TOWN_CENTER_TILE.y), TileType.TownCenter);

// Camp templates: a broken built-in fails the boot here, before any world is made.
loadCampTemplates();
loadMods();
loadBuildingTemplates();
loadSettlementTemplates();
loadSiteTemplates();
loadPoiTemplates();
await generateWorld();
scanRooms();
httpServer.listen(PORT,LISTEN_HOST);
console.log(`colony2d server listening on ws://localhost:${PORT}`);
console.log(`[access] ${accessNote()}`);
process.on("SIGINT", () => saveOnShutdown("SIGINT"));
process.on("SIGTERM", () => saveOnShutdown("SIGTERM"));

// Loading screen: while a world job runs (worldgen.ts worldJob: a new world or a load) incoming messages and new
// connections wait here, in order, and run once it is done (drained by the tick loop), so nothing acts on a
// half-made world; `cancelLoad` alone goes straight through.
const deferred: (() => void)[] = [];
function drainDeferred() {
  while (deferred.length && !worldBusy()) deferred.shift()!();
}

llm.onModeChange(mode=>{for(const p of players.values())if(p.socket.readyState===p.socket.OPEN)p.socket.send(JSON.stringify({type:'llmSetting',mode}));});

// One player's message that the game cannot handle must not end the match for everyone.
function safeDispatch(player: Player, message: ClientMessage) {
  try {
    dispatchMessage(player, message);
  } catch (err) {
    console.error(`Message "${String(message.type).slice(0, 40)}" failed:`, err);
  }
}

wss.on("connection", (socket, req) => {
  // An oversized or malformed frame: ws closes this connection itself. Without a listener it would end the server.
  socket.on("error", () => {});
  if (!worldBusy() && !deferred.length) {
    acceptConnection(socket, req);
    return;
  }
  const early: RawData[] = [];
  const hold = (raw: RawData) => early.push(raw);
  socket.on("message", hold);
  if (worldJob.last) socket.send(JSON.stringify(worldJob.last));
  deferred.push(() => {
    socket.off("message", hold);
    if (socket.readyState !== socket.OPEN) return;
    acceptConnection(socket, req);
    for (const raw of early) socket.emit("message", raw);
  });
});

// `as`: a replay gives everyone the id they had.
function acceptConnection(socket: WebSocket, req: IncomingMessage, as?: string) {
  const id = as ?? randomUUID();
  // Hero phases 1-2: the client's stored profile id (`?profile=`), else the world's "default" profile.
  const profileParam = new URL(req.url ?? "/", "http://localhost").searchParams.get("profile") ?? "";
  const profileKey = /^[\w-]{1,64}$/.test(profileParam) ? profileParam : "default";
  const color = PLAYER_COLORS[state.nextColorIndex % PLAYER_COLORS.length];
  state.nextColorIndex += 1;

  const session = sessionFrom(new URL(req.url ?? "/", "http://localhost").searchParams.get("session"));
  const back = takePlace(session, profileKey, (old) => {
    leaveGame(old);
    old.socket.terminate();
  });
  const spawn = back ?? spawnPointNearTownCenter();
  const player: Player = {
    id,
    ...(session ? { session } : {}),
    x: spawn.x,
    y: spawn.y,
    color,
    hp: PLAYER_MAX_HP,
    input: { dx: 0, dy: 0 },
    socket,
    attackCooldownTicks: 0,
    poisonTicksRemaining: 0,
    poisonDamagePerTick: 0,
    dead: false,
    clan: 0,
    profileKey,
    isHost: isHostRequest(req),
    profileSentVersion: -1,
    heroesSentVersion: -1,
    view: null,
    viewSetAt: 0,
    orderWindowAt: 0,
    orderWindowCount: 0,
    chunked: new URL(req.url ?? "/", "http://localhost").searchParams.get("chunks") === "1",
    ...(new URL(req.url ?? "/", "http://localhost").searchParams.get("delta") === "1" ? { delta: newPlayerDeltaState() } : {}),
  };
  // Clans: `?clan=new` founds the player's own clan (a new Town Center and stock elsewhere on the map),
  // `?clan=<id>` joins that clan if it exists; anything else (or no room to found one) joins clan 0. Done
  // before the player is listed, so the founding's tile update doesn't reach it ahead of its welcome.
  const clanParam = new URL(req.url ?? "/", "http://localhost").searchParams.get("clan") ?? "";
  if (back) {
    player.clan = clans[back.clan] ? back.clan : 0;
  } else if (clanParam === "new") {
    const founded = foundClan(player);
    if (founded) {
      broadcastEvent("milestone", `A new clan is founded: ${founded.name}`);
      if (state.rules.coach !== false) startCoach(player);
    }
    else sendTo(player, { type: "event", category: "build", text: "No room to found a new clan: you join the colony" });
  } else if (/^\d{1,3}$/.test(clanParam) && clans[Number(clanParam)]) {
    player.clan = Number(clanParam);
  }
  if (player.clan !== 0 && !back) {
    const at = withClan(clanOf(player), () => spawnPointNearTownCenter());
    player.x = at.x;
    player.y = at.y;
  }
  let probeTime=0;
  // A line that answered none of the last two probes is dead: closed, so the hero does not stand in the world unattended.
  let unanswered=0;
  const probe=()=>{if(++unanswered>2){socket.terminate();return;}if(socket.readyState===socket.OPEN){probeTime=Date.now();socket.ping(String(probeTime));}};
  socket.on("pong",buf=>{unanswered=0;if(String(buf)===String(probeTime))player.combatRttMs=Math.min(300,Math.max(0,Date.now()-probeTime));});
  probe();const probeTimer=setInterval(probe,15000);probeTimer.unref();socket.once("close",()=>clearInterval(probeTimer));
  players.set(id, player);
  player.hp = playerMaxHp(player);
  if (back) {
    const { hp, dead, heirPending, downed, creativeGod, poisonTicksRemaining, poisonDamagePerTick } = back;
    Object.assign(player, { hp: Math.min(hp, player.hp), dead, heirPending, downed, creativeGod, poisonTicksRemaining, poisonDamagePerTick });
  }
  state.anyPlayerSinceBoot = true;

  sendWelcome(player);
  withClan(clanOf(player), () => sendReign(player));
  socket.send(JSON.stringify({type:"llmSetting",mode:llm.getMode()}));

  socket.on("message", (raw) => {
    let message: ClientMessage;
    try {
      message = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (typeof message !== "object" || message === null) return;
    if (message.type === "cancelLoad") {
      if (player.isHost && worldJob.busy && worldJob.cancellable) worldJob.cancelRequested = true;
      return;
    }
    if (worldBusy() || deferred.length) {
      // Pieces of the map that is going away: the page asks again for the new one.
      if (message.type === "requestChunks" && worldBusy()) return;
      deferred.push(() => safeDispatch(player, message));
      return;
    }
    safeDispatch(player, message);
  });

  socket.on("close", () => leaveGame(player));
  recordJoin(player, req.url ?? "/");
  return player;
}

function leaveGame(player: Player) {
  // Already gone: a newer connection of the same page took over.
  if (players.get(player.id) !== player) return;
  releaseConversation(player);
  endSession(player);
  rememberPlace(player);
  players.delete(player.id);
  recordLeave(player);
}

function dispatchMessage(player: Player, message: ClientMessage) {
  if (players.get(player.id) !== player) return;
  recordMessage(player, message);
  // Clans: every message runs with the sender's clan active (its stock, goals, army, ...).
  withClan(clanOf(player), () => handleMessage(player, message));
  // Creative mode: whatever the message spent comes straight back.
  if (state.creative) topUpCreative();
}

// Clans: unit ids of other clans are dropped from commands (each clan commands its own army only).
function ownUnits(player: Player, ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  return ids.filter((id): id is string => typeof id === "string" && (colonists.get(id)?.clan ?? 0) === player.clan);
}

// Creative mode: a new move / attack order drops a force-attack target.
function clearCreativeTargets(player: Player, ids: unknown) {
  if (state.creative) for (const id of ownUnits(player, ids)) colonists.get(id)!.creativeTarget = undefined;
}

// Clans: tile actions (upgrade, repair, gate lock, siege / forge queue, recruit, learn) only on own buildings.
const townsAsked = new WeakMap<object, number>();
const armyAsked = new WeakMap<object, number>();
const caravansAsked = new WeakMap<object, number>();
const overlayAsked = new WeakMap<object, number>();
const TILE_ACTIONS = new Set(["mineAssault", "trainUnit", "callVillagers", "callFestival", "upgradeBuilding", "repairBuilding", "setGateLock", "queueSiege", "queueForge", "setForgeAuto", "recruitHero", "learnSpell", "wagonCommand"]);

function handleMessage(player: Player, message: ClientMessage) {
  if (!player.isHost && HOST_ONLY_MESSAGES.has(message.type)) {
    sendTo(player, { type: "event", category: "build", text: "Only the host of this match can do that." });
    return;
  }
  if(message.type==='dialogueClose'){closeTalk(player);return;}
  if(message.type==='partyCommand'){handlePartyCommand(player,message.id,message.command);return;}
  if(message.type==='stewardOrder'){handleStewardOrder(player,message.objective,message.answer);sendParty(player);return;}
  if(message.type==='assignRole'){handleAssignRole(player,message.role,message.heroId,message.slot);return;}
  const socket = player.socket;
  if(message.type==="dialogueText"){void handleTypedTalk(player,message.text).catch(()=>typedTalkFailed(player));return;}
  if(message.type==="llmSetting"){
    if(message.mode!=="off"&&message.mode!=="talk")return;
    chooseDialogueMode(message.mode,player.isHost);
    return;
  }
  // Multi-tile buildings: a message addressed to a part tile acts on its anchor (setTile does this itself,
  // after its reach check on the clicked tile).
  if (message.type !== "setTile") {
    const tm = message as unknown as { tileX?: unknown; tileY?: unknown };
    if (Number.isInteger(tm.tileX) && Number.isInteger(tm.tileY)) {
      const a = anchorOfTile(tm.tileX as number, tm.tileY as number);
      tm.tileX = a.x;
      tm.tileY = a.y;
    }
  }
  if (TILE_ACTIONS.has(message.type)) {
    const m = message as unknown as { tileX?: unknown; tileY?: unknown; tx?: unknown; ty?: unknown };
    const tx = (m.tileX ?? m.tx) as number;
    const ty = (m.tileY ?? m.ty) as number;
    if (Number.isInteger(tx) && Number.isInteger(ty) && tx >= 0 && ty >= 0 && tx < state.WORLD_TILES_X && ty < state.WORLD_TILES_Y && isForeignClanTile(tx, ty, player.clan)) return;
  }
  if (TEST_HOOKS && (message as { type: string }).type === "testHook") {
    handleTestHook(player, message as unknown as Record<string, unknown>);
    return;
  }

  // Interior melee uses room actors. Spells continue through the normal dispatcher,
  // whose target validation selects this same room and layer.
  if (player.interior && message.type === "attack") {
    handlePlayerAttack(player);
    return;
  }
  if (message.type === "combat") {
    handleCombatInput(player,message);return;
  }
  if (message.type === "input") {
    const dx = clamp(message.dx, -1, 1);
    const dy = clamp(message.dy, -1, 1);
    heroInput(player, dx, dy, message.away === true);
    if (typeof message.seq === "number" && Number.isFinite(message.seq)) {
      player.inputSeq = message.seq;
      player.inputRecvAt = performance.now();
    }
  } else if (message.type === "heroOrder") {
    handleHeroOrder(player, message);
  } else if (message.type === "setTile") {
    placeWithMod(player, message.tileX, message.tileY, message.tile, message.mod, () => handleSetTile(player, message.tileX, message.tileY, message.tile), (text) => sendTo(player, { type: "event", category: "build", text }));
  } else if (message.type === "placeStructure") {
    handlePlaceStructure(player, message.tile, message.tiles, message.rot);
  } else if (message.type === "blueprintList") {
    sendTo(player, { type: "blueprintList", templates: [] });
  } else if (message.type === "placeBlueprint") {
    sendTo(player, { type: "event", category: "build", text: "Building blueprints are disabled for now; use the building sprites." });
  } else if (message.type === "siteOrder") {
    handleSiteOrder(player, message.tileX, message.tileY, message.action);
  } else if (message.type === "zoneEdit") {
    handleZoneEdit(player, message as unknown as Record<string, unknown>);
  } else if (message.type === "workTab") {
    sendWorkTab(player, (message as { card?: unknown }).card);
  } else if (message.type === "workSet") {
    handleWorkSet(player, message);
  } else if (message.type === "workMode") {
    handleWorkMode(player, message.manual);
  } else if (message.type === "workJob") {
    handleWorkJob(player, message);
  } else if (message.type === "assignWorker") {
    handleAssignWorker(player, message);
  } else if (message.type === "unassignWorker") {
    handleUnassignAt(player, message);
  } else if (message.type === "workPosts") {
    handleWorkPosts(player, message);
  } else if (message.type === "attack") {
    handlePlayerAttack(player);
  } else if (message.type === "setView") {
    handleSetView(player, message);
  } else if (message.type === "pause") {
    if (state.simHeldForLoad) return;
    state.isPaused = typeof message.paused === "boolean" ? message.paused : !state.isPaused;
    state.pausedBy = player.id;
  } else if (message.type === "setTimeScale") {
    if (state.simHeldForLoad || !(TIME_SCALES as readonly number[]).includes(message.scale)) return;
    state.timeScale = message.scale;
    state.timeScaleBy = player.id;
    state.simAccum = 0;
  } else if (message.type === "restart") {
    void resetWorld(message.difficulty, message.worldSize, message.creative === true, message.solo === true, message.rules);
  } else if (message.type === "setDifficulty") {
    handleSetDifficulty(message.difficulty, message.worldSize);
  } else if (message.type === "creativeSpawn" || message.type === "creativeSet") {
    // Creative mode: only in a creative world (a normal game refuses every creative command).
    const m = message as unknown as Record<string, unknown>;
    const op = message.type === "creativeSet" ? String(m.op) : "spawn";
    const reply = (ok: boolean, text: string, data: Record<string, unknown> = {}) => sendTo(player, { type: "creativeResult", op, ok, text, ...data });
    try {
      if (!state.creative) reply(false, "Not a creative game");
      else if (message.type === "creativeSpawn") handleCreativeSpawn(player, m, reply);
      else handleCreativeSet(player, m, reply);
    } catch (err) {
      // A test tool must never take the server down.
      console.error("[creative]", err);
      reply(false, `Creative command failed: ${(err as Error).message}`);
    }
  } else if (message.type === "commandMove") {
    clearCreativeTargets(player, message.unitIds);
    handleCommandMove(ownUnits(player, message.unitIds), message.x, message.y, message.squad);
  } else if (message.type === "follow") {
    noteCoach(player, "troops");
    handleFollow(player, message.unitIds, message.on);
  } else if (message.type === "reviveFollower") {
    withClan(clanOf(player), () => handleReviveFollower(player, message.id));
  } else if (message.type === "commandAttack") {
    clearCreativeTargets(player, message.unitIds);
    handleCommandAttack(ownUnits(player, message.unitIds), message.mobId);
  } else if (message.type === "commandAttackHearth") {
    if (!Array.isArray(message.unitIds) || !Number.isInteger(message.tileX) || !Number.isInteger(message.tileY)) return;
    handleCommandAttackHearth(ownUnits(player, message.unitIds), message.tileX, message.tileY);
  } else if (message.type === "commandStance") {
    handleCommandStance(ownUnits(player, message.unitIds), message.stance);
  } else if (message.type === "assignTaskForce") {
    handleAssignTaskForce(message.slot, ownUnits(player, message.unitIds), player.profileKey);
  } else if (message.type === "regimentOrder") {
    handleRegimentOrder(player, message);
  } else if (message.type === "regimentSettings") {
    handleRegimentSettings(player, message);
  } else if (message.type === "exchangeResource") {
    handleExchangeResource(message.from, message.to);
  } else if (message.type === "buyWithGold") {
    handleBuyWithGold(message.item);
  } else if (message.type === "buildingInfo") {
    if (!Number.isInteger(message.tileX) || !Number.isInteger(message.tileY)) return;
    const reply: ServerMessage = {
      type: "buildingInfo",
      tileX: message.tileX,
      tileY: message.tileY,
      info: withModInfo(buildingInfoFor(message.tileX, message.tileY, player), message.tileX, message.tileY),
    };
    socket.send(JSON.stringify(reply));
  } else if (message.type === "prisonAct") {
    const text = player.dead ? "" : prisonAct(player, message.id, message.act);
    if (text) sendTo(player, { type: "event", category: "build", text });
  } else if(message.type==="watchAction"){
    const text=handleWatchAction(player,message);if(text)sendTo(player,{type:"event",category:"build",text});
  } else if (message.type === "animalAction") {
    const text = handleAnimalAction(player, message as unknown as Record<string, unknown>);
    if (text) sendTo(player, { type: "event", category: "build", text });
  } else if (message.type === "upgradeBuilding") {
    if (!Number.isInteger(message.tileX) || !Number.isInteger(message.tileY)) return;
    handleUpgradeBuilding(player, message.tileX, message.tileY);
  } else if (message.type === "repairBuilding") {
    if (!Number.isInteger(message.tileX) || !Number.isInteger(message.tileY)) return;
    handleRepairBuilding(player, message.tileX, message.tileY);
  } else if (message.type === "lootAct") {
    // Q3b.2: the party pack.
    handleLootAct(player, message, withClan(clanOf(player), () => nearOwnStore(player, 3)));
  } else if (message.type === "storeAct") {
    // Worker shops phase B: the store panel (a settlement worker's, or a clan workplace's).
    handleStoreAct(player, message);
  } else if (message.type === "tradeWithSite") {
    if (!Number.isInteger(message.tileX) || !Number.isInteger(message.tileY) || !inBounds(message.tileX, message.tileY)) return;
    // Festivals: market day at the clan's own hall trades with the visiting traders.
    const r = handleMarketTrade(player, message.tileX, message.tileY, message.good, message.qty, message.side)
      ?? handleTradeWithSite(player, siteByNum(ownerAt(tileIndex(message.tileX, message.tileY))), message.good, message.qty, message.side);
    if (!r.ok) sendTo(player, { type: "event", category: "build", text: r.text });
  } else if (message.type === "callToArms" || message.type === "setTax") {
    // Forts phase F: refusals toast the sender only.
    if (!Number.isInteger(message.tileX) || !Number.isInteger(message.tileY) || !inBounds(message.tileX, message.tileY)) return;
    const s = siteByNum(ownerAt(tileIndex(message.tileX, message.tileY)));
    const why = message.type === "setTax" ? handleSetTax(s, message.on) : handleCallToArms(player, s, message);
    if (why) sendTo(player, { type: "event", category: "build", text: why });
  } else if (message.type === "acceptQuest" || message.type === "abandonQuest" || message.type === "deliverQuest") {
    const why = handleQuestMessage(player, message.type, message.questId);
    if (why) sendTo(player, { type: "event", category: "build", text: why });
  } else if (message.type === "wagonCommand") {
    if (!Number.isInteger(message.tileX) || !Number.isInteger(message.tileY) || !inBounds(message.tileX, message.tileY)) return;
    const text = handleWagonCommand(message.tileX, message.tileY, message.cmd, message.dest, message.value);
    if (text) sendTo(player, { type: "event", category: "build", text });
  } else if (message.type === "rebuildKeep") {
    if (!Number.isInteger(message.tileX) || !Number.isInteger(message.tileY)) return;
    handleRebuildKeep(player, message.tileX, message.tileY);
  } else if (message.type === "setGateLock") {
    if (!Number.isInteger(message.tileX) || !Number.isInteger(message.tileY)) return;
    handleSetGateLock(message.tileX, message.tileY, message.lock);
  } else if (message.type === "queueSiege") {
    if (!Number.isInteger(message.tileX) || !Number.isInteger(message.tileY)) return;
    handleQueueSiege(message.tileX, message.tileY, message.kind);
  } else if (message.type === "downed") {
    handleDowned(player, message.act);
  } else if (message.type === "chooseHeir") {
    // Village life phase 5: a dead hero's successor.
    handleChooseHeir(player, message.id);
  } else if (message.type === "trainUnit") {
    // Village life phase 3: train soldiers at a unit building (count: a batch or "max"; cancel: send one home).
    handleTrainUnit(player, message.tileX, message.tileY, message.count, message.cancel);
  } else if (message.type === "callFestival") {
    // Festivals (festivals.ts): refusals and the call toast the sender (the clan hears the call too).
    if (!Number.isInteger(message.tileX) || !Number.isInteger(message.tileY)) return;
    const r = callFestival(player, message.tileX, message.tileY, message.kind, message.hero === true);
    if (!r.ok) sendTo(player, { type: "event", category: "build", text: r.text });
  } else if (message.type === "cook") {
    // Cooking (cooking.ts): cook a dish at a hearth or eat one (in the sender's clan context).
    sendTo(player, { type: "event", category: "build", text: handleCook(player, message.op, message.dish) });
  } else if (message.type === "buySeed") {
    sendTo(player, { type: "event", category: "build", text: handleBuySeed(player, message.tileX, message.tileY, message.item) });
  } else if (message.type === "callVillagers") {
    // Village life phase 4: the levy (people.ts).
    handleCallVillagers(player, message.tileX, message.tileY, message.dismiss);
  } else if (message.type === "queueForge") {
    if (!Number.isInteger(message.tileX) || !Number.isInteger(message.tileY)) return;
    handleQueueForge(message.tileX, message.tileY, message.slot, message.job);
  } else if (message.type === "forgeGear") {
    handleForgeGear(message.slot, message.tier, message.n);
  } else if (message.type === "setForgeAuto") {
    if (!Number.isInteger(message.tileX) || !Number.isInteger(message.tileY)) return;
    handleSetForgeAuto(message.tileX, message.tileY, message.on, message.target);
  } else if (message.type === "setHeroAppearance") {
    handleHeroAppearance(player, message.appearance);
  } else if (message.type === "equipItem") {
    handleEquipItem(player, message.itemId, message.slot, message.heroId);
  } else if (message.type === "unequipItem") {
    handleUnequipItem(player, message.slot, message.heroId);
  } else if (message.type === "takeFromArmoury") {
    handleTakeFromArmoury(player, message.slot, message.tier, message.heroId, message.weaponKind, message.armourPart);
  } else if (message.type === "towns") {
    // The window asks once a second; a snapshot walks every town and trading post, so anything faster is ignored.
    if (Date.now() - (townsAsked.get(player) ?? 0) < 150) return;
    townsAsked.set(player, Date.now());
    sendTo(player, { type: "towns", ...townsSnapshot(player) });
  } else if (message.type === "worldMap") {
    sendWorldMap(player, message.to);
  } else if (message.type === "hostCamp") {
    withClan(clanOf(player), () => handleHostCamp(player, message.do));
    sendWorldMap(player);
  } else if (message.type === "hostForage") {
    withClan(clanOf(player), () => handleForage(player, message.on));
    sendWorldMap(player);
  } else if (message.type === "hostTravel") {
    withClan(clanOf(player), () => handleHostTravel(player, message.to, message.attack));
    sendWorldMap(player);
  } else if (message.type === "townTalk") {
    handleTownTalk(player, message.num, message.act);
    sendTo(player, { type: "towns", ...townsSnapshot(player) });
  } else if (message.type === "boatCrew") {
    handleBoatCrew(player, message.id, message.on);
    if (message.army !== true) sendTo(player, { type: "towns", ...townsSnapshot(player) });
    else sendTo(player, { type: "army", ...armySnapshot(player) });
  } else if (message.type === "boatOrder") {
    (message.ferry === true ? handleBoatFerry : message.trade === true ? handleBoatTrade : handleBoatOrder)(player, message.id, message.to, havens);
    sendTo(player, { type: "towns", ...townsSnapshot(player) });
  } else if (message.type === "townBoat") {
    handleTownBoat(player, message.num, message.kind, message.hire, townProblem);
    sendTo(player, { type: "towns", ...townsSnapshot(player) });
  } else if (message.type === "townHire") {
    handleTownHire(player, message.num, message.slot);
    sendTo(player, { type: "towns", ...townsSnapshot(player) });
  } else if (message.type === "overlay") {
    // Q4.14: asked every two seconds while an overlay is on.
    if (!isOverlayKind(message.kind) || Date.now() - (overlayAsked.get(player) ?? 0) < 150) return;
    overlayAsked.set(player, Date.now());
    sendTo(player, { type: "overlay", overlay: strategyOverlay(message.kind) });
  } else if (message.type === "caravanRoutes") {
    // Q4.6: the strategy view asks every two seconds (client/src/strategy/caravans.ts).
    if (Date.now() - (caravansAsked.get(player) ?? 0) < 150) return;
    caravansAsked.set(player, Date.now());
    sendTo(player, { type: "caravanRoutes", routes: caravanRoutes(player.clan ?? 0) });
  } else if (message.type === "army") {
    // Q4.1 the party screen asks on opening and once a second while open; same guard as the Towns window.
    if (Date.now() - (armyAsked.get(player) ?? 0) < 150) return;
    armyAsked.set(player, Date.now());
    sendTo(player, { type: "army", ...armySnapshot(player) });
  } else if (message.type === "armyGarrison") {
    handleArmyGarrison(player, message.town, message.count);
    sendTo(player, { type: "army", ...armySnapshot(player) });
  } else if (message.type === "armyMarch") {
    handleArmyMarch(player, message.id, message.on);
    sendTo(player, { type: "army", ...armySnapshot(player) });
  } else if (message.type === "modeTipSeen") {
    modeTipSeen(message.tip);
  } else if (message.type === "coach") {
    noteCoach(player, message.what);
  } else if (message.type === "armyOrder") {
    noteCoach(player, "troops");
    handleQuickOrder(player, message.order);
    sendTo(player, { type: "army", ...armySnapshot(player) });
  } else if (message.type === "townDismiss") {
    handleTownDismiss(player, message.id);
    if (message.army) sendTo(player, { type: "army", ...armySnapshot(player) });
    else sendTo(player, { type: "towns", ...townsSnapshot(player) });
  } else if (message.type === "townLogistics") {
    handleTownLogistics(player, message.buy, message.fill, message.caravans);
    if (message.army) sendTo(player, { type: "army", ...armySnapshot(player) });
    else sendTo(player, { type: "towns", ...townsSnapshot(player) });
  } else if (message.type === "townJobs") {
    handleJobTarget(player, message);
    sendTo(player, { type: "towns", ...townsSnapshot(player) });
  } else if (message.type === "townPromote") {
    handleTownPromote(player, message.id, message.to);
    if (message.army) sendTo(player, { type: "army", ...armySnapshot(player) });
    else sendTo(player, { type: "towns", ...townsSnapshot(player) });
  } else if (message.type === "recruitHero") {
    if (!Number.isInteger(message.tx) || !Number.isInteger(message.ty)) return;
    handleRecruitHero(player, message.tx, message.ty, message.class);
  } else if (message.type === "setSpellSlot") {
    handleSetSpellSlot(player, message.slot, message.spellId, message.heroId);
  } else if (message.type === "useTome") {
    handleUseTome(player, message.itemId, message.heroId);
  } else if (message.type === "useRepairKit") {
    handleUseRepairKit(player, message.itemId, message.heroId);
  } else if (message.type === "learnSpell") {
    handleLearnSpell(player, message.spellId, message.tileX, message.tileY);
  } else if (message.type === "castSpell") {
    handleCastSpell(player, message as unknown as Record<string, unknown>);
  } else if (message.type === "setSpellAuto") {
    handleSetSpellAuto(player, message.heroId, message.auto);
  } else if (message.type === "saveGame") {
    void handleSaveGame(player, message.slot);
  } else if (message.type === "loadGame") {
    void handleLoadGame(player, message.slot);
  } else if (message.type === "listSaves") {
    // The answer opens the settings window, so a guest gets an empty list.
    if (!player.isHost) sendTo(player, { type: "saveList", saves: [] });
    else void listSaves().then((saves) => sendTo(player, { type: "saveList", saves }));
  } else if (message.type === "requestChunks") {
    sendChunks(player, message.chunks);
  } else if (message.type === "chronicleSeen") {
    markChronicleSeen(player, message.id);
  } else if (message.type === "tavern") {
    handleTavern(player, message);
  } else if (message.type === "miniGame") {
    handleMiniGame(player, message);
  } else if(message.type === "heroCraft") {
    handlePersonalCraft(player,message.recipe);
  } else if(message.type === "stockWithdraw") {
    handleStockWithdraw(player,message.good,message.amount);
  } else if(message.type==="setStationOrder"){setStationOrder(player,message);
  } else if(message.type==="setTradeOrder"){setTradeOrder(player,message);
  } else if (message.type === "craftItem") {
    handleCraftItem(player, message.recipe);
  } else if (message.type === "prospect") {
    handleProspect(player);
  } else if (message.type === "mineAssault") {
    // Deep mines: the soldiers near this mine go in (mines.ts).
    handleMineAssault(player, message.tileX, message.tileY);
  } else if (message.type === "interact") {
    // Solo hero (herolife.ts): talk / a hotbar tool on the faced tile / gather / work.
    handleInteract(player, message);
  } else if (message.type === "heroTool") {
    handleHeroTool(player, message);
  } else if (message.type === "gatherStop") {
    handleGatherStop(player);
  } else if (message.type === "dialogueChoice") {
    handleDialogueChoice(player, message.choice);
  } else if (message.type === "heroAction") {
    handleHeroAction(player, message.action, message.build, message.good);
  } else if (message.type === "dropGood") {
    handleDropGood(player, message.good, message.qty);
  } else if (message.type === "dropGear") {
    handleDropGear(player, message.itemId);
  } else if (message.type === "pickupGround") {
    handlePickupGround(player, message.id);
  } else if (message.type === "depositGear") {
    handleDepositGear(player, message.itemId, message.all, message.itemIds);
  } else if(message.type==="interiorEdit"){
    handleInteriorEdit(player,message);
  } else if(message.type==="adventureJournal"){
    if(message.op==='get'||message.op==='track'||message.op==='act')handleJournal(player,message.op,message.id);
  } else if(message.type==="interiorTalk"){
    handleInteriorTalk(player,message.id);
  } else if(message.type==="interiorUse"){
    handleInteriorUse(player,message.x,message.y);
  } else if (message.type === "interiorExit") {
    handleInteriorExit(player);
  } else if (message.type === "resync") {
    if (player.delta) player.delta.keyframe = true;
  }
}

// Minimap enemy dots: every enemy unit the player's snapshot leaves out (big worlds cull mobs to near the player /
// camera; COLD chunks park garrisons; far raids and warbands have no bodies yet) as unique tile indices, at most once
// a second and only when changed (resent every 5 s). Neutral settlement guards, site workers and sleeping creative
// neutrals are not enemies; wildlife is never a mob.
const minimapDotsSent = new WeakMap<Player, { at: number; key: string; sentAt: number }>();
function minimapEnemy(m: Mob): boolean {
  if (m.hp <= 0 || m.siteWorker || isSleepingNeutral(m) || (m.isDeserter && !m.deserterActive)) return false;
  if (m.kind === "townGuard" || m.kind === "townArcher" || m.kind === "townKnight") return !!(m.siteId && sites.get(m.siteId)?.provoked);
  return !m.kind.startsWith("town");
}
function minimapDotsFor(player: Player, inSnapshot: ((x: number, y: number) => boolean) | null): string | null {
  const now = Date.now();
  const last = minimapDotsSent.get(player);
  if (last && now - last.at < 1000) return null;
  const W = state.WORLD_TILES_X;
  const out = new Set<number>();
  const add = (tx: number, ty: number) => { if (inBounds(tx, ty)) out.add(ty * W + tx); };
  if (inSnapshot) for (const m of mobs.values()) if (!inSnapshot(m.x, m.y) && minimapEnemy(m)) add(Math.floor(m.x / TILE_SIZE), Math.floor(m.y / TILE_SIZE));
  for (const m of parkedMobs.values()) if (minimapEnemy(m)) add(Math.floor(m.x / TILE_SIZE), Math.floor(m.y / TILE_SIZE));
  for (const r of abstractRaids.values()) add(Math.floor(r.x), Math.floor(r.y));
  for (const w of warbands.values()) {
    if (w.fromSite) continue; // Q3.8: a town's own soldiers are no enemy dot
    const at = w.materialised ? undefined : w.route[Math.min(w.route.length - 1, Math.floor(w.idx))];
    if (at) add(at.x, at.y);
  }
  const key = JSON.stringify(Array.from(out));
  const resend = !last || key !== last.key || now - last.sentAt >= 5000;
  minimapDotsSent.set(player, { at: now, key, sentAt: resend ? now : last.sentAt });
  return resend ? key : null;
}

startLlm();

// One tick per 1000 / TICK_RATE ms of real time. setInterval cannot do that on Windows: it rounds 50 ms up to the 15.6 ms
// system timer (62.5 ms, 16 ticks a second), so the loop works out how many ticks are due and catches up a late one.
// netTick numbers them on the wall clock, so the client can place each snapshot on a timeline (interpolation buffer)
// however late it arrived.
const NET_TICK_MS = 1000 / TICK_RATE;
// Further behind than this (a world load, a suspended laptop): the missed ticks are skipped, not run in a burst.
const MAX_CATCH_UP_TICKS = 4;
const netTickT0 = performance.now();
let netTick = 0;
function tickLoop() {
  const due = Math.floor((performance.now() - netTickT0) / NET_TICK_MS);
  if (due > netTick) {
    netTick = due - netTick > MAX_CATCH_UP_TICKS ? due : netTick + 1;
    try {
      serverTick();
    } finally {
      scheduleTick();
    }
    return;
  }
  scheduleTick();
}
function scheduleTick() {
  const wait = netTickT0 + (netTick + 1) * NET_TICK_MS - performance.now();
  // Already due: after the waiting messages, not before them.
  if (wait <= 0) setImmediate(tickLoop);
  else setTimeout(tickLoop, Math.ceil(wait));
}
if (!REPLAY) scheduleTick();

// The settlements' counts; in a big battle kept for a few ticks while the Town Centers are the same ones.
const STATS_KEEP_TICKS = 5;
let statsKept: { tick: number; centres: unknown[]; levels: string; stats: ReturnType<typeof settlementStatsAll> } | undefined;
function settlementStatsFor(big: boolean) {
  if (!big) { statsKept = undefined; return settlementStatsAll(); }
  const tcs = state.townCenters, levels = tcs.map((t) => `${t.clan ?? 0}:${t.level}`).join();
  if (!statsKept || netTick - statsKept.tick >= STATS_KEEP_TICKS || statsKept.levels !== levels || tcs.some((t, i) => t !== statsKept!.centres[i]))
    statsKept = { tick: netTick, centres: [...tcs], levels, stats: settlementStatsAll() };
  return statsKept.stats;
}

let emptyWorld = false;
escortHooks.afloat = (p) => !!boatOfHero(p);
function serverTick() {
  // Loading screen: no ticks while a world is being made or loaded; then the messages that waited.
  if (worldBusy()) return;
  if (deferred.length) drainDeferred();
  if (worldBusy()) return;
  // Q4.5: the world stands still while nobody is connected (no steps, nobody to send a snapshot to); the first to join
  // finds it as it was left. An autosave that fell due with the last step is still written.
  if (players.size === 0) {
    if (!emptyWorld && state.anyPlayerSinceBoot) console.log("[world] nobody connected: paused");
    emptyWorld = true;
    runDueAutosave();
    return;
  }
  if (emptyWorld && state.anyPlayerSinceBoot) console.log("[world] running");
  emptyWorld = false;
  const tickStart = TEST_HOOKS ? performance.now() : 0;
  // Strategy mode phase 5: time scale (see timeScale). Paused / loading: no steps, snapshots every tick.
  let stepped = false;
  checkMiniSessions();
  if (!state.isPaused && !state.simHeldForLoad) {
    state.simAccum += state.timeScale;
    while (state.simAccum >= 1) {
      stepSimulation();
      recordStep();
      state.simAccum -= 1;
      stepped = true;
    }
  }
  runDueAutosave();
  state.enemyRegimentTick++;
  // Slow motion: nothing moved this tick, so no snapshot (the client interpolates across the gap).
  if (!stepped && !state.isPaused && !state.simHeldForLoad) {
    updateVision();
    flushExplored();
    return;
  }

  // Outside the pause gate so a player joining mid-pause still gets their surroundings.
  lapReset();
  updateVision();
  flushExplored();

  const night = isNightNow();
  forEachClan(() => pruneTaskForces());
  const calendarNowSnap = calendarSnapshot();
  // Winter: the per-clan fuel / clothes summary (seasons on only).
  const winterNow = !state.seasonsOff;

  // Clans: the world part of the snapshot is built once; the clan part (stock, population, army, goals,
  // ...) once per clan, under that clan's context. One clan: one snapshot, as before.
  // Battle engine phase 7 (snapshot LOD), from BIG_BATTLE_SNAPSHOT_UNITS soldiers / mobs on the map: positions, mob hp
  // and effect points go out rounded to 0.1 px, a false `sheltered` is left out (~20% of a 1000 vs 1000 snapshot), and
  // regiment cards and settlement counts are made anew a few times a second. Smaller games are sent exactly as before.
  const big = colonists.size + mobs.size > BIG_BATTLE_SNAPSHOT_UNITS;
  const statsByClan = settlementStatsFor(big);
  const playersNow = Array.from(players.values(), (p): PlayerSnapshot => ({
    id: p.id,
    x: p.x,
    y: p.y,
    color: p.color,
    hp: p.hp,
    maxHp: playerMaxHp(p),
    visual: playerVisual(p),
    ...(playerCombatLive(p)?{combat:playerCombatLive(p)}:{}),
    ...(playerStamina(p)?{stamina:playerStamina(p)}:{}),
    dead: p.dead,
    ...(p.onRoad ? { road: true } : {}),
    ...(p.clan ? { clan: p.clan } : {}),
    ...(p.downed ? { downed: downedSnapshot(p) } : {}),
    ...(p.dead && p.heirPending ? { heirs: heirChoicesFor(p) } : {}),
    ...(p.dead && !p.downed && reignGoal() ? { reign: reignGoal()! } : {}),
    ...(p.interior ? { inside: playerInside(p) } : {}),
    ...(isMounted(p) ? { mounted: true } : {}),
    ...(boatOfHero(p) && !boatOfHero(p)!.fight ? { afloat: true } : {}),
    ...(p.inputSeq !== undefined ? { seq: p.inputSeq, sa: Math.max(-150, Math.min(150, Math.round(netTickT0 + netTick * NET_TICK_MS - (p.inputRecvAt ?? 0)))) } : {}),
    // Prediction speed only while walking in the open world (interior movement has its own rules).
    ...(p.moveSpeed && !p.interior && !p.dead ? { spd: Math.round(p.moveSpeed * 10) / 10 } : {}),
    ...partySnapshot(p),
    ...troopsWith(p),
  }));
  const q = big ? (v: number) => Math.round(v * 10) / 10 : (v: number) => v;
  const colonistsNow = colonistRows(big);
  const mobsNow = mobRows(big);
  const world = {
    readyFarmPlots: farmPlotIndices("harvesting"),
    sownFarmPlots: farmPlotIndices("sown"),
    fallowFarmPlots: farmPlotIndices("fallow"),
    wildlife: wildlifeForSnapshot(),
    buildingLevels: buildingLevelsForSnapshot(),
    towers: towerTiles(),
    farmStages: farmStagesForSnapshot(),
    constructionSites: constructionSitesForSnapshot(),
    damagedBuildings: damagedBuildingsForSnapshot(),
    hearths: hearthsForSnapshot(),
    forgeBusy: forgeBusyForSnapshot(),
    gates: gatesForSnapshot(),
    bound: [...boundForSnapshot(), ...freedForSnapshot()],
  };
  const clanSnapshot = (): ServerMessage => {
    const settlementStatsNow = statsByClan.get(state.clan.id) ?? [];
    const ownTownCenters = clanTownCenters();
    const raidForecast = raidForecastNow(state.clan.id);
    return {
      type: "snapshot",
      tick: netTick,
      players: playersNow,
      colonists: colonistsNow,
      mobs: mobsNow,
      wood: state.stock.wood,
      iron: state.stock.iron,
      rock: state.stock.rock,
      grain: state.stock.grain,
      meat: state.stock.meat,
      fruit: state.stock.fruit,
      wool: state.stock.wool,
      cotton: state.stock.cotton,
      clothes: state.stock.clothes,
      tools: state.stock.tools,
      luxuryItems: state.stock.luxuryItems,
      gold: state.stock.gold,
      alcohol: state.stock.alcohol,
      happiness: state.colonyHappiness,
      marketBuilt: state.marketBuilt,
      goldShopBuilt: state.goldShopBuilt,
      isNight: night,
      cycleProgress: (state.cycleTick % GAME_DAY_TICKS) / GAME_DAY_TICKS,
      // Gap closure G4: today's seasonal daylight share (the sundial redraws its day / night arcs on a change).
      dayFraction: dayTicksAt() / GAME_DAY_TICKS,
      calendar: calendarNowSnap,
      foodDays: foodSnapshot(),
      ...(winterNow ? { winter: winterSnapshot(), agri: agriSnapshot() } : {}),
      ...(raidForecast ? { raidForecast } : {}),
      ...(state.progress.bloodRaid?{bloodTheme:state.progress.bloodRaid.theme,bloodBanner:state.progress.bloodRaid.banner}:{}),
      threat: threatSnapshot(),
      isPaused: state.isPaused,
      ...(state.pausedBy ? { pausedBy: state.pausedBy } : {}),
      timeScale: state.timeScale,
      ...(state.timeScaleBy ? { timeScaleBy: state.timeScaleBy } : {}),
      ...(state.pendingFalls.length ? { falls: state.pendingFalls } : {}),
      effects: big ? state.pendingEffects.map((e) => ({ ...e, fromX: q(e.fromX), fromY: q(e.fromY), toX: q(e.toX), toY: q(e.toY) })) : state.pendingEffects,
      // The clan's first standing Town Center (the starting one unless it fell); townCenters has them all.
      townCenterHp: ownTownCenters[0] ? Math.max(0, ownTownCenters[0].hp) : 0,
      townCenterMaxHp: townCenterMaxHp(ownTownCenters[0]?.level ?? 1),
      population: civilianPopulationUsed(),
      populationCap: settlementStatsNow.reduce((n, st) => n + st.cap, 0),
      people: peopleSnapshot(),
      progression: progressionSnapshot(),
      taskForces: taskForcesForSnapshot(),
      armyRegiments: armyRegimentsForSnapshot(big),
      orderGroups: orderGroupsForSnapshot(),
      readyFarmPlots: world.readyFarmPlots,
      sownFarmPlots: world.sownFarmPlots,
      fallowFarmPlots: world.fallowFarmPlots,
      wildlife: world.wildlife,
      bound: world.bound,
      gravestones: gravestones.map((g) => (g.gear?.length || g.carcass ? { x: g.x, y: g.y, variant: g.variant, loot: g.gear?.length ? 1 as const : 2 as const } : { x: g.x, y: g.y, variant: g.variant })), // Q3b.1: body gear stays server-side (Q3b.2: `loot` marks a body to loot)
      difficulty: state.difficulty,
      buildingLevels: world.buildingLevels,
      ...(world.towers.length ? { towers: world.towers } : {}),
      farmStages: world.farmStages,
      constructionSites: world.constructionSites,
      damagedBuildings: world.damagedBuildings,
      hearths: world.hearths,
      equipment: state.equipment,
      forgeBusy: world.forgeBusy,
      townCenters: ownTownCenters.map(
        (tc, i): TownCenterSnapshot => ({
          ...(tc.name ? { name: tc.name } : {}),
          x: tc.x,
          y: tc.y,
          level: tc.level,
          hp: Math.max(0, tc.hp),
          maxHp: townCenterMaxHp(tc.level),
          population: settlementStatsNow[i].used,
          populationCap: settlementStatsNow[i].cap,
          populationTierCap: settlementStatsNow[i].tierCap,
          populationKeepBonus: settlementStatsNow[i].keepBonus,
          troops: settlementStatsNow[i].troops,
        })
      ),
      goal: state.goalSnapshot,
      gates: world.gates,
      respawn: respawnWindowSnapshot(),
      ...(state.creative ? { creative: { allowAttack: state.creativeAllowAttack, unlockAll: state.creativeUnlockAll } } : {}),
      ...(clans.length > 1 ? { clanId: state.clan.id, clans: clansNow } : {}),
    };
  };
  const clansNow = clans.length > 1 ? clans.map((c) => ({ id: c.id, name: c.name, color: c.color })) : [];
  const snapshots = clans.length === 1 ? [clanSnapshot()] : clans.map((c) => withClan(c, clanSnapshot));
  state.pendingEffects = [];
  state.pendingFalls = [];

  // Small/medium worlds send everyone the same payload. On big worlds each player only gets the mobs and
  // wildlife within view distance + margin (their camera never shows more), keeping snapshots small.
  const cull = state.WORLD_TILES_X > SNAPSHOT_CULL_MIN_WORLD;
  // Built on first use: delta connections (snapshotDelta.ts) never need the full JSON.
  const sharedPayloads: string[] = [];
  const sharedPayload = (clan: number) => {
    const i = snapshots[clan] ? clan : 0;
    return (sharedPayloads[i] ??= JSON.stringify(snapshots[i]));
  };
  if (Array.from(players.values()).some((p) => p.delta)) {
    pruneDeltaNums(colonists, mobs);
    resetDeltaJsonCache();
  }
  // Strategy mode phase 5: enemy summaries for strategy-mode players, on the first broadcast once due.
  let enemyJson: string | null = null;
  if (state.enemyRegimentTick >= ENEMY_REGIMENT_REFRESH_TICKS && Array.from(players.values()).some((p) => p.view)) {
    state.enemyRegimentTick = 0;
    enemyJson = JSON.stringify(enemyRegimentsNow());
  }
  let clanTilesJson: string | null = null;
  for (const player of players.values()) {
    if (player.socket.readyState === player.socket.OPEN) {
      const snapshot = snapshots[player.clan] ?? snapshots[0];
      let culled = snapshot;
      if (snapshot.type === "snapshot" && cull) {
        const limit = SNAPSHOT_VIEW_TILES * TILE_SIZE;
        const view = player.view;
        const near = (x: number, y: number) =>
          (Math.abs(x - player.x) < limit && Math.abs(y - player.y) < limit) ||
          (!!view && Math.abs(x - view.x) < view.halfW && Math.abs(y - view.y) < view.halfH);
        const wl: number[] = [];
        for (let i = 0; i < snapshot.wildlife.length; i += WILDLIFE_SNAPSHOT_STRIDE) {
          if (near(snapshot.wildlife[i + 2], snapshot.wildlife[i + 3])) wl.push(...snapshot.wildlife.slice(i, i + WILDLIFE_SNAPSHOT_STRIDE));
        }
        culled = { ...snapshot, mobs: snapshot.mobs.filter((m) => near(m.x, m.y)), wildlife: wl };
      }
      let payload =
        player.delta && culled.type === "snapshot" ? encodeDeltaSnapshot(player.delta, culled)
        : culled !== snapshot ? JSON.stringify(culled)
        : sharedPayload(player.clan);
      if (enemyJson !== null && player.view) payload = payload.slice(0, -1) + ',"enemyRegiments":' + enemyJson + "}";
      if (snapshot.type === "snapshot" && player.siteTilesVersion !== state.ownerVersion) {
        player.siteTilesVersion = state.ownerVersion;
        payload = payload.slice(0, -1) + ',"siteTiles":' + JSON.stringify(Array.from(tileOwner).flat()) + ',"sites":' + JSON.stringify(sitesForSnapshot()) + "}";
      }
      // Forts phase D: this player's clan's relations, resent when any relation changed.
      if (snapshot.type === "snapshot" && player.relationsVersion !== state.relationsVersion) {
        player.relationsVersion = state.relationsVersion;
        payload = payload.slice(0, -1) + ',"relations":' + JSON.stringify(relationsForSnapshot(player.clan)) + "}";
      }
      // Forts phase D2: this player's clan's quests, resent when one changed and once a second (time left).
      if (snapshot.type === "snapshot" && (player.questsVersion !== questsVersion ||
          (hasQuestsFor(player.clan) && Math.abs(state.cycleTick - (player.questsSentTick ?? 0)) >= TICK_RATE))) {
        player.questsVersion = questsVersion;
        player.questsSentTick = state.cycleTick;
        payload = payload.slice(0, -1) + ',"quests":' + JSON.stringify(questsForSnapshot(player.clan)) + "}";
      }
      // Modular building phase 3: the clan's zones, crops and loose goods, resent when they changed.
      if (snapshot.type === "snapshot") {
        const zonesJson = zonesPayloadFor(player);
        if (zonesJson !== null) payload = payload.slice(0, -1) + ',"zones":' + zonesJson + "}";
      }
      // Stardew phase 5d: animals outdoors (near the player on big worlds) and the clan's house need flags.
      if (snapshot.type === "snapshot") {
        const limit = SNAPSHOT_VIEW_TILES * TILE_SIZE;
        const view = player.view;
        const nearFn = cull
          ? (x: number, y: number) => (Math.abs(x - player.x) < limit && Math.abs(y - player.y) < limit) || (!!view && Math.abs(x - view.x) < view.halfW && Math.abs(y - view.y) < view.halfH)
          : null;
        const lj = livestockPayloadFor(player, nearFn);
        if (lj !== null) payload = payload.slice(0, -1) + ',"livestock":' + lj + "}";
        // Q4c.3 boats near the player, when they moved or changed.
        const bj = JSON.stringify([...boatsPayloadFor(nearFn), ...piratesPayloadFor(nearFn)]);
        if (bj !== (player.boatsSent ?? "[]")) {
          player.boatsSent = bj;
          payload = payload.slice(0, -1) + ',"boats":' + bj + "}";
        }
        const sj = JSON.stringify(beastsPayloadFor(nearFn));
        if (sj !== (player.beastsSent ?? "[]")) {
          player.beastsSent = sj;
          payload = payload.slice(0, -1) + ',"beasts":' + sj + "}";
        }
        const dots = minimapDotsFor(player, nearFn);
        if (dots !== null) payload = payload.slice(0, -1) + ',"enemyDots":' + dots + "}";
        // Inventory 2026-11-26: dropped stacks near the player, only when that list changed.
        const gj = groundPayloadFor(player);
        if (gj !== null) payload = payload.slice(0, -1) + ',"ground":' + gj + "}";
        // Festivals: the clan's running festival and its props, only when it changed.
        const fj = festivalPayloadFor(player);
        if (fj !== null) payload = payload.slice(0, -1) + ',"festival":' + fj + "}";
      }
      // Clans: every player building's clan (CLAN_TILE_SNAPSHOT_STRIDE), resent when it changed.
      if (clans.length > 1 && player.clanTilesVersion !== state.clanTilesVersion) {
        player.clanTilesVersion = state.clanTilesVersion;
        clanTilesJson ??= JSON.stringify(clanTilesForSnapshot());
        payload = payload.slice(0, -1) + ',"clanTiles":' + clanTilesJson + "}";
      }
      player.socket.send(withPlayerLife(withPlayerHeroes(withPlayerProfile(withPlayerFights(payload, player), player), player), player));
    }
  }
  lap("snapshot");
  if (TEST_HOOKS) {
    tickDurationsMs.push(performance.now() - tickStart);
    if (tickDurationsMs.length > TICK_DURATION_SAMPLES) tickDurationsMs.shift();
  }
}

// COLONY_REPLAY: play a recorded game again instead of waiting for players (recording.ts), then stop.
if (REPLAY) {
  const same = await replay({
    join: (guest) => acceptConnection(silentSocket(), { url: guest.url, headers: { host: "localhost" }, socket: { remoteAddress: "127.0.0.1" } } as IncomingMessage, guest.id),
    leave: leaveGame,
    message: (player, message) => safeDispatch(player, message as ClientMessage),
    load: loadForReplay,
    // As serverTick does around a step, without the snapshots.
    step: () => { stepSimulation(); updateVision(); flushExplored(); forEachClan(() => pruneTaskForces()); },
  });
  process.exit(same ? 0 : 1);
}
// A connection nobody listens on.
function silentSocket(): WebSocket {
  const socket = new EventEmitter() as unknown as WebSocket;
  return Object.assign(socket, { OPEN: 1, readyState: 1, send() {}, ping() {}, close() {}, terminate() {} });
}
