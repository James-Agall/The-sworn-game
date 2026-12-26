// personStats.ts: NPC stats, traits and passions on the server (PLAN-NPC-STATS-2026-12-10.md; the tables and the
// rules live in shared/src/npcStats.ts). Every person (Person.stats) is rolled when made (colonists.ts newPerson; a
// newborn takes after its parents), old saves' people are rolled once on load, and the brave personality is
// Courageous. Enemies and non-people have no stats: everything reads as 5 (no change).
//
// Tests: COLONY_FLAT_STATS=1 (scripts/run-tests.mjs gives it to every suite but the stats suite) makes every new
// person 5 / 5 / 5 with no trait or passion, so the older suites keep today's numbers (and no extra dice are thrown).
import { mealDamageMult, mealTakenMult } from "./mealMult.js";
import {
  COMBAT_LABEL, NPC_STATS, STAT_MAX, attackMultFor, defenceBlockFor, defenceGuardMultFor, growSecondsFor, toughTakenMultFor, type CombatSkill, STAT_MID, refreshStats, complexSpeedFor, damageMultFor, flatStats, healthMultFor, jobFitText, jobSuitability, labourMultFor, makeCourageous,
  nerveMultFor, personStatsView, rollPersonStats, sanitizeStats, startValues, swayMultFor, xpMultFor, type PassionId, type PersonStats, type PersonStatsView,
  type StatValues,
} from "@colony/shared/npcStats";
import { PROGRESSION, type Profession, type Recipe } from "@colony/shared/progression";
import type { ColonistKind, TileType } from "@colony/shared/protocol";
import type { HeroSkill } from "@colony/shared/herolife";
import { isSoldierKind } from "./unitKinds.js";
import type { Colonist, HeroProfile, Person, Player } from "./types.js";
import { colonists, players, state } from "./state.js";
import { heroProfileOf, recomputeHeroProfile } from "./heroes.js";

import { broadcastEvent, sendTo } from "./net.js";
import { clanById, withClan } from "./clans.js";
import { heroInFight } from "./village.js";
import { isNightNow, tileIndex } from "./tiles.js";
import { knockedOutFollowers } from "./followers.js";

import { professionOf } from "./progression.js";
import { villagerJobProfession } from "./work.js";

export const statsConfig = { flat: process.env.COLONY_FLAT_STATS === "1" };

// A new person's stats (parents: the stats a newborn takes after; unknown ones are left out).
export function newPersonStats(parents: (StatValues | undefined)[] = []): PersonStats {
  if (statsConfig.flat) return flatStats();
  // Children take after what their parents started with, not what practice added, so the town average does not climb.
  const born = parents.filter((s): s is StatValues => !!s).map((s) => {
    const st = s as Partial<PersonStats>;
    if (!st.b) return s;
    const [int, str, spi] = startValues({ b: st.b, t: st.t });
    return { int, str, spi };
  });
  return rollPersonStats(Math.random, born);
}

// ---- the hero (PLAN: starts 5 / 5 / 5 with no traits, on top of its class stats; grows by practice like anyone) ----
export function heroStatsOf(prof: HeroProfile): PersonStats {
  return (prof.npcStats ??= flatStats());
}
// The hero's stats as a parent.
export function heroStatValues(p: Player): StatValues {
  return heroStatsOf(heroProfileOf(p));
}
// heroes.ts recomputeHeroProfile / restoreHeroProfiles: Strength into the freshly computed HeroStats (health, damage).
// Q3.16: Attack and Toughness too (Defence works in the hero's guard, heroGuardMult).
export function applyHeroStatEffects(prof: HeroProfile) {
  const cp = prof.npcStats?.c;
  if (cp) {
    prof.stats.damageMult *= attackMultFor(cp[0]);
    prof.stats.damageTakenMult *= toughTakenMultFor(cp[2]);
  }
  const str = prof.npcStats?.str ?? STAT_MID;
  if (str === STAT_MID) return;
  prof.stats.maxHp = Math.round(prof.stats.maxHp * healthMultFor(str));
  prof.stats.damageMult *= damageMultFor(str);
}
// herolife.ts gainSkill: Intelligence scales the hero's skill XP; the work is practice for a stat.
const HERO_SKILL_STAT: Record<HeroSkill, 0 | 1 | 2> = {
  woodcutting: 1, mining: 1, farming: 1, building: 1, charcoal: 1, foraging: 1, fishing: 1, hunting: 1,
  smithing: 0, smelting: 0, milling: 0, baking: 0, trading: 0, spellcasting: 0, pottery: 0,
  speech: 2,
};
export function heroSkillXp(p: Player, s: HeroSkill, xp: number): number {
  const prof = heroProfileOf(p);
  if (!statsConfig.flat) practise(heroStatsOf(prof), HERO_SKILL_STAT[s], xp * PRACTICE.heroXp, () => heroGrew(p, prof));
  const int = prof.npcStats?.int ?? STAT_MID;
  return int === STAT_MID ? xp : xp * xpMultFor(int);
}
function heroGrew(p: Player, prof: HeroProfile) {
  recomputeHeroProfile(prof);
  const st = heroStatsOf(prof);
  const cp = st.c ?? [0, 0, 0];
  sendTo(p, { type: "event", category: "milestone", text: `Practice pays: Intelligence ${st.int}, Strength ${st.str}, Spirit ${st.spi}; Attack +${cp[0]}, Defence +${cp[1]}, Toughness +${cp[2]}` });
}

// ---- growth by practice (PLAN: heavy labour and training raise Strength, skilled work Intelligence, fighting,
// leading and company Spirit; the first +1 in about 5 days of it, each later one twice the last, at most GROW_MAX above the start, never above 10, no decay) ----
// Practice seconds per second of each activity. Fights are short, so a second of one counts for more.
// heroXp: practice seconds per point of hero skill XP (a chop or a sale is a few XP for a few seconds' work).
const PRACTICE = { work: 1, train: 1, fight: 4, lead: 2, company: 0.25, heroXp: 5 };
// Adds `secs` of practice to stat `k` (0 Int, 1 Str, 2 Spi); a point costs growSecondsFor(points so far) (onGrow is told).
export function practise(st: PersonStats, k: 0 | 1 | 2, secs: number, onGrow?: () => void) {
  const now = k === 0 ? st.int : k === 1 ? st.str : st.spi;
  if (!practiseInto(st, "g", "x", k, secs, now >= STAT_MAX)) return;
  refreshStats(st);
  onGrow?.();
}
// Q3.16: the same for a combat skill (st.c points, st.cx progress), at the same price per point.
export function practiseCombat(st: PersonStats, k: CombatSkill, secs: number, onGrow?: () => void) {
  if (practiseInto(st, "c", "cx", k, secs, false)) onGrow?.();
}
// Adds practice to points[k] / progress[k]; true when a point was gained.
function practiseInto(st: PersonStats, pk: "g" | "c", xk: "x" | "cx", k: number, secs: number, atMax: boolean): boolean {
  const g = st[pk] ?? [0, 0, 0];
  if (g[k] >= NPC_STATS.GROW_MAX || atMax) {
    if (st[xk]?.[k]) st[xk]![k] = 0;
    return false;
  }
  const x = (st[xk] ??= [0, 0, 0]);
  x[k] += secs;
  if (x[k] < growSecondsFor(g[k])) return false;
  x[k] = 0;
  g[k]++;
  st[pk] = g;
  return true;
}

// ---- Q3.16 combat skills: a landed blow is Attack practice, a blocked one Defence, a blow taken Toughness ----
// Soldiers and villagers with stats (enemies have none); the hero through combatPracticeHero.
export function combatPractice(c: Colonist | undefined, k: CombatSkill) {
  const st = c?.person?.stats;
  if (statsConfig.flat || !st || c!.person!.child) return;
  practiseCombat(st, k, NPC_STATS.COMBAT_PRACTICE[k], () =>
    withClan(clanById(c!.clan ?? 0), () => broadcastEvent("build", `${c!.person!.name} has grown in battle: ${COMBAT_LABEL[k]} +${st.c![k]}`)));
}
export function combatPracticeHero(p: Player | undefined, k: CombatSkill) {
  if (statsConfig.flat || !p || p.dead) return;
  const prof = heroProfileOf(p);
  practiseCombat(heroStatsOf(prof), k, NPC_STATS.COMBAT_PRACTICE[k], () => heroGrew(p, prof));
}
// damageMob: whoever landed the blow ("c:<id>" / "p:<id>").
export function combatPracticeHit(attackerKey: string | undefined) {
  if (attackerKey?.startsWith("c:")) combatPractice(colonists.get(attackerKey.slice(2)), 0);
  else if (attackerKey?.startsWith("p:")) combatPracticeHero(players.get(attackerKey.slice(2)), 0);
}
// Defence: a soldier's chance to block a blow outright (mobs.ts, on top of its veteran level's).
export function defenceBlockChance(c: Colonist): number {
  const d = c.person?.stats?.c?.[1];
  return d ? defenceBlockFor(d) : 0;
}
// Defence: the share of a blocked blow the hero's shield lets through shrinks (playerCombat.ts defendPlayer).
export function heroGuardMult(p: Player): number {
  const d = heroProfileOf(p).npcStats?.c?.[1];
  return d ? defenceGuardMultFor(d) : 1;
}
const STAT_NAME = ["Intelligence", "Strength", "Spirit"];
// Once a second (sim.ts): what each person is doing counts towards a stat; the hero's fights count for its Spirit.
export function updateStatPractice() {
  if (statsConfig.flat) return;
  for (const c of colonists.values()) {
    const p = c.person, st = p?.stats;
    if (!st || p!.child || c.sheltering) continue;
    const grew = (k: 0 | 1 | 2) => () => withClan(clanById(c.clan ?? 0), () => broadcastEvent("build", `${p!.name} has grown: ${STAT_NAME[k]} ${[st.int, st.str, st.spi][k]}`));
    if (c.training) {
      if (!c.training.waiting) practise(st, 1, PRACTICE.train, grew(1));
      continue;
    }
    if (c.state === "attacking") {
      practise(st, 2, PRACTICE.fight + (c.kind === "knight" ? PRACTICE.lead : 0), grew(2));
      continue;
    }
    if (p!.village?.friendNear) practise(st, 2, PRACTICE.company, grew(2));
    if (c.state === "idle" || isSoldierKind(c.kind) || isNightNow()) continue; // no work practice at night (as worker XP)
    if (c.kind === "builder" || c.state === "building" || c.state === "repairing") {
      practise(st, 1, PRACTICE.work, grew(1));
      continue;
    }
    const prof = professionOf(c) ?? villagerJobProfession(c);
    if (prof) practise(st, LABOUR_PROFESSIONS.has(prof) ? 1 : 0, PRACTICE.work, grew(LABOUR_PROFESSIONS.has(prof) ? 1 : 0));
  }
  for (const pl of players.values()) {
    if (pl.dead || !heroInFight(pl)) continue;
    const prof = heroProfileOf(pl);
    practise(heroStatsOf(prof), 2, PRACTICE.fight + PRACTICE.lead, () => heroGrew(pl, prof));
  }
}

// Village people: a person just given its personality (village.ts ensureNamedVillagers). The brave are Courageous.
export function onPersonality(p: Person) {
  if (statsConfig.flat || !p.stats || p.village?.trait !== "brave") return;
  makeCourageous(p.stats);
}

// ---- effects: every one is exactly 1 (or 0) for a score of 5, for enemies and for non-people ----
// Cheap: a field read and one multiply (called per blow / per tick of work); dice only when the score is not 5.
const LABOUR_PROFESSIONS: ReadonlySet<string> = new Set<Profession>(["woodcutter", "miner", "digger", "farmer", "farmhand", "mason", "collier"]);

// Intelligence: XP gain (x the passion bonus in the trade they love).
export function xpGainMult(c: Colonist, prof: PassionId): number {
  const st = c.person?.stats;
  if (!st) return 1;
  return (st.int === STAT_MID ? 1 : xpMultFor(st.int)) * (st.p === prof ? 1 + NPC_STATS.PASSION_XP : 1);
}
// Intelligence: speed on a complex recipe (one that needs a level-2+ worker or station).
export function complexWorkMult(c: Colonist, r: Recipe): number {
  const int = c.person?.stats?.int ?? STAT_MID;
  return int === STAT_MID || ((r.workerLevel ?? 1) < 2 && (r.stationLevel ?? 1) < 2) ? 1 : complexSpeedFor(int);
}
// Intelligence: a finished batch now and then comes out one grade better (or, below 5, worse): -1, 0 or +1.
export function qualityShift(c: Colonist): number {
  const int = c.person?.stats?.int ?? STAT_MID;
  if (int === STAT_MID) return 0;
  return Math.random() < NPC_STATS.QUALITY_PER_INT * Math.abs(int - STAT_MID) ? Math.sign(int - STAT_MID) : 0;
}
// Strength: labour speed (felling, mining, digging, farming, quarrying, charcoal; building and hauling call
// labourMult directly).
export function labourMult(c: Colonist): number {
  const str = c.person?.stats?.str ?? STAT_MID;
  return str === STAT_MID ? 1 : labourMultFor(str);
}
export function professionLabourMult(c: Colonist, prof: Profession | undefined): number {
  return prof && LABOUR_PROFESSIONS.has(prof) ? labourMult(c) : 1;
}
// Strength: every blow taken shrinks as health grows (max HP itself is unchanged, like armour); Q3.16 Toughness too.
export function healthTakenMult(c: Colonist): number {
  const st = c.person?.stats, str = st?.str ?? STAT_MID, t = st?.c?.[2] ?? 0;
  return (str === STAT_MID ? 1 : 1 / healthMultFor(str)) * (t ? toughTakenMultFor(t) : 1) * mealTakenMult(c);
}
// Strength: damage dealt; Q3.16 Attack too.
export function strengthDamageMult(c: Colonist): number {
  const st = c.person?.stats, str = st?.str ?? STAT_MID, a = st?.c?.[0] ?? 0;
  return (str === STAT_MID ? 1 : damageMultFor(str)) * (a ? attackMultFor(a) : 1) * mealDamageMult(c);
}
// Spirit: a regiment's morale drain (members' mean Spirit = nerve, its best = the one who leads; a nearby hero's own
// Spirit counts as a member's for leading).
export function regimentNerveMult(members: Colonist[], leaderSpi = -Infinity): number {
  let sum = 0, best = leaderSpi, n = 0;
  for (const c of members) {
    const spi = c.person?.stats?.spi ?? STAT_MID;
    sum += spi;
    n++;
    if (spi > best) best = spi;
  }
  if (!n) return 1;
  const meanSpi = sum / n;
  return meanSpi === STAT_MID && best === STAT_MID ? 1 : nerveMultFor(meanSpi, best);
}
// Spirit: how far a villager's word carries (the share of an opinion change passed to friends / neighbours).
export function swayMult(c: Colonist): number {
  const spi = c.person?.stats?.spi ?? STAT_MID;
  return spi === STAT_MID ? 1 : swayMultFor(spi);
}

// ---- passions ----
// The trade of a post (kind at a tile): its station's profession, Builder or Soldier; undefined for others.
export function jobOfPost(kind: ColonistKind, tx: number, ty: number): PassionId | undefined {
  if (kind === "builder") return "builder";
  if (kind === "bishop") return "priest";
  if (isSoldierKind(kind)) return "soldier";
  if (tx < 0 || ty < 0 || tx >= state.WORLD_TILES_X || ty >= state.WORLD_TILES_Y) return undefined;
  return PROGRESSION.stations[state.tiles[tileIndex(tx, ty)] as TileType];
}
// How c suits a job, for "best suited first": loves it (1 / 0), the stats it asks for, and a short text for lists.
// Everyone at 5 with no passion ties (love 0, suit 5, ""), so the older order (skill, then distance) stands.
export function jobFit(c: Colonist, job: PassionId | undefined): { love: number; suit: number; text: string } {
  const st = c.person?.stats;
  if (!st || !job) return { love: 0, suit: STAT_MID, text: "" };
  return { love: st.p === job ? 1 : 0, suit: jobSuitability(job, st), text: jobFitText(job, st) };
}
// The person card's stats section.
export function personStatsCard(c: Colonist): PersonStatsView | undefined {
  return c.person?.stats ? personStatsView(c.person.stats) : undefined;
}
// Is c at the work it loves right now?
export function atPassion(c: Colonist): boolean {
  const p = c.person?.stats?.p;
  if (!p || c.person!.child || c.training || c.sheltering) return false;
  if (p === "soldier") return !!c.callUp || isSoldierKind(c.kind);
  if (p === "builder") return c.kind === "builder" || c.state === "building";
  if (p === "priest") return c.kind === "bishop";
  if (c.state === "idle") return false;
  return (professionOf(c) ?? villagerJobProfession(c)) === p;
}
// Colony happiness: up to PASSION_HAPPY_MAX when every adult of the clan is at the work they love (0 with nobody).
export function passionHappiness(clan: number): number {
  let n = 0, glad = 0;
  for (const c of colonists.values()) {
    if ((c.clan ?? 0) !== clan || !c.person || c.person.child) continue;
    n++;
    if (c.person.stats?.p && atPassion(c)) glad++;
  }
  return n ? (NPC_STATS.PASSION_HAPPY_MAX * glad) / n : 0;
}

// After a load: saved stats are made safe; people from before stats are rolled once (the brave made Courageous).
export function ensurePersonStats() {
  for (const c of [...colonists.values(), ...knockedOutFollowers()]) { // the knocked-out are off the map
    const p = c.person;
    if (!p) continue;
    const st = sanitizeStats(p.stats);
    if (st) p.stats = st;
    else {
      p.stats = newPersonStats();
      onPersonality(p);
    }
  }
}
