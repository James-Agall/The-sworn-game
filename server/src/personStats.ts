// personStats.ts: NPC stats, traits and passions on the server (PLAN-NPC-STATS-2026-12-10.md; the tables and the
// rules live in shared/src/npcStats.ts). Every person (Person.stats) is rolled when made (colonists.ts newPerson; a
// newborn takes after its parents), old saves' people are rolled once on load, and the brave personality is
// Courageous. Enemies and non-people have no stats: everything reads as 5 (no change).
//
// Tests: COLONY_FLAT_STATS=1 (scripts/run-tests.mjs gives it to every suite but the stats suite) makes every new
// person 5 / 5 / 5 with no trait or passion, so the older suites keep today's numbers (and no extra dice are thrown).
import {
  NPC_STATS, STAT_MID, complexSpeedFor, damageMultFor, flatStats, healthMultFor, jobFitText, jobSuitability, labourMultFor, makeCourageous,
  nerveMultFor, personStatsView, rollPersonStats, sanitizeStats, swayMultFor, xpMultFor, type PassionId, type PersonStats, type PersonStatsView,
  type StatValues,
} from "@colony/shared/npcStats";
import { PROGRESSION, type Profession, type Recipe } from "@colony/shared/progression";
import type { ColonistKind, TileType } from "@colony/shared/protocol";
import type { Colonist, Person, Player } from "./types.js";
import { colonists, state } from "./state.js";
import { tileIndex } from "./tiles.js";
import { isSoldierKind } from "./units.js";
import { professionOf } from "./progression.js";
import { villagerJobProfession } from "./work.js";

export const statsConfig = { flat: process.env.COLONY_FLAT_STATS === "1" };

// A new person's stats (parents: the stats a newborn takes after; unknown ones are left out).
export function newPersonStats(parents: (StatValues | undefined)[] = []): PersonStats {
  if (statsConfig.flat) return flatStats();
  return rollPersonStats(Math.random, parents.filter((s): s is StatValues => !!s));
}

// The hero's stats as a parent.
export function heroStatValues(_p: Player): StatValues {
  return { int: STAT_MID, str: STAT_MID, spi: STAT_MID };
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
// Strength: every blow taken shrinks as health grows (max HP itself is unchanged, like armour).
export function healthTakenMult(c: Colonist): number {
  const str = c.person?.stats?.str ?? STAT_MID;
  return str === STAT_MID ? 1 : 1 / healthMultFor(str);
}
// Strength: damage dealt.
export function strengthDamageMult(c: Colonist): number {
  const str = c.person?.stats?.str ?? STAT_MID;
  return str === STAT_MID ? 1 : damageMultFor(str);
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
  for (const c of colonists.values()) {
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
