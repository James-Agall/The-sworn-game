// village.ts: villagers who remember you + villager requests (VILLAGE-PEOPLE-2026-11-29.md; tuning in
// shared/src/village.ts VILLAGE). Up to VILLAGE.NAMED_MAX people per clan are "named": one trait and an opinion of the
// clan's hero (Person.village, saved with the colonist), moved by deeds the server sees (gifts, rescues, kills nearby,
// losses, a Church, requests). Effects: greeting bubbles, avoiding the hero, joining the hero's fights (the levy's
// callUp), leaving the colony. Requests: small personal favours (fetch / hunt / clearCamp / repair) offered at dawn,
// accepted or declined by talking to the villager or from the journal; saved as `village`.
import { TICK_RATE, TILE_SIZE, TileType, type ColonistKind } from "@colony/shared/protocol";
import type { JournalEntry } from "@colony/shared/adventure";
import { PACK_GOODS, PACK_LABEL, type HeroSkill, type PackGood } from "@colony/shared/herolife";
import type { ItemId } from "@colony/shared/progression";
import {
  FETCH_GOODS, JOB_SKILL, REQUEST_DAYS, REQUEST_GOLD, REWARD_GOODS, TRAIT_HELP, TRAIT_LABEL, VILLAGE, VILLAGER_TRAITS,
  opinionWord, type VillageBubble, type VillageRequestKind, type VillageRewardKind, type VillagerTrait, type VillagerView,
} from "@colony/shared/village";
import type { Colonist, Mob, Player, VillagerMemory } from "./types.js";
import { colonists, hearths, mobs, players, sites, state } from "./state.js";
import { gameDay } from "./diplomacy.js";
import { chronicle } from "./chronicle.js";
import { clanById, clanIdAt, townCentersOfClan, withClan } from "./clans.js";
import { inBounds, tileIndex, tileToPixelCenter } from "./tiles.js";
import { isWalkableTile, findPath } from "./pathfinding.js";
import { isAtShelter, isCivilianKind, nearestTownCenter, queueRespawn, spawnColonistForPost, transplantPerson } from "./colonists.js";
import { releaseResourceReservation } from "./economy.js";
import { leaveOrderGroup, rallyUnit } from "./orders.js";
import { structureHp } from "./combat.js";
import { broadcastEvent } from "./net.js";
import { sendEvent } from "./construction.js";
import { itemCount, takeItem } from "./progression.js";
import { gainSkill, lifeOf } from "./herolife.js";
import { workRoleLabel } from "./work.js";
import { isSummoned } from "./spells.js";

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

const hash = (s: string) => {
  let n = 2166136261;
  for (const ch of s) n = Math.imul(n ^ ch.charCodeAt(0), 16777619);
  return n >>> 0;
};
const tileOf = (c: { x: number; y: number }) => ({ x: Math.floor(c.x / TILE_SIZE), y: Math.floor(c.y / TILE_SIZE) });
const distTiles = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) / TILE_SIZE;
const clamp = (v: number) => Math.max(VILLAGE.OPINION_MIN, Math.min(VILLAGE.OPINION_MAX, v));
const fmt = (d: number) => (d > 0 ? `+${d}` : `${d}`);

// ---- who is named ----
function canBeNamed(c: Colonist): boolean {
  const k = c.kind as ColonistKind;
  return !!c.person && !c.person.child && k !== "hero" && k !== "wagon" && !c.levyOf && !c.creativeDummy && !c.creativeSpawned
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

// Fill each clan's named villagers up to NAMED_MAX from its adult civilians: earliest arrivals first (start people, then by birth tick, then id).
// Trait: the least used among the clan's named, ties broken by the id's hash.
export function ensureNamedVillagers() {
  const byClan = new Map<number, { named: Colonist[]; free: Colonist[] }>();
  for (const c of colonists.values()) {
    // Already named: counts (whatever its job now). New names: civilians only (the person card's people).
    if (!(c.person?.village && c.hp > 0) && !(canBeNamed(c) && isCivilianKind(c.kind))) continue;
    const clan = c.clan ?? 0;
    let g = byClan.get(clan);
    if (!g) byClan.set(clan, (g = { named: [], free: [] }));
    (c.person!.village ? g.named : g.free).push(c);
  }
  for (const g of byClan.values()) {
    if (g.named.length >= VILLAGE.NAMED_MAX || g.free.length === 0) continue;
    g.free.sort((a, b) => Number(b.person!.origin === "start") - Number(a.person!.origin === "start") || a.person!.born - b.person!.born || (a.id < b.id ? -1 : 1));
    for (const c of g.free) {
      if (g.named.length >= VILLAGE.NAMED_MAX) break;
      const used = new Map<VillagerTrait, number>(VILLAGER_TRAITS.map((t) => [t, 0]));
      for (const n of g.named) used.set(n.person!.village!.trait, (used.get(n.person!.village!.trait) ?? 0) + 1);
      const least = Math.min(...used.values());
      const pool = VILLAGER_TRAITS.filter((t) => used.get(t) === least);
      const trait = pool[hash(c.id) % pool.length];
      c.person!.village = { trait, opinion: 0, reasons: [] };
      g.named.push(c);
    }
  }
}

// ---- opinion ----
// Moves c's opinion by d (rounded) with a reason. A gossip passes deeds of GOSSIP_MIN+ on to its nearest friends
// (never re-spread). Returns the applied change.
export function addOpinion(c: Colonist, d: number, text: string, fromGossip = false): number {
  const m = c.person?.village;
  if (!m) return 0;
  const delta = Math.round(d);
  if (delta === 0) return 0;
  const before = m.opinion;
  m.opinion = clamp(m.opinion + delta);
  const applied = m.opinion - before;
  m.reasons.unshift({ d: delta, text, day: gameDay() });
  m.reasons.length = Math.min(m.reasons.length, VILLAGE.REASONS_KEPT);
  if (!fromGossip && m.trait === "gossip" && Math.abs(delta) >= VILLAGE.GOSSIP_MIN) {
    const name = c.person!.name;
    for (const f of gossipFriends(c)) addOpinion(f, delta * VILLAGE.GOSSIP_SHARE, `heard from ${name}: ${text}`, true);
  }
  return applied;
}
export function gossipFriends(c: Colonist): Colonist[] {
  const home = (x: Colonist) => (x.person!.homeX >= 0 ? { x: x.person!.homeX, y: x.person!.homeY } : tileOf(x));
  const h = home(c);
  return namedVillagers(c.clan ?? 0)
    .filter((o) => o.id !== c.id)
    .sort((a, b) => Math.hypot(home(a).x - h.x, home(a).y - h.y) - Math.hypot(home(b).x - h.x, home(b).y - h.y) || (a.id < b.id ? -1 : 1))
    .slice(0, VILLAGE.GOSSIP_FRIENDS);
}

function heroesOf(clan: number): Player[] {
  return Array.from(players.values()).filter((p) => (p.clan ?? 0) === clan && !p.dead);
}
function heroNear(clan: number, at: { x: number; y: number }, tiles: number): boolean {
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

// ---- deed hooks ----
// combat.ts damageMob: a hostile died. The hero's kills rescue villagers it threatened, impress the brave and count
// for hunt requests.
export function noteVillageKill(mob: Mob, attackerKey?: string) {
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
      addOpinion(c, VILLAGE.RESCUE_OPINION * (m.trait === "brave" ? VILLAGE.BRAVE_RESCUE_MULT : 1), `you saved them from a ${mobWord(mob)}`);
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

function kinWord(of: Colonist, dead: Colonist): string | null {
  const a = of.person!, b = dead.person!;
  if (a.parents?.includes(dead.id)) return "parent";
  if (b.parents?.includes(of.id)) return "child";
  if (a.partner === dead.id || a.spouse === dead.id || b.partner === of.id || b.spouse === of.id) return "partner";
  if (a.parents?.length && b.parents?.some((x) => a.parents!.includes(x))) return "sibling";
  return null;
}
// combat.ts damageColonist: a person was killed. Their named family mourn (and blame an absent hero more); their own
// requests are dropped.
export function noteVillagerDeath(dead: Colonist) {
  if (!dead.person) return;
  const clan = dead.clan ?? 0;
  const near = heroNear(clan, dead, VILLAGE.HERO_NEAR_TILES);
  const day = gameDay();
  for (const c of namedVillagers(clan)) {
    if (c.id === dead.id) continue;
    const rel = kinWord(c, dead);
    if (!rel) continue;
    const m = c.person!.village!;
    m.mourningUntil = day + VILLAGE.MOURNING_DAYS;
    addOpinion(c, near ? VILLAGE.FAMILY_DEATH_NEAR_OPINION : VILLAGE.FAMILY_DEATH_OPINION, near ? `lost their ${rel} ${dead.person.name}, though you fought` : `lost their ${rel} ${dead.person.name} while you were away`);
    chronicle("village", `${c.person!.name} mourns their ${rel}, ${dead.person.name}.`, tileOf(c));
  }
  for (const r of villageRequests.filter((x) => x.colonistId === dead.id)) closeRequest(r, "dropped");
}

// combat.ts damageBuilding: a building of yours was destroyed (before it is cleared).
export function noteVillageBuildingLost(tx: number, ty: number, t: TileType) {
  const clan = clanIdAt(tx, ty);
  const near = heroNear(clan, tileToPixelCenter({ x: tx, y: ty }), VILLAGE.HERO_NEAR_TILES);
  const half = near ? 0.5 : 1;
  for (const c of namedVillagers(clan)) {
    const p = c.person!;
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
  const w = opinionWord(m.opinion);
  if (w === "Devoted") return pick(["There's our hero!", "Good to see you, my lord.", "Anything you need, just ask."]);
  if (w === "Friendly") return pick(["Good day to you!", "Well met.", "Fine weather for it."]);
  if (w === "Neutral") return pick(["Morning.", "Hm. Hello.", "Busy, sorry."]);
  if (w === "Wary") return pick(["...", "What do you want?", "Hmph."]);
  return pick(["Leave me be.", "You've done enough.", "Don't."]);
}
function say(c: Colonist, text: string) {
  bubbles.set(c.id, { text, until: state.cycleTick + VILLAGE.BUBBLE_SECONDS * TICK_RATE, clan: c.clan ?? 0 });
}

// The folk talk's opening line for a named villager (null = the normal greeting), and whether it refuses to talk.
export function villageTalkOpening(c: Colonist): { text: string; refuse: boolean } | null {
  const m = memoryOf(c);
  if (!m) return null;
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
        say(c, greetingFor(c));
      }
      if (m.opinion <= VILLAGE.AVOID_AT && d <= VILLAGE.AVOID_RANGE_TILES) stepAway(c, p);
      if (m.trait === "brave" && m.opinion >= VILLAGE.JOIN_AT && m.joinDay !== day && d <= VILLAGE.JOIN_RANGE_TILES) {
        fight ??= heroInFight(p);
        if (fight) joinHeroFight(c, p);
      }
    }
  }
  updateRequests();
}

// The hero is fighting: an active hostile within JOIN_FIGHT_RANGE tiles of it.
function heroInFight(p: Player): boolean {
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
    if (m.lowDays >= VILLAGE.LEAVE_DAYS) leaveColony(c);
  }
  postRequests();
}

// A villager who has had enough leaves for good: its post (if any) becomes a vacancy, its gear goes back to the stock.
export function leaveColony(c: Colonist) {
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
  chronicle("village", `${name} has left the colony, saying they could no longer bear its hero.`, tileOf(c));
  broadcastEvent("death", `${name} has left the colony`);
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
    return (!colonistId || c.id === colonistId) && m.opinion > VILLAGE.REQUEST_MIN_OPINION && !openFor(clan).some((r) => r.colonistId === c.id)
      && (m.askedDay === undefined || day - m.askedDay >= VILLAGE.REQUEST_COOLDOWN_DAYS || !!colonistId);
  });
  if (!askers.length) return "Nobody to ask";
  const c = askers[hash(`${day}:${clan}:${nextRequestId}`) % askers.length];
  const kinds = feasibleKinds(c, clan).filter((k) => !kind || k.kind === kind);
  if (!kinds.length) return "No such request is possible";
  const k = kinds[hash(`${c.id}:${day}:${nextRequestId}`) % kinds.length];
  const id = nextRequestId++;
  const roll = hash(`reward:${id}:${c.id}`) % 4;
  const reward: VillageRewardKind = roll === 0 ? "skill" : roll === 1 ? "goods" : "gold";
  const r: VillageRequest = {
    id, clan, colonistId: c.id, name: c.person!.name, kind: k.kind, status: "offered", postedDay: day, tx: k.tx, ty: k.ty,
    reward, gold: REQUEST_GOLD[k.kind],
    ...(k.targetId ? { targetId: k.targetId } : {}),
  };
  if (k.kind === "fetch") {
    const f = FETCH_GOODS[hash(`fetch:${id}:${c.id}`) % FETCH_GOODS.length];
    Object.assign(r, { good: f.good, qty: f.qty, from: f.from, label: f.label });
  }
  if (k.kind === "hunt") Object.assign(r, { need: VILLAGE.HUNT_KILLS, kills: 0 });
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
  }
}
function requestAsk(r: VillageRequest): string {
  switch (r.kind) {
    case "fetch": return `"Could you bring me ${r.qty} ${r.label}? I'm short, and I'd not ask if I weren't."`;
    case "hunt": return `"Things prowl too close to the village at night. Kill ${r.need} of them near the Town Center and I'll sleep easier."`;
    case "clearCamp": return `"That camp out there worries me sick. Put out its fire and I'll be in your debt."`;
    case "repair": return `"My house took a beating. Would you see it mended? The roof won't last the winter like this."`;
  }
}
function requestObjective(r: VillageRequest): string {
  switch (r.kind) {
    case "fetch": return `Bring ${r.qty} ${r.label} to ${r.name} (from your pack or the stores) and talk to them.`;
    case "hunt": return `Kill ${r.need} hostile beasts or raiders within ${VILLAGE.HUNT_RANGE_TILES} tiles of the Town Center.`;
    case "clearCamp": return `Destroy the camp's hearth.`;
    case "repair": return `Repair ${r.name}'s house to full strength (its building panel: Repair).`;
  }
}
export function rewardText(r: VillageRequest): string {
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
    addOpinion(c, VILLAGE.REQUEST_DONE_OPINION + (brave ? VILLAGE.REQUEST_DONE_BRAVE_BONUS : 0), "you did what they asked");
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
    addOpinion(c, failPenalty(r, c, base), outcome === "failed" ? "you let them down" : outcome === "ignored" ? "you ignored their request" : "you gave up on their request");
  }
  closeRequest(r, outcome);
  if (outcome !== "ignored") chronicle("village", `${r.name} was let down: ${requestTitle(r).replace(`${r.name}: `, "").replace(`${r.name} `, "")}.`, { x: r.tx, y: r.ty });
  toClan(r.clan, outcome === "ignored" ? `${r.name} gave up waiting for an answer` : `${r.name} is disappointed: ${requestTitle(r)}`);
}

export function acceptRequest(r: VillageRequest): string {
  if (r.status !== "offered") return "Already accepted";
  r.status = "active";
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
  for (const r of openFor(p.clan ?? 0).filter((x) => x.colonistId === c.id)) {
    if (r.status === "offered") {
      out.push({ label: `"What's troubling you?" (${requestTitle(r)})`, arg: `ask:${r.id}` });
    } else if (r.kind === "fetch") {
      const why = haveFetch(r, p) < (r.qty ?? 0) ? `You need ${r.qty} ${r.label} (pack or stores)` : undefined;
      out.push({ label: `Hand over ${r.qty} ${r.label}.`, arg: `deliver:${r.id}`, ...(why ? { disabled: why } : {}) });
    }
  }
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
  };
}
export const traitHelp = (t: VillagerTrait) => TRAIT_HELP[t];

// ---- save / load ----
export function villageForSave() {
  return { nextId: nextRequestId, requests: villageRequests.map((r) => ({ ...r })), done: villageDone.map((d) => ({ ...d })) };
}
export function restoreVillage(saved: ReturnType<typeof villageForSave> | undefined) {
  villageRequests.length = 0;
  villageDone.length = 0;
  bubbles.clear();
  lastGreet.clear();
  nextRequestId = saved?.nextId ?? 1;
  villageRequests.push(...(saved?.requests ?? []));
  villageDone.push(...(saved?.done ?? []));
}
