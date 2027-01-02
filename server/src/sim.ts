import { updatePrisons } from "./prison.js";
import { updateCaptives } from "./captives.js";
import { updateClearings } from "./clearing.js";
import { autosolved, updateAutosolve } from "./autosolve.js";
import { takeMiniEffect } from "./minigames/save.js";
import { biomeSpeedMultiplier, roadSpeedMultiplier } from "./groundSpeed.js";
import { updateSoldierDrill } from "./soldierLevels.js";
import { planHomeDawn } from "./zones.js";
import { draftDawn } from "./draft.js";
import { townWagesDawn } from "./townRecruit.js";
import { troopMealsDawn } from "./troopMeals.js";
import { updateMoods } from "./moods.js";
import { stepSteward } from "./steward.js";
import { rides, sailHero, stepSailing } from "./sailing.js";
import { stepPirates } from "./seaFight.js";
import { stepStorms } from "./seaPerils.js";
import { stepSeaBeasts } from "./seaBeasts.js";
import { crewsDawn } from "./crews.js";
import { stepFerries } from "./ferries.js";
import { stepBarges } from "./barges.js";
import { stepBoats } from "./ports.js";
import { stepHostCamps } from "./hostCamps.js";
import { stepForage } from "./forage.js";
import { stepSupplyCaravans } from "./supplyCaravans.js";
import { recruitDawn } from "./recruit/talk.js";
import { adviseRaidEdge } from "./raidStrategy.js";
import {stepPartyLife} from './partyLife.js';
import { updateVisitor, updateVisitors } from "./visitors.js";
import { updateTaverns } from "./taverns.js";
import { updateNewcomer, updateNewcomers } from "./newcomers.js";
import {conversationHeld,pruneConversations} from './conversationHold.js';
import {stepCompanions} from "./companions.js";
import {stepFollowersInside,removeFollower,knockedOutFollowers,stepArmyMarch} from "./followers.js";
import { stepPlayerCombat, combatMotion } from "./playerCombat.js";
import { heroLed, stepHeroOrders } from "./heroOrders.js";
import { updatePeacefulGuard } from "./townLife.js";
// sim.ts: One simulation tick (stepSimulation: everything the pause freezes); index.ts's tick loop and the fastForward test hook run it.
// Split out of index.ts (ROADMAP "Server module split"); behaviour unchanged.
import { updateAnimals } from "./animals.js";
import { topUpCreative } from "./creative.js";
import { updatePrisonerWalkUp } from "./hearths.js";
import { TICK_RATE, PLAYER_SPEED, PLAYER_HALF_SIZE } from "@colony/shared/protocol";
import {
  FIGHT_SCAN_TICKS, LUMBERJACK_TREE_INTERVAL_TICKS,
  TREE_RESPAWN_INTERVAL_TICKS, dt, GAME_DAY_TICKS, AUTOSAVE_INTERVAL_TICKS,
} from "./constants.js";
import { clans, colonists, lap, lapReset, mobs, players, state, tileOwner } from "./state.js";
import { mobFrozenByStreaming, updateChunkStates, warmMobStride } from "./chunks.js";
import { updateAbstractWorld } from "./abstract.js";
import { clamp, isNightNow, siteNumber, dayIndexAt, dayTicksFor } from "./tiles.js";
import { separateBodies, collidesAt, unstuckSpot } from "./pathfinding.js";
import { tryGrowTree, tryGrowTreesNearLumberjackPosts, updateFarmPlots } from "./economy.js";
import { checkBossSightings } from "./worldgen.js";
import { updateForageRegrow, updateWildlife, updateWildlifeRespawn } from "./wildlife.js";
import {
  applyDailyFoodConsumption, applyMoraleCheck, checkWardStoneLapses, computeColonyHappiness, processRespawnQueue,
  respawnWindowAt, updateColonist, updateWardPriestPresence,
} from "./colonists.js";
import { updateSquadMarch } from "./units.js";
import {
  damagePlayer, pruneSlotClaims, respawnDeadPlayers, updateGates, updateTowers, withHostileMover,
} from "./combat.js";
import { updateSiegeWorkshops } from "./siege.js";
import { updateMob } from "./mobs.js";
import { updateSites, updateSiteWorker } from "./sites.js";
import { updateConstructionSites } from "./construction.js";
import { updatePlayerMorale, updateRegiments } from "./tactics.js";
import { updateTavernTip } from "./tavernTip.js";
import { updateBattles } from "./battleSize.js";
import { earlyRaidersGoHome, nightlyRaidActive, raidTargetExists, raidsOnDay, spawnRaid, updateRaidGroups } from "./raids.js";
import { directorDawn, updateDirector } from "./director.js";
import { evaluateGoals } from "./goals.js";
import { heroProfileOf, updateForges, updateGearPickup, updateHeroRecruits } from "./heroes.js";
import { spellBuffSpeedMult, updateSpellStatuses } from "./spells.js";
import { updateOrderGroups } from "./orders.js";
import { stepGarrisons } from "./garrison.js";
import { stepDowned } from "./downed.js";
import { stepHostTravel } from "./hostTravel.js";
import { treatiesDawn } from "./treaties.js";
import { holdDawnForClan } from "./conquest.js";
import { lookouts, raidSpottedTick } from "./foresight.js";
import { updateBattleBrains, updateFormationMarch } from "./battle.js";
import { broadcastEvent, scanFights } from "./net.js";
import { clanTownCenters, enterClan, forEachClan, resetClan } from "./clans.js";
import { settlementsDawn } from "./diplomacy.js";
import { favourDawn, reinforceDawn } from "./consequences.js";
import { strifeDawn } from "./strife.js";
import { updateQuests } from "./quests.js";
import { updateWagons } from "./wagons.js";
import { updateVassals, vassalsDawn } from "./vassals.js";
import { spawnCampRaids, stepWarbandMobs, townWarbandsDawn, updateWarbands, warbandsDawn } from "./warbands.js";
import { updateThreat } from "./threat.js";
import { updateProwlers } from "./prowlers.js";
import { updateCrier } from "./crier.js";
import { updateFamily } from "./family.js";
import { assignHomes, heirOrderNames, peopleDawn, updateAging, updateTraining, updateVillageLevy } from "./people.js";
import { dropLostStationJobs, updateProspecting, updateWorkerXp } from "./progression.js";
import { updateStatPractice } from "./personStats.js";
import { rolesDawn } from "./companionRoles.js";
import { updateRooms } from "./structures.js";
import { updateZones } from "./zones.js";
import { updateCalendar } from "./calendar.js";
import { updateWorkAssignments } from "./work.js";
import { roundsDawn, updateRounds } from "./rounds.js";
import { promisesDue, tidingsDawn } from "./tidings.js";
import { townNewsDawn } from "./townNews.js";
import { updateRunners } from "./runners.js";
import { crierAnnounce } from "./crier.js";
import { settlePromise } from "./conversation.js";
import { heroSpeedMult, spawnSoloScout, updateHeroLife } from "./herolife.js";
import { stepInteriorMovement, tryEnterAtDoor, updateInteriors } from "./interiors.js";
import { minesDawn, updateMines } from "./mines.js";
import { updateWinter } from "./winter.js";
import { updateWhiteWater } from "./wading.js";
import { updateGroundItems } from "./groundItems.js";
import { pruneBodiesAtDawn, updateSpoils } from "./spoils.js";
import { updateVillage, villageDawn } from "./village.js";
import { courtDawn, updateCourt } from "./court.js";
import { updateCrusade } from "./crusade.js";
import { festivalsDawn, updateFestivals } from "./festivals.js";

// Q7b.32: the watch caught the raiders' scout: they lose their way, and the clan's raid is put off for a day.
export function raidPutOff(): boolean {
  if (!takeMiniEffect("raidDelay")) return false;
  broadcastEvent("raid", "No raid gathers: the raiders wait for a scout who is sitting in your watch house");
  return true;
}
import "./groupTactics/index.js"; // tells tactics.ts which tactics there are

// One simulation tick (everything the pause freezes). The testHook "fastForward" runs it in a loop.
const HAPPINESS_EVERY_TICKS = 5;

export function stepSimulation() {
  lapReset();
  state.cycleTick++;
  pruneConversations();
  // World streaming phase 2: ACTIVE / WARM / COLD chunks (re-classified once a second).
  updateChunkStates();
  // Phase 3: park / wake COLD chunks' mobs, animals and regrowth after each re-classification.
  updateAbstractWorld();
  const nightNow = isNightNow();

  if (!nightNow && state.wasNight) {
    // Q3b.2: bodies still holding gear stay to be looted (spoils.ts); every other grave goes at dawn.
    pruneBodiesAtDawn();
    broadcastEvent("dawn", state.townCenters.length ? "Dawn breaks — the colony survived the night" : "Dawn breaks");
    // Clans: each clan feeds its own colonists from its own stock, and its own soldiers may desert.
    forEachClan(() => {
      directorDawn(Math.floor(state.cycleTick / GAME_DAY_TICKS));
      earlyRaidersGoHome();
      planHomeDawn();
      draftDawn();
      void adviseRaidEdge(Math.floor(state.cycleTick / GAME_DAY_TICKS)).catch(() => {});
      const laidUp = new Set(knockedOutFollowers().map((c) => c.id));
      for (const id of recruitDawn(state.clan.id, Math.floor(state.cycleTick / GAME_DAY_TICKS), (text) => broadcastEvent("build", text), (id) => laidUp.has(id))) removeFollower(id);
      townWagesDawn(state.clan.id);
      troopMealsDawn();
      applyDailyFoodConsumption();
      crewsDawn();
      applyMoraleCheck();
      rolesDawn();
    });
    // Village life phase 2: homes, births, immigrants.
    peopleDawn();
    roundsDawn();
    // One camp call per clan per dawn, so a first dawn near several camps is not a stream of them.
    for (const t of tidingsDawn(clans.map((c) => c.id)).filter((t, i, all) => all.findIndex((o) => o.clan === t.clan) === i)) crierAnnounce(t.clan, "threat", t.what, { key: t.key });
    // Hunger, cold, homes, wolves and quarrels: opened or ended before the promises on them are settled.
    townNewsDawn(clans.map((c) => c.id));
    promisesDue(settlePromise);
    // Village people: opinion drift, leaving, new requests.
    villageDawn();
    // Holding court: reputation fades, old moods and deaths are forgotten.
    courtDawn();
    // Festivals: old moods are forgotten.
    festivalsDawn();
    // Forts phase D: settlement production / consumption and relation drift.
    settlementsDawn();
    // Towns you treated well send traders and settlers; thinned hostile forts call for help.
    forEachClan(() => favourDawn(Math.floor(state.cycleTick / GAME_DAY_TICKS)));
    void reinforceDawn().catch(() => {});
    // Forts phase F: fealty at relation 100, breakaways, tribute.
    vassalsDawn();
    // Q4.10: tribute paid to towns, wars going on.
    treatiesDawn();
    // Q4.11: towns taken lately must be held.
    forEachClan(() => holdDawnForClan());
    // Forts phase G: a wandering warband now and then.
    warbandsDawn();
    townWarbandsDawn();
    // Deep mines: props wear (cave-ins), floods, nests returning to deep shafts.
    minesDawn();
    // World streaming phase 5: abstract camp / settlement strife out of sight.
    strifeDawn();
    state.autosaveDue = true;
  }
  if (state.cycleTick > 0 && state.cycleTick % AUTOSAVE_INTERVAL_TICKS === 0) state.autosaveDue = true;

  if (nightNow && !state.wasNight) {
    broadcastEvent("night", "Night falls");
    // Village life phase 4: beds for anyone who arrived since dawn, before they walk home to them.
    forEachClan(() => assignHomes());
  }
  state.wasNight = nightNow;
  // Stardew phase 5b: a new calendar day (watering resets, the first frost of winter).
  updateCalendar();
  // Winter: who is out in the cold, wardrobes refilled from the stores (once a second; nothing with seasons off).
  updateWinter();

  // Forts phase D2: settlement quests (expiry, defend results at dawn, the posting scan).
  updateQuests();
  // Village people: greetings, avoiding / joining the hero, request progress (once a second).
  updateVillage();
  // Holding court: cases lapse, new cases arise every few days (once a second).
  updateCourt();
  updateCrusade();
  // Festivals: running festivals end on time (once a second).
  updateFestivals();
  // Difficulty scaling: each clan's power re-read and its threat stepped (once a second).
  updateThreat();
  // Town crier: the dusk forecast + news digest, the dawn raid outcome, threat changes, the next waiting call.
  updateCrier();
  // Q4.16: fallen heroes rise, are freed or bleed out (once a second).
  stepDowned();
  // Q4b.2: hosts on the world map move on and arrive.
  stepHostTravel();
  // Q4b.7: supply caravans leave, arrive or are raided.
  stepSupplyCaravans();
  // Q4b.8: foragers out for the pack.
  stepForage();
  // Q4b.9: temporary camps.
  stepHostCamps();
  // Q4c.2: hired boats go back when their time is up.
  stepBoats();
  stepBarges();
  // Q4b.4: the steward runs the town while the host is away.
  stepSteward();
  updateTavernTip();

  // Clans: with several clans each clan's happiness is recomputed once a second (one map scan per clan).
  // Perf: a slow-moving score; 4 Hz is plenty (was every tick, a full map scan).
  if (clans.length === 1) { if (state.cycleTick % HAPPINESS_EVERY_TICKS === 0 || state.colonyHappiness === undefined) state.colonyHappiness = computeColonyHappiness(); }
  else if (state.cycleTick % TICK_RATE === 0) forEachClan((clan) => (clan.colonyHappiness = computeColonyHappiness()));

  const dayIndex = dayIndexAt(state.cycleTick);
  // Gap closure G4: midday of today's seasonal daylight (= RAID_SPAWN_CYCLE_TICK with seasons off).
  const raidTick = Math.floor(dayTicksFor(dayIndex) / 2);
  // Q4.15: a clan with lookouts spots its raid gathering before midday (once a second).
  const phase = state.cycleTick % GAME_DAY_TICKS;
  if (!nightNow && phase < raidTick && phase % TICK_RATE === 0 && state.raidSpawnedForDay !== dayIndex && !state.testRaidsDisabled) {
    forEachClan((clan) => {
      if (raidsOnDay(dayIndex) === 0 || clan.progress.raidDay === dayIndex || clanTownCenters().length === 0 || phase < raidSpottedTick(raidTick)) return;
      if (!raidTargetExists() || nightlyRaidActive(clan.id)) return;
      clan.progress.raidDay = dayIndex;
      if (raidPutOff()) return;
      const { towers } = lookouts();
      broadcastEvent("raid", `${towers ? "The watchtower" : "Your scouts"} spotted raiders gathering, ${Math.round((raidTick - phase) / TICK_RATE)} s before anyone else would have`);
      for (let n = raidsOnDay(dayIndex); n > 0; n--) spawnRaid(dayIndex);
    });
  }
  if (!nightNow && state.cycleTick % GAME_DAY_TICKS >= raidTick && state.raidSpawnedForDay !== dayIndex) {
    state.raidSpawnedForDay = dayIndex;
    // With raids switched off by a test the day's raid is skipped for good, not deferred to re-enabling.
    // Clans: every clan with a Town Center gets its own raid on the shared schedule (clan 0 always).
    if (!state.testRaidsDisabled) {
      forEachClan((clan) => {
        // Solo hero phase 4: a Solo hero without a camp is not raided (the world's camps and warbands still roam).
        if ((clan.id === 0 && !state.solo) || clanTownCenters().length > 0) {
          // Raid cap (RAIDS-2026-11-26.md): one nightly raid at a time per clan, and none at all while the
          // colony has nothing a raid could attack (no unwarded Town Center or building).
          if (clan.progress.raidDay !== dayIndex && raidTargetExists() && !nightlyRaidActive(clan.id) && !raidPutOff()) for (let n = raidsOnDay(dayIndex); n > 0; n--) spawnRaid(dayIndex);
          // Forts phase G: overgrown founded camps raid their nearest clan too.
          spawnCampRaids(dayIndex);
        } else if (clan.id === 0) spawnSoloScout(dayIndex);
      });
    }
  }

  updateDirector();
  updatePrisons();
  updateCaptives(1 / TICK_RATE);
  updateClearings(1 / TICK_RATE);
  updateMoods();

  if (state.treeRespawnCooldown > 0) {
    state.treeRespawnCooldown--;
  } else {
    tryGrowTree();
    state.treeRespawnCooldown = TREE_RESPAWN_INTERVAL_TICKS;
  }

  if (state.lumberjackTreeGrowCooldown > 0) {
    state.lumberjackTreeGrowCooldown--;
  } else {
    tryGrowTreesNearLumberjackPosts();
    state.lumberjackTreeGrowCooldown = LUMBERJACK_TREE_INTERVAL_TICKS;
  }

  for (const player of players.values()) {
    if (player.attackCooldownTicks > 0) player.attackCooldownTicks--;
    if (player.poisonTicksRemaining > 0) {
      player.poisonTicksRemaining--;
      if (player.poisonTicksRemaining % TICK_RATE === 0) {
        damagePlayer(player, player.poisonDamagePerTick);
      }
    }

    if (player.dead) continue;
    // Stardew phase 5c: inside a building interior the hero walks its own small map (the world body waits at the door).
    if (player.interior) {
      stepInteriorMovement(player);
      continue;
    }
    // Q4c.3: at the helm the keys steer the boat.
    if (sailHero(player, dt)) continue;
    const free = unstuckSpot(player.x, player.y);
    if (free) { player.x = free.x; player.y = free.y; }
    stepHeroOrders(player);
    const { dx, dy, mult:combatSpeed } = combatMotion(player);
    const length = Math.hypot(dx, dy) || 1;
    const normDx = dx / length;
    const normDy = dy / length;
    const playerSpeed = PLAYER_SPEED * heroProfileOf(player).stats.moveSpeedMult * spellBuffSpeedMult("p:" + player.id) * biomeSpeedMultiplier(player.x, player.y, dx, dy) * roadSpeedMultiplier(player.x, player.y) * heroSpeedMult(player) * combatSpeed;

    player.moveSpeed = dx || dy ? playerSpeed : 0;
    const nextX = clamp(
      player.x + normDx * playerSpeed * dt,
      PLAYER_HALF_SIZE,
      state.worldWidth - PLAYER_HALF_SIZE
    );
    if (!collidesAt(nextX, player.y, player.x, player.y)) player.x = nextX;

    const nextY = clamp(
      player.y + normDy * playerSpeed * dt,
      PLAYER_HALF_SIZE,
      state.worldHeight - PLAYER_HALF_SIZE
    );
    if (!collidesAt(player.x, nextY, player.x, player.y)) player.y = nextY;
    // Stardew phase 5c: walking north into a prefab building from its door tile enters it.
    else if (normDy < -0.5 && !heroLed(player)) tryEnterAtDoor(player, true);
  }

  lap("misc");
  updatePlayerMorale();
  updateOrderGroups();
  stepGarrisons();
  // Q4.2: the army's regiments fall in behind their hero.
  stepArmyMarch();
  updateSquadMarch();
  // Battle engine phase 2: marching blocks move their anchors and their members' slot targets.
  updateFormationMarch();
  lap("orders");
  // Battle engine phase 1: the regiment brains (4 Hz, staggered; read-only for now).
  updateBattleBrains();
  lap("brain");
  // Clans: each colonist works for (and pays from / delivers to) its own clan.
  stepCompanions();
  // Companions: followers go in / come out with their hero, fight inside; knocked-out / recovering ones.
  stepFollowersInside();
  stepPartyLife();
  // Fights no player is part of: worked out in numbers, their fighters skip the AI below.
  updateAutosolve();
  for (const colonist of colonists.values()) {
    // World streaming phase 3: a far wagon convoy's units are moved by wagons.ts.
    if (colonist.ghost || rides(colonist) || autosolved(colonist.id)) continue;
    enterClan(colonist.clan);
    updateColonist(colonist, dt);
  }
  resetClan();
  lap("colonists");
  // Forts phase E: trader wagons (movement, trips, post rosters).
  updateWagons();
  updateConstructionSites();
  updateSiegeWorkshops();
  updateForges();
  updateGearPickup();
  // Soldier levels: drilling at camp, old saves' soldiers start at their troop level.
  updateSoldierDrill();
  // Inventory 2026-11-26: dropped stacks rot away after 3 game days (checked once a second).
  updateGroundItems();
  // Q3b.2: after a battle the troops gather the bodies' gear into the party pack (once a second).
  updateSpoils();
  // Worker shops phase B: visitors come to shop, lodgers pay at dawn (one decision per clan every few seconds).
  updateVisitors();
  // A clan's taverns settle the evening at dawn.
  updateTaverns();
  // F11: people looking for a home come to the edge of town.
  updateNewcomers();
  updateHeroRecruits();
  updateSpellStatuses();
  for(const player of players.values())stepPlayerCombat(player);

  lap("misc");
  // Walls & gates: mobs and wildlife move and path from the hostile side of every gate.
  withHostileMover(() => {
    updateRegiments();
    updateRaidGroups(dt);
    // Q3.0c: reinforcements of fights over the battle size limit.
    updateBattles();
    // Forts phase G: warbands on the move (their members skip updateMob).
    stepWarbandMobs(dt);
    // Difficulty scaling: roaming prowler packs (wander, wake, respawn) and road ambushes.
    updateProwlers(dt);
    for (const mob of mobs.values()) {
      if (autosolved(mob.id)) continue;
      // Worker shops phase B: a visitor walks its own errands (visitors.ts), never frozen by streaming.
      if (mob.visitor) {
        state.moverOwner = 0;
        if (!mob.visitor.newcomer) updateVisitor(mob, dt);
        else if (!conversationHeld(mob)) updateNewcomer(mob, dt);
        continue;
      }
      // World streaming phase 2: an idle free mob in a COLD chunk stands still (never on 160-512 maps).
      if (conversationHeld(mob)||mobFrozenByStreaming(mob)) continue;
      // Phase 3: an idle free mob in a WARM chunk runs at a low rate (WARM_TICK_EVERY ticks of dt at once).
      const stride = warmMobStride(mob);
      if (stride === 0) continue;
      // Forts phase A: a site's own mobs pass its gates.
      state.moverOwner = tileOwner.size === 0 ? 0 : siteNumber(mob.siteId);
      // Forts phase C: a human settlement's cosmetic workers walk their loop instead.
      if (mob.siteWorker) updateSiteWorker(mob, dt * stride);
      else if (!mob.warbandId && !updatePeacefulGuard(mob,dt*stride)) updateMob(mob, dt * stride);
    }
    state.moverOwner = 0;
  });
  lap("mobs");
  updateTowers();
  // Q3.0f: white water carries waders downstream (and hurts them a little).
  updateWhiteWater(dt, state.cycleTick);
  stepSailing(dt);
  stepFerries();
  stepPirates(dt);
  stepStorms();
  stepSeaBeasts(dt);
  separateBodies();
  lap("separate");
  if (state.cycleTick % TICK_RATE === 0) pruneSlotClaims();
  withHostileMover(() => updateWildlife(dt));
  updateWildlifeRespawn();
  updateGates();

  checkWardStoneLapses();

  updateFarmPlots();
  // Modular building phase 2: room dirt, cleaning and stats (once a second).
  updateRooms();
  // Modular building phase 3: growing-zone crops (once a second).
  updateZones();
  // Stardew phase 5d: animal houses (daily needs / products / births, wandering in ACTIVE chunks).
  updateAnimals(dt);
  updateForageRegrow();
  processRespawnQueue();
  // Village life: trainees count down; children grow up (once a second).
  updateTraining();
  if (state.cycleTick % TICK_RATE === 0) {
    updateAging();
    updateFamily(heirOrderNames);
    updateVillageLevy();
    // Progression tree phase 2: worker XP.
    updateWorkerXp();
    // Batches whose worker died or left: their materials go back into store.
    dropLostStationJobs();
    // NPC stats: growth by practice.
    updateStatPractice();
    // Modular building phase 4: posts whose work type is off are left; priority-placed workers move to better jobs.
    updateWorkAssignments();
    updateRounds();
    updateRunners();
    updateProspecting();
    updatePrisonerWalkUp();
  }
  updateWardPriestPresence();
  // Solo hero: gathering, station work, needs.
  updateHeroLife();
  // Stardew phase 5c: interiors (buildings gone / upgraded, NPC / chest / threat refresh).
  updateInteriors();
  // Deep mines: mine records, and the monsters of every mine a hero is in.
  updateMines();
  // Dawn/dusk respawn windows: one toast per batch.
  if (state.respawnWindowSpawned > 0) {
    broadcastEvent(
      "build",
      `Reinforcements arrive at ${respawnWindowAt(state.cycleTick) ?? "dawn"}: ${state.respawnWindowSpawned} unit${state.respawnWindowSpawned === 1 ? "" : "s"} back on duty`
    );
    state.respawnWindowSpawned = 0;
  }
  respawnDeadPlayers();
  if (state.cycleTick % TICK_RATE === 0) {
    checkBossSightings();
    updateSites();
    updateWarbands();
    updateVassals();
    forEachClan(() => evaluateGoals());
  }
  if (state.cycleTick % FIGHT_SCAN_TICKS === 0) scanFights();
  if (state.creative) topUpCreative();
  lap("misc");
}
