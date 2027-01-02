// goals.ts: The goal track.
// Split out of index.ts (ROADMAP "Server module split"); behaviour unchanged.
import { reignHooks } from "./reignLog.js";
import { TileType, isGateTile } from "@colony/shared/protocol";
import {
  ENDGAME_TROPHIES, ENDGAME_CAMPS_REWARD, ENDGAME_CAMPS_TARGET, ENDGAME_GOLD_REWARD, ENDGAME_GOLD_TARGET,
  ENDGAME_NIGHTS_REWARD, ENDGAME_NIGHTS_TARGET, ENDGAME_VASSALS_REWARD, ENDGAME_VASSALS_TARGET,
} from "@colony/shared/endgame";
import { calendarNow } from "./today.js";
import { isSoldierKind } from "./unitKinds.js";
import type { GoalDef, ResourceKey } from "./types.js";
import { GAME_DAY_TICKS, GOAL_WORKER_KINDS, VISION_BUILDING_TILES } from "./constants.js";
import { isWallTile } from "./buildingTiles.js";
import { colonists, constructionSites, sites, state, tileOwner } from "./state.js";
import { tileIndicesOfAny, tileTypesWhere } from "./chunks.js";
import { formatReward, grantReward } from "./worldgen.js";

import { broadcastEvent } from "./net.js";
import { rankHooks } from "./rankHooks.js";
import { WINTER_PREP_REWARD } from "@colony/shared/winter";
import { TAVERN_FAME_GOAL } from "@colony/shared/tavern";
import { getBuildingLevel } from "./tiles.js";

import { winterPrepActive, winterPrepStatus } from "./winter.js";
import { SOLO_GATHER_ROCK, SOLO_GATHER_WOOD } from "@colony/shared/herolife";
import { players } from "./state.js";
import { grantRelic, heroProfileOf } from "./heroes.js";
import { grantTome } from "./spells.js";
import { lifeOf } from "./herolife.js";
import { clanIdAt, clanIdAtIndex, clanTownCenters, inClan } from "./clans.js";

// Dawns since the world began (cycle 0 starts at dawn, so day N's dawn is cycleTick N * cycle), counted from
// the active clan's founding day (0 for clan 0).
export function nightsSurvived(): number {
  return Math.max(0, Math.floor(state.cycleTick / GAME_DAY_TICKS) - state.clan.foundedDay);
}

// Any player-placed structure: a queued construction (walls and gates too) or a built building (Town Centers beyond
// the starting one count). Standing walls are not counted: the wild camps' and ruins' walls belong to nobody.
let ANY_BUILDING_TILES: TileType[] | null = null;
export function anyPlayerBuilding(): boolean {
  // Clans: the active clan's structures only (its first Town Center is its starting one).
  if (clanTownCenters().length > 1) return true;
  for (const site of constructionSites.values()) if (clanIdAt(site.tx, site.ty) === state.clan.id) return true;
  ANY_BUILDING_TILES ??= tileTypesWhere((t) => t !== TileType.TownCenter && !isWallTile(t) && !isGateTile(t) && VISION_BUILDING_TILES.has(t));
  for (const i of tileIndicesOfAny(ANY_BUILDING_TILES)) {
    if (clanIdAtIndex(i) !== state.clan.id) continue;
    // Forts phase B: an NPC fort's walls / towers are not the colony's.
    if (tileOwner.size > 0 && tileOwner.has(i)) continue;
    return true;
  }
  return false;
}

export function flagGoal(done: boolean) {
  return { progress: done ? 1 : 0, target: 1 };
}

export function nightsGoal(target: number, reward: Partial<Record<ResourceKey, number>>): GoalDef {
  return {
    title: target === 1 ? "Survive the first night" : `Survive ${target} nights`,
    progress: () => ({ progress: Math.min(target, nightsSurvived()), target }),
    reward,
  };
}

// Solo opening: gather, shelter, hunt, found a camp. Founding the camp hands over to the normal track (herolife.ts).
const soloLife = () => { const p = players.values().next().value; return p ? lifeOf(p) : null; };
export const SOLO_GOALS: GoalDef[] = [
  {
    title: `Gather ${SOLO_GATHER_WOOD} wood and ${SOLO_GATHER_ROCK} stone`,
    progress: () => {
      const l = soloLife();
      const wood = (l?.pack.wood ?? 0) + state.stock.wood;
      const rock = (l?.pack.rock ?? 0) + state.stock.rock;
      return { progress: Math.min(SOLO_GATHER_WOOD, wood) + Math.min(SOLO_GATHER_ROCK, rock), target: SOLO_GATHER_WOOD + SOLO_GATHER_ROCK };
    },
    reward: { grain: 10 },
  },
  { title: "Build a shelter", progress: () => flagGoal((soloLife()?.builds.length ?? 0) > 0), reward: { wood: 10 } },
  { title: "Hunt an animal", progress: () => flagGoal((soloLife()?.skills.hunting ?? 0) > 0), reward: { gold: 10 } },
  { title: "Found a camp", progress: () => flagGoal(clanTownCenters().length > 0), reward: {} },
];

// The tavern keeper's own track, until they settle a town.
const houses = () => state.progress.taverns ?? [];
export const TAVERN_GOALS: GoalDef[] = [
  { title: "Work a shift in your tavern", progress: () => flagGoal(houses().some((t) => t.shift !== undefined || t.book.some((b) => b.shift !== undefined))), reward: { gold: 10, grain: 10 } },
  { title: "Serve 10 guests in one evening", progress: () => ({ progress: Math.min(10, Math.max(0, ...houses().flatMap((t) => t.book.map((b) => b.guests)))), target: 10 }), reward: { meat: 15, fruit: 10 } },
  { title: "A good name of 5", progress: () => ({ progress: Math.min(5, Math.floor(Math.max(0, ...houses().map((t) => t.fame)))), target: 5 }), reward: { gold: 25 } },
  { title: "Enlarge your tavern", progress: () => flagGoal(houses().some((t) => getBuildingLevel(t.x, t.y) > 1)), reward: { grain: 30, meat: 20 } },
  { title: `A good name of ${TAVERN_FAME_GOAL}`, progress: () => ({ progress: Math.min(TAVERN_FAME_GOAL, Math.floor(Math.max(0, ...houses().map((t) => t.fame)))), target: TAVERN_FAME_GOAL }), reward: { gold: 60 } },
  { title: "Keep a second tavern", progress: () => ({ progress: Math.min(2, houses().length), target: 2 }), reward: { gold: 100 } },
];

// A Solo hero who has not settled yet follows the Solo track; founding a camp switches to the normal one for good
// (Q4.4: a settler who loses the town keeps the normal track and its place on it).
export function activeGoals(): GoalDef[] {
  return state.solo && clanTownCenters().length === 0 && state.progress.settledDay === undefined ? (state.rules.start === "tavern" ? TAVERN_GOALS : SOLO_GOALS) : GOALS;
}

export const GOALS: GoalDef[] = [
  { title: "Place a building", progress: () => flagGoal(anyPlayerBuilding()), reward: { wood: 20 } },
  {
    title: "Assign a worker",
    progress: () => flagGoal(Array.from(colonists.values()).some((c) => GOAL_WORKER_KINDS.has(c.kind) && inClan(c))),
    reward: { wood: 20, rock: 10 },
  },
  {
    title: "Arm a unit",
    progress: () => flagGoal(Array.from(colonists.values()).some((c) => isSoldierKind(c.kind) && !c.callUp && inClan(c))),
    reward: { iron: 15 },
  },
  // Long days: was 1/3/7/14/21 nights of the old 100 s cycle (2 / 5 / 12 / 23 / 35 min); now 1/2/4/7/10
  // long nights of 375 s (6 / 12.5 / 25 / 44 / 62.5 min): each step still a meaningful stretch of play.
  nightsGoal(1, { gold: 15, grain: 20 }),
  nightsGoal(2, { gold: 30, wood: 30, rock: 30 }),
  nightsGoal(4, { gold: 60, iron: 40, rock: 40 }),
  nightsGoal(7, { gold: 100, wood: 60, iron: 60 }),
  nightsGoal(10, { gold: 150, wood: 80, iron: 80, rock: 80 }),
  { title: "Clear the Castle Ruin", progress: () => flagGoal(state.castleCleared), reward: { gold: 100 } },
  // Post-Castle chain ("The Sworn Years"): numbers in shared/endgame.ts.
  {
    title: `Destroy ${ENDGAME_CAMPS_TARGET} enemy camps`,
    progress: () => ({ progress: Math.min(ENDGAME_CAMPS_TARGET, state.campsDestroyed), target: ENDGAME_CAMPS_TARGET }),
    trophy: "camps", reward: ENDGAME_CAMPS_REWARD,
  },
  {
    title: ENDGAME_VASSALS_TARGET === 1 ? "Take a vassal" : `Take ${ENDGAME_VASSALS_TARGET} vassals`,
    progress: () => ({
      progress: Math.min(ENDGAME_VASSALS_TARGET, Array.from(sites.values()).filter((s) => s.vassalOf === state.clan.id).length),
      target: ENDGAME_VASSALS_TARGET,
    }),
    trophy: "vassals", reward: ENDGAME_VASSALS_REWARD,
  },
  {
    title: `Hold ${ENDGAME_GOLD_TARGET} gold`,
    progress: () => ({ progress: Math.min(ENDGAME_GOLD_TARGET, Math.floor(state.stock.gold)), target: ENDGAME_GOLD_TARGET }),
    trophy: "treasury", reward: ENDGAME_GOLD_REWARD,
  },
  { ...nightsGoal(ENDGAME_NIGHTS_TARGET, ENDGAME_NIGHTS_REWARD), trophy: "nights" },
];
state.goalSnapshot = { index: 0, total: GOALS.length, title: GOALS[0].title, progress: 0, target: 1 };

export function refreshGoalSnapshot(progress?: { progress: number; target: number }) {
  const goals = activeGoals();
  if (state.goalIndex >= goals.length) {
    state.goalSnapshot = { index: goals.length, total: goals.length, title: "Every goal complete", progress: 1, target: 1 };
    return;
  }
  const p = progress ?? goals[state.goalIndex].progress();
  state.goalSnapshot = { index: state.goalIndex, total: goals.length, title: goals[state.goalIndex].title, ...p };
}

// silent: catch up without rewards or toasts (an old save loaded with no goal state).
export function evaluateGoals(silent = false) {
  if (!silent) { evaluateWinterPrep(); rankHooks.update(); reignHooks.update(); }
  const goals = activeGoals();
  while (state.goalIndex < goals.length) {
    const goal = goals[state.goalIndex];
    const p = goal.progress();
    if (p.progress < p.target) {
      refreshGoalSnapshot(p);
      return;
    }
    state.goalIndex++;
    if (silent) continue;
    grantReward(goal.reward);
    if (goal.trophy) {
      const gift = ENDGAME_TROPHIES[goal.trophy];
      for (const player of players.values()) {
        if (!inClan(player)) continue;
        const profile = heroProfileOf(player);
        if ("relic" in gift) grantRelic(profile, goal.title, gift.relic);
        else if ("tome" in gift) grantTome(profile, goal.title, gift.tome); else lifeOf(player).flags["recipe:adventure-"+gift.blueprint]=1;
      }
    }
    const final = state.goalIndex === goals.length && goals === GOALS;
    broadcastEvent(
      "milestone",
      final
        ? `Final goal complete: ${goal.title} — the colony stands victorious! (${formatReward(goal.reward)})`
        : `Goal complete: ${goal.title} (${formatReward(goal.reward)})`
    );
  }
  refreshGoalSnapshot();
}

// The autumn "Prepare for winter" side goal (shared/src/winter.ts WINTER_PREP_*): not part of the linear track, so it
// never blocks it. Completes once the fuel covers the first cold stretch; pays WINTER_PREP_REWARD once per year.
export function evaluateWinterPrep() {
  if (!winterPrepActive() || !winterPrepStatus().done) return;
  state.progress.winterPrepYear = calendarNow().year;
  grantReward(WINTER_PREP_REWARD);
  broadcastEvent("milestone", `Goal complete: Prepare for winter (${formatReward(WINTER_PREP_REWARD)})`);
}

export function resetGoals() {
  state.goalIndex = 0;
  state.castleCleared = false;
  state.campsDestroyed = 0;
  refreshGoalSnapshot(flagGoal(false));
}
