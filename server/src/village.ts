import { takeBestItem, itemCount, takeItem } from "./items.js";
import { DISH_IDS, DISHES } from "@colony/shared/cooking";
import { MOOD } from "@colony/shared/village";
import { moodHooks, noteMood } from "./moodMult.js";
import { gameDay } from "./today.js";
import { lifeNote, lifeOfVillager, noteLife } from "./lifeEvents.js";
import { walkingAndTalking } from "./conversationHold.js";
import {llm} from './llm/client.js';
import { addTiding, knowsHow, newsFor, tellingLine, tidingsKnownBy } from "./tidings.js";
import {phraseLine,templateIntent} from './llm/talk.js';
import {speakerIntent,rememberEvent,heroDid} from './llm/facts.js';
import {pickAct} from './llm/acts.js';
// village.ts: villagers who remember you + villager requests (VILLAGE-PEOPLE-2026-11-29.md; tuning in
// shared/src/village.ts VILLAGE). Every person of a clan has one trait, an opinion of the clan's hero and bonds with
// up to BOND_SLOTS others (friends / rivals; family comes from Person.parents / partner / spouse) in Person.village,
// saved with the colonist. Opinions move with deeds the server sees (gifts, rescues, kills nearby, losses, a Church,
// requests) and spread through friends (rivals inverted). Bonds grow on a slow pass (each person once a game hour:
// shared home / work / street, by trait) and on events (fought side by side, a job taken). Effects: greeting
// bubbles, avoiding the hero, joining the hero's fights (the levy's callUp), leaving the colony, grief, happiness. Requests: small personal favours (fetch / hunt / clearCamp / repair) offered at dawn,
// accepted or declined by talking to the villager or from the journal; saved as `village`.
import { TICK_RATE, TILE_SIZE, TileType, type ColonistKind } from "@colony/shared/protocol";
import type { JournalEntry } from "@colony/shared/adventure";
import { PACK_GOODS, PACK_LABEL, type HeroSkill, type PackGood } from "@colony/shared/herolife";
import type { ItemId } from "@colony/shared/progression";
import {
  FETCH_GOODS, JOB_SKILL, REQUEST_DAYS, REQUEST_GOLD, REWARD_GOODS, TRAIT_HELP, TRAIT_LABEL, VILLAGE, VILLAGER_TRAITS,
  opinionWord, pairFactor, type PersonCardView, type PersonLink, type VillageBubble, type VillageRequestKind, type VillageRewardKind,
  type VillagerTrait, type VillagerView,
} from "@colony/shared/village";
import type { Colonist, Mob, Player, VillagerMemory } from "./types.js";
import { colonists, hearths, mobs, players, sites, state } from "./state.js";

import { chronicle } from "./chronicle.js";
import { clanById, clanIdAt, townCentersOfClan, withClan } from "./clans.js";
import { inBounds, isNightNow, tileToPixelCenter } from "./tiles.js";
import { advanceAlongPath, isWalkableTile, findPath } from "./pathfinding.js";
import { COLONIST_SPEED } from "./constants.js";
import { personaOf } from "./llm/persona.js";
import { isAtShelter, isCivilianKind, nearestTownCenter, queueRespawn, spawnColonistForPost, transplantPerson } from "./colonists.js";
import { releaseResourceReservation } from "./economy.js";
import { leaveOrderGroup, rallyUnit } from "./orders.js";
import { structureHp } from "./combat.js";
import { broadcastEvent } from "./net.js";
import { crierAnnounce } from "./crier.js";
import { noteCourtDeath } from "./court.js";
import { sendEvent } from "./construction.js";

import { gainSkill, lifeOf } from "./herolife.js";
import { workRoleLabel } from "./work.js";
import { isSummoned } from "./spells.js";
import { onPersonality, personStatsCard, swayMult } from "./personStats.js";
import {
  coupleBonus, heroSpouseDawn, isHeroSpouse, noteRomanceDeath, restoreRomance, romanceDawn, romanceForSave, sweetheartOf, updateRomance,
} from "./romance.js";

// ---- state ----
export interface VillageRequest {
  id: number;
  clan: number;
  colonistId: string;
  name: string;
  kind: VillageRequestKind;
  status: "offered" | "active";
  postedDay: number;
  deadlineDay?: number;
  // fetch
  good?: string;
  qty?: number;
  from?: "stock" | "item";
  label?: string;
  // hunt
  need?: number;
  kills?: number;
  // clearCamp: the hearth's siteId
  targetId?: string;
  // Marker / centre tile (hunt: the Town Center; clearCamp: the camp; repair: the house; fetch: their home).
  tx: number;
  ty: number;
  reward: VillageRewardKind;
  gold: number;
  rewardGood?: "fruit" | "meat" | "grain";
  rewardQty?: number;
  skill?: HeroSkill;
  // A friend of the asker named in the ask.
  friendName?: string;
  story?: {kind:"truce"|"protection"; id:string; name:string};
  // The hero gave their word on it in a talk: worth more when done, and worse when not.
  word?: boolean;
}
export type VillageOutcome = "completed" | "failed" | "declined" | "ignored" | "abandoned" | "dropped";
export interface VillageDone {
  id: number;
  clan: number;
  name: string;
  title: string;
  outcome: VillageOutcome;
  day: number;
}
export const villageRequests: VillageRequest[] = [];
const villageDone: VillageDone[] = [];
let nextRequestId = 1;
// Transient (not saved): bubbles over villagers and greeting cooldowns, by colonist id.
const bubbles = new Map<string, { text: string; until: number; clan: number }>();
const lastGreet = new Map<string, number>();
// Tests: the dawn roll for requests (null = Math.random).
let requestRoll: (() => number) | null = null;
export function setVillageRequestRoll(fn: (() => number) | null) {
  requestRoll = fn;
}
// Tests: forget the greeting cooldowns (the next pass greets again).
export function resetVillageGreetings() {
  lastGreet.clear();
}

export const hash = (s: string) => {
  let n = 2166136261;
  for (const ch of s) n = Math.imul(n ^ ch.charCodeAt(0), 16777619);
  return n >>> 0;
};
export const tileOf = (c: { x: number; y: number }) => ({ x: Math.floor(c.x / TILE_SIZE), y: Math.floor(c.y / TILE_SIZE) });
export const distTiles = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) / TILE_SIZE;
const clamp = (v: number) => Math.max(VILLAGE.OPINION_MIN, Math.min(VILLAGE.OPINION_MAX, v));
const fmt = (d: number) => (d > 0 ? `+${d}` : `${d}`);

// ---- who remembers ----
// Every person of a clan (children and soldiers too), not heroes, wagons, vassal levies, summons or creative dummies.
function canBeNamed(c: Colonist): boolean {
  const k = c.kind as ColonistKind;
  return !!c.person && k !== "hero" && k !== "wagon" && !c.levyOf && !c.creativeDummy && !c.creativeSpawned
    && !c.adventureOwner && !isSummoned(c) && c.hp > 0;
}
export function namedVillagers(clan: number): Colonist[] {
  const out: Colonist[] = [];
  for (const c of colonists.values()) if ((c.clan ?? 0) === clan && c.person?.village && c.hp > 0) out.push(c);
  return out;
}
export function memoryOf(c: Colonist | undefined): VillagerMemory | undefined {
  return c?.person?.village;
}

// Give every person without one a memory. Trait: the least used in its clan, ties broken by the id's hash (stable,
// varied). Cheap: one pass over the colonists (run every few seconds and at dawn).
export function ensureNamedVillagers() {
  const used = new Map<number, Map<VillagerTrait, number>>();
  const fresh: Colonist[] = [];
  for (const c of colonists.values()) {
    if (!canBeNamed(c)) continue;
    const clan = c.clan ?? 0;
    let u = used.get(clan);
    if (!u) used.set(clan, (u = new Map(VILLAGER_TRAITS.map((t) => [t, 0]))));
    const m = c.person!.village;
    if (m) u.set(m.trait, (u.get(m.trait) ?? 0) + 1);
    else fresh.push(c);
  }
  fresh.sort((a, b) => a.person!.born - b.person!.born || (a.id < b.id ? -1 : 1));
  for (const c of fresh) {
    const u = used.get(c.clan ?? 0)!;
    const least = Math.min(...u.values());
    const pool = VILLAGER_TRAITS.filter((t) => u.get(t) === least);
    const trait = pool[hash(c.id) % pool.length];
    u.set(trait, least + 1);
    c.person!.village = { trait, opinion: 0, reasons: [] };
    // NPC stats: the brave are Courageous.
    onPersonality(c.person!);
  }
}

// ---- opinion ----
const OPINION_NOTICE_MIN = 4;
// One notice per clan and reason each game second, so a deed that touches the whole village is announced once.
const noticed = new Map<string, number>();
function noticeOpinion(c: Colonist, applied: number, text: string) {
  const key = `${c.clan ?? 0}:${text}`;
  if (Math.abs(state.cycleTick - (noticed.get(key) ?? -Infinity)) < TICK_RATE) return;
  noticed.set(key, state.cycleTick);
  if (noticed.size > 200) noticed.delete(noticed.keys().next().value!);
  toClan(c.clan ?? 0, `${c.person!.name} thinks ${applied > 0 ? "better" : "less"} of you: ${text} (${applied > 0 ? "+" : ""}${applied})`);
}
// Moves c's opinion by d (rounded) with a reason. A deed of SPREAD_MIN+ reaches c's friends (FRIEND_SHARE; a gossip
// tells them more and its nearest neighbours too) and, inverted, its rivals; spread is never passed on again.
// Returns the applied change.
export function addOpinion(c: Colonist, d: number, text: string, fromGossip = false): number {
  const m = c.person?.village;
  if (!m) return 0;
  const delta = Math.round(d);
  if (delta === 0) return 0;
  const before = m.opinion;
  m.opinion = clamp(m.opinion + delta);
  const applied = m.opinion - before;
  if(llm.getMode()==='talk'&&Math.abs(applied)>=4)rememberEvent(c,gameDay(),heroDid(text));
  m.reasons.unshift({ d: delta, text, day: gameDay() });
  m.reasons.length = Math.min(m.reasons.length, VILLAGE.REASONS_KEPT);
  // Say so when someone's view of you clearly moves, with the reason (not for second-hand talk).
  if (!fromGossip && Math.abs(applied) >= OPINION_NOTICE_MIN) noticeOpinion(c, applied, text);
  if (!fromGossip && Math.abs(delta) >= VILLAGE.SPREAD_MIN) {
    const name = c.person!.name;
    const gossip = m.trait === "gossip";
    const told = new Set<string>();
    // NPC stats: Spirit is sway (1 at 5).
    const sway = swayMult(c);
    for (const f of friendsOf(c)) {
      told.add(f.id);
      addOpinion(f, delta * (gossip ? VILLAGE.GOSSIP_SHARE : VILLAGE.FRIEND_SHARE) * sway, `heard from their friend ${name}: ${text}`, true);
    }
    if (gossip) for (const f of gossipFriends(c)) if (!told.has(f.id)) (told.add(f.id), addOpinion(f, delta * VILLAGE.GOSSIP_SHARE * sway, `heard from ${name}: ${text}`, true));
    for (const r of rivalsOf(c)) if (!told.has(r.id)) addOpinion(r, -delta * VILLAGE.RIVAL_SHARE * sway, `their rival ${name} ${delta > 0 ? "likes" : "resents"} you`, true);
  }
  return applied;
}
// A gossip's nearest neighbours by home (besides its friends).
export function gossipFriends(c: Colonist): Colonist[] {
  const home = (x: Colonist) => (x.person!.homeX >= 0 ? { x: x.person!.homeX, y: x.person!.homeY } : tileOf(x));
  const h = home(c);
  return namedVillagers(c.clan ?? 0)
    .filter((o) => o.id !== c.id)
    .sort((a, b) => Math.hypot(home(a).x - h.x, home(a).y - h.y) - Math.hypot(home(b).x - h.x, home(b).y - h.y) || (a.id < b.id ? -1 : 1))
    .slice(0, VILLAGE.GOSSIP_EXTRA);
}

// ---- relationships ----
// The bond c holds with `id` (0 = none).
export function bondOf(c: Colonist, id: string): number {
  return c.person?.village?.bonds?.find((b) => b[0] === id)?.[1] ?? 0;
}
function setBondOne(m: VillagerMemory, id: string, v: number) {
  const bonds = (m.bonds ??= []);
  const e = bonds.find((b) => b[0] === id);
  if (e) {
    e[1] = v;
    if (Math.round(v * 10) === 0) bonds.splice(bonds.indexOf(e), 1);
    return;
  }
  if (Math.round(v * 10) === 0) return;
  if (bonds.length >= VILLAGE.BOND_SLOTS) {
    // Full: the weakest bond gives way, unless the new one is weaker still.
    let wi = 0;
    for (let i = 1; i < bonds.length; i++) if (Math.abs(bonds[i][1]) < Math.abs(bonds[wi][1])) wi = i;
    if (Math.abs(bonds[wi][1]) >= Math.abs(v)) return;
    bonds.splice(wi, 1);
  }
  bonds.push([id, v]);
}
// Moves the bond between a and b by d, both ways (clamped to +-BOND_MAX).
export function addBond(a: Colonist, b: Colonist, d: number) {
  if (a.id === b.id || !a.person?.village || !b.person?.village) return;
  const v = Math.max(-VILLAGE.BOND_MAX, Math.min(VILLAGE.BOND_MAX, bondOf(a, b.id) + d));
  setBondOne(a.person.village, b.id, v);
  setBondOne(b.person.village, a.id, v);
}
const livingPerson = (id: string, clan: number) => {
  const c = colonists.get(id);
  return c && c.person?.village && c.hp > 0 && (c.clan ?? 0) === clan ? c : undefined;
};
// Friends: the strongest bonds at FRIEND_AT+ (at most FRIENDS_MAX); rivals: the worst at RIVAL_AT- (RIVALS_MAX).
export function friendsOf(c: Colonist): Colonist[] {
  const clan = c.clan ?? 0;
  return (c.person?.village?.bonds ?? []).filter((b) => b[1] >= VILLAGE.FRIEND_AT).sort((x, y) => y[1] - x[1])
    .map((b) => livingPerson(b[0], clan)).filter((x): x is Colonist => !!x).slice(0, VILLAGE.FRIENDS_MAX);
}
export function rivalsOf(c: Colonist): Colonist[] {
  const clan = c.clan ?? 0;
  return (c.person?.village?.bonds ?? []).filter((b) => b[1] <= VILLAGE.RIVAL_AT).sort((x, y) => x[1] - y[1])
    .map((b) => livingPerson(b[0], clan)).filter((x): x is Colonist => !!x).slice(0, VILLAGE.RIVALS_MAX);
}
// Family from the existing links (family.ts / people.ts): parents, children, siblings, partner / spouse.
export function familyLinks(c: Colonist): PersonLink[] {
  const p = c.person;
  if (!p) return [];
  const out: PersonLink[] = [];
  const clan = c.clan ?? 0;
  for (const o of colonists.values()) {
    if (o.id === c.id || !o.person || o.hp <= 0 || (o.clan ?? 0) !== clan) continue;
    const rel = kinWord(c, o);
    if (rel) out.push({ id: o.id, name: o.person.name, rel });
  }
  return out;
}

// The slow pass: one person's bonds from where it lives, works and stands (each person once per RELATION_PASS_SECONDS).
function relationPass(c: Colonist, people: Colonist[]) {
  const p = c.person!, m = p.village!;
  const home = p.homeX >= 0 ? `${p.homeX},${p.homeY}` : "";
  const work = c.kind !== "villager" && isCivilianKind(c.kind) ? `${c.postX},${c.postY}` : "";
  let friendNear = false;
  for (const o of people) {
    if (o === c || (o.clan ?? 0) !== (c.clan ?? 0)) continue;
    const q = o.person!;
    const dx = Math.abs(o.x - c.x) / TILE_SIZE, dy = Math.abs(o.y - c.y) / TILE_SIZE;
    let gain = 0;
    if (home && q.homeX === p.homeX && q.homeY === p.homeY) gain += VILLAGE.BOND_HOME;
    if (work && o.kind === c.kind && o.postX === c.postX && o.postY === c.postY) gain += VILLAGE.BOND_WORK;
    if (dx <= VILLAGE.BOND_NEAR_TILES && dy <= VILLAGE.BOND_NEAR_TILES) gain += VILLAGE.BOND_NEAR;
    if (gain > 0) addBond(c, o, gain * pairFactor(m.trait, q.village!.trait));
    // Sweethearts and spouses: time together (romance.ts).
    const couple = coupleBonus(c, o);
    if (couple) addBond(c, o, couple);
    if (!friendNear && dx <= VILLAGE.FRIEND_NEAR_TILES && dy <= VILLAGE.FRIEND_NEAR_TILES && bondOf(c, o.id) >= VILLAGE.FRIEND_AT) friendNear = true;
  }
  m.friendNear = friendNear || undefined;
}
let passCursor = 0;
let passCredit = 0;
// Once a second: the next slice of people, people / RELATION_PASS_SECONDS of them (fractions carried over), so each
// person gets one pass per RELATION_PASS_SECONDS whatever the colony's size.
function relationsSecond() {
  const people: Colonist[] = [];
  for (const c of colonists.values()) if (c.person?.village && c.hp > 0) people.push(c);
  if (!people.length) return;
  passCredit += people.length / VILLAGE.RELATION_PASS_SECONDS;
  for (; passCredit >= 1; passCredit--) {
    if (passCursor >= people.length) passCursor = 0;
    relationPass(people[passCursor++], people);
  }
}
// Colony happiness term (colonists.ts colonyHappinessParts, in the clan's context): the share of its people with a
// friend nearby (as of their last pass) x FRIENDS_HAPPY_MAX.
export function friendsHappiness(clan: number): number {
  let n = 0, near = 0, mourners = 0;
  const day = gameDay();
  for (const c of colonists.values()) {
    if ((c.clan ?? 0) !== clan || !c.person?.village) continue;
    n++;
    if (c.person.village.friendNear) near++;
    if ((c.person.village.mourningUntil ?? -1) >= day) mourners++;
  }
  return n ? VILLAGE.FRIENDS_HAPPY_MAX * (near - mourners) / n : 0;
}
// work.ts assignWorkerTo: `taker` was given the post of `loser` (a job competed for): rivals.
export function noteJobTaken(loserId: string, takerId: string) {
  const a = colonists.get(loserId), b = colonists.get(takerId);
  if (a && b) addBond(a, b, VILLAGE.BOND_JOB_RIVAL);
}

export function heroesOf(clan: number): Player[] {
  return Array.from(players.values()).filter((p) => (p.clan ?? 0) === clan && !p.dead);
}
export function heroNear(clan: number, at: { x: number; y: number }, tiles: number): boolean {
  return heroesOf(clan).some((p) => !p.interior && distTiles(p, at) <= tiles);
}
function isHostile(m: Mob): boolean {
  if (m.siteWorker || m.creativeNeutral) return false;
  if (m.siteId && sites.get(m.siteId)?.faction === "human") return false;
  return true;
}
// A hostile that is up and fighting (not a dormant guardian or a passive raider).
function isActiveHostile(m: Mob): boolean {
  return isHostile(m) && !m.passive && !(m.siteId && !m.guardianActive) && m.hp > 0;
}
const mobWord = (m: Mob) => m.kind.replace(/[A-Z]/g, (ch) => " " + ch.toLowerCase());
const aMob = (m: Mob) => `${/^[aeiou]/.test(mobWord(m)) ? "an" : "a"} ${mobWord(m)}`;

// ---- deed hooks ----
// combat.ts damageMob: a hostile died. The hero's kills rescue villagers it threatened, impress the brave and count
// for hunt requests.
export function noteVillageKill(mob: Mob, attackerKey?: string) {
  if (attackerKey?.startsWith("c:") && isHostile(mob)) return noteSideBySide(attackerKey.slice(2));
  if (!attackerKey?.startsWith("p:") || !isHostile(mob)) return;
  const p = players.get(attackerKey.slice(2));
  if (!p) return;
  const clan = p.clan ?? 0;
  const day = gameDay();
  for (const c of namedVillagers(clan)) {
    const m = c.person!.village!;
    const d = distTiles(c, mob);
    const threatened = (mob.targetType === "colonist" && mob.targetId === c.id) || d <= VILLAGE.RESCUE_RANGE_TILES;
    if (threatened && m.rescueDay !== day) {
      m.rescueDay = day;
      m.thanks = true;
      noteMood(c, MOOD.saved, "you saved their life", MOOD.savedDays);
      addOpinion(c, VILLAGE.RESCUE_OPINION * (m.trait === "brave" ? VILLAGE.BRAVE_RESCUE_MULT : 1), `you saved them from a ${mobWord(mob)}`);
      noteLife(c, "saved", aMob(mob), p.profileKey);
      chronicle("village", `${c.person!.name} was saved from a ${mobWord(mob)} by the hero.`, tileOf(c));
    } else if (m.trait === "brave" && d <= VILLAGE.BRAVE_KILL_RANGE_TILES) {
      if (m.braveDay !== day) {
        m.braveDay = day;
        m.braveGain = 0;
      }
      if ((m.braveGain ?? 0) < VILLAGE.BRAVE_KILL_DAY_CAP) {
        m.braveGain = (m.braveGain ?? 0) + VILLAGE.BRAVE_KILL_OPINION;
        addOpinion(c, VILLAGE.BRAVE_KILL_OPINION, `saw you fight a ${mobWord(mob)}`);
      }
    }
  }
  for (const r of villageRequests) {
    if (r.clan !== clan || r.status !== "active" || r.kind !== "hunt") continue;
    if (Math.hypot(mob.x / TILE_SIZE - r.tx, mob.y / TILE_SIZE - r.ty) > VILLAGE.HUNT_RANGE_TILES) continue;
    r.kills = (r.kills ?? 0) + 1;
    if (r.kills >= (r.need ?? VILLAGE.HUNT_KILLS)) completeRequest(r, p);
  }
}

// One of your people killed a hostile: whoever fought within BOND_SIDE_RANGE_TILES of it (soldiers, levied or
// fighting villagers) bonds with it: fought side by side.
function noteSideBySide(killerId: string) {
  const k = colonists.get(killerId);
  if (!k?.person?.village) return;
  for (const o of colonists.values()) {
    if (o === k || !o.person?.village || (o.clan ?? 0) !== (k.clan ?? 0) || o.hp <= 0) continue;
    if (isCivilianKind(o.kind) && !o.callUp) continue;
    if (distTiles(o, k) <= VILLAGE.BOND_SIDE_RANGE_TILES) addBond(k, o, VILLAGE.BOND_SIDE_BY_SIDE);
  }
}

export function kinWord(of: Colonist, dead: Colonist): string | null {
  const a = of.person!, b = dead.person!;
  if (a.parents?.includes(dead.id)) return "parent";
  if (b.parents?.includes(of.id)) return "child";
  if (a.spouse === dead.id || b.spouse === of.id) return "spouse";
  if (a.partner === dead.id || b.partner === of.id) return "partner";
  if (a.parents?.length && b.parents?.some((x) => a.parents!.includes(x))) return "sibling";
  return null;
}
// combat.ts damageColonist: a person was killed. Their named family mourn (and blame an absent hero more); their own
// requests are dropped.
// `how`: a death far from here ("died in the Hallowlands"), with nobody near to have seen or stopped it.
export function noteVillagerDeath(dead: Colonist, how = "was killed") {
  const far = how !== "was killed";
  if (!dead.person) return;
  // Holding court: who they left behind (before the romance links are cleared below).
  noteCourtDeath(dead);
  if (!dead.creativeSpawned) chronicle("village", "In memory of " + dead.person.name + ", " + workRoleLabel(dead) + ".", tileOf(dead));
  const clan = dead.clan ?? 0;
  const near = !far && heroNear(clan, dead, VILLAGE.HERO_NEAR_TILES);
  const day = gameDay();
  if (!dead.creativeSpawned && !far) addTiding(clan, "death", `death:${dead.id}`, `${dead.person.name} was killed.`, tileOf(dead), { notWitness: dead.id });
  const friends = new Set(friendsOf(dead).map((f) => f.id));
  // Who was upon them: said of it later ("I lost my child Tom to an orc").
  let killer: Mob | undefined;
  if (!far) for (const m of mobs.values()) if (m.hp > 0 && isHostile(m) && distTiles(dead, m) <= 4 && (!killer || distTiles(dead, m) < distTiles(dead, killer))) killer = m;
  for (const c of namedVillagers(clan)) {
    if (c.id === dead.id) continue;
    const rel = kinWord(c, dead) ?? (c.person!.village!.sweetheart === dead.id ? "sweetheart" : null);
    if (!rel && (friends.has(c.id) || bondOf(c, dead.id) >= VILLAGE.FRIEND_AT)) {
      c.person!.village!.mourningUntil = day + VILLAGE.MOURNING_DAYS;
      delete c.person!.village!.comfortedBy;
      noteLife(c, "friend", dead.person.name);
      noteMood(c, MOOD.friendDeath, `their friend ${dead.person.name} ${how}`, MOOD.friendDays);
      addOpinion(c, near ? VILLAGE.FRIEND_DEATH_NEAR_OPINION : VILLAGE.FRIEND_DEATH_OPINION, `lost their friend ${dead.person.name}`);
      continue;
    }
    if (!rel) continue;
    const m = c.person!.village!;
    m.mourningUntil = day + VILLAGE.MOURNING_DAYS;
    delete m.comfortedBy;
    noteLife(c, "lost", `${rel} ${dead.person.name}${killer ? ` to ${aMob(killer)}` : ""}`);
    noteMood(c, MOOD.familyDeath, `their ${rel} ${dead.person.name} ${how}`, MOOD.familyDays);
    addOpinion(c, near ? VILLAGE.FAMILY_DEATH_NEAR_OPINION : VILLAGE.FAMILY_DEATH_OPINION, near ? `lost their ${rel} ${dead.person.name}, though you fought` : `lost their ${rel} ${dead.person.name} while you were away`);
    chronicle("village", `${c.person!.name} mourns their ${rel}, ${dead.person.name}.`, tileOf(c));
  }
  for (const r of villageRequests.filter((x) => x.colonistId === dead.id)) closeRequest(r, "dropped");
  noteRomanceDeath(dead);
}

// combat.ts damageBuilding: a building of yours was destroyed (before it is cleared).
export function noteVillageBuildingLost(tx: number, ty: number, t: TileType) {
  const clan = clanIdAt(tx, ty);
  const near = heroNear(clan, tileToPixelCenter({ x: tx, y: ty }), VILLAGE.HERO_NEAR_TILES);
  const half = near ? 0.5 : 1;
  for (const c of namedVillagers(clan)) {
    const p = c.person!;
    if ((p.homeX === tx && p.homeY === ty) || (c.kind !== "villager" && c.postX === tx && c.postY === ty)) noteMood(c, MOOD.lost, "their home or workplace was destroyed", MOOD.lostDays);
    if (p.homeX === tx && p.homeY === ty) noteLife(c, "home", "home");
    if (p.homeX === tx && p.homeY === ty) addOpinion(c, VILLAGE.HOUSE_LOST_OPINION * half, near ? "their home was destroyed, though you fought" : "their home was destroyed");
    else if (c.kind !== "villager" && c.postX === tx && c.postY === ty) addOpinion(c, VILLAGE.WORK_LOST_OPINION * half, "their workplace was destroyed");
    if (t === TileType.ChurchPost && p.village!.trait === "devout") addOpinion(c, VILLAGE.CHURCH_LOST_OPINION, "the Church was destroyed");
  }
  for (const r of villageRequests.filter((x) => x.clan === clan && x.kind === "repair" && x.tx === tx && x.ty === ty)) closeRequest(r, "dropped");
}

// construction.ts completeConstruction: a Church of yours was finished (built or upgraded).
export function noteVillageChurchBuilt(tx: number, ty: number) {
  const clan = clanIdAt(tx, ty);
  for (const c of namedVillagers(clan)) if (c.person!.village!.trait === "devout") addOpinion(c, VILLAGE.CHURCH_BUILT_OPINION, "a Church was raised");
}

// ---- gifts (folk dialogue) ----
export function giftBlock(p: Player, c: Colonist, what: string): string {
  const m = memoryOf(c);
  if (!m) return "Only your named villagers keep track of gifts";
  if (m.giftDay === gameDay()) return "You have already given them a gift today";
  if (what === "gold") return withClan(clanById(p.clan ?? 0), () => state.stock.gold) < VILLAGE.GIFT_GOLD ? `Needs ${VILLAGE.GIFT_GOLD} gold` : "";
  const g = what as PackGood;
  if (!PACK_GOODS.includes(g)) return "Nothing to give";
  return (lifeOf(p).pack[g] ?? 0) < VILLAGE.GIFT_GOODS_QTY ? `Needs ${VILLAGE.GIFT_GOODS_QTY} ${PACK_LABEL[g].toLowerCase()} in your pack` : "";
}
// Returns the villager's answer.
export function giveGift(p: Player, c: Colonist, what: string): string {
  const why = giftBlock(p, c, what);
  if (why) return why + ".";
  const m = c.person!.village!;
  m.giftDay = gameDay();
  let d: number;
  let text: string;
  if (what === "gold") {
    withClan(clanById(p.clan ?? 0), () => (state.stock.gold -= VILLAGE.GIFT_GOLD));
    d = VILLAGE.GIFT_GOLD_OPINION * (m.trait === "greedy" ? VILLAGE.GREEDY_GOLD_MULT : m.trait === "devout" ? VILLAGE.DEVOUT_GOLD_MULT : 1);
    text = `you gave them ${VILLAGE.GIFT_GOLD} gold`;
  } else {
    const g = what as PackGood;
    lifeOf(p).pack[g] = (lifeOf(p).pack[g] ?? 0) - VILLAGE.GIFT_GOODS_QTY;
    d = VILLAGE.GIFT_GOODS_OPINION * (m.trait === "greedy" ? VILLAGE.GREEDY_GOODS_MULT : 1);
    text = `you gave them ${VILLAGE.GIFT_GOODS_QTY} ${PACK_LABEL[g].toLowerCase()}`;
  }
  const applied = addOpinion(c, d, text);
  const line = applied >= 8 ? `"For me? You are too kind!"` : applied >= 4 ? `"Thank you. That is good of you."` : `"Oh. Thank you, I suppose."`;
  return `${line} (${TRAIT_LABEL[m.trait].toLowerCase()}: opinion ${fmt(applied)}, now ${opinionWord(m.opinion)})`;
}

// ---- everyday chores (folk dialogue): optional, once a day each, never a penalty for skipping ----
const MEAL_FOODS = ["grain", "fruit", "meat"] as const;
const MEAL_QTY = 2, MEAL_OPINION = 4, HELP_OPINION = 3, HELP_XP = 5;
// Where the food for a shared meal comes from: the hero's pack first, then the stores.
function mealSource(p: Player): { food: (typeof MEAL_FOODS)[number]; from: "pack" | "stores" } | undefined {
  const pack = lifeOf(p).pack as Record<string, number>;
  const own = MEAL_FOODS.find((f) => (pack[f] ?? 0) >= MEAL_QTY);
  if (own) return { food: own, from: "pack" };
  const stored = withClan(clanById(p.clan ?? 0), () => MEAL_FOODS.find((f) => state.stock[f] >= MEAL_QTY));
  return stored ? { food: stored, from: "stores" } : undefined;
}
export function choreBlock(p: Player, c: Colonist, what: "meal" | "help"): string {
  const m = memoryOf(c);
  if (!m || (c.clan ?? 0) !== (p.clan ?? 0)) return "Only your own villagers";
  if (what === "meal") return m.mealDay === gameDay() ? "You have already eaten together today" : mealSource(p) || withClan(clanById(p.clan ?? 0), () => DISH_IDS.some((d) => itemCount(d) > 0)) ? "" : `Needs ${MEAL_QTY} grain, fruit or meat`;
  if (c.person!.child || !isCivilianKind(c.kind)) return "They have no work you can share";
  return m.helpDay === gameDay() ? "You have already helped them today" : isNightNow() ? "Their work is done for the day" : "";
}
export function shareMeal(p: Player, c: Colonist): string {
  const why = choreBlock(p, c, "meal");
  if (why) return why + ".";
  // Q7.13: a dish from the stores, if there is one, is a fine meal (Q7.1).
  const dish = withClan(clanById(p.clan ?? 0), () => DISH_IDS.find((d) => takeBestItem(d) > 0));
  if (dish) {
    c.person!.village!.mealDay = gameDay();
    noteMood(c, MOOD.fineMeal, `a fine meal: ${DISHES[dish].label.toLowerCase()}`, MOOD.mealDays);
    const got = addOpinion(c, MEAL_OPINION, "you shared a meal with them");
    rememberEvent(c, gameDay(), "The hero sat and ate with you.");
    return `You sit down together over ${DISHES[dish].label.toLowerCase()}. "Now that is a meal!" (opinion ${fmt(got)}, and a lighter heart)`;
  }
  const { food, from } = mealSource(p)!;
  noteMood(c, MOOD.meal, "a meal with you", MOOD.mealDays);
  if (from === "pack") (lifeOf(p).pack as Record<string, number>)[food] -= MEAL_QTY;
  else withClan(clanById(p.clan ?? 0), () => (state.stock[food] -= MEAL_QTY));
  c.person!.village!.mealDay = gameDay();
  const applied = addOpinion(c, MEAL_OPINION, "you shared a meal with them");
  rememberEvent(c, gameDay(), "The hero sat and ate with you.");
  return `You sit down together over ${food} from your ${from}. "It tastes better with company." (opinion ${fmt(applied)})`;
}
// Q7.6: away from their work, they walk there with you first, and you can talk on the way. Who is out: not saved.
const HELP_NEAR_TILES = 6, HELP_WALK_TICKS = TICK_RATE * 150;
const helpWalks = new Map<string, { hero: string; x: number; y: number; until: number }>();
export function lendHand(p: Player, c: Colonist): string {
  const why = choreBlock(p, c, "help");
  if (why) return why + ".";
  if (helpWalks.has(c.id)) return `"Come along, then. It is not far."`;
  if (!p.interior && c.postX >= 0 && distTiles(c, tileToPixelCenter({ x: c.postX, y: c.postY })) > HELP_NEAR_TILES) {
    const spot = standBy(c, c.postX, c.postY);
    if (spot) {
      helpWalks.set(c.id, { hero: p.profileKey, ...spot, until: state.cycleTick + HELP_WALK_TICKS });
      return `"I was about to head over there. Walk with me, and we can talk on the way." (Walk with ${c.person!.name} to their work.)`;
    }
  }
  return workTogether(p, c);
}
function standBy(c: Colonist, px: number, py: number): { x: number; y: number } | undefined {
  for (let r = 1; r <= 4; r++) for (let y = py - r; y <= py + r; y++) for (let x = px - r; x <= px + r; x++)
    if (Math.max(Math.abs(x - px), Math.abs(y - py)) === r && inBounds(x, y) && isWalkableTile(x, y) && findPath(tileOf(c), { x, y })) return { x, y };
  return undefined;
}
function workTogether(p: Player, c: Colonist): string {
  c.person!.village!.helpDay = gameDay();
  const skill = skillFor(c);
  gainSkill(p, skill, HELP_XP);
  const applied = addOpinion(c, HELP_OPINION, "you lent them a hand");
  rememberEvent(c, gameDay(), "The hero helped you with your work.");
  return `You work beside them for a while and pick up a thing or two (+${HELP_XP} ${skill} experience). "Many hands, eh?" (opinion ${fmt(applied)})`;
}

// ---- words that count (talk) ----
// Kind words in mourning, once per hero and loss: the grief is a day shorter. False: not mourning, or said already.
export const inMourning = (c: Colonist) => (c.person?.village?.mourningUntil ?? -1) >= gameDay();
export function comfort(c: Colonist, hero: string): boolean {
  const m = c.person?.village;
  if (!m || !inMourning(c) || m.comfortedBy?.includes(hero)) return false;
  m.comfortedBy = [...(m.comfortedBy ?? []), hero];
  m.mourningUntil!--;
  addOpinion(c, COMFORT_OPINION, "you comforted them in their grief");
  return true;
}
// The latest thing the hero did to them that still rankles and has not been apologised for.
export const grievance = (c: Colonist) =>
  c.person?.village?.reasons.find((r) => r.d < 0 && !r.sorry && !r.text.startsWith("heard") && !/though you fought/.test(r.text) && (/\byou\b/.test(r.text) || r.text === "an unkind word"));
// An apology, once per cause: part of what it cost comes back, never all of it.
export function apologise(c: Colonist): boolean {
  const r = grievance(c);
  if (!r) return false;
  r.sorry = true;
  addOpinion(c, Math.min(APOLOGY_MAX, Math.ceil(-r.d / 3)), "you said you were sorry");
  return true;
}
const COMFORT_OPINION = 4, APOLOGY_MAX = 5;

// ---- greetings ----
function greetingFor(c: Colonist): string {
  const m = c.person!.village!;
  const day = gameDay();
  const pick = (lines: string[]) => lines[hash(`${c.id}:${day}:${m.opinion}`) % lines.length];
  if ((m.mourningUntil ?? -1) >= day) return pick(["...", "Not today. Please.", "I keep thinking of them."]);
  if (m.thanks) {
    m.thanks = false;
    return pick(["Thank you. I owe you my life.", "Bless you for coming.", "I won't forget what you did."]);
  }
  const mood = moodHooks.view(c);
  if (mood && mood.v <= MOOD.low) return pick(["What's the use.", "Leave me to it.", "I'm in no mood for it."]);
  if (mood && mood.v >= MOOD.high) return pick(["What a day!", "I could lift the hall itself!", "Life is good here."]);
  const w = opinionWord(m.opinion);
  if (w === "Devoted") return pick(["There's our hero!", "Good to see you, my lord.", "Anything you need, just ask."]);
  if (w === "Friendly") return pick(["Good day to you!", "Well met.", "Fine weather for it."]);
  if (w === "Neutral") return pick(["Morning.", "Hm. Hello.", "Busy, sorry."]);
  if (w === "Wary") return pick(["...", "What do you want?", "Hmph."]);
  return pick(["Leave me be.", "You've done enough.", "Don't."]);
}
export function say(c: Colonist, text: string, listener?:Player) {
  const bubble={ text, until: state.cycleTick + VILLAGE.BUBBLE_SECONDS * TICK_RATE, clan: c.clan ?? 0 };
  bubbles.set(c.id,bubble);
  if(llm.getMode()==='off')return;
  const intent=listener?speakerIntent(c,listener,c.person?.name??c.kind,c.kind,text):templateIntent(c.person?.name??c.kind,c.kind,text,c.person?.village?.opinion??0,c.person?.village?[c.person.village.trait]:[]);
  const wording=listener?pickAct(intent,[{id:'small_talk',template:text},{id:'complain',template:'There is always work to do.'}]).then(x=>x?.line??null):phraseLine(intent);
  void wording.then(line=>{
    if(line&&llm.getMode()==='talk'&&bubbles.get(c.id)===bubble&&bubble.until>state.cycleTick&&colonists.get(c.id)===c&&c.hp>0)bubble.text=line;
  });
}

// The folk talk's opening line for a named villager (null = the normal greeting), and whether it refuses to talk.
export function villageTalkOpening(c: Colonist): { text: string; refuse: boolean } | null {
  const m = memoryOf(c);
  if (!m) return null;
  if ((m.lowDays ?? 0) > 0 && m.opinion <= VILLAGE.LEAVE_AT) return { text: `${c.person!.name} is packing. "I have had enough. I am leaving this place."`, refuse: true };
  const head = `${c.person!.name} (${TRAIT_LABEL[m.trait].toLowerCase()}, ${opinionWord(m.opinion).toLowerCase()} toward you)`;
  if (m.opinion <= VILLAGE.AVOID_AT) return { text: `${head} turns away. "I've nothing to say to you."`, refuse: true };
  return { text: `${head}: "${greetingFor(c)}"`, refuse: false };
}

// ---- once a second ----
export function updateVillage() {
  if (state.cycleTick % TICK_RATE !== 0) return;
  if (state.cycleTick % (5 * TICK_RATE) === 0) ensureNamedVillagers();
  for (const [id, b] of bubbles) if (b.until <= state.cycleTick || !colonists.has(id)) bubbles.delete(id);
  const day = gameDay();
  for (const p of players.values()) {
    if (p.dead || p.interior) continue;
    const clan = p.clan ?? 0;
    let fight: boolean | undefined;
    for (const c of namedVillagers(clan)) {
      const m = c.person!.village!;
      const d = distTiles(c, p);
      if (d <= VILLAGE.GREET_RANGE_TILES && !isAtShelter(c) && (lastGreet.get(c.id) ?? -1e9) + VILLAGE.GREET_COOLDOWN_SECONDS * TICK_RATE <= state.cycleTick) {
        lastGreet.set(c.id, state.cycleTick);
        say(c, greetingFor(c),p);
      }
      if (m.opinion <= VILLAGE.AVOID_AT && d <= VILLAGE.AVOID_RANGE_TILES) stepAway(c, p);
      if (m.trait === "brave" && m.opinion >= VILLAGE.JOIN_AT && m.joinDay !== day && d <= VILLAGE.JOIN_RANGE_TILES) {
        fight ??= heroInFight(p);
        if (fight) joinHeroFight(c, p);
      }
    }
  }
  relationsSecond();
  updateRomance();
  updateRequests();
}

// The hero is fighting: an active hostile within JOIN_FIGHT_RANGE tiles of it.
export function heroInFight(p: Player): boolean {
  for (const m of mobs.values()) if (isActiveHostile(m) && distTiles(m, p) <= VILLAGE.JOIN_FIGHT_RANGE_TILES) return true;
  return false;
}

// A resentful free villager standing idle near the hero walks a few tiles away from it.
function stepAway(c: Colonist, p: Player) {
  if (c.kind !== "villager" || c.training || c.callUp || c.path.length > 0 || c.state !== "idle") return;
  const from = tileOf(c);
  const dx = c.x - p.x, dy = c.y - p.y, len = Math.hypot(dx, dy) || 1;
  for (const turn of [0, 0.6, -0.6, 1.2, -1.2]) {
    const a = Math.atan2(dy / len, dx / len) + turn;
    const tx = Math.round(from.x + Math.cos(a) * VILLAGE.AVOID_STEP_TILES), ty = Math.round(from.y + Math.sin(a) * VILLAGE.AVOID_STEP_TILES);
    if (!inBounds(tx, ty) || !isWalkableTile(tx, ty)) continue;
    const path = findPath(from, { x: tx, y: ty });
    if (path && path.length <= VILLAGE.AVOID_STEP_TILES * 3) {
      c.path = path;
      c.state = "returning";
      c.idleCooldown = TICK_RATE * 4;
      return;
    }
  }
}

export function canTalkJoin(c:Colonist,p:Player){const m=c.person?.village;return !!m&&(c.clan??0)===(p.clan??0)&&m.trait==='brave'&&m.opinion>=VILLAGE.JOIN_AT&&m.joinDay!==gameDay()&&isCivilianKind(c.kind)&&!c.callUp&&!c.training&&!c.person?.child&&heroInFight(p);}

export function endLongConversation(c:Colonist,p:Player){if(isCivilianKind(c.kind))stepAway(c,p);say(c,'I must get back to my work.');}

// A Devoted brave villager takes up a spear beside the hero: militia for JOIN_SECONDS (the levy's callUp brings it
// back to its old job), rallied on the hero. Once a day.
export function joinHeroFight(c: Colonist, p: Player): Colonist | null {
  const m = c.person?.village;
  if (!m || !isCivilianKind(c.kind) || c.callUp || c.training || c.person!.child) return null;
  const tc = nearestTownCenter(c.x, c.y, townCentersOfClan(c.clan ?? 0));
  if (!tc) return null;
  m.joinDay = gameDay();
  const prev = { kind: c.kind, postX: c.postX, postY: c.postY };
  const u = withClan(clanById(c.clan ?? 0), () => spawnColonistForPost(tc.x, tc.y, "militia", 1, true));
  transplantPerson(c, u);
  u.callUp = { ...prev, untilTick: state.cycleTick + VILLAGE.JOIN_SECONDS * TICK_RATE };
  u.settlementId = `${tc.x},${tc.y}`;
  if (c.clan) u.clan = c.clan;
  rallyUnit(u, p.x, p.y, null);
  say(u, "I'm with you!");
  chronicle("village", `${u.person!.name} took up a spear beside the hero.`, tileOf(u));
  return u;
}

// ---- dawn ----
export function villageDawn() {
  ensureNamedVillagers();
  for (const c of Array.from(colonists.values())) {
    const m = c.person?.village;
    if (!m) continue;
    if (m.opinion > 0) m.opinion = Math.max(0, m.opinion - VILLAGE.DRIFT_PER_DAY);
    else if (m.opinion < 0) m.opinion = Math.min(0, m.opinion + VILLAGE.DRIFT_PER_DAY);
    m.lowDays = m.opinion <= VILLAGE.LEAVE_AT ? (m.lowDays ?? 0) + 1 : 0;
    if (m.bonds) {
      for (const b of m.bonds) b[1] = b[1] > 0 ? Math.max(0, b[1] - VILLAGE.BOND_DECAY_PER_DAY) : Math.min(0, b[1] + VILLAGE.BOND_DECAY_PER_DAY);
      m.bonds = m.bonds.filter((b) => b[1] !== 0 && colonists.has(b[0]));
      if (!m.bonds.length) delete m.bonds;
    }
    if (m.lowDays >= VILLAGE.LEAVE_DAYS) leaveColony(c);
    else if (moodHooks.dawn(c)) leaveColony(c, "saying there was nothing but sorrow left for them here");
  }
  romanceDawn();
  heroSpouseDawn();
  postRequests();
}

// A villager who has had enough leaves for good: its post (if any) becomes a vacancy, its gear goes back to the stock.
export function leaveColony(c: Colonist, why = "saying they could no longer bear its hero") {
  const name = c.person?.name ?? "A villager";
  withClan(clanById(c.clan ?? 0), () => {
    if (c.armourTier) state.equipment.armour[c.armourTier - 1]++;
    if (c.weaponTier) state.equipment.weapon[c.weaponTier - 1]++;
  });
  leaveOrderGroup(c.id);
  releaseResourceReservation(c);
  queueRespawn(c);
  colonists.delete(c.id);
  bubbles.delete(c.id);
  for (const r of villageRequests.filter((x) => x.colonistId === c.id)) closeRequest(r, "dropped");
  chronicle("village", `${name} has left the colony, ${why}.`, tileOf(c));
  broadcastEvent("death", `${name} has left the colony`);
  crierAnnounce(c.clan ?? 0, "leaving", `${name} has left the colony`, { subject: name, key: `leaving:${c.id}`, at: tileOf(c) });
}

// ---- requests ----
const openFor = (clan: number) => villageRequests.filter((r) => r.clan === clan);
function feasibleKinds(c: Colonist, clan: number): { kind: VillageRequestKind; tx: number; ty: number; targetId?: string }[] {
  const tc = nearestTownCenter(c.x, c.y, townCentersOfClan(clan));
  if (!tc) return [];
  const out: { kind: VillageRequestKind; tx: number; ty: number; targetId?: string }[] = [];
  const p = c.person!;
  out.push({ kind: "fetch", tx: p.homeX >= 0 ? p.homeX : tc.x, ty: p.homeX >= 0 ? p.homeY : tc.y });
  out.push({ kind: "hunt", tx: tc.x, ty: tc.y });
  if (p.homeX >= 0 && !(p.homeX === tc.x && p.homeY === tc.y)) {
    const s = structureHp(p.homeX, p.homeY);
    if (s && s.hp < s.max && !openFor(clan).some((r) => r.kind === "repair" && r.tx === p.homeX && r.ty === p.homeY)) out.push({ kind: "repair", tx: p.homeX, ty: p.homeY });
  }
  const spot = walkSpot(c, tc);
  if (spot) out.push({ kind: "walk", tx: spot.x, ty: spot.y });
  let best: { x: number; y: number; id: string } | undefined;
  let bestD = Infinity;
  for (const h of hearths.values()) {
    if (h.destroyed || sites.get(h.siteId)?.faction === "human" || openFor(clan).some((r) => r.targetId === h.siteId)) continue;
    const d = Math.hypot(h.x - tc.x, h.y - tc.y);
    if (d <= VILLAGE.CAMP_RANGE_TILES && d < bestD) (best = { x: h.x, y: h.y, id: h.siteId }), (bestD = d);
  }
  if (best) out.push({ kind: "clearCamp", tx: best.x, ty: best.y, targetId: best.id });
  return out;
}
// A quiet place a short walk from the Town Center that the villager can actually reach.
function walkSpot(c: Colonist, tc: { x: number; y: number }): { x: number; y: number } | undefined {
  if (!isCivilianKind(c.kind) || c.training || c.callUp) return undefined;
  const start = hash(`walk:${c.id}`) % 16;
  for (let i = 0; i < 16; i++) {
    const a = ((start + i) % 16) * (Math.PI / 8);
    const x = Math.round(tc.x + Math.cos(a) * WALK_TILES), y = Math.round(tc.y + Math.sin(a) * WALK_TILES);
    if (inBounds(x, y) && isWalkableTile(x, y) && findPath(tileOf(c), { x, y })) return { x, y };
  }
  return undefined;
}
const WALK_TILES = 11, WALK_ARRIVE_TILES = 3, WALK_WAIT_TILES = 6, WALK_TALK_TILES = 3; // the last: in talk, so the hero stays in earshot
// colonists.ts, per tick: a villager on an accepted walk heads for the spot, waiting whenever the hero falls behind.
// The favour is done when both are there. Returns false (normal life) at night or without a walk.
export function walkStep(c: Colonist, dt: number, talking = false): boolean {
  const before = c.state, out = walkOn(c, dt, talking);
  if (talking && out && c.state === "returning") walkingAndTalking.add(c.id);
  else { walkingAndTalking.delete(c.id); if (talking && !out) c.state = before; }
  return out;
}
function walkOn(c: Colonist, dt: number, talking: boolean): boolean {
  const help = helpWalks.get(c.id);
  if (help) {
    const hero = heroesOf(c.clan ?? 0).find((h) => h.profileKey === help.hero);
    if (!hero || hero.interior || state.cycleTick > help.until || isNightNow() || c.training || c.callUp) helpWalks.delete(c.id);
    else return walkTogether(c, hero, help, dt, talking, () => {
      helpWalks.delete(c.id);
      if (!choreBlock(hero, c, "help")) sendEvent(hero, "milestone", `${c.person!.name}: ${workTogether(hero, c)}`);
    });
  }
  const r = villageRequests.find((x) => x.kind === "walk" && x.status === "active" && x.colonistId === c.id);
  if (!r || isNightNow() || c.training || c.callUp) return false;
  const hero = heroesOf(r.clan).sort((a, b) => distTiles(c, a) - distTiles(c, b))[0];
  if (!hero) return false;
  return walkTogether(c, hero, { x: r.tx, y: r.ty }, dt, talking, () => finishWalk(r, c, hero));
}
function walkTogether(c: Colonist, hero: Player, to: { x: number; y: number }, dt: number, talking: boolean, arrived: () => void): boolean {
  const spot = { x: to.x, y: to.y }, at = tileToPixelCenter(spot);
  if (distTiles(c, at) <= WALK_ARRIVE_TILES && distTiles(hero, at) <= WALK_ARRIVE_TILES) {
    c.path = [];
    c.state = "idle";
    arrived();
    return true;
  }
  if (distTiles(c, hero) > (talking ? WALK_TALK_TILES : WALK_WAIT_TILES) || distTiles(c, at) <= 1) {
    c.state = "idle";
    return true;
  }
  const end = c.path[c.path.length - 1];
  if (!end || end.x !== spot.x || end.y !== spot.y) c.path = findPath(tileOf(c), spot) ?? [];
  if (!c.path.length) return false;
  advanceAlongPath(c, dt, COLONIST_SPEED * 0.8);
  c.state = "returning";
  return true;
}
// What they tell you there, from their own persona.
function walkStory(c: Colonist): string {
  const p = personaOf(c.id, c.person, c.person?.village?.trait === "devout");
  const stories = [
    `"I come here when I need to think. What I hope for? ${capital(p.hope)}."`,
    `"I have not told many this. What keeps me awake is ${p.fear}."`,
    `"This spot reminds me of where I started: ${p.origin}."`,
    `"Nobody bothers me here. Give me ${p.season} and an hour of ${p.pastime}, and I am content."`,
  ];
  // What they themselves saw weighs on them more than anything else.
  const seen = tidingsKnownBy(c).find((t) => t.kind !== "word" && knowsHow(t, c) === "saw");
  if (seen) stories.splice(0, stories.length, `"I wanted to say this away from the others. ${tellingLine(seen, c)}"`);
  return stories[hash(`story:${c.id}:${gameDay()}`) % stories.length];
}
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
function finishWalk(r: VillageRequest, c: Colonist, p: Player) {
  const story = walkStory(c);
  completeRequest(r, p);
  sendEvent(p, "milestone", `${r.name}: ${story}`);
  say(c, "Thank you for walking with me.");
  rememberEvent(c, gameDay(), "You walked with the hero and told them something private.");
}
function skillFor(c: Colonist): HeroSkill {
  const role = workRoleLabel(c);
  return JOB_SKILL.find(([re]) => re.test(role))?.[1] ?? "speech";
}

// Post one request for `clan` from a named villager (kind optional: tests / feasibility). Returns it or a reason.
export function postVillageRequest(clan: number, colonistId?: string, kind?: VillageRequestKind): VillageRequest | string {
  if (openFor(clan).length >= VILLAGE.REQUEST_MAX) return "Too many open requests";
  const day = gameDay();
  const askers = namedVillagers(clan).filter((c) => {
    const m = c.person!.village!;
    return (!colonistId || c.id === colonistId) && !c.person!.child && m.opinion > VILLAGE.REQUEST_MIN_OPINION && !openFor(clan).some((r) => r.colonistId === c.id)
      && (m.askedDay === undefined || day - m.askedDay >= VILLAGE.REQUEST_COOLDOWN_DAYS || !!colonistId);
  });
  if (!askers.length) return "Nobody to ask";
  const c = askers[hash(`${day}:${clan}:${nextRequestId}`) % askers.length];
  const kinds = feasibleKinds(c, clan).filter((k) => !kind || k.kind === kind);
  if (!kinds.length) return "No such request is possible";
  const rival = rivalsOf(c)[0], partner = sweetheartOf(c);
  const social = kind ? undefined : rival ? kinds.find(q=>q.kind==="fetch") : partner ? kinds.find(q=>q.kind==="clearCamp" || q.kind==="hunt") : undefined;
  const k = social ?? kinds[hash(`${c.id}:${day}:${nextRequestId}`) % kinds.length];
  const id = nextRequestId++;
  const roll = hash(`reward:${id}:${c.id}`) % 4;
  const reward: VillageRewardKind = k.kind === "walk" ? "gold" : roll === 0 ? "skill" : roll === 1 ? "goods" : "gold";
  const r: VillageRequest = {
    id, clan, colonistId: c.id, name: c.person!.name, kind: k.kind, status: "offered", postedDay: day, tx: k.tx, ty: k.ty,
    reward, gold: REQUEST_GOLD[k.kind],
    ...(k.targetId ? { targetId: k.targetId } : {}),
  };
  if (social && rival?.person) r.story={kind:"truce",id:rival.id,name:rival.person.name};
  else if(social && partner?.person) r.story={kind:"protection",id:partner.id,name:partner.person.name};
  if (k.kind === "fetch") {
    const f = FETCH_GOODS[hash(`fetch:${id}:${c.id}`) % FETCH_GOODS.length];
    Object.assign(r, { good: f.good, qty: f.qty, from: f.from, label: f.label });
  }
  if (k.kind === "hunt") Object.assign(r, { need: VILLAGE.HUNT_KILLS, kills: 0 });
  // A friend shares the worry (named in the ask; the deed reaches them through the friendship anyway).
  const friend = friendsOf(c)[0];
  if (friend) r.friendName = friend.person!.name;
  if (reward === "goods") {
    const g = REWARD_GOODS[id % REWARD_GOODS.length];
    Object.assign(r, { rewardGood: g.good, rewardQty: g.qty });
  }
  if (reward === "skill") r.skill = skillFor(c);
  c.person!.village!.askedDay = day;
  villageRequests.push(r);
  return r;
}
function postRequests() {
  const clansWithHeroes = new Set(Array.from(players.values()).map((p) => p.clan ?? 0));
  for (const clan of clansWithHeroes) {
    if (openFor(clan).length >= VILLAGE.REQUEST_MAX) continue;
    if ((requestRoll ?? Math.random)() >= VILLAGE.REQUEST_CHANCE) continue;
    postVillageRequest(clan);
  }
}

export function requestTitle(r: VillageRequest): string {
  switch (r.kind) {
    case "fetch": return `${r.name} needs ${r.label}`;
    case "hunt": return `${r.name}: drive off the beasts and raiders`;
    case "clearCamp": return `${r.name}: the camp nearby`;
    case "repair": return `${r.name}: mend my house`;
    case "walk": return `${r.name}: walk with me`;
  }
}
function requestAsk(r: VillageRequest): string {
  if(r.story?.kind==="truce") return "I want to make peace with "+r.story.name+". Bring me "+r.qty+" "+r.label+" to share with their household.";
  if(r.story?.kind==="protection") return r.story.name+" fears the road home. Will you help? "+requestObjective(r);
  const f = r.friendName;
  switch (r.kind) {
    case "fetch": return f ? `"Could you bring me ${r.qty} ${r.label}? ${f} and I are both short, and we'd not ask if we weren't."` : `"Could you bring me ${r.qty} ${r.label}? I'm short, and I'd not ask if I weren't."`;
    case "hunt": return `"Things prowl too close to the village at night${f ? `; ${f} saw one by the well` : ""}. Kill ${r.need} of them near the Town Center and I'll sleep easier."`;
    case "clearCamp": return `"That camp out there worries me sick${f ? `, and ${f} too` : ""}. Put out its fire and I'll be in your debt."`;
    case "walk": return `"Would you walk with me${f ? `? ${f} is busy, and` : "? There is"} something I would rather say away from the others."`;
    case "repair": return `"My house took a beating${f ? `; ${f} has been putting me up` : ""}. Would you see it mended? The roof won't last the winter like this."`;
  }
}
function requestObjective(r: VillageRequest): string {
  switch (r.kind) {
    case "fetch": return `Bring ${r.qty} ${r.label} to ${r.name} (from your pack or the stores) and talk to them.`;
    case "hunt": return `Kill ${r.need} hostile beasts or raiders within ${VILLAGE.HUNT_RANGE_TILES} tiles of the Town Center.`;
    case "clearCamp": return `Destroy the camp's hearth.`;
    case "walk": return `Walk with ${r.name} to the marked spot, by day. Stay close or they will stop and wait.`;
    case "repair": return `Repair ${r.name}'s house to full strength (its building panel: Repair).`;
  }
}
export function rewardText(r: VillageRequest): string {
  if (r.kind === "walk") return `their story; ${r.name}'s good opinion (+${VILLAGE.REQUEST_DONE_OPINION})`;
  const goods = r.reward === "gold" ? `${r.gold} gold` : r.reward === "goods" ? `${r.rewardQty} ${r.rewardGood} for the stores` : `a lesson (+${VILLAGE.SKILL_REWARD_XP} ${r.skill} experience)`;
  return `${goods}; ${r.name}'s good opinion (+${VILLAGE.REQUEST_DONE_OPINION})`;
}
function daysLeft(r: VillageRequest): number {
  return r.status === "active" ? (r.deadlineDay ?? 0) - gameDay() : r.postedDay + VILLAGE.REQUEST_OFFER_DAYS - gameDay();
}
function requestProgress(r: VillageRequest): string {
  const left = daysLeft(r);
  const when = left <= 0 ? "due today" : `${left} day${left === 1 ? "" : "s"} left`;
  if (r.status === "offered") return `Asked ${when === "due today" ? "today; answer soon" : `(answer within ${when.replace(" left", "")})`}`;
  if (r.kind === "hunt") return `${r.kills ?? 0}/${r.need} killed; ${when}`;
  if (r.kind === "fetch") return `${haveFetch(r)}/${r.qty} ${r.label} at hand; ${when}`;
  return when;
}

function closeRequest(r: VillageRequest, outcome: VillageOutcome) {
  const i = villageRequests.indexOf(r);
  if (i >= 0) villageRequests.splice(i, 1);
  villageDone.unshift({ id: r.id, clan: r.clan, name: r.name, title: requestTitle(r), outcome, day: gameDay() });
  villageDone.length = Math.min(villageDone.length, VILLAGE.REQUEST_DONE_KEPT * 4);
}
function toClan(clan: number, text: string) {
  for (const p of players.values()) if ((p.clan ?? 0) === clan) sendEvent(p, "milestone", text);
}
function completeRequest(r: VillageRequest, p?: Player) {
  const c = colonists.get(r.colonistId);
  withClan(clanById(r.clan), () => {
    if (r.reward === "gold") state.stock.gold += r.gold;
    else if (r.reward === "goods" && r.rewardGood) state.stock[r.rewardGood] += r.rewardQty ?? 0;
  });
  if (r.reward === "skill" && r.skill) {
    const hero = p ?? heroesOf(r.clan)[0];
    if (hero) gainSkill(hero, r.skill, VILLAGE.SKILL_REWARD_XP);
  }
  if (c?.person?.village) {
    const brave = c.person.village.trait === "brave" && (r.kind === "hunt" || r.kind === "clearCamp");
    addOpinion(c, VILLAGE.REQUEST_DONE_OPINION + (brave ? VILLAGE.REQUEST_DONE_BRAVE_BONUS : 0) + (r.word ? WORD_OPINION : 0), r.word ? "you kept your word to them" : "you did what they asked");
    const other=r.story && colonists.get(r.story.id);
    if(other?.person?.village && (other.clan??0)===r.clan) addBond(c,other,VILLAGE.REQUEST_DONE_OPINION);
    c.person.village.thanks = true;
  }
  closeRequest(r, "completed");
  toClan(r.clan, `${r.name} thanks you: ${requestTitle(r)} done (${rewardText(r)})`);
  chronicle("village", `The hero helped ${r.name}: ${requestTitle(r).replace(`${r.name}: `, "").replace(`${r.name} `, "")}.`, { x: r.tx, y: r.ty });
}
function failPenalty(r: VillageRequest, c: Colonist, base: number): number {
  const t = c.person!.village!.trait;
  if (t === "brave" && (r.kind === "hunt" || r.kind === "clearCamp")) return base * VILLAGE.BRAVE_HUNT_FAIL_MULT;
  if (t === "greedy" && r.kind === "fetch") return base * VILLAGE.GREEDY_FETCH_FAIL_MULT;
  return base;
}
function failRequest(r: VillageRequest, outcome: "failed" | "ignored" | "abandoned") {
  const c = colonists.get(r.colonistId);
  if (c?.person?.village) {
    const base = outcome === "failed" ? VILLAGE.REQUEST_FAIL_OPINION : outcome === "ignored" ? VILLAGE.REQUEST_IGNORE_OPINION : VILLAGE.REQUEST_GIVE_UP_OPINION;
    addOpinion(c, failPenalty(r, c, base) - (r.word ? WORD_OPINION : 0), r.word ? "you broke your word to them" : outcome === "failed" ? "you let them down" : outcome === "ignored" ? "you ignored their request" : "you gave up on their request");
  }
  closeRequest(r, outcome);
  if (outcome !== "ignored") chronicle("village", `${r.name} was let down: ${requestTitle(r).replace(`${r.name}: `, "").replace(`${r.name} `, "")}.`, { x: r.tx, y: r.ty });
  toClan(r.clan, outcome === "ignored" ? `${r.name} gave up waiting for an answer` : `${r.name} is disappointed: ${requestTitle(r)}`);
}

const WORD_OPINION = 4;
export function acceptRequest(r: VillageRequest, word = false): string {
  if (r.status !== "offered") return "Already accepted";
  r.status = "active";
  if (word) r.word = true;
  r.deadlineDay = gameDay() + REQUEST_DAYS[r.kind];
  return "";
}
export function declineRequest(r: VillageRequest) {
  const c = colonists.get(r.colonistId);
  if (c?.person?.village) addOpinion(c, VILLAGE.REQUEST_DECLINE_OPINION, "you turned down their request");
  closeRequest(r, "declined");
}
export function abandonRequest(r: VillageRequest) {
  failRequest(r, "abandoned");
}

function haveFetch(r: VillageRequest, p?: Player): number {
  return withClan(clanById(r.clan), () => {
    if (r.from === "item") return itemCount(r.good as ItemId);
    const pack = p ? ((lifeOf(p).pack as Record<string, number>)[r.good!] ?? 0) : Math.max(0, ...heroesOf(r.clan).map((h) => (lifeOf(h).pack as Record<string, number>)[r.good!] ?? 0));
    return pack + ((state.stock as unknown as Record<string, number>)[r.good!] ?? 0);
  });
}
// Hand over a fetch request's goods (pack first, then the stores). "" = done.
export function deliverRequest(p: Player, r: VillageRequest): string {
  if (r.kind !== "fetch" || r.status !== "active") return "Nothing to hand over";
  if (haveFetch(r, p) < (r.qty ?? 0)) return `You need ${r.qty} ${r.label} (pack or stores)`;
  withClan(clanById(r.clan), () => {
    if (r.from === "item") return void takeItem(r.good as ItemId, r.qty!);
    const pack = lifeOf(p).pack as Record<string, number>, stock = state.stock as unknown as Record<string, number>;
    const n = Math.min(pack[r.good!] ?? 0, r.qty!);
    if (n) pack[r.good!] = (pack[r.good!] ?? 0) - n;
    stock[r.good!] = (stock[r.good!] ?? 0) - (r.qty! - n);
  });
  completeRequest(r, p);
  return "";
}

// Once a second: proof (camp fallen, house mended), deadlines, unanswered offers, askers gone.
function updateRequests() {
  const day = gameDay();
  for (const r of [...villageRequests]) {
    if (!colonists.has(r.colonistId)) {
      closeRequest(r, "dropped");
      continue;
    }
    if (r.status === "offered") {
      if (day >= r.postedDay + VILLAGE.REQUEST_OFFER_DAYS) failRequest(r, "ignored");
      continue;
    }
    if (r.kind === "clearCamp" && r.targetId) {
      const h = Array.from(hearths.values()).find((x) => x.siteId === r.targetId);
      if (!h || h.destroyed) {
        completeRequest(r);
        continue;
      }
    }
    if (r.kind === "repair") {
      if (!inBounds(r.tx, r.ty)) {
        closeRequest(r, "dropped");
        continue;
      }
      const s = structureHp(r.tx, r.ty);
      if (!s || s.hp >= s.max) {
        completeRequest(r);
        continue;
      }
    }
    if (day > (r.deadlineDay ?? day)) failRequest(r, "failed");
  }
}

// ---- talk / journal / snapshot views ----
export interface VillageChoice {
  label: string;
  arg: string;
  disabled?: string;
}
// The folk talk's extra choices for a named villager.
export function villageTalkChoices(p: Player, c: Colonist): VillageChoice[] {
  const m = memoryOf(c);
  if (!m) return [];
  const out: VillageChoice[] = [];
  if ((m.lowDays ?? 0) > 0 && m.opinion <= VILLAGE.LEAVE_AT && (c.clan ?? 0) === (p.clan ?? 0)) out.push({ label: '"Please, stay with us."', arg: "stay" });
  for (const r of openFor(p.clan ?? 0).filter((x) => x.colonistId === c.id)) {
    if (r.status === "offered") {
      out.push({ label: `"What's troubling you?" (${requestTitle(r)})`, arg: `ask:${r.id}` });
    } else if (r.kind === "fetch") {
      const why = haveFetch(r, p) < (r.qty ?? 0) ? `You need ${r.qty} ${r.label} (pack or stores)` : undefined;
      out.push({ label: `Hand over ${r.qty} ${r.label}.`, arg: `deliver:${r.id}`, ...(why ? { disabled: why } : {}) });
    }
  }
  for (const [what, label] of [["meal", "Share a meal."], ["help", "Lend a hand with their work."]] as const) {
    const why = choreBlock(p, c, what);
    if (why !== "Only your own villagers") out.push({ label, arg: what, ...(why ? { disabled: why } : {}) });
  }
  if ((c.clan ?? 0) === (p.clan ?? 0) && newsFor(c, p.profileKey)) out.push({ label: '"What news?"', arg: "say:Any news?" });
  if ((c.clan ?? 0) === (p.clan ?? 0)) out.push({ label: `"What's on your mind?"`, arg: "say:What's on your mind?" });
  out.push({ label: "Give a gift...", arg: "gifts" });
  return out;
}
export function giftChoices(p: Player, c: Colonist): VillageChoice[] {
  const out: VillageChoice[] = [{ label: `Give ${VILLAGE.GIFT_GOLD} gold.`, arg: "gift:gold" }];
  for (const g of PACK_GOODS) if ((lifeOf(p).pack[g] ?? 0) > 0) out.push({ label: `Give ${VILLAGE.GIFT_GOODS_QTY} ${PACK_LABEL[g].toLowerCase()}.`, arg: `gift:${g}` });
  return out.map((x) => {
    const why = giftBlock(p, c, x.arg.slice(5));
    return why ? { ...x, disabled: why } : x;
  });
}
export function requestById(id: number): VillageRequest | undefined {
  return villageRequests.find((r) => r.id === id);
}
// The favour this person is asking for and has had no answer on.
export const offeredRequest = (c: Colonist) => villageRequests.find((r) => r.colonistId === c.id && r.status === "offered");
export function requestAskText(r: VillageRequest): string {
  return `${requestAsk(r)}\n\n${requestObjective(r)}\nWithin ${REQUEST_DAYS[r.kind]} days. Reward: ${rewardText(r)}.`;
}

export function villageJournalEntries(p: Player): JournalEntry[] {
  const clan = p.clan ?? 0;
  const out: JournalEntry[] = [];
  for (const r of openFor(clan)) {
    const c = colonists.get(r.colonistId);
    const at = r.kind === "fetch" && c ? tileOf(c) : { x: r.tx, y: r.ty };
    out.push({
      id: `village:${r.id}`,
      title: requestTitle(r),
      status: r.status === "offered" ? "available" : "active",
      text: requestAsk(r),
      objective: requestObjective(r),
      progress: requestProgress(r),
      reward: rewardText(r),
      marker: { x: at.x, y: at.y, label: r.kind === "fetch" ? r.name : requestTitle(r) },
      choices: r.status === "offered"
        ? [{ id: `village:accept:${r.id}`, label: "Accept this favour" }, { id: `village:decline:${r.id}`, label: "Decline politely" }]
        : [{ id: `village:abandon:${r.id}`, label: "Give up" }],
    });
  }
  for (const d of villageDone.filter((x) => x.clan === clan).slice(0, VILLAGE.REQUEST_DONE_KEPT)) {
    out.push({
      id: `village-done:${d.id}`, title: d.title, status: "complete", text: `Day ${d.day + 1}.`,
      objective: d.outcome === "completed" ? "Done: they were grateful." : d.outcome === "declined" ? "You declined." : d.outcome === "ignored" ? "Left unanswered." : d.outcome === "dropped" ? "No longer needed." : "Not done: they remember it.",
      progress: d.outcome[0].toUpperCase() + d.outcome.slice(1), reward: "",
    });
  }
  return out;
}
// The journal's "act" ids "village:accept|decline|abandon:<id>". Returns false when not ours.
export function villageJournalAction(p: Player, id: string): boolean {
  const m = /^village:(accept|decline|abandon):(\d+)$/.exec(id);
  if (!m) return false;
  const r = requestById(Number(m[2]));
  if (!r || r.clan !== (p.clan ?? 0)) return true;
  if (m[1] === "accept") {
    const why = acceptRequest(r);
    sendEvent(p, "build", why || `Accepted: ${requestTitle(r)}`);
  } else if (m[1] === "decline") {
    if (r.status === "offered") declineRequest(r);
    sendEvent(p, "build", `You declined ${r.name}'s request`);
  } else if (r.status === "active") abandonRequest(r);
  return true;
}

export function villageMarksFor(clan: number): string[] {
  return openFor(clan).filter((r) => r.status === "offered").map((r) => r.colonistId);
}
export function villageBubblesFor(p: Player): VillageBubble[] {
  const out: VillageBubble[] = [];
  for (const [id, b] of bubbles) {
    if (b.clan !== (p.clan ?? 0)) continue;
    const c = colonists.get(id);
    if (c && distTiles(c, p) <= 30) out.push({ id, text: b.text });
  }
  return out;
}
export function villagerView(c: Colonist): VillagerView | undefined {
  const m = memoryOf(c);
  if (!m) return undefined;
  const r = villageRequests.find((x) => x.colonistId === c.id);
  return {
    trait: m.trait, opinion: m.opinion, word: opinionWord(m.opinion), reasons: m.reasons.map((x) => `${fmt(x.d)} ${x.text}`),
    ...(r ? { request: `${r.status === "offered" ? "Asking: " : "Your errand: "}${requestTitle(r)}` } : {}),
    ...((m.mourningUntil ?? -1) >= gameDay() ? { mourning: true } : {}),
    mood: moodHooks.view(c),
    family: familyLinks(c),
    friends: friendsOf(c).map((f) => ({ id: f.id, name: f.person!.name, rel: String(Math.round(bondOf(c, f.id))) })),
    rivals: rivalsOf(c).map((f) => ({ id: f.id, name: f.person!.name, rel: String(Math.round(bondOf(c, f.id))) })),
    ...(sweetheartOf(c) ? { sweetheart: { id: sweetheartOf(c)!.id, name: sweetheartOf(c)!.person!.name } } : {}),
    ...(isHeroSpouse(c) ? { heroSpouse: true } : {}),
    ...(m.life?.length ? { life: lifeOfVillager(c).map(lifeNote).reverse() } : {}),
  };
}
// The person card for anyone of the clan (workTab.card).
export function personCard(clan: number, id: unknown): PersonCardView | undefined {
  const c = typeof id === "string" ? colonists.get(id) : undefined;
  if (!c?.person || (c.clan ?? 0) !== clan) return undefined;
  const village = villagerView(c);
  const stats = personStatsCard(c);
  return { id: c.id, name: c.person.name, ...(village ? { village } : {}), ...(stats ? { stats } : {}) };
}
export const traitHelp = (t: VillagerTrait) => TRAIT_HELP[t];

// ---- save / load ----
export function villageForSave() {
  return { nextId: nextRequestId, requests: villageRequests.map((r) => ({ ...r })), done: villageDone.map((d) => ({ ...d })), weddings: romanceForSave() };
}
export function restoreVillage(saved: ReturnType<typeof villageForSave> | undefined) {
  villageRequests.length = 0;
  villageDone.length = 0;
  bubbles.clear();
  lastGreet.clear();
  nextRequestId = saved?.nextId ?? 1;
  villageRequests.push(...(saved?.requests ?? []));
  villageDone.push(...(saved?.done ?? []));
  restoreRomance(saved?.weddings);
}
