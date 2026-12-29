// work.ts: Modular building phase 4 (2026-11-09, docs PLAN-rimworld-stardew.md; shared/src/work.ts): job priorities.
//
// Every adult civilian has a priority per work type (Person.work: 1-4, 0 = off; missing = the default from its post
// and skills). The clan is in default mode (priorities are the defaults, cells are on / off) or manual mode (the stored
// numbers). Who works where:
//  - Free villagers pick, each time they are out of work, the best-priority job on offer (ties: nearest): building
//    (a clan construction site with room), farming (growing-zone jobs), hauling (loose goods). Station / building
//    posts (Lumber Camp, Quarry, Barn, Bakery, Town Center builders, ...) are offered centrally: a vacancy goes to
//    the free villager with the best priority for its work type, then the best skill, then the nearest, skipping
//    anyone busy with a strictly better-priority job (chooseWorkerFor; staffPost and processRespawnQueue).
//  - A worker on a post stays there (the old job slot is an override) while its work type is not off; set it off and
//    it goes back to the village (the post is open again). A worker put on its post by priorities (byPriority) also
//    leaves after WORK_MIN_SHIFT_TICKS when a strictly better-priority job is waiting.
//  - Fighting: a Town Center's call to arms and soldier training only take people with fighting on.
//  - Gap closure G3: a free villager can be put on a post by hand (assignWorkerTo: building panel / person card). It is
//    pinned (Person.pinned): never moved by priorities, takes the slot of a priority-placed worker if none is open,
//    and stays until Unassign (unassignWorker: back to the village, not refilled onto that post by priorities for
//    WORK_UNASSIGN_HOLD_TICKS) or its work type is set off. Sleep, meals and shelter are unchanged.
// Runtime job state is not saved (a load re-decides); priorities and the mode are.
import { modWorkMult } from "./modBuildings.js";
import { cancelOwnWork, foodCallsFirst, foodShort, hasOwnWork, linkOwnWork, ownWorkLabel, ownWorkType, pruneOwnWork, resetOwnWork, startOwnWork, stepOwnWork } from "./ownWork.js";
import { giveUpStation, roundOf, roundRoleLabel } from "./rounds.js";
import { mealWorkMult } from "./cooking.js";
import { moodWorkMult } from "./moodMult.js";
import { workPerk } from "./perkHooks.js";
import { noteJobTaken, personCard } from "./village.js";
import { coldWorkMult, personWinterInfo } from "./winter.js";
import { isSick } from "./agri.js";
import { jobFit, jobOfPost, labourMult } from "./personStats.js";
import { animalJobDistance, animalJobLabel, cancelAnimalJob, clanHasAnimalWork, hasAnimalJob, updateAnimalJob } from "./animals.js";
import { TileType, type ColonistKind } from "@colony/shared/protocol";
import {
  BUILDING_LEVEL_WORK_BONUS, PROFESSION_LABEL, PROGRESSION, PROGRESSION_BUILDING_LABEL, TIER_SPEED_BONUS, WORK_PLACES_BY_LEVEL, levelForXp, type Profession,
} from "@colony/shared/progression";
import {
  WORK_POST_CANDIDATES_MAX, WORK_POST_OPTIONS_MAX, type BuildingPostsInfo, type WorkPostOption,
  JOB_CHOICES, PROFESSION_WORK, WORK_DEFAULT, WORK_DEFAULT_ASSIGNED, WORK_DEFAULT_LEVEL_SKILLED, WORK_DEFAULT_SKILLED, WORK_LABEL,
  WORK_PRIORITY_MAX, WORK_PROFESSIONS, WORK_TYPES, type WorkTabRow, type WorkTabSnapshot, type WorkType,
} from "@colony/shared/work";
import type { JobGroupRow } from "@colony/shared/towns";
import type { Colonist, Person, Player } from "./types.js";
import { colonists, constructionSites, players, respawnQueue, state } from "./state.js";
import { broadcastEvent } from "./net.js";
import { heroProfileOf } from "./heroes.js";
import { HERO_SKILL_WORK, TEACH_BONUS_PER_LEVEL, TEACH_FADE_XP, TEACH_MIN_LEVEL } from "@colony/shared/work";
import { BUILDER_MAX_PER_SITE, CROP_RUSH_MIN_JOBS, HARVEST_KEEP_BUILDERS, WORK_DECIDE_TICKS, WORK_MIN_SHIFT_TICKS, WORK_RECHECK_TICKS, WORK_UNASSIGN_HOLD_TICKS, ZONE_PRIORITY_WORK_RATE } from "./constants.js";
import { clanById, clanIdAt, withClan } from "./clans.js";
import { tileIndicesOf } from "./chunks.js";
import { ownerAt, anchorOfTile, getBuildingLevel, inBounds, tileIndex, tileOfPixel } from "./tiles.js";
import {
  foodDaysNow, freeVillagerFor, isCivilianKind, isFreeVillager, isValidPostTile, queueRespawn, releaseToVillage, spawnColonistForPost, transplantPerson, updateBuilder,
} from "./colonists.js";
import { chopTree, releaseResourceReservation } from "./economy.js";
import { planForage } from "./wildlife.js";
import { cancelZoneJob, clanHasCropRush, clanHasZoneWork, hasZoneJob, updateZoneWorker, zoneJobDistance, zoneJobKind } from "./zones.js";

linkOwnWork({
  chopTree: (x, y) => chopTree(x, y), releaseResourceReservation: (c) => releaseResourceReservation(c), foodDaysNow: () => foodDaysNow(),
  isFreeVillager: (c) => isFreeVillager(c), planForage: (c) => planForage(c), labourMult: (c) => labourMult(c),
});

// ---- mode (saved: the clans in manual mode) ----
const manualClans = new Set<number>();
export function isWorkManual(clan: number): boolean {
  return manualClans.has(clan);
}

// ---- priorities and skills ----
// The work type of a post (a civilian kind posted at a tile), or undefined (villagers, soldiers, bishops).
export function workTypeOfPost(kind: ColonistKind, tx: number, ty: number): WorkType | undefined {
  if (kind === "builder") return "building";
  if (kind === "villager" || !isCivilianKind(kind) || !inBounds(tx, ty)) return undefined;
  const prof = PROGRESSION.stations[state.tiles[tileIndex(tx, ty)] as TileType];
  return prof ? PROFESSION_WORK[prof] : undefined;
}
// The work type of the post c is assigned to (people only; a levied / training person has none).
export function assignedWorkType(c: Colonist): WorkType | undefined {
  if (!c.person || c.callUp || c.training) return undefined;
  return workTypeOfPost(c.kind, c.postX, c.postY);
}

function typeXp(p: Person, t: WorkType): number {
  let best = 0;
  for (const prof of WORK_PROFESSIONS[t]) best = Math.max(best, p.xp?.[prof] ?? 0);
  return best;
}
// Skill level 1-4 in a work type (its best profession), 0 for the types with no skill (building, hauling, fighting).
export function workSkill(p: Person, t: WorkType): number {
  return WORK_PROFESSIONS[t].length > 0 ? levelForXp(typeXp(p, t)) : 0;
}
// Work-speed factor from skill: +TIER_SPEED_BONUS per level above 1 (the station tier bonus, progression.ts).
export function skillSpeed(c: Colonist, t: WorkType): number {
  const level = c.person ? workSkill(c.person, t) : 0;
  // Winter: out in the cold without warm clothes, or a cold home (winter.ts; 1 with seasons off).
  return (1 + TIER_SPEED_BONUS * Math.max(0, level - 1) + taughtBonus(c.person, t)) * coldWorkMult(c) * moodWorkMult(c) * mealWorkMult(c.clan ?? 0) * buildingLevelWorkMult(c) * workPerk(c.clan ?? 0, t);
}

// ---- the hero teaches a job (Q3.15) ----
// A villager who takes over a work type the clan's hero has done often (hero skill level TEACH_MIN_LEVEL or more, the
// life.skills XP of the player's profile) starts with Person.taught[type]: a work-speed bonus of
// TEACH_BONUS_PER_LEVEL per hero level above 1. It fades linearly to nothing as the villager earns TEACH_FADE_XP in
// that work type themselves (typeXp), so it is a head start, never a permanent edge.
export function taughtBonus(p: Person | undefined, t: WorkType): number {
  const b = p?.taught?.[t];
  return b ? b * Math.max(0, 1 - typeXp(p!, t) / TEACH_FADE_XP) : 0;
}
// The clan's best-skilled hero at a work type: its level and name (level 0 with no hero).
function heroTeacher(clan: number, t: WorkType): { level: number; name: string } {
  let best = { level: 0, name: "" };
  for (const pl of players.values()) {
    if ((pl.clan ?? 0) !== clan) continue;
    const prof = heroProfileOf(pl);
    for (const [skill, work] of Object.entries(HERO_SKILL_WORK)) {
      if (work !== t) continue;
      const level = levelForXp(prof.life?.skills?.[skill as keyof typeof HERO_SKILL_WORK] ?? 0);
      if (level > best.level) best = { level, name: prof.heroName ?? "the hero" };
    }
  }
  return best;
}
// `to` has just taken a post from the free villager `from` (transplantPerson): teach it the job if the hero has done it
// often and it has not been taught that work type yet. The notice goes to the clan's players and the work log.
export function teachJob(from: Colonist, to: Colonist) {
  const p = to.person, t = assignedWorkType(to);
  if (!p || !t || from.kind !== "villager" || p.taught?.[t] !== undefined || WORK_PROFESSIONS[t].length === 0) return;
  const { level, name } = heroTeacher(to.clan ?? 0, t);
  if (level < TEACH_MIN_LEVEL) return;
  (p.taught ??= {})[t] = TEACH_BONUS_PER_LEVEL * (level - 1);
  const text = `${p.name} takes over the ${WORK_LABEL[t].toLowerCase()} from ${name}, who taught them`;
  workLog.push(text);
  broadcastEvent("milestone", text);
}

// ---- several workers per work building (2026-12-11) ----
// A work building: a station of the tree (camps, mines, huts, farms, animal houses, workshops). Not the Hemp Field
// (tended by a Barn's farmers), soldier posts, houses or churches.
export function isWorkBuilding(tx: number, ty: number): boolean {
  if (!inBounds(tx, ty)) return false;
  const t = state.tiles[tileIndex(tx, ty)] as TileType;
  return !!PROGRESSION.stations[t] && t !== TileType.CottonFarm;
}
// How many workers the work building at (tx, ty) takes at its level (undefined: not a work building).
export function workPlacesAt(tx: number, ty: number): number | undefined {
  if (!isWorkBuilding(tx, ty)) return undefined;
  return WORK_PLACES_BY_LEVEL[Math.min(Math.max(getBuildingLevel(tx, ty), 1), WORK_PLACES_BY_LEVEL.length) - 1];
}
// Every worker at a level-2 work building is BUILDING_LEVEL_WORK_BONUS faster, level 3 twice that. Off with
// COLONY_UNLOCK_ALL (like the tier speed); free villagers (posted at a Town Center) get none.
export function buildingLevelWorkMult(c: Colonist): number {
  if (state.testUnlockAll || c.kind === "villager" || !isWorkBuilding(c.postX, c.postY)) return 1;
  return modWorkMult(c.postX, c.postY) * (1 + BUILDING_LEVEL_WORK_BONUS * (Math.min(Math.max(getBuildingLevel(c.postX, c.postY), 1), 3) - 1));
}
// The kind of worker a work building takes (for a building with nobody on it and no vacancy queued).
const POST_KINDS: ColonistKind[] = ["lumberjack", "farmer", "ironMiner", "rockMiner", "hunter", "forager", "farmhand", "artisan"];
function workPostKind(tx: number, ty: number): ColonistKind | undefined {
  const t = state.tiles[tileIndex(tx, ty)] as TileType;
  return POST_KINDS.find((k) => isValidPostTile(k, t));
}

export function defaultWorkPriority(c: Colonist, t: WorkType): number {
  if (assignedWorkType(c) === t) return WORK_DEFAULT_ASSIGNED;
  if (c.person && workSkill(c.person, t) >= WORK_DEFAULT_LEVEL_SKILLED) return WORK_DEFAULT_SKILLED;
  return WORK_DEFAULT;
}

// The priority c works t at: 0 = off, else 1 (first) .. 4. Children and non-people never work.
export function workPriority(c: Colonist, t: WorkType): number {
  const p = c.person;
  if (!p || p.child) return 0;
  const stored = p.work?.[t];
  // F6: the job the player gave them comes first; the rest only when there is none of it.
  if (p.job === t) return 1;
  if (stored === 0) return 0;
  if (p.job && t !== "fighting") return WORK_PRIORITY_MAX;
  if (stored !== undefined && manualClans.has(c.clan ?? 0)) return Math.min(WORK_PRIORITY_MAX, Math.max(1, Math.round(stored)));
  return defaultWorkPriority(c, t);
}

// F6: the player has given this person a job, or numbers of their own (manual mode): those decide, not the town's need (F4).
const setByHand = (c: Colonist) => !!c.person?.job || manualClans.has(c.clan ?? 0) && Object.values(c.person?.work ?? {}).some((n) => (n ?? 0) > 0);

// ---- per-tick caches (cheap "is there any X work" checks) ----
let cacheTick = -1;
let siteCounts = new Map<string, number>();
const clanWork = new Map<number, Map<WorkType, boolean>>();
// Busy farm times: clans with a crop rush on, and free villagers on building jobs per clan (this tick).
const cropRush = new Map<number, boolean>();
const villagerBuilders = new Map<number, number>();
function freshCaches() {
  if (cacheTick === state.cycleTick) return;
  cacheTick = state.cycleTick;
  siteCounts = new Map();
  for (const c of colonists.values()) if (c.buildSiteKey) siteCounts.set(c.buildSiteKey, (siteCounts.get(c.buildSiteKey) ?? 0) + 1);
  clanWork.clear();
  cropRush.clear();
  villagerBuilders.clear();
  for (const [id, job] of villagerJobs) {
    const v = job.type === "building" ? colonists.get(id) : undefined;
    if (v) villagerBuilders.set(v.clan ?? 0, (villagerBuilders.get(v.clan ?? 0) ?? 0) + 1);
  }
}
function cropRushOn(clan: number): boolean {
  freshCaches();
  let v = cropRush.get(clan);
  if (v === undefined) cropRush.set(clan, (v = clanHasCropRush(clan, CROP_RUSH_MIN_JOBS)));
  return v;
}
// Distance in tiles (Chebyshev) to the nearest own construction site with room for another builder, or null.
function siteDistance(c: Colonist): number | null {
  freshCaches();
  const t = tileOfPixel(c.x, c.y);
  const clan = c.clan ?? 0;
  let best: number | null = null;
  for (const [key, site] of constructionSites) {
    if ((siteCounts.get(key) ?? 0) >= BUILDER_MAX_PER_SITE || clanIdAt(site.tx, site.ty) !== clan) continue;
    const d = Math.max(Math.abs(site.tx - t.x), Math.abs(site.ty - t.y));
    if (best === null || d < best) best = d;
  }
  return best;
}
function clanHasWork(clan: number, t: WorkType): boolean {
  freshCaches();
  let m = clanWork.get(clan);
  if (!m) clanWork.set(clan, (m = new Map()));
  let v = m.get(t);
  if (v !== undefined) return v;
  v = false;
  if (t === "building") {
    for (const [key, site] of constructionSites) if ((siteCounts.get(key) ?? 0) < BUILDER_MAX_PER_SITE && clanIdAt(site.tx, site.ty) === clan) (v = true);
  } else if (t === "hauling") v = clanHasZoneWork(clan, "haul");
  if (!v && t === "farming") v = clanHasZoneWork(clan, "farm");
  if (!v && t === "animals") v = clanHasAnimalWork(clan);
  if (!v && t !== "fighting") {
    for (const q of respawnQueue) {
      if (q.hero || (q.clan ?? clanIdAt(q.tx, q.ty)) !== clan) continue;
      if (workTypeOfPost(q.kind, q.tx, q.ty) === t) {
        v = true;
        break;
      }
    }
  }
  m.set(t, v);
  return v;
}

// ---- free villagers' jobs (runtime) ----
interface VillagerJob {
  type: WorkType;
}
const villagerJobs = new Map<string, VillagerJob>();
const decideWait = new Map<string, number>();
// Tick a byPriority worker took its post (runtime; after a load the shift counts from the first check).
const shiftStart = new Map<string, number>();

const BUILD_STATES = new Set(["carrying", "building", "toRepair", "repairing"]);

// The priority of the job c is busy with (a free villager's building / farming / hauling), or Infinity when idle.
function currentJobPriority(c: Colonist): number {
  const job = villagerJobs.get(c.id);
  return job ? workPriority(c, job.type) || Infinity : Infinity;
}

// Drop whatever free-villager job c has (taking a post, night, set off): carried goods are put down.
export function stopVillagerJob(c: Colonist) {
  villagerJobs.delete(c.id);
  cancelOwnWork(c);
  if (hasZoneJob(c)) cancelZoneJob(c);
  if (hasAnimalJob(c)) cancelAnimalJob(c);
  if (c.kind === "villager" && (c.buildSiteKey || c.repairKey || BUILD_STATES.has(c.state))) {
    c.buildSiteKey = null;
    c.repairKey = null;
    c.path = [];
    c.state = "idle";
  }
}

function runJob(c: Colonist, job: VillagerJob, dt: number): boolean {
  if (job.type === "building") {
    updateBuilder(c, dt);
    return !!c.buildSiteKey || !!c.repairKey || BUILD_STATES.has(c.state);
  }
  // Stardew phase 5d: animal chores (feeders, troughs, collecting) at the clan's animal houses.
  if (job.type === "animals") return updateAnimalJob(c, dt, skillSpeed(c, "animals"));
  const farm = job.type === "farming";
  // NPC stats: Strength speeds farming and hauling.
  const rate = ZONE_PRIORITY_WORK_RATE * (farm ? skillSpeed(c, "farming") : 1) * labourMult(c);
  return updateZoneWorker(c, dt, rate, { farm, haul: !farm }) && hasZoneJob(c);
}

// The best-priority job on offer to c right now (ties: nearest), among the ones a free villager walks to.
function decideJob(c: Colonist): VillagerJob | null {
  // Busy farm times (planting / harvest): villagers with farming on go to the growing zones first, but the first
  // HARVEST_KEEP_BUILDERS whose building priority is on and no worse than farming keep the building sites going.
  const clan = c.clan ?? 0;
  const farmP = workPriority(c, "farming");
  if (farmP > 0 && cropRushOn(clan) && zoneJobDistance(c, "farm", true) !== null) {
    const builders = villagerBuilders.get(clan) ?? 0;
    const buildP = workPriority(c, "building");
    if (builders >= HARVEST_KEEP_BUILDERS || buildP === 0 || buildP > farmP || siteDistance(c) === null) return { type: "farming" };
    villagerBuilders.set(clan, builders + 1);
    return { type: "building" };
  }
  // F4: the fields first while food is short (numbers set by hand stand).
  const hungry = farmP > 0 && !setByHand(c) && foodShort(clan);
  for (let p = 1; p <= WORK_PRIORITY_MAX; p++) {
    let best: { type: WorkType; d: number } | null = null;
    for (const t of WORK_TYPES) {
      if ((hungry && t === "farming" ? Math.min(farmP, 1) : workPriority(c, t)) !== p) continue;
      const d = t === "building" ? siteDistance(c) : t === "farming" ? zoneJobDistance(c, "farm") : t === "hauling" ? zoneJobDistance(c, "haul") : t === "animals" ? animalJobDistance(c) : null;
      if (d !== null && (!best || d < best.d)) best = { type: t, d };
    }
    if (best) return { type: best.type };
  }
  return null;
}

// A free adult villager's work step: true while it is busy (the caller skips its idle stroll).
export function updateVillagerWork(c: Colonist, dt: number): boolean {
  const job = villagerJobs.get(c.id);
  if (job) {
    // Busy farm times: builders beyond HARVEST_KEEP_BUILDERS with farming on leave the site for the growing zones.
    if (job.type === "building" && state.cycleTick % WORK_DECIDE_TICKS === 0 && recallToCrops(c)) {
      stopVillagerJob(c);
      villagerJobs.set(c.id, { type: "farming" });
      if (runJob(c, { type: "farming" }, dt)) return true;
      villagerJobs.delete(c.id);
      return false;
    }
    if (workPriority(c, job.type) > 0 && runJob(c, job, dt)) return true;
    // Finished (or set off): look for the next job straight away.
    stopVillagerJob(c);
    decideWait.set(c.id, 0);
    return false;
  }
  // A builder's site carried over from a save (runtime jobs are not saved): carry on building.
  if (c.buildSiteKey && workPriority(c, "building") > 0) {
    villagerJobs.set(c.id, { type: "building" });
    return runJob(c, { type: "building" }, dt);
  }
  // F4 (ownWork.ts): out for what the town is short of.
  const may = (t: WorkType) => workPriority(c, t) > 0;
  if (hasOwnWork(c.id)) {
    if (may(ownWorkType(c.id)!) && stepOwnWork(c, dt)) return true;
    cancelOwnWork(c);
    decideWait.set(c.id, 0);
    return false;
  }
  const wait = decideWait.get(c.id) ?? 0;
  if (wait > 0) {
    decideWait.set(c.id, wait - 1);
    return false;
  }
  decideWait.set(c.id, WORK_DECIDE_TICKS);
  if (!setByHand(c) && foodCallsFirst(c.clan ?? 0) && zoneJobDistance(c, "farm") === null && startOwnWork(c, may)) return true;
  const next = decideJob(c);
  if (!next) return startOwnWork(c, may, setByHand(c) ? (t) => workPriority(c, t) : undefined);
  villagerJobs.set(c.id, next);
  if (next.type === "building") c.idleCooldown = 0;
  if (runJob(c, next, dt)) return true;
  villagerJobs.delete(c.id);
  return false;
}

function recallToCrops(c: Colonist): boolean {
  freshCaches();
  const clan = c.clan ?? 0;
  const builders = villagerBuilders.get(clan) ?? 0;
  if (!cropRushOn(clan) || builders <= HARVEST_KEEP_BUILDERS || workPriority(c, "farming") === 0) return false;
  if (zoneJobDistance(c, "farm", true) === null) return false;
  villagerBuilders.set(clan, builders - 1);
  return true;
}

// The profession a free villager's job trains (zone farming trains the farmer skill), or undefined.
export function villagerJobProfession(c: Colonist): Profession | undefined {
  const t = villagerJobs.get(c.id)?.type;
  if (t === "animals" && hasAnimalJob(c)) return "herder";
  return t === "farming" && hasZoneJob(c) ? "farmer" : undefined;
}

// ---- posts: who fills a vacancy ----
// The free villager of the clan to put on a post of `kind` at (tx, ty): best priority for its work type, then best
// skill, then nearest; never one with that work off or busy with a strictly better-priority job. Posts with no work
// type (bishops, the ward priest) take the nearest free villager as before.
export function chooseWorkerFor(clanId: number, tx: number, ty: number, kind: ColonistKind): Colonist | undefined {
  const t = workTypeOfPost(kind, tx, ty);
  if (!t) return freeVillagerFor(clanId, tx, ty);
  // NPC stats: after the priority, who loves the trade, then skill level, then who suits it best (personStats.ts jobFit);
  // with everyone at 5 and no passion this is the older order (priority, XP, distance).
  const job = jobOfPost(kind, tx, ty);
  let best: Colonist | undefined;
  let bestKey: number[] | null = null;
  for (const c of colonists.values()) {
    if ((c.clan ?? 0) !== clanId || !isFreeVillager(c) || heldOffPost(c.id, tx, ty)) continue;
    const p = workPriority(c, t);
    if (p === 0 || currentJobPriority(c) < p || (c.person!.job && c.person!.job !== t)) continue;
    const fit = jobFit(c, job), xp = typeXp(c.person!, t);
    const key = [p, -fit.love, -levelForXp(xp), -fit.suit, -xp, (c.postX - tx) ** 2 + (c.postY - ty) ** 2];
    if (!bestKey || keyBefore(key, bestKey)) {
      best = c;
      bestKey = key;
    }
  }
  return best;
}
function keyBefore(a: number[], b: number[]): boolean {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
}

// Soldier training and the levy (never forced): the free villager with fighting on, best priority, then nearest.
export function freeFighterFor(clanId: number, tx: number, ty: number): Colonist | undefined {
  let best: Colonist | undefined;
  let bestKey: number[] | null = null;
  for (const c of colonists.values()) {
    if ((c.clan ?? 0) !== clanId || !isFreeVillager(c)) continue;
    const p = workPriority(c, "fighting");
    if (p === 0) continue;
    // NPC stats: who loves soldiering, then the strongest / steadiest (ties at 5: nearest, as before).
    const fit = jobFit(c, "soldier");
    const key = [p, -fit.love, -fit.suit, (c.postX - tx) ** 2 + (c.postY - ty) ** 2];
    if (!bestKey || keyBefore(key, bestKey)) {
      best = c;
      bestKey = key;
    }
  }
  return best;
}
export function freeFighterCount(clanId: number): number {
  let n = 0;
  for (const c of colonists.values()) if ((c.clan ?? 0) === clanId && isFreeVillager(c) && workPriority(c, "fighting") > 0) n++;
  return n;
}

// The villager v becomes the post worker `unit` (called right after transplantPerson): its old job is dropped and the
// person is marked as placed by priorities.
export function startPriorityShift(v: Colonist, unit: Colonist) {
  villagerJobs.delete(v.id);
  decideWait.delete(v.id);
  if (!unit.person || workTypeOfPost(unit.kind, unit.postX, unit.postY) === undefined) return;
  unit.person.byPriority = true;
  delete unit.person.pinned;
  shiftStart.set(unit.id, state.cycleTick);
}
// Called before the villager is transplanted (its zone job / site must be released while it is still a villager).
export function releaseVillagerForPost(v: Colonist) {
  stopVillagerJob(v);
}

// A post worker goes back to the village and its post is open again.
function leavePost(c: Colonist, why: string) {
  const name = c.person?.name ?? "A worker";
  c.person!.byPriority = undefined;
  delete c.person!.pinned;
  shiftStart.delete(c.id);
  withClan(clanById(c.clan ?? 0), () => {
    queueRespawn(c);
    releaseToVillage(c);
  });
  if (why) workLog.push(`${name}: ${why}`);
}
// Test / debug trail of post changes (bounded).
const workLog: string[] = [];

// Once a second: post workers whose work type is off leave; priority-placed ones leave for a strictly better job
// waiting after their minimum shift (staggered: each worker every WORK_RECHECK_TICKS).
export function updateWorkAssignments() {
  if (workLog.length > 50) workLog.splice(0, workLog.length - 50);
  for (const c of Array.from(colonists.values())) {
    if (!c.person || c.person.child || c.creativeDummy || c.levyOf) continue;
    // A villager's job type set off mid-job is dropped in updateVillagerWork; forget stale runtime state.
    if (c.kind === "villager") continue;
    const t = assignedWorkType(c);
    if (!t) continue;
    const p = workPriority(c, t);
    if (p === 0) {
      leavePost(c, `${WORK_LABEL[t]} is off`);
      continue;
    }
    // F6: given another job.
    if (c.person.job && c.person.job !== t) {
      leavePost(c, `is to do ${WORK_LABEL[c.person.job].toLowerCase()}`);
      continue;
    }
    if (!c.person.byPriority || c.sheltering) continue;
    const since = shiftStart.get(c.id);
    if (since === undefined || since > state.cycleTick) {
      shiftStart.set(c.id, state.cycleTick);
      continue;
    }
    const held = state.cycleTick - since;
    if (held < WORK_MIN_SHIFT_TICKS || (held - WORK_MIN_SHIFT_TICKS) % WORK_RECHECK_TICKS >= 20) continue;
    for (const t2 of WORK_TYPES) {
      const p2 = workPriority(c, t2);
      if (p2 > 0 && p2 < p && t2 !== "fighting" && clanHasWork(c.clan ?? 0, t2)) {
        leavePost(c, `leaves ${WORK_LABEL[t]} for ${WORK_LABEL[t2]}`);
        break;
      }
    }
  }
  updateJobGroups();
  for (const id of villagerJobs.keys()) if (!colonists.has(id)) villagerJobs.delete(id);
  pruneOwnWork();
  for (const id of decideWait.keys()) if (!colonists.has(id)) decideWait.delete(id);
  for (const id of shiftStart.keys()) if (!colonists.has(id)) shiftStart.delete(id);
  for (const [id, h] of heldOff) if (h.until <= state.cycleTick || !colonists.has(id)) heldOff.delete(id);
}

// ---- labels ----
function postLabel(c: { postX: number; postY: number }): string {
  if (!inBounds(c.postX, c.postY)) return "";
  const tile = state.tiles[tileIndex(c.postX, c.postY)] as TileType;
  if (tile === TileType.TownCenter) return "Town Center";
  if (tile === TileType.BuildersGuild) return "Builders' Guild";
  return PROGRESSION_BUILDING_LABEL[tile] ?? "its post";
}
export function workRoleLabel(c: Colonist): string {
  if (c.callUp) return "Levied (militia)";
  if (c.training) return "In training";
  if (c.kind === "villager") return "Free villager";
  const round = roundRoleLabel(c);
  if (round) return `${round}${c.person?.pinned ? " (assigned)" : ""}`;
  const prof = PROGRESSION.stations[inBounds(c.postX, c.postY) ? (state.tiles[tileIndex(c.postX, c.postY)] as TileType) : TileType.Empty];
  const what = c.kind === "builder" ? "Builder" : prof ? PROFESSION_LABEL[prof] : c.kind;
  return `${what} at ${postLabel(c)}${c.person?.pinned ? " (assigned)" : ""}`;
}
const ZONE_JOB_LABEL: Record<string, string> = { till: "tilling", sow: "sowing", tend: "tending crops", harvest: "harvesting", haul: "hauling goods" };
export function workJobLabel(c: Colonist): string {
  if (c.sheltering) return "Sheltering for the night";
  if (c.callUp) return "Fighting (levy)";
  if (c.training) return "Training";
  if (c.kind !== "villager") {
    const t = assignedWorkType(c);
    const zone = zoneJobKind(c);
    if (zone) return `${t ? WORK_LABEL[t] : "Working"}: ${ZONE_JOB_LABEL[zone]}`;
    const verb = c.state === "idle" ? "waiting" : c.state === "returning" || c.state === "toPost" ? "walking" : "working";
    return `${t ? WORK_LABEL[t] : "Working"} at ${postLabel(c)}: ${verb}`;
  }
  const job = villagerJobs.get(c.id);
  if (!job) return ownWorkLabel(c.id) ?? "Idle";
  if (job.type === "animals") return `Animals: ${animalJobLabel(c) || "looking for chores"}`;
  if (job.type === "building") return c.state === "building" ? "Building" : c.state === "repairing" || c.state === "toRepair" ? "Repairing" : "Going to a building site";
  const zone = zoneJobKind(c);
  return `${WORK_LABEL[job.type]}${zone ? `: ${ZONE_JOB_LABEL[zone]}` : ""}`;
}

// ---- the work tab ----
// Rows: the clan's adult civilians (free villagers, workers, builders, trainees, levied villagers); children, soldiers,
// bishops, prisoners (not colonists) and creative dummies are left out.
function workRows(clan: number): Colonist[] {
  const out: Colonist[] = [];
  for (const c of colonists.values()) {
    if ((c.clan ?? 0) !== clan || !c.person || c.person.child || c.creativeDummy || c.levyOf) continue;
    if (!isCivilianKind(c.kind) && !c.callUp) continue;
    out.push(c);
  }
  return out.sort((a, b) => a.person!.name.localeCompare(b.person!.name) || (a.id < b.id ? -1 : 1));
}
export function workTabFor(clan: number): WorkTabSnapshot {
  const rows: WorkTabRow[] = workRows(clan).map((c) => {
    const p = c.person!;
    const assigned = assignedWorkType(c);
    return {
      id: c.id, name: p.name, role: workRoleLabel(c), job: workJobLabel(c),
      pri: WORK_TYPES.map((t) => workPriority(c, t)),
      skill: WORK_TYPES.map((t) => workSkill(p, t)),
      xp: WORK_TYPES.map((t) => typeXp(p, t)),
      ...(assigned ? { assigned } : {}),
      ...(p.job ? { own: p.job } : {}),
      ...(assigned && p.pinned ? { pinned: true } : {}),
      ...(personWinterInfo(c) ?? {}),
      ...(isSick(c) ? { sick: true } : {}),
    };
  });
  return { manual: manualClans.has(clan), rows };
}

function send(player: Player, msg: unknown) {
  if (player.socket.readyState === player.socket.OPEN) player.socket.send(JSON.stringify(msg));
}
// Village people: the person card each player has open (the last workTab.card it asked for).
const cardOf = new WeakMap<Player, unknown>();
export function sendWorkTab(player: Player, ...card: [unknown?]) {
  if (card.length) cardOf.set(player, card[0]);
  const tab = workTabFor(player.clan ?? 0);
  const pc = personCard(player.clan ?? 0, cardOf.get(player));
  send(player, { type: "workTab", tab: pc ? { ...tab, card: pc } : tab });
}

// workSet {ids, work, priority}: set one work type for these people (a cell, or a column's "all"). Manual mode
// stores 0-4; default mode only on / off (priority 0 = off, anything else = back to the default).
export function handleWorkSet(player: Player, m: { ids?: unknown; work?: unknown; priority?: unknown }) {
  const clan = player.clan ?? 0;
  const t = m.work as WorkType;
  const pr = typeof m.priority === "number" && Number.isFinite(m.priority) ? Math.round(m.priority) : -1;
  if (!(WORK_TYPES as readonly string[]).includes(t) || pr < 0 || pr > WORK_PRIORITY_MAX || !Array.isArray(m.ids)) return;
  const manual = manualClans.has(clan);
  for (const id of m.ids.slice(0, 500)) {
    const c = typeof id === "string" ? colonists.get(id) : undefined;
    if (!c || (c.clan ?? 0) !== clan || !c.person || c.person.child) continue;
    const work = (c.person.work ??= {});
    if (manual || pr === 0) work[t] = pr;
    else delete work[t];
    if (Object.keys(work).length === 0) delete c.person.work;
    // Off now: a free villager drops that job at once (posts are left in updateWorkAssignments).
    if (pr === 0 && villagerJobs.get(c.id)?.type === t) stopVillagerJob(c);
  }
  updateWorkAssignments();
  sendWorkTab(player);
}

// workJob {ids, work}: give these people a job, or (null) let them see to it themselves (F6). A work type that was off
// for them is on again; whoever holds a post of another kind leaves it.
export function handleWorkJob(player: Player, m: { ids?: unknown; work?: unknown }) {
  const t = m.work as WorkType | null;
  if ((t !== null && !JOB_CHOICES.includes(t)) || !Array.isArray(m.ids)) return;
  for (const id of m.ids.slice(0, 500)) {
    const c = typeof id === "string" ? colonists.get(id) : undefined;
    if (!c?.person || c.person.child || (c.clan ?? 0) !== (player.clan ?? 0)) continue;
    if (t) {
      c.person.job = t;
      if (c.person.work?.[t] === 0) delete c.person.work[t];
    } else delete c.person.job;
    if (c.kind === "villager") stopVillagerJob(c);
    decideWait.set(c.id, 0);
  }
  updateWorkAssignments();
  sendWorkTab(player);
}

// workMode {manual}: in manual mode the numbers the player gives stand; whoever has none goes on by the defaults and the
// town's need (F4). Back to default keeps only what is off.
export function handleWorkMode(player: Player, manual: unknown) {
  const clan = player.clan ?? 0;
  if (manual === true && !manualClans.has(clan)) {
    manualClans.add(clan);
  } else if (manual === false && manualClans.has(clan)) {
    manualClans.delete(clan);
    for (const c of workRows(clan)) {
      const w = c.person!.work;
      if (!w) continue;
      for (const t of WORK_TYPES) if (w[t] !== 0) delete w[t];
      if (Object.keys(w).length === 0) delete c.person!.work;
    }
  }
  sendWorkTab(player);
}

// ---- gap closure G3: hand-assigned posts ----
// Runtime: people sent back with Unassign, kept off that post by the priorities until `until`.
const heldOff = new Map<string, { posts: Set<string>; until: number }>();
function heldOffPost(id: string, tx: number, ty: number): boolean {
  const h = heldOff.get(id);
  return !!h && h.posts.has(`${tx},${ty}`) && h.until > state.cycleTick;
}

interface PostSlots {
  tx: number;
  ty: number;
  kind: ColonistKind;
  work: WorkType;
  open: number;
  workers: Colonist[];
  // Work buildings: places at its level (workPlacesAt).
  cap?: number;
}
// A place below the building's cap that nobody holds or waits for: only the player fills these (assignWorkerTo).
const hasRoom = (p: PostSlots) => p.cap !== undefined && p.workers.length + p.open < p.cap;
// A worker that holds a post slot (not levied, training or a creative dummy).
function isPostWorker(c: Colonist): boolean {
  return !!c.person && !c.person.child && c.kind !== "villager" && isCivilianKind(c.kind) && !c.callUp && !c.training && !c.levyOf && !c.creativeDummy;
}
// The clan's work posts by anchor tile: open slots (vacancies) and the workers on them. `only` limits it to one tile.
function clanPosts(clan: number, only?: { tx: number; ty: number }): Map<string, PostSlots> {
  const out = new Map<string, PostSlots>();
  const slot = (tx: number, ty: number, kind: ColonistKind): PostSlots | undefined => {
    if (only && (only.tx !== tx || only.ty !== ty)) return undefined;
    const work = workTypeOfPost(kind, tx, ty);
    if (!work) return undefined;
    const key = `${tx},${ty}`;
    let p = out.get(key);
    if (!p) out.set(key, (p = { tx, ty, kind, work, open: 0, workers: [], cap: workPlacesAt(tx, ty) }));
    return p;
  };
  for (const q of respawnQueue) {
    if (q.hero || q.kind === "villager" || !isCivilianKind(q.kind) || (q.clan ?? clanIdAt(q.tx, q.ty)) !== clan) continue;
    const p = slot(q.tx, q.ty, q.kind);
    if (p) p.open++;
  }
  for (const c of colonists.values()) {
    if ((c.clan ?? 0) !== clan || !isPostWorker(c)) continue;
    for (const s of roundOf(c)) slot(s.x, s.y, s.k)?.workers.push(c);
  }
  return out;
}
// The posts of the clan's building at the anchor (tx, ty); a work building with nobody on it and no vacancy queued
// (its worker levied, say) still has its places.
function postsAt(clan: number, tx: number, ty: number): PostSlots | undefined {
  const p = clanPosts(clan, { tx, ty }).get(`${tx},${ty}`);
  if (p || !isWorkBuilding(tx, ty) || clanIdAt(tx, ty) !== clan) return p;
  const kind = workPostKind(tx, ty);
  const work = kind && workTypeOfPost(kind, tx, ty);
  return kind && work ? { tx, ty, kind, work, open: 0, workers: [], cap: workPlacesAt(tx, ty) } : undefined;
}
function postRole(p: PostSlots): string {
  if (p.kind === "builder") return "Builder";
  const prof = PROGRESSION.stations[state.tiles[tileIndex(p.tx, p.ty)] as TileType];
  return prof ? PROFESSION_LABEL[prof] : p.kind;
}
function postName(p: PostSlots): string {
  return postLabel({ postX: p.tx, postY: p.ty });
}
const dist2 = (c: Colonist, tx: number, ty: number) => {
  const t = tileOfPixel(c.x, c.y);
  return (t.x - tx) ** 2 + (t.y - ty) ** 2;
};

// BuildingInfo.posts for the building at (tx, ty) (an anchor), or undefined when it has no work posts.
export function buildingPostsInfo(clan: number, tx: number, ty: number): BuildingPostsInfo | undefined {
  const p = postsAt(clan, tx, ty);
  if (!p) return undefined;
  const t = p.work;
  // NPC stats: best suited first (loves it, skill level, stats; then XP and distance as before).
  const job = jobOfPost(p.kind, tx, ty);
  const candidates = Array.from(colonists.values())
    .filter((c) => (c.clan ?? 0) === clan && isFreeVillager(c) && !!c.person && workPriority(c, t) > 0)
    .map((c) => ({ c, skill: workSkill(c.person!, t), xp: typeXp(c.person!, t), d: dist2(c, tx, ty), fit: jobFit(c, job) }))
    .sort((a, b) => b.fit.love - a.fit.love || b.skill - a.skill || b.fit.suit - a.fit.suit || b.xp - a.xp || a.d - b.d)
    .slice(0, WORK_POST_CANDIDATES_MAX)
    .map(({ c, skill, fit }) => ({ id: c.id, name: c.person!.name, skill, job: workJobLabel(c), ...(fit.text ? { fit: fit.text } : {}) }));
  return {
    work: t, role: postRole(p), open: p.open,
    workers: p.workers.map((w) => ({ id: w.id, name: w.person!.name, skill: workSkill(w.person!, t), pinned: !!w.person!.pinned })),
    candidates,
    canAssign: p.open > 0 || hasRoom(p) || p.workers.some((w) => w.person!.byPriority && !w.person!.pinned),
    ...(p.cap !== undefined ? { cap: p.cap } : {}),
  };
}

// Hand-assign the free villager `id` to the post at (tx, ty): "" when done, else why not.
export function assignWorkerTo(clan: number, id: string, tx: number, ty: number, placed?: (unit: Colonist) => void): string {
  if (!inBounds(tx, ty)) return "No building there";
  ({ x: tx, y: ty } = anchorOfTile(tx, ty));
  if (clanIdAt(tx, ty) !== clan) return "Not your building";
  const v = colonists.get(id);
  if (!v || (v.clan ?? 0) !== clan || !v.person) return "Not one of your people";
  const name = v.person.name;
  if (v.person.child) return `${name} is too young to work`;
  if (!isFreeVillager(v)) return `${name} is not a free villager (already working a post, training, levied or a soldier)`;
  const p = postsAt(clan, tx, ty);
  if (!p) return "This building has no work posts";
  if (workPriority(v, p.work) === 0) return `${WORK_LABEL[p.work]} is off for ${name}`;
  // Several workers per work building: a place below its cap is taken at once; at the cap a priority-placed worker
  // gives way.
  if (p.open === 0 && !hasRoom(p)) {
    const bump = p.workers.find((w) => w.person!.byPriority && !w.person!.pinned);
    if (!bump) return `No free place at ${postName(p)}: ${p.cap !== undefined ? `${p.workers.length}/${p.cap} workers, all` : "every worker there is"} assigned by hand`;
    // Village people: a job taken from someone makes rivals of the two.
    noteJobTaken(bump.id, v.id);
    // Rounds: someone with other stations only gives this one up.
    if (giveUpStation(bump, tx, ty)) respawnQueue.push({ tx, ty, kind: p.kind, ticksRemaining: 0, ...(clan ? { clan } : {}) });
    else leavePost(bump, `gives the post at ${postName(p)} to ${name}`);
  }
  // The open vacancy if there is one (the bumped worker may have left one); else a place below the cap.
  const qi = respawnQueue.findIndex((q) => !q.hero && q.tx === tx && q.ty === ty && q.kind === p.kind);
  if (qi >= 0) respawnQueue.splice(qi, 1);
  else if (p.cap === undefined) return `No free slot at ${postName(p)}`;
  stopVillagerJob(v);
  decideWait.delete(v.id);
  heldOff.delete(v.id);
  const unit = withClan(clanById(clan), () => spawnColonistForPost(tx, ty, p.kind));
  transplantPerson(v, unit);
  unit.person!.byPriority = undefined;
  unit.person!.pinned = true;
  // A place given by hand is the later word.
  delete unit.person!.job;
  shiftStart.delete(unit.id);
  placed?.(unit);
  workLog.push(`${name}: assigned to ${postName(p)} by hand`);
  return "";
}

// Send the post worker `id` back to the village (its post opens; priorities do not put it back there for a while).
export function unassignWorker(clan: number, id: string): string {
  const c = colonists.get(id);
  if (!c || (c.clan ?? 0) !== clan || !c.person) return "Not one of your people";
  if (!isPostWorker(c) || !assignedWorkType(c)) return `${c.person.name} has no post to leave`;
  heldOff.set(c.id, { posts: new Set(roundOf(c).map((q) => `${q.x},${q.y}`)), until: state.cycleTick + WORK_UNASSIGN_HOLD_TICKS });
  leavePost(c, `unassigned from ${postLabel(c)}`);
  return "";
}

// Every work place of the clan with room for one more, for a job asked for in talk: also for someone who holds another
// post already (talkDeals.ts takes them off it first).
export interface JobPlace { tx: number; ty: number; name: string; dist: number; love: number }
export function jobPlacesFor(clan: number, id: string): JobPlace[] {
  const v = colonists.get(id);
  if (!v?.person || v.person.child || (v.clan ?? 0) !== clan || !(isFreeVillager(v) || isPostWorker(v))) return [];
  const out: JobPlace[] = [];
  for (const p of clanPosts(clan).values()) {
    if (p.workers.includes(v) || workPriority(v, p.work) === 0) continue;
    if (p.open === 0 && !hasRoom(p) && !p.workers.some((w) => w.person!.byPriority && !w.person!.pinned)) continue;
    out.push({ tx: p.tx, ty: p.ty, name: `${postRole(p)} at ${postName(p)}`, dist: Math.sqrt(dist2(v, p.tx, p.ty)), love: jobFit(v, jobOfPost(p.kind, p.tx, p.ty)).love });
  }
  return out;
}

// The posts near person `id` it could be assigned to: an open slot or a priority-placed worker to replace.
export function workPostsFor(clan: number, id: string): WorkPostOption[] {
  const v = colonists.get(id);
  if (!v || (v.clan ?? 0) !== clan || !v.person || !isFreeVillager(v)) return [];
  const out: (WorkPostOption & { love: number; suit: number })[] = [];
  for (const p of clanPosts(clan).values()) {
    const room = hasRoom(p);
    const bump = p.open === 0 && !room && p.workers.some((w) => w.person!.byPriority && !w.person!.pinned);
    if ((p.open === 0 && !room && !bump) || workPriority(v, p.work) === 0) continue;
    const fit = jobFit(v, jobOfPost(p.kind, p.tx, p.ty));
    out.push({
      tx: p.tx, ty: p.ty, name: `${postRole(p)} at ${postName(p)}`, work: p.work, open: room ? p.cap! - p.workers.length : p.open, bump,
      dist: Math.round(Math.sqrt(dist2(v, p.tx, p.ty))), skill: workSkill(v.person, p.work), ...(fit.text ? { fit: fit.text } : {}),
      love: fit.love, suit: fit.suit,
    });
  }
  // NPC stats: the work this person suits best first (loves it, then stats), then nearest as before.
  return out.sort((a, b) => b.love - a.love || b.suit - a.suit || a.dist - b.dist).slice(0, WORK_POST_OPTIONS_MAX).map(({ love: _l, suit: _s, ...o }) => o);
}

export function handleAssignWorker(player: Player, m: { id?: unknown; tileX?: unknown; tileY?: unknown }) {
  if (typeof m.id !== "string" || typeof m.tileX !== "number" || typeof m.tileY !== "number") return;
  const why = assignWorkerTo(player.clan ?? 0, m.id, Math.floor(m.tileX), Math.floor(m.tileY));
  if (why) send(player, { type: "event", category: "build", text: why });
  sendWorkTab(player);
}
export function handleUnassignWorker(player: Player, m: { id?: unknown }) {
  if (typeof m.id !== "string") return;
  const why = unassignWorker(player.clan ?? 0, m.id);
  if (why) send(player, { type: "event", category: "build", text: why });
  sendWorkTab(player);
}
export function handleWorkPosts(player: Player, m: { id?: unknown }) {
  if (typeof m.id !== "string") return;
  send(player, { type: "workPosts", id: m.id, posts: workPostsFor(player.clan ?? 0, m.id) });
}

// ---- job groups (Q3.17) ----
// A target number of post workers per work type for a clan (the Towns window's Jobs tab), instead of assigning people
// one by one. Once a second the gap to the target is filled with hand-style placements (pinned, like assignWorkerTo):
// idle free villagers first, then ones busy on a village job, into open vacancies and the building's extra places.
// Above the target, only workers the groups placed are sent back (people the village or the player placed stay, so a
// target below that count is a floor). Targets are saved (workTargets); who the groups placed is not.
export const JOB_GROUP_TYPES: readonly WorkType[] = ["farming", "woodcutting", "mining", "hunting", "cooking", "crafting"];
export const JOB_GROUP_MAX = 200;
const JOB_GROUP_FILLS_PER_SECOND = 4;
const jobTargets = new Map<number, Partial<Record<WorkType, number>>>();
const groupPlaced = new Set<string>();

function updateJobGroups() {
  for (const id of groupPlaced) if (!colonists.has(id)) groupPlaced.delete(id);
  for (const [clan, targets] of jobTargets) {
    const posts = Array.from(clanPosts(clan).values());
    let free: Colonist[] | undefined;
    for (const t of JOB_GROUP_TYPES) {
      const target = targets[t];
      if (target === undefined) continue;
      const mine = posts.filter((p) => p.work === t);
      const have = mine.reduce((n, p) => n + p.workers.length, 0);
      if (have > target) {
        let extra = have - target;
        for (const p of mine) {
          for (const w of p.workers) {
            if (extra <= 0 || !groupPlaced.has(w.id)) continue;
            if (unassignWorker(clan, w.id) !== "") continue;
            groupPlaced.delete(w.id);
            // The post it leaves is not offered to the village again: that would refill the group.
            const qi = respawnQueue.findIndex((q) => !q.hero && q.tx === p.tx && q.ty === p.ty && q.kind === p.kind);
            if (qi >= 0) respawnQueue.splice(qi, 1);
            extra--;
          }
        }
        continue;
      }
      let need = Math.min(target - have, JOB_GROUP_FILLS_PER_SECOND);
      if (need <= 0) continue;
      free ??= Array.from(colonists.values()).filter((c) => (c.clan ?? 0) === clan && isFreeVillager(c) && !!c.person);
      // Open vacancies first, then the extra places.
      for (const p of mine.filter((q) => q.open > 0 || hasRoom(q)).sort((a, b) => b.open - a.open)) {
        while (need > 0) {
          const cands = free.filter((c) => workPriority(c, t) > 0);
          // Idle first (no village job), then the one nearest the post.
          let pick: Colonist | undefined;
          let pickKey: number[] | null = null;
          for (const c of cands) {
            const key = [villagerJobs.has(c.id) ? 1 : 0, dist2(c, p.tx, p.ty)];
            if (!pickKey || keyBefore(key, pickKey)) { pick = c; pickKey = key; }
          }
          if (!pick) return;
          free.splice(free.indexOf(pick), 1);
          const why = assignWorkerTo(clan, pick.id, p.tx, p.ty, (u) => groupPlaced.add(u.id));
          if (why === "") need--;
          else if (why.startsWith("No free")) break;
        }
        if (need <= 0) break;
      }
    }
  }
}

// The Jobs tab: per job the post workers now, the target (null: not set), the places the buildings offer and the
// free villagers who could take one.
export function jobGroupRows(clan: number): JobGroupRow[] {
  const posts = Array.from(clanPosts(clan).values());
  const idle = Array.from(colonists.values()).filter((c) => (c.clan ?? 0) === clan && isFreeVillager(c) && !!c.person).length;
  return JOB_GROUP_TYPES.map((t) => {
    const mine = posts.filter((p) => p.work === t);
    const target = jobTargets.get(clan)?.[t];
    return {
      work: t, label: WORK_LABEL[t], have: mine.reduce((n, p) => n + p.workers.length, 0), target: target ?? null,
      places: mine.reduce((n, p) => n + (p.cap ?? p.workers.length + p.open), 0), idle,
    };
  });
}
// Q4.14: each workplace of the clan with its workers and places (the work cover overlay).
// Counts whoever works there, villagers with a job or not (creative mode's workers), and the work buildings with nobody.
export function workCover(clan: number): { x: number; y: number; have: number; places: number }[] {
  const out = new Map<string, { x: number; y: number; have: number; places: number }>();
  for (const p of clanPosts(clan).values()) out.set(`${p.tx},${p.ty}`, { x: p.tx, y: p.ty, have: p.workers.length, places: p.cap ?? p.workers.length + p.open });
  const at = (x: number, y: number) => {
    let p = out.get(`${x},${y}`);
    if (!p) out.set(`${x},${y}`, (p = { x, y, have: 0, places: workPlacesAt(x, y) ?? 0 }));
    return p;
  };
  for (const c of colonists.values()) {
    if ((c.clan ?? 0) === clan && !isPostWorker(c) && !c.person && c.kind !== "villager" && isCivilianKind(c.kind) && workTypeOfPost(c.kind, c.postX, c.postY)) at(c.postX, c.postY).have++;
  }
  for (const type of Object.keys(PROGRESSION.stations).map(Number)) for (const i of tileIndicesOf(type as TileType)) {
    const x = i % state.WORLD_TILES_X, y = Math.floor(i / state.WORLD_TILES_X);
    if (ownerAt(i) === 0 && clanIdAt(x, y) === clan && isWorkBuilding(x, y)) at(x, y);
  }
  for (const p of out.values()) p.places = Math.max(p.places, p.have);
  return Array.from(out.values());
}
export function handleJobTarget(player: Player, m: { work?: unknown; count?: unknown }) {
  const t = m.work as WorkType;
  if (!JOB_GROUP_TYPES.includes(t)) return;
  const clan = player.clan ?? 0;
  const targets = jobTargets.get(clan) ?? {};
  if (m.count === null) delete targets[t];
  else if (typeof m.count === "number" && Number.isFinite(m.count)) targets[t] = Math.min(JOB_GROUP_MAX, Math.max(0, Math.floor(m.count)));
  else return;
  if (Object.keys(targets).length) jobTargets.set(clan, targets);
  else jobTargets.delete(clan);
}
export function jobTargetsForSave(): Record<number, Partial<Record<WorkType, number>>> | undefined {
  return jobTargets.size ? Object.fromEntries(jobTargets) : undefined;
}

// ---- saves ----
export function workForSave(): number[] | undefined {
  return manualClans.size ? Array.from(manualClans) : undefined;
}
export function restoreWork(manual: number[] | undefined, targets?: Record<number, Partial<Record<WorkType, number>>>) {
  manualClans.clear();
  resetOwnWork();
  jobTargets.clear();
  groupPlaced.clear();
  for (const [clan, t] of Object.entries(targets ?? {})) jobTargets.set(Number(clan), { ...t });
  for (const id of manual ?? []) if (typeof id === "number") manualClans.add(id);
  villagerJobs.clear();
  decideWait.clear();
  shiftStart.clear();
  heldOff.clear();
  workLog.length = 0;
}

// Test hooks: runtime state.
export function workDebug() {
  return {
    manual: Array.from(manualClans),
    jobs: Object.fromEntries(Array.from(villagerJobs, ([id, j]) => [id, j.type])),
    log: [...workLog],
  };
}
