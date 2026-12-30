// people.ts: Village life (docs/colony2d/PLAN-village-life.md). Phase 2: homes, children, aging, immigrants and
// rescued prisoners; phase 3: training soldiers at unit buildings from a free villager + tier-matched gear.
// The person model itself (Colonist.person, free villagers, staffPost / vacancies) lives in colonists.ts.
import { noteLife } from "./lifeEvents.js";
import { reignHooks } from "./reignLog.js";
import { TICK_RATE, TILE_SIZE, TileType, type ColonistKind, type EquipSlot } from "@colony/shared/protocol";
import type { HeirCandidateSnapshot } from "@colony/shared/protocol";
import { familyNameOf } from "@colony/shared/personNames";
import { isSoldierKind } from "./unitKinds.js";
import type { Colonist, HearthState, Player, TownCenter, Training } from "./types.js";
import {
  BIRTH_CHANCE_PER_COUPLE, BIRTH_MIN_FOOD, BIRTH_MIN_FOOD_DAYS, FOOD_PER_COLONIST_PER_DAY, COUPLE_BIRTH_COOLDOWN_DAYS, HEIR_GOLD_SHARE, HEIR_SKILL_SHARE, CHILD_MATURE_DAYS, GAME_DAY_TICKS,
  IMMIGRANTS_PER_WEEK, IMMIGRATION_MIN_HAPPINESS, YOUNG_CAMP_DAYS, YOUNG_CAMP_PEOPLE, KEEP_POPULATION_PER_LEVEL, PRISONERS_PER_CAMP, RELATION_CAPTIVES_MAX, RELATION_PER_CAPTIVE, RENOWN_PER_CAPTIVE,
  PRISONER_DISTANCE_MAX_BONUS, PRISONER_DISTANCE_STEP_TILES,
  TOWN_CENTER_BASE_POPULATION, TOWN_CENTER_LEVEL_POPULATION_BONUS, TRAIN_BATCH_MAX, VILLAGE_LEVY_COOLDOWN_TICKS,
  RAID_MUSTER_CLEAR_TILES, RAID_MUSTER_PER_RAIDER, RAID_MUSTER_TILES, VILLAGE_LEVY_TICKS, MILITIA_BASIC_GEAR_TIERS, TROOP_LEVEL_GEAR_TIER,
} from "./constants.js";
import { chargeRuns, colonists, hearths, mobs, players, respawnQueue, sites, state } from "./state.js";
import { getBuildingLevel, inBounds, ownerAt, resourceKey, tileIndex, tileToPixelCenter, TOWN_CENTER_TILE } from "./tiles.js";
import {freeHomeLots} from "./zones.js";
import {setTile} from "./chunks.js";
import {broadcastTileUpdate} from "./net.js";
import { tileIndicesOfAny } from "./chunks.js";
import { chapelReviveMult, usableBedIndices } from "./structures.js";
import {
  findTownCenterAt, freeVillagerFor, houseCapacity, isCivilianKind, isHouseTile, isValidPostTile, nearestTownCenter,
  newPerson, personAgeDays, queueRespawn, releaseToVillage, settlementOf, settlementStats, spawnColonistForPost, spawnVillager,
  transplantPerson, leaveShelter,
} from "./colonists.js";
import { leaveOrderGroup } from "./orders.js";
import { newPersonStats } from "./personStats.js";
import { troopsAtPost, unitBuildingSlots } from "./units.js";
import { drillStart, setSoldierLevel } from "./soldierLevels.js";
import { clanIdAt, clanTownCenters, forEachClan, inClan, townCentersOfClan, withClan, clanById } from "./clans.js";
import { broadcastEvent } from "./net.js";
import { crierAnnounce } from "./crier.js";
import { adjustRelation, attackerClan } from "./sites.js";
import { sendEvent } from "./construction.js";
import { captiveHome } from "./raidRewards.js";
import { addRenown } from "./renown.js";
import { heroKey, heroProfileFor, heroProfileOf, playerMaxHp, recomputeHeroProfile } from "./heroes.js";
import { releaseResourceReservation } from "./economy.js";
import { isSummoned } from "./spells.js";
import { spawnPointNearTownCenter } from "./colonists.js";
import { followersInsideForSave, removeFollower } from "./followers.js";
import { childrenOf, heroBirthsDawn, kinRelation, succeedFamily, writeEpitaph } from "./family.js";
import { freeFighterCount, freeFighterFor, releaseVillagerForPost, workPriority } from "./work.js";
import { lifeOf } from "./herolife.js";
import { WOUNDED_TICKS } from "./playerCombat.js";
import { FAMILY_HEIR_GOLD_SHARE, FAMILY_HEIR_SKILL_SHARE, KIN_LABEL, type HeroSkill, type KinRelation } from "@colony/shared/herolife";

const isAdult = (c: Colonist) => !!c.person && !c.person.child;

// ---- Homes ----
// Beds: a Town Center TOWN_CENTER_BASE_POPULATION (+ its level bonus), a house its capacity, a Keep
// KEEP_POPULATION_PER_LEVEL per level. Run at dawn: anyone whose home is gone or over-full moves to the nearest
// home with room (or none: -1).
export function assignHomes() {
  const beds = new Map<string, { x: number; y: number; free: number }>();
  for (const tc of clanTownCenters()) {
    beds.set(resourceKey(tc.x, tc.y), { x: tc.x, y: tc.y, free: TOWN_CENTER_BASE_POPULATION + TOWN_CENTER_LEVEL_POPULATION_BONUS * (tc.level - 1) });
  }
  for (const i of tileIndicesOfAny([TileType.House, TileType.BigHouse, TileType.HouseLevel2, TileType.Keep])) {
    const x = i % state.WORLD_TILES_X;
    const y = Math.floor(i / state.WORLD_TILES_X);
    if (ownerAt(i)!==0||clanIdAt(x, y) !== state.clan.id) continue;
    const t = state.tiles[i] as TileType;
    beds.set(resourceKey(x, y), { x, y, free: isHouseTile(t) ? houseCapacity(t) : KEEP_POPULATION_PER_LEVEL * getBuildingLevel(x, y) });
  }
  // Modular building phase 1: each bed in a roofed room (a built bedroom) is one person's home.
  for (const i of usableBedIndices()) {
    const x = i % state.WORLD_TILES_X;
    const y = Math.floor(i / state.WORLD_TILES_X);
    if (clanIdAt(x, y) === state.clan.id) beds.set(resourceKey(x, y), { x, y, free: 1 });
  }
  // Phase 6: a Town Center is only a shelter: people sleeping there move into a free house / keep / bed once there
  // is one (homes used to be kept for good, so a new bedroom housed nobody of the starting ten).
  const tcKeys = new Set(clanTownCenters().map((tc) => resourceKey(tc.x, tc.y)));
  const homeless: Colonist[] = [];
  const atTc: Colonist[] = [];
  for (const c of colonists.values()) {
    // Q3.2: soldiers take no bed (populationCostOf), so they hold no home either.
    if (!c.person || !inClan(c) || isSoldierKind(c.kind)) continue;
    const key = resourceKey(c.person.homeX, c.person.homeY);
    const b = beds.get(key);
    if (b && tcKeys.has(key)) atTc.push(c);
    else if (b && b.free > 0) b.free--;
    else homeless.push(c);
  }
  const open = Array.from(beds.values());
  let roomy = open.reduce((n, b) => n + (tcKeys.has(resourceKey(b.x, b.y)) ? 0 : Math.max(0, b.free)), 0) - homeless.length;
  for (const c of atTc) {
    const b = beds.get(resourceKey(c.person!.homeX, c.person!.homeY))!;
    if (roomy > 0 || b.free <= 0) {
      homeless.push(c);
      roomy--;
    } else b.free--;
  }
  for (const c of homeless) {
    let best: { x: number; y: number; free: number } | undefined;
    let bestD = Infinity;
    for (const b of open) {
      if (b.free <= 0) continue;
      // A real home (house, keep, bed) before a Town Center shelter.
      const d = (b.x - c.postX) ** 2 + (b.y - c.postY) ** 2 + (tcKeys.has(resourceKey(b.x, b.y)) ? 1e9 : 0);
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    c.person!.homeX = best ? best.x : -1;
    c.person!.homeY = best ? best.y : -1;
    if (best) best.free--;
  }
}

// ---- Phase 2: growth ----
function settlementLabel(tc: TownCenter): string {
  return tc.name ?? "the village";
}

function bornChild(tc: TownCenter, parents: Colonist[]): Colonist {
  // Q1.1: the child takes a parent's family name.
  const family = parents.map((c) => familyNameOf(c.person?.name)).find(Boolean);
  const p = newPerson("born", state.cycleTick, family);
  p.child = true;
  p.parents = parents.map((c) => c.id);
  // NPC stats: a child takes after its parents.
  p.stats = newPersonStats(parents.map((c) => c.person?.stats));
  for (const c of parents) noteLife(c, "child", p.name);
  return spawnVillager(tc, p);
}

// Couples (2026-11-06): a settlement's adults pair up and stay paired (Person.partner, the other's colonist id) while
// both live in the same settlement; the widowed, newcomers and the moved re-pair with another unpaired adult at
// dawn. The hero's family (a person with a hero spouse, family.ts) has its own birth rules and never pairs here.
function settlementCouples(adults: Colonist[]): [Colonist, Colonist][] {
  // A hero's spouse (Person.spouse not one of the colonists) has its own birth rules; villagers wed to each other
  // (romance.ts: spouse = partner) stay a couple here.
  const here = new Set(adults.filter((c) => !(c.person!.spouse && !colonists.has(c.person!.spouse)) && c.kind !== "hero"));
  const couples: [Colonist, Colonist][] = [];
  const single: Colonist[] = [];
  for (const c of [...here].sort((x, y) => (x.id < y.id ? -1 : 1))) {
    const pid = c.person!.partner;
    const mate = pid ? colonists.get(pid) : undefined;
    if (mate && here.has(mate) && mate.person!.partner === c.id) {
      if (c.id < mate.id) couples.push([c, mate]);
      continue;
    }
    c.person!.partner = undefined;
    single.push(c);
  }
  // Village people: sweethearts pair with each other first, the rest as before.
  for (let i = 0; i < single.length; i++) {
    const sw = single[i].person!.village?.sweetheart;
    const j = sw ? single.findIndex((x, k) => k > i && x.id === sw) : -1;
    if (j < 0) continue;
    const [a, b] = [single[i], single[j]];
    single.splice(j, 1);
    single.splice(i--, 1);
    a.person!.partner = b.id;
    b.person!.partner = a.id;
    couples.push([a, b]);
  }
  for (let i = 0; i + 1 < single.length; i += 2) {
    const [a, b] = [single[i], single[i + 1]];
    a.person!.partner = b.id;
    b.person!.partner = a.id;
    couples.push([a, b]);
  }
  return couples;
}

// Births and immigrants, once per dawn for the active clan. `force` (test hooks / creative) skips the dice.
export function peopleDawnForClan(force: { birth?: boolean; immigrant?: boolean; heroBirth?: boolean } = {}) {
  assignHomes();
  heroBirthsDawn(force.heroBirth === true);
  const food = state.stock.grain + state.stock.meat + state.stock.fruit;
  // Phase 6 balance: births wait for BIRTH_MIN_FOOD_DAYS of the clan's upkeep in stock.
  let eaters = 0;
  for (const c of colonists.values()) if (c.person && inClan(c)) eaters++;
  const birthFood = Math.max(BIRTH_MIN_FOOD, eaters * FOOD_PER_COLONIST_PER_DAY * BIRTH_MIN_FOOD_DAYS);
  const stats = settlementStats();
  for (const st of stats) {
    const tc = st.tc;
    const adults = Array.from(colonists.values()).filter((c) => isAdult(c) && inClan(c) && settlementOf(c) === tc);
    for (const [a, b] of settlementCouples(adults)) {
      if (st.used >= st.cap && !state.creative) break;
      const last = Math.max(a.person!.lastBirthTick ?? -Infinity, b.person!.lastBirthTick ?? -Infinity);
      if (!force.birth && state.cycleTick - last < COUPLE_BIRTH_COOLDOWN_DAYS * GAME_DAY_TICKS) continue;
      if (!force.birth && (food < birthFood || Math.random() >= BIRTH_CHANCE_PER_COUPLE)) continue;
      const child = bornChild(tc, [a, b]);
      a.person!.lastBirthTick = state.cycleTick;
      b.person!.lastBirthTick = state.cycleTick;
      tc.lastBirthTick = state.cycleTick;
      st.used++;
      broadcastEvent("build", `A child is born in ${settlementLabel(tc)}: ${child.person!.name}, to ${a.person!.name} and ${b.person!.name}`);
      crierAnnounce(state.clan.id, "birth", `A child is born in ${settlementLabel(tc)}: ${child.person!.name}, to ${a.person!.name} and ${b.person!.name}`, { subject: child.person!.name, key: `birth:${child.id}` });
      // A forced birth (test hooks / creative) is one child per settlement, as before.
      if (force.birth) break;
    }
  }
  // Immigrants: ~IMMIGRANTS_PER_WEEK a week at happiness 100, none at or below IMMIGRATION_MIN_HAPPINESS.
  const happy = Math.max(0, (state.colonyHappiness - IMMIGRATION_MIN_HAPPINESS) / (100 - IMMIGRATION_MIN_HAPPINESS));
  // Q6.5 (James): a camp founded by a Wanderer or Knight meets only first-night raids until it has YOUNG_CAMP_PEOPLE people
  // or YOUNG_CAMP_DAYS have passed; from then on raids grow as they would for a village founded that day.
  const pr = state.progress, held = pr.smallDays ?? 0;
  if (state.solo && state.rules.start && pr.settledDay !== undefined && eaters < YOUNG_CAMP_PEOPLE && held < YOUNG_CAMP_DAYS &&
    Math.floor(state.cycleTick / GAME_DAY_TICKS) - pr.settledDay === held + 1) pr.smallDays = held + 1;
  // Q6.5: a young camp of a start scenario, with food in store, draws a settler every dawn until it can stand by itself.
  const young = !!state.rules.start && state.clan.id === 0 && happy > 0 && eaters < YOUNG_CAMP_PEOPLE && food >= eaters * FOOD_PER_COLONIST_PER_DAY;
  if (force.immigrant || young || Math.random() < (IMMIGRANTS_PER_WEEK / 7) * happy) welcomeImmigrant(stats, young ? "having heard of your new camp" : "");
  prisonersDawnForClan();
}

// The Town Center of the active clan's least crowded settlement with a free bed (null: no room).
export function roomForNewcomer(stats = settlementStats()) {
  const lots = freeHomeLots(state.clan.id);
  const capacity = (s: typeof stats[number]) => Math.min(s.tierCap, s.cap + (lots.get(s.tc.x + "," + s.tc.y) ?? 0));
  return stats.filter((s) => s.used < capacity(s)).sort((x, y) => x.used / capacity(x) - y.used / capacity(y))[0]?.tc ?? null;
}

// One immigrant for the active clan in its least crowded settlement with a free bed (null: no room). `why` is told
// after the arrival ("drawn by the harvest feast"). Festivals (festivals.ts) call it too.
export function welcomeImmigrant(stats = settlementStats(), why = "", name = ""): Colonist | null {
  const tc = roomForNewcomer(stats);
  if (!tc) return null;
  const v = spawnVillager(tc, { ...newPerson("immigrant"), ...(name ? { name } : {}) });
  const text = `${v.person!.name} arrives from afar${why ? `, ${why},` : ""} and settles in ${settlementLabel(tc)}`;
  broadcastEvent("build", text);
  crierAnnounce(state.clan.id, "arrival", text, { subject: v.person!.name, key: `arrival:${v.id}` });
  return v;
}

export function peopleDawn() {
  forEachClan(() => peopleDawnForClan());
}

// Children grow up after CHILD_MATURE_DAYS (checked once a second).
export function updateAging() {
  for (const c of colonists.values()) {
    if (!c.person?.child || personAgeDays(c.person) < CHILD_MATURE_DAYS) continue;
    c.person.child = false;
    withClan(clanById(c.clan ?? 0), () => broadcastEvent("build", `${c.person!.name} has grown up and is ready to work`));
  }
}

// Prisoners a camp hearth at `at` holds: PRISONERS_PER_CAMP, more the farther it is from the start.
export function rollPrisoners(at: { x: number; y: number }): number {
  const [lo, hi] = PRISONERS_PER_CAMP;
  const far = Math.hypot(at.x - TOWN_CENTER_TILE.x, at.y - TOWN_CENTER_TILE.y);
  return lo + Math.floor(Math.random() * (hi - lo + 1)) + Math.min(PRISONER_DISTANCE_MAX_BONUS, Math.floor(far / PRISONER_DISTANCE_STEP_TILES));
}

// `n` freed prisoners join the active clan's nearest settlement to (px, py), whether it has beds for them or not (F10:
// they come at once; births and settlers wait until the houses catch up). Returns their names.
function admitPrisoners(n: number, px: number, py: number): { names: string[]; where: TownCenter | null } {
  const names: string[] = [];
  let where: TownCenter | null = null;
  const stats = settlementStats().map((st) => ({ tc: st.tc, room: n }));
  stats.sort((a, b) => {
    const ca = tileToPixelCenter(a.tc);
    const cb = tileToPixelCenter(b.tc);
    return Math.hypot(ca.x - px, ca.y - py) - Math.hypot(cb.x - px, cb.y - py);
  });
  for (const st of stats) {
    while (names.length < n && st.room > 0) {
      names.push(spawnVillager(st.tc, newPerson("rescued")).person!.name);
      st.room--;
      where ??= st.tc;
    }
  }
  return { names, where };
}

// A bandit / monster camp, fort or lair falls: its prisoners (HearthState.prisoners) are freed and join the clan at once
// as townsfolk (F10), who find their own work (ownWork.ts). Freed by a hero, their thanks bring the clan renown and
// standing with the nearest town, whose folk they were. Human settlements hold none.
export function rescuePrisoners(h: HearthState, attackerKey?: string) {
  if (h.siteKind === "fort" && sites.get(h.siteId)?.faction === "human") return;
  const clanId = attackerClan(attackerKey);
  if (townCentersOfClan(clanId).length === 0) return;
  const n = h.prisoners ?? rollPrisoners(h);
  if (n <= 0) return;
  h.prisoners = 0;
  if(h.campTemplate?.startsWith('region-bandit-')){const r=h.campRadius??9;for(let y=h.y-r;y<=h.y+r;y++)for(let x=h.x-r;x<=h.x+r;x++)if(inBounds(x,y)&&state.tiles[tileIndex(x,y)]===TileType.PrisonCage){setTile(tileIndex(x,y),TileType.Empty);broadcastTileUpdate(x,y,TileType.Empty);}}
  const hero = attackerKey?.startsWith("p:") ? players.get(attackerKey.slice(2)) : undefined;
  if (hero && (hero.clan ?? 0) === clanId) {
    const town = captiveHome(h.x, h.y), rel = Math.min(RELATION_CAPTIVES_MAX, RELATION_PER_CAPTIVE * n);
    if (town) adjustRelation(clanId, town.id, rel);
    sendEvent(hero, "build", `${n} captive${n > 1 ? "s" : ""} freed: renown +${addRenown(clanById(clanId), RENOWN_PER_CAPTIVE * n)}${town ? `, ${town.name} +${rel}` : ""}`);
  }
  settleCaptives(h, clanId, n);
}

// `n` freed captives of camp `h` join clan `clanId`; with no settlement standing they wait at the fallen camp
// (prisonersWaiting) and come in at dawn (prisonersDawnForClan). Returns how many came in now.
// clearing.ts: captives freed by troops on a "clear" order walk home with them first.
export const freedHooks: { take: ((n: number) => void) | null } = { take: null };
export function settleCaptives(h: HearthState, clanId: number, n: number): number {
  if (freedHooks.take) {
    freedHooks.take(n);
    return n;
  }
  const p = tileToPixelCenter(h);
  return withClan(clanById(clanId), () => {
    const { names, where } = admitPrisoners(n, p.x, p.y);
    const left = n - names.length;
    if (names.length > 0) {
      broadcastEvent("build", `Prisoners freed: ${names.join(", ")} join ${settlementLabel(where!)}`);
      crierAnnounce(clanId, "arrival", `Prisoners freed: ${names.join(", ")} join ${settlementLabel(where!)}`, { subject: names.join(", ") });
    }
    if (left > 0) {
      h.prisonersWaiting = (h.prisonersClan === clanId ? h.prisonersWaiting ?? 0 : 0) + left;
      h.prisonersClan = clanId;
      broadcastEvent("build", `${left} freed prisoner${left > 1 ? "s wait" : " waits"} at the camp: build houses (or a Keep) and they will come at dawn`);
    }
    return names.length;
  });
}

// Dawn, per clan: freed prisoners waiting at fallen camps come in while there is room.
export function prisonersDawnForClan() {
  for (const h of hearths.values()) {
    if (!h.prisonersWaiting || h.prisonersClan !== state.clan.id) continue;
    const p = tileToPixelCenter(h);
    const { names, where } = admitPrisoners(h.prisonersWaiting, p.x, p.y);
    if (names.length === 0) continue;
    h.prisonersWaiting -= names.length;
    if (h.prisonersWaiting <= 0) {
      h.prisonersWaiting = undefined;
      h.prisonersClan = undefined;
    }
    broadcastEvent("build", `Freed prisoners arrive: ${names.join(", ")} settle in ${settlementLabel(where!)}`);
    crierAnnounce(state.clan.id, "arrival", `Freed prisoners arrive: ${names.join(", ")} settle in ${settlementLabel(where!)}`, { subject: names.join(", ") });
  }
}

// ---- Phase 3: training ----
function traineesAt(tx: number, ty: number): number {
  let n = 0;
  for (const c of colonists.values()) if (c.training && c.training.tx === tx && c.training.ty === ty) n++;
  return n;
}

export interface TrainInfo {
  kind: ColonistKind;
  level: number;
  // The gear tier this level needs (TROOP_LEVEL_GEAR_TIER: bronze 2 / iron 3 / steel 4).
  gearTier: number;
  troops: number;
  // Old-save trainees still in training (finished on the next tick: training is instant since 2026-12-11).
  training: number;
  reason: string;
  // Basic militia (level 1): gear is optional; geared = a T2 or T1 weapon + armour are in stock and will be taken.
  gearOptional: boolean;
  geared: boolean;
  // Basic militia take each piece on its own: a T2 / T1 weapon / armour in stock now.
  hasWeapon: boolean;
  hasArmour: boolean;
  // How many one "Max" click would train.
  max: number;
}


function traineesListAt(tx: number, ty: number): Colonist[] {
  return Array.from(colonists.values()).filter((c) => c.training && c.training.tx === tx && c.training.ty === ty);
}

// Gear tiers 2026-12-10: the tiers a trainee may take, best first. Basic militia take tier 2 or 1 (bronze, else a
// wooden spear / leather), every other troop level exactly TROOP_LEVEL_GEAR_TIER (bronze / iron / steel, as before).
function trainGearTiers(level: number, basicMilitia: boolean): number[] {
  return basicMilitia ? MILITIA_BASIC_GEAR_TIERS : [TROOP_LEVEL_GEAR_TIER[level - 1]];
}
export function trainGearInStock(slot: EquipSlot, tiers: number[]): number {
  return tiers.reduce((n, t) => n + (state.equipment[slot][t - 1] ?? 0), 0);
}
// Takes the best of `tiers` in stock (its tier; 0 = none).
function takeTrainGear(slot: EquipSlot, tiers: number[]): number {
  for (const t of tiers) if ((state.equipment[slot][t - 1] ?? 0) >= 1) { state.equipment[slot][t - 1]--; return t; }
  return 0;
}

// What "Train unit" at the unit building (tx, ty) would do for the active clan, and why it can't ("" = it can).
export function trainInfo(tx: number, ty: number): TrainInfo | null {
  if (!inBounds(tx, ty)) return null;
  const slots = unitBuildingSlots(tx, ty);
  if (!slots) return null;
  const level = Math.min(Math.max(slots.level, 1), 3);
  const troops = troopsAtPost(tx, ty, slots.kind);
  const training = traineesAt(tx, ty);
  const gearOptional = slots.kind === "militia";
  const gearTier = TROOP_LEVEL_GEAR_TIER[level - 1];
  const tiers = trainGearTiers(level, gearOptional);
  const weapons = trainGearInStock("weapon", tiers);
  const armour = trainGearInStock("armour", tiers);
  const hasGear = weapons >= 1 && armour >= 1;
  const gearSets = Math.min(weapons, armour);
  const info: TrainInfo = {
    kind: slots.kind, level, gearTier, troops, training, reason: "", gearOptional, geared: hasGear,
    hasWeapon: weapons >= 1, hasArmour: armour >= 1,
    // Q3.2: no barracks headcount cap: free fighters, gear and the batch size alone limit a batch.
    max: state.creative ? TRAIN_BATCH_MAX : Math.min(freeFighterCount(state.clan.id), gearOptional ? TRAIN_BATCH_MAX : gearSets, TRAIN_BATCH_MAX),
  };
  if (clanIdAt(tx, ty) !== state.clan.id) info.max = 0;
  if (clanIdAt(tx, ty) !== state.clan.id) info.reason = "Not your building";
  else if (state.creative) info.reason = "";
  // Modular building phase 4: only villagers with fighting on (Work tab) train.
  else if (!freeFighterFor(state.clan.id, tx, ty)) info.reason = freeVillagerFor(state.clan.id, tx, ty) ? "No free villager with Fighting on (Work tab)" : "No free villager";
  else if (!gearOptional && !hasGear) info.reason = `Needs a T${gearTier} weapon and T${gearTier} armour (forge them at a Blacksmith)`;
  return info;
}

// The gear a trainee took from the stock (tiers, 0 = none). Older saves have no tiers: `unarmed` = neither, else both
// of the level's tier.
function trainingGear(t: Training): { weapon: number; armour: number } {
  if (t.weaponTier !== undefined || t.armourTier !== undefined) return { weapon: t.weaponTier ?? 0, armour: t.armourTier ?? 0 };
  const tier = TROOP_LEVEL_GEAR_TIER[Math.min(Math.max(t.level, 1), 3) - 1];
  return t.unarmed ? { weapon: 0, armour: 0 } : { weapon: tier, armour: tier };
}

// `gear`: a basic militiaman wears exactly what he took (no weapon = unarmed); without it a soldier gets the full set.
function finishTraining(c: Colonist | null, tx: number, ty: number, kind: ColonistKind, level: number, gear?: { weapon: number; armour: number }) {
  const unit = spawnColonistForPost(tx, ty, kind, level, true);
  if (gear) {
    if (gear.weapon) unit.weaponTier = gear.weapon;
    else unit.unarmed = true;
    if (gear.armour) unit.armourTier = gear.armour;
  } else if (EQUIPPED.has(kind) || kind === "militia") {
    unit.armourTier = TROOP_LEVEL_GEAR_TIER[Math.min(Math.max(level, 1), 3) - 1];
    unit.weaponTier = unit.armourTier;
  }
  if (c) {
    transplantPerson(c, unit);
    unit.training = undefined;
  } else unit.person = newPerson("immigrant");
  // Soldier levels: out of training at the building's troop level (1-3).
  setSoldierLevel(unit, level);
  drillStart(unit);
  // One open soldier post at this building is now filled.
  const i = respawnQueue.findIndex((q) => q.tx === tx && q.ty === ty && !q.hero && isSoldierKind(q.kind));
  if (i >= 0) respawnQueue.splice(i, 1);
  return unit;
}
const EQUIPPED = new Set<ColonistKind>(["knight", "spearman", "pikeman", "cavalry"]);

// `trainUnit` {count?: number | "max", cancel?: true}: train `count` soldiers (default 1) at once, each taking a free
// adult and (but basic militia) a tier weapon + armour, or refuse naming what's short; "max" trains as many as can be
// paid. Soldier levels (2026-12-11): training is instant: each comes out at once at the building's troop level (1-3).
// `cancel` (old clients) sends an old-save trainee still in training home with a refund.
export function handleTrainUnit(player: Player, tx: unknown, ty: unknown, count?: unknown, cancel?: unknown) {
  if (typeof tx !== "number" || typeof ty !== "number" || !Number.isInteger(tx) || !Number.isInteger(ty)) return;
  withClan(clanById(player.clan ?? 0), () => {
    if (cancel === true) {
      if (clanIdAt(tx, ty) !== state.clan.id) return;
      const list = traineesListAt(tx, ty);
      const c = list[list.length - 1];
      if (!c) return;
      cancelTraining(c);
      sendEvent(player, "build", `${c.person?.name ?? "A recruit"} leaves training (gear back in the armoury)`);
      return;
    }
    const info = trainInfo(tx, ty);
    if (!info) return;
    const want = count === "max" ? info.max : typeof count === "number" && Number.isInteger(count) ? Math.min(Math.max(count, 1), TRAIN_BATCH_MAX) : 1;
    if (info.reason || want <= 0) {
      sendEvent(player, "build", `Cannot train: ${info.reason || "nobody can be trained now"}`);
      return;
    }
    if (want > info.max) {
      const free = freeFighterCount(state.clan.id);
      const tiers = trainGearTiers(info.level, !!info.gearOptional);
      const gear = Math.min(trainGearInStock("weapon", tiers), trainGearInStock("armour", tiers));
      sendEvent(player, "build", `Cannot train ${want}: ${free} free adult${free === 1 ? "" : "s"}${info.gearOptional ? "" : `, ${gear} T${info.gearTier} gear set${gear === 1 ? "" : "s"}`} (Max trains ${info.max})`);
      return;
    }
    // Creative mode: free, no villager needed.
    if (state.creative) {
      for (let i = 0; i < want; i++) finishTraining(null, tx, ty, info.kind, info.level);
      return;
    }
    let noWeaponN = 0;
    let noArmourN = 0;
    const names: string[] = [];
    for (let i = 0; i < want; i++) {
      const v = freeFighterFor(state.clan.id, tx, ty);
      if (!v) break;
      releaseVillagerForPost(v);
      // Basic militia take whatever T2 / T1 gear the stock has, best first (weapon only, armour only, both or neither);
      // other soldiers take the full set of their level's tier (trainInfo refuses them without it).
      const tiers = trainGearTiers(info.level, !!info.gearOptional);
      const both = trainGearInStock("weapon", tiers) >= 1 && trainGearInStock("armour", tiers) >= 1;
      const weaponTier = info.gearOptional || both ? takeTrainGear("weapon", tiers) : 0;
      const armourTier = info.gearOptional || both ? takeTrainGear("armour", tiers) : 0;
      if (!weaponTier) noWeaponN++;
      if (!armourTier) noArmourN++;
      names.push(v.person?.name ?? "A villager");
      // The militia line wears exactly what it took; the others wear their level's set (as taken above).
      finishTraining(v, tx, ty, info.kind, info.level, MILITIA_LINE.has(info.kind) ? { weapon: weaponTier, armour: armourTier } : undefined);
    }
    const short = [...(noWeaponN > 0 ? [`${noWeaponN} without a weapon`] : []), ...(noArmourN > 0 ? [`${noArmourN} without armour`] : [])];
    const who = names.length === 1 ? names[0] : `${names.length} recruits`;
    const kind = info.kind.replace(/[A-Z]/g, (ch) => " " + ch.toLowerCase());
    sendEvent(player, "build", `${who} trained: ${names.length === 1 ? `a level-${info.level} ${kind}` : `level-${info.level} ${kind}s`}${short.length ? ` (${short.join(", ")}: none in stock)` : ""}`);
  });
}

// Every tick: old-save trainees (training used to take game days) finish at once with exactly the gear they took. A
// trainee whose building is gone (or changed line) goes back to the village and the gear returns to the stock.
export function updateTraining() {
  let list: Colonist[] | null = null;
  for (const c of colonists.values()) if (c.training) (list ??= []).push(c);
  if (!list) return;
  for (const c of list) {
    const t = c.training!;
    const slots = unitBuildingSlots(t.tx, t.ty);
    if (!slots || !sameLine(slots.kind, t.kind)) {
      cancelTraining(c);
      continue;
    }
    withClan(clanById(c.clan ?? 0), () => {
      const name = c.person?.name ?? "A recruit";
      const kind = slots.kind;
      // The militia line wears exactly what it took, even when the building levelled up to spearmen meanwhile.
      finishTraining(c, t.tx, t.ty, kind, t.level, MILITIA_LINE.has(kind) ? trainingGear(t) : undefined);
      broadcastEvent("build", `${name} finished training: a new ${kind.replace(/[A-Z]/g, (ch) => " " + ch.toLowerCase())}`);
    });
  }
}

const MILITIA_LINE = new Set<ColonistKind>(["militia", "spearman", "pikeman"]);
function sameLine(a: ColonistKind, b: ColonistKind): boolean {
  return a === b || (MILITIA_LINE.has(a) && MILITIA_LINE.has(b));
}

// A trainee who leaves training (cancel, building gone, death) hands back exactly the gear taken.
export function cancelTraining(c: Colonist) {
  const t = c.training!;
  const gear = trainingGear(t);
  withClan(clanById(c.clan ?? 0), () => {
    if (gear.weapon) state.equipment.weapon[gear.weapon - 1]++;
    if (gear.armour) state.equipment.armour[gear.armour - 1]++;
  });
  c.training = undefined;
  const tc = nearestTownCenter(c.x, c.y, townCentersOfClan(c.clan ?? 0));
  if (tc) {
    c.postX = tc.x;
    c.postY = tc.y;
  }
}

// ---- Phase 4: the levy ----
// A Town Center's "Call to arms": every adult civilian of that settlement (free villagers and workers, not children,
// trainees or bishops) becomes a militiaman posted at the Town Center for VILLAGE_LEVY_TICKS; survivors then go back
// to their old job (Colonist.callUp: kind + post), or to the village if that post is gone. The dead stay dead.
// Modular building phase 4: never forced: only people with fighting on (Work tab) answer.
const levyCandidate = (c: Colonist, tc: TownCenter) =>
  isAdult(c) && isCivilianKind(c.kind) && !c.training && !c.callUp && !c.creativeDummy && !c.levyOf && inClan(c) && settlementOf(c) === tc &&
  workPriority(c, "fighting") > 0;

export interface VillageLevyInfo {
  ready: number;
  onField: number;
  ticksLeft: number;
  reason: string;
}

// The levy row of the active clan's Town Center at (tx, ty) ("" reason = can call now).
export function villageLevyInfo(tx: number, ty: number): VillageLevyInfo | null {
  const tc = findTownCenterAt(tx, ty);
  if (!tc || (tc.clan ?? 0) !== state.clan.id) return null;
  let ready = 0;
  let onField = 0;
  let until = 0;
  for (const c of colonists.values()) {
    if (c.callUp && inClan(c) && settlementOf(c) === tc) {
      onField++;
      until = Math.max(until, c.callUp.untilTick);
    } else if (levyCandidate(c, tc)) ready++;
  }
  const info = { ready, onField, ticksLeft: Math.max(0, until - state.cycleTick), reason: "" };
  if (onField > 0) info.reason = "The levy is on the field";
  else if (ready === 0) info.reason = "No villagers to call";
  else if (state.cycleTick < (tc.levyReadyTick ?? 0)) info.reason = `Called too recently: ready in ${Math.ceil(((tc.levyReadyTick ?? 0) - state.cycleTick) / TICK_RATE)} s`;
  return info;
}

export function handleCallVillagers(player: Player, tx: unknown, ty: unknown, dismiss: unknown) {
  if (typeof tx !== "number" || typeof ty !== "number" || !Number.isInteger(tx) || !Number.isInteger(ty)) return;
  withClan(clanById(player.clan ?? 0), () => {
    const tc = findTownCenterAt(tx, ty);
    const info = villageLevyInfo(tx, ty);
    if (!tc || !info) return;
    if (dismiss === true) {
      let n = 0;
      for (const c of Array.from(colonists.values())) if (c.callUp && inClan(c) && settlementOf(c) === tc) (standDown(c), n++);
      if (n) mustersOff.set(resourceKey(tc.x, tc.y), state.cycleTick + VILLAGE_LEVY_TICKS);
      sendEvent(player, "build", n ? `The levy stands down: ${n} go back to work` : "No levy on the field");
      return;
    }
    if (info.reason) {
      sendEvent(player, "build", `Cannot call to arms: ${info.reason}`);
      return;
    }
    const until = state.cycleTick + VILLAGE_LEVY_TICKS;
    let n = 0;
    for (const c of Array.from(colonists.values())) {
      if (!levyCandidate(c, tc)) continue;
      takeUpSpear(c, tc, until);
      n++;
    }
    tc.levyReadyTick = state.cycleTick + VILLAGE_LEVY_COOLDOWN_TICKS;
    broadcastEvent("milestone", `${settlementLabel(tc)} answers the call to arms: ${n} villagers take up spears`);
  });
}

// c becomes a militiaman of tc until `until`, remembering its old job.
function takeUpSpear(c: Colonist, tc: TownCenter, until: number, raid = false) {
  const prev = { kind: c.kind, postX: c.postX, postY: c.postY };
  const u = spawnColonistForPost(tc.x, tc.y, "militia", 1, true);
  transplantPerson(c, u);
  leaveShelter(u); // called from their beds
  u.callUp = { ...prev, untilTick: until, ...(raid ? { raid } : {}) };
  u.settlementId = resourceKey(tc.x, tc.y);
  if (c.clan) u.clan = c.clan;
}

// ---- Raid muster (2026-12-30): a town short of soldiers defends itself ----
// The player sent a levy home: that Town Center musters nobody by itself until this tick.
const mustersOff = new Map<string, number>();

function musterAgainstRaids() {
  let raided = false;
  for (const m of mobs.values()) if (m.raidClan !== undefined && m.hp > 0) { raided = true; break; }
  const levied = [...colonists.values()].filter((c) => c.callUp?.raid);
  if (!raided) {
    for (const c of levied) standDown(c);
    return;
  }
  if (state.creative) return;
  forEachClan((clan) => {
    for (const tc of clanTownCenters()) {
      const at = tileToPixelCenter(tc), tiles = (o: { x: number; y: number }) => Math.hypot(o.x - at.x, o.y - at.y) / TILE_SIZE;
      let near = 0, about = 0;
      for (const m of mobs.values()) {
        if (m.raidClan !== clan.id || m.hp <= 0 || m.tactic === "leave") continue;
        const d = tiles(m);
        if (d <= RAID_MUSTER_CLEAR_TILES) about++;
        if (d <= RAID_MUSTER_TILES) near++;
      }
      if (!about) for (const c of levied) if (colonists.get(c.id) === c && inClan(c) && settlementOf(c) === tc) standDown(c);
      if (!near || state.cycleTick < (mustersOff.get(resourceKey(tc.x, tc.y)) ?? 0)) continue;
      let soldiers = 0, spears = 0;
      for (const c of colonists.values()) {
        if (!inClan(c) || c.hp <= 0) continue;
        if (c.callUp) spears += settlementOf(c) === tc ? 1 : 0;
        else if (isSoldierKind(c.kind) && tiles(c) <= RAID_MUSTER_CLEAR_TILES) soldiers++;
      }
      const want = (near - soldiers) * RAID_MUSTER_PER_RAIDER - spears;
      if (want <= 0) continue;
      const called = [...colonists.values()].filter((c) => levyCandidate(c, tc)).sort((a, b) => b.hp - a.hp || tiles(a) - tiles(b)).slice(0, want);
      for (const c of called) takeUpSpear(c, tc, state.cycleTick + VILLAGE_LEVY_TICKS, true);
      if (called.length && !spears) broadcastEvent("raid", `Too few soldiers at ${settlementLabel(tc)}: ${called.length} ${called.length === 1 ? "villager takes" : "villagers take"} up spears against the raid`);
    }
  });
}

// The levy is over for c: back to its old job (same person and id), or a free villager if the post is gone.
function standDown(c: Colonist) {
  const cu = c.callUp!;
  leaveOrderGroup(c.id);
  withClan(clanById(c.clan ?? 0), () => {
    const t = state.tiles[tileIndex(cu.postX, cu.postY)] as TileType;
    if (cu.kind !== "villager" && inBounds(cu.postX, cu.postY) && isValidPostTile(cu.kind, t) && clanIdAt(cu.postX, cu.postY) === (c.clan ?? 0)) {
      const w = spawnColonistForPost(cu.postX, cu.postY, cu.kind);
      transplantPerson(c, w);
      if (c.clan) w.clan = c.clan;
    } else releaseToVillage(c);
  });
}

// Once a second: levies whose time is up stand down, and a raided town short of soldiers musters.
export function updateVillageLevy() {
  musterAgainstRaids();
  for (const c of Array.from(colonists.values())) if (c.callUp && state.cycleTick >= c.callUp.untilTick) standDown(c);
}

// ---- Phase 5: hero death and heirs (PLAN-village-life.md rule 6, PLAN-solo-hero.md "Death, resurrection and heirs") ----
// Who can take over as the hero: a living adult of the player's clan (villager, worker or soldier with a person
// record; not a trainee) or a companion hero. Wagons, summons and vassal levies never.
export function heirCandidates(clan: number): Colonist[] {
  const out: Colonist[] = [];
  for (const c of colonists.values()) {
    if ((c.clan ?? 0) !== clan || c.hp <= 0 || c.training || c.levyOf || c.kind === "wagon" || isSummoned(c)) continue;
    if (c.kind === "hero" || isAdult(c)) out.push(c);
  }
  return out;
}

// Family (PLAN-family-and-succession.md): eldest adult child, spouse, sibling (eldest first), parent, then everyone
// else in the old order (Q7.15: the companions first).
const KIN_RANK: Record<KinRelation, number> = { child: 0, spouse: 1, sibling: 2, parent: 3 };
const rankOf = (h: { c: Colonist; rel: KinRelation | null }) => (h.rel ? KIN_RANK[h.rel] : h.c.kind === "hero" ? 4 : 9);
// Q7.15: a child of the hero, however young, or a companion, also one knocked out or in a room with the hero (off the map),
// can always carry on.
function heirsOf(player: Player): Colonist[] {
  const out = heirCandidates(player.clan ?? 0), own = (c: Colonist) => (c.clan ?? 0) === (player.clan ?? 0);
  for (const c of childrenOf(player)) if (!out.includes(c)) out.push(c);
  for (const c of followersInsideForSave()) if (c.kind === "hero" && own(c) && !out.some((q) => q.id === c.id)) out.push(c);
  return out;
}
export function rankedHeirs(player: Player): { c: Colonist; rel: KinRelation | null }[] {
  return heirsOf(player)
    .map((c, i) => ({ c, rel: kinRelation(player, c), i }))
    .sort((a, b) => {
      const ra = rankOf(a);
      const rb = rankOf(b);
      if (ra !== rb) return ra - rb;
      return ra < 4 ? (a.c.person?.born ?? 0) - (b.c.person?.born ?? 0) : a.i - b.i;
    });
}
export function heirOrderNames(p: Player): { name: string; rel: KinRelation | null }[] {
  return rankedHeirs(p).map((h) => ({ name: h.c.person?.name ?? h.c.heroName ?? h.c.kind, rel: h.rel }));
}

const heirSnapshot = (c: Colonist): HeirCandidateSnapshot => ({
    id: c.id,
    name: c.person?.name ?? c.heroName ?? c.kind,
    kind: c.kind,
    ...(c.person ? { ageDays: Math.floor(personAgeDays(c.person)) } : {}),
    ...(c.kind === "hero" ? { heroLevel: heroProfileFor(heroKey(c.id)).level } : {}),
});

// Solo hero: resurrection at the clan's Church (PLAN-solo-hero.md "Death, resurrection and heirs"). The best-tier own
// Church; gold = (REVIVE_GOLD_BASE + REVIVE_GOLD_PER_LEVEL x hero level) x the tier's price factor; the hero's XP and
// each hero skill lose the tier's share. Null: no Church of the clan stands.
const REVIVE_GOLD_BASE = 40;
const REVIVE_GOLD_PER_LEVEL = 20;
const REVIVE_PRICE = [1, 0.85, 0.7];
const REVIVE_LOSS = [0.3, 0.2, 0.1];
export function reviveOption(player: Player): { x: number; y: number; cost: number; loss: number } | null {
  const clan = player.clan ?? 0;
  let best: { x: number; y: number; lvl: number } | null = null;
  const W = state.WORLD_TILES_X;
  for (const i of tileIndicesOfAny([TileType.ChurchPost])) {
    const x = i % W;
    const y = Math.floor(i / W);
    // A settlement's own Church (site-owned tile) is not the clan's.
    if (clanIdAt(x, y) !== clan || ownerAt(i) !== 0) continue;
    const lvl = Math.max(1, Math.min(3, getBuildingLevel(x, y)));
    if (!best || lvl > best.lvl) best = { x, y, lvl };
  }
  if (!best) return null;
  const level = heroProfileOf(player).level;
  // Gap closure G1: the clan's best chapel (devotions) discounts it.
  const price = (REVIVE_GOLD_BASE + REVIVE_GOLD_PER_LEVEL * level) * REVIVE_PRICE[best.lvl - 1] * chapelReviveMult(clan);
  return { x: best.x, y: best.y, cost: Math.round(price), loss: REVIVE_LOSS[best.lvl - 1] };
}
function canRevive(player: Player): boolean {
  const r = reviveOption(player);
  return !!r && (clanById(player.clan ?? 0).stock.gold ?? 0) >= r.cost;
}
// The heir picker's rows: "Resurrect at the Church" first when it can be paid, then the heirs.
export function heirChoicesFor(player: Player): HeirCandidateSnapshot[] {
  const r = reviveOption(player);
  const out: HeirCandidateSnapshot[] = rankedHeirs(player).map((h, i) => {
    const base = heirSnapshot(h.c);
    const tags = [...(h.rel ? [`your ${KIN_LABEL[h.rel].toLowerCase()}`] : h.c.kind === "hero" ? ["your companion"] : []), ...(h.c.person?.child ? ["still a child"] : []), ...(i === 0 ? ["the heir"] : [])];
    return tags.length ? { ...base, name: `${base.name} (${tags.join(", ")})` } : base;
  });
  if (r && canRevive(player)) out.unshift({ id: "church", name: `Resurrect at the Church (${r.cost} gold, skills -${Math.round(r.loss * 100)}%)`, kind: "church" });
  return out;
}

// The player's hero fell (combat.ts damagePlayer): dead, then a Church resurrection or an heir choice, or game over
// with no Church / gold and nobody to take over.
// Death cost (COMBAT-DEPTH doc, Phase B): on top of the heir / Church rules below, a fallen hero loses half of the goods it was carrying
// and rises at DEATH_RISE_HP_FRAC of its health, battle-worn (smaller stamina pool) for WOUNDED_TICKS. Equipped gear, relics and the profile are never touched.
export const DEATH_RISE_HP_FRAC = 0.6;
export const DEATH_PACK_LOSS = 0.5;
export function loseCarriedGoods(player: Player) {
  const pack = lifeOf(player).pack;
  for (const k of Object.keys(pack) as (keyof typeof pack)[]) pack[k] = Math.floor((pack[k] ?? 0) * (1 - DEATH_PACK_LOSS));
}
// `loseGoods` false: they were lost when the hero fell (downed.ts).
export function onHeroDeath(player: Player, loseGoods = true) {
  if (loseGoods) loseCarriedGoods(player);
  player.hp = 0;
  player.dead = true;
  player.input = { dx: 0, dy: 0 };
  writeEpitaph(player);
  if (canRevive(player) || heirsOf(player).length > 0) {
    player.heirPending = true;
    sendEvent(player, "death", "You have fallen. Choose an heir to carry on");
  } else {
    player.heirPending = false;
    broadcastEvent("death", "The hero has fallen and nobody is left to carry on: game over");
    withClan(clanById(player.clan ?? 0), () => reignHooks.show(player));
  }
}

// Every tick: a player choosing an heir whose last candidate died meanwhile is game over.
export function updateHeirChoices() {
  for (const p of players.values()) {
    if (!p.dead || !p.heirPending || heirsOf(p).length > 0 || canRevive(p)) continue;
    p.heirPending = false;
    broadcastEvent("death", "No heir is left to carry on: game over");
    withClan(clanById(p.clan ?? 0), () => reignHooks.show(p));
  }
}

// `chooseHeir`: the colonist leaves its post (a worker / soldier leaves a vacancy) and the player rises in its place
// with HEIR_SKILL_SHARE of the hero's XP and HEIR_GOLD_SHARE of the clan's gold. Gear on the hero profile stays.
export function handleChooseHeir(player: Player, id: unknown) {
  if (!player.dead || !player.heirPending || typeof id !== "string") return;
  if (id === "church") return reviveAtChurch(player);
  const c = heirsOf(player).find((q) => q.id === id);
  if (!c) {
    sendEvent(player, "build", "That heir can no longer take over");
    return;
  }
  withClan(clanById(player.clan ?? 0), () => {
    const name = c.person?.name ?? c.heroName ?? "An heir";
    // Family heirs (child / spouse / sibling / parent) inherit more; skills share too, the heir's talent if higher.
    const kin = kinRelation(player, c) !== null;
    const skillShare = kin ? FAMILY_HEIR_SKILL_SHARE : HEIR_SKILL_SHARE;
    const prof = heroProfileOf(player);
    prof.xp = Math.floor(prof.xp * skillShare);
    if (prof.life) {
      const sk = prof.life.skills;
      for (const k of new Set([...Object.keys(sk), ...Object.keys(c.person?.talent ?? {})]) as Set<HeroSkill>) {
        sk[k] = Math.max(Math.floor((sk[k] ?? 0) * skillShare), c.person?.talent?.[k] ?? 0);
      }
    }
    recomputeHeroProfile(prof);
    state.stock.gold = Math.floor((state.stock.gold ?? 0) * (kin ? FAMILY_HEIR_GOLD_SHARE : HEIR_GOLD_SHARE));
    reignHooks.close(player, name);
    succeedFamily(player, c);
    releaseResourceReservation(c);
    leaveOrderGroup(c.id);
    if (c.kind !== "hero" && c.kind !== "villager") queueRespawn(c);
    removeFollower(c.id); // from the map, a room, or the knocked-out list
    chargeRuns.delete(c.id);
    if (c.kind === "hero") state.heroRosterVersion++;
    const at = c.knockedOut && clanTownCenters().length ? spawnPointNearTownCenter(player) : c;
    player.x = at.x;
    player.y = at.y;
    player.dead = false;
    player.heirPending = false;
    player.hp = Math.ceil(playerMaxHp(player) * DEATH_RISE_HP_FRAC);
    player.woundedUntil = state.cycleTick + WOUNDED_TICKS;
    player.attackCooldownTicks = 0;
    player.poisonTicksRemaining = 0;
    broadcastEvent("milestone", c.person?.child ? `${name}, still a child, takes up the hero's mantle` : `${name} takes up the hero's mantle`);
  });
}

// `chooseHeir {id: "church"}`: pay the Church, lose the tier's share of XP and of every hero skill, rise next to it.
function reviveAtChurch(player: Player) {
  const r = reviveOption(player);
  withClan(clanById(player.clan ?? 0), () => {
    if (!r || (state.stock.gold ?? 0) < r.cost) {
      sendEvent(player, "build", "The Church cannot raise you (no Church or not enough gold)");
      return;
    }
    state.stock.gold -= r.cost;
    const prof = heroProfileOf(player);
    prof.xp = Math.floor(prof.xp * (1 - r.loss));
    for (const k of Object.keys(prof.life?.skills ?? {}) as (keyof NonNullable<typeof prof.life>["skills"])[]) prof.life!.skills[k] = Math.floor(prof.life!.skills[k]! * (1 - r.loss));
    recomputeHeroProfile(prof);
    const at = tileToPixelCenter({ x: r.x, y: r.y + 1 });
    player.x = at.x;
    player.y = at.y;
    player.dead = false;
    player.heirPending = false;
    player.hp = Math.ceil(playerMaxHp(player) * DEATH_RISE_HP_FRAC);
    player.woundedUntil = state.cycleTick + WOUNDED_TICKS;
    player.attackCooldownTicks = 0;
    player.poisonTicksRemaining = 0;
    broadcastEvent("milestone", `The hero is raised at the Church (${r.cost} gold; skills -${Math.round(r.loss * 100)}%)`);
  });
}
