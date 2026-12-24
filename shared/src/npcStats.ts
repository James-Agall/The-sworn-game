// npcStats.ts: NPC stats, traits and passions (PLAN-NPC-STATS-2026-12-10.md). Shared by the server (rolling, effects,
// growth: server/src/personStats.ts) and the client (person card).
//
// Three stats, 1-10, 5 = no change: Intelligence (XP, quality, speed on complex recipes), Strength (health, damage,
// labour speed) and Spirit (nerve, leading a group, sway over other villagers). Traits (0-2 per person, fixed for life)
// only move stats; at most one trait per kind (mind / body / spirit), so opposites never meet. A passion (about 1 in 5)
// is one trade the person loves: +50% XP there, a little happiness while doing it, picked first for that job.
import { PROFESSION_LABEL, type Profession } from "./progression.js";

export type StatKey = "int" | "str" | "spi";
export const STAT_KEYS: readonly StatKey[] = ["int", "str", "spi"];
export const STAT_LABEL: Record<StatKey, string> = { int: "Intelligence", str: "Strength", spi: "Spirit" };
export const STAT_HELP: Record<StatKey, string> = {
  int: "XP gain, quality of work, speed on complex recipes",
  str: "health, damage, labour speed (farming, mining, chopping, building, hauling)",
  spi: "nerve before routing, leading a group, sway over other villagers",
};
export const STAT_MIN = 1;
export const STAT_MAX = 10;
export const STAT_MID = 5;
export type StatTriple = [number, number, number];

// ---- tuning (one block) ----
export const NPC_STATS = {
  // Intelligence: XP gain per point from 5; chance per point of a batch one grade better (or worse below 5); work
  // speed per point on complex recipes (worker or station level 2+).
  XP_PER_INT: 0.08,
  QUALITY_PER_INT: 0.04,
  COMPLEX_SPEED_PER_INT: 0.04,
  // Strength: labour speed (farming, mining, chopping, building, hauling), health (blows taken shrink) and damage.
  LABOUR_PER_STR: 0.045,
  HEALTH_PER_STR: 0.05,
  DAMAGE_PER_STR: 0.04,
  // Spirit: a regiment's morale drain shrinks with its members' mean Spirit (nerve) and its best member's (leader);
  // a villager's word carries further (opinion shared with friends / neighbours).
  NERVE_PER_SPI: 0.05,
  LEADER_PER_SPI: 0.03,
  SWAY_PER_SPI: 0.1,
  // Passions: about 1 in 5 overall (PASSION_CHANCE, tested); the roll is for people whose stats suit some trade (about
  // 2 in 3 of them).
  PASSION_CHANCE: 0.2,
  PASSION_ROLL: 0.3,
  PASSION_XP: 0.5,
  // Colony happiness: up to this many points when every adult is at the work they love.
  PASSION_HAPPY_MAX: 5,
  // Traits per person: weights for 0 / 1 / 2.
  TRAIT_COUNT_WEIGHTS: [35, 45, 20] as const,
  // Base roll around 5 (weights for -2..+2), and a child's spread around its parents' mean (weights for -1..+1).
  BASE_WEIGHTS: [1, 2, 4, 2, 1] as const,
  CHILD_WEIGHTS: [1, 2, 1] as const,
  // Share of people with the brave personality (village.ts gives each of 4 personalities in turn): they are Courageous.
  COURAGE_SHARE: 0.25,
  // Growth by practice: seconds of an activity for the first point (about 5 working days of it); each later point
  // takes GROW_FACTOR times the one before (growSecondsFor: 1500, 3000, 6000). At most GROW_MAX above the starting
  // value, never above STAT_MAX, no decay.
  GROW_SECONDS: 1500,
  GROW_FACTOR: 2,
  GROW_MAX: 3,
  // Q3.16 combat skills, grown by use like a stat (same growSecondsFor price per point, at most GROW_MAX points each,
  // from 0; COMBAT_LABEL order): practice seconds per landed blow (Attack), per blow blocked (Defence) and per blow
  // taken (Toughness). Seeded (combat-skills-test): a militiaman held against two goblins lands about 1.2 blows and takes
  // about 1.9 a second, so the first +1 Attack / Toughness comes in about 4 minutes of fighting (a few fights), +3 in
  // about half an hour; a veteran blocking a fifth of blows gets its first +1 Defence as fast.
  COMBAT_PRACTICE: [6, 15, 4] as const,
  // Per point: damage dealt; a soldier's chance to block a blow outright (the hero: share its shield lets through
  // shrinks); damage taken divides by 1 + TOUGH_PER_POINT x points (as Strength's health). Veteran +3: +18% damage,
  // +12% block, -15% taken.
  ATTACK_PER_POINT: 0.06,
  DEFENCE_BLOCK_PER_POINT: 0.04,
  DEFENCE_GUARD_PER_POINT: 0.1,
  TOUGH_PER_POINT: 0.06,
};
export const COMBAT_LABEL = ["Attack", "Defence", "Toughness"] as const;
export type CombatSkill = 0 | 1 | 2;
// Practice seconds the next point needs, given the points already gained (`gained` 0 = the first point).
export const growSecondsFor = (gained: number) => NPC_STATS.GROW_SECONDS * NPC_STATS.GROW_FACTOR ** Math.max(0, Math.min(gained, NPC_STATS.GROW_MAX - 1));

// ---- traits ----
export type TraitKind = "mind" | "body" | "spirit";
export interface StatTraitDef {
  id: string;
  label: string;
  kind: TraitKind;
  // Intelligence / Strength / Spirit.
  mods: StatTriple;
}
const tr = (kind: TraitKind, id: string, label: string, i: number, s: number, p: number): StatTraitDef => ({ id, label, kind, mods: [i, s, p] });
export const STAT_TRAITS: readonly StatTraitDef[] = [
  tr("mind", "genius", "Genius", 3, 0, 0), tr("mind", "clever", "Clever", 2, 0, 0), tr("mind", "curious", "Curious", 1, 0, 0),
  tr("mind", "bookish", "Bookish", 2, -1, 0), tr("mind", "methodical", "Methodical", 1, 0, 0), tr("mind", "quickWitted", "Quick-witted", 1, 0, 1),
  tr("mind", "inventive", "Inventive", 2, 0, -1), tr("mind", "careful", "Careful", 1, -1, 0), tr("mind", "sharpEyed", "Sharp-eyed", 1, 1, -1),
  tr("mind", "knowItAll", "Know-it-all", 1, 0, -1), tr("mind", "absentMinded", "Absent-minded", -1, 0, 0), tr("mind", "forgetful", "Forgetful", -1, 0, -1),
  tr("mind", "slow", "Slow", -2, 0, 0), tr("mind", "simple", "Simple", -3, 0, 1), tr("mind", "daydreamer", "Daydreamer", -1, 0, 1),
  tr("mind", "stubborn", "Stubborn", -1, 0, 2),
  tr("body", "oxStrong", "Ox-strong", 0, 3, 0), tr("body", "strapping", "Strapping", 0, 2, 0), tr("body", "hardy", "Hardy", 0, 1, 1),
  tr("body", "hardWorking", "Hard-working", 0, 1, 0), tr("body", "burly", "Burly", -1, 2, 0), tr("body", "nimble", "Nimble", 1, 1, 0),
  tr("body", "gentleGiant", "Gentle giant", 0, 2, -1), tr("body", "brawler", "Brawler", -2, 2, 1), tr("body", "oldInjury", "Old injury", 0, -2, 1),
  tr("body", "softHanded", "Soft-handed", 1, -2, 0), tr("body", "frail", "Frail", 0, -2, 0), tr("body", "sickly", "Sickly", 0, -3, 0),
  tr("body", "scrawny", "Scrawny", 0, -1, 0), tr("body", "lazy", "Lazy", 0, -1, -1), tr("body", "clumsy", "Clumsy", -1, -1, 0),
  tr("body", "heavySleeper", "Heavy sleeper", 0, 1, -1),
  tr("spirit", "courageous", "Courageous", 0, 0, 2), tr("spirit", "fearless", "Fearless", -1, 0, 3), tr("spirit", "bornLeader", "Born leader", 1, 0, 2),
  tr("spirit", "silverTongued", "Silver-tongued", 1, -1, 2), tr("spirit", "gregarious", "Gregarious", 0, 0, 1), tr("spirit", "cheerful", "Cheerful", 0, 0, 1),
  tr("spirit", "loyal", "Loyal", 0, 0, 1), tr("spirit", "proud", "Proud", 0, 1, 1), tr("spirit", "reckless", "Reckless", -2, 0, 2),
  tr("spirit", "calm", "Calm", 1, 0, 1), tr("spirit", "scaredyCat", "Scaredy-cat", 0, 0, -2), tr("spirit", "coward", "Coward", 0, 0, -3),
  tr("spirit", "timid", "Timid", 0, -1, -2), tr("spirit", "nervous", "Nervous", 0, 0, -1), tr("spirit", "meek", "Meek", 0, 0, -2),
  tr("spirit", "shy", "Shy", 1, 0, -1), tr("spirit", "gloomy", "Gloomy", 1, 0, -1), tr("spirit", "humble", "Humble", 1, 1, -1),
];
export const STAT_TRAIT_BY_ID: ReadonlyMap<string, StatTraitDef> = new Map(STAT_TRAITS.map((t) => [t.id, t]));
// "Courageous" replaces the old "brave" personality: the brave have it (server personStats.ts), nobody else rolls it.
export const COURAGEOUS = "courageous";
// Two traits clash when they are of the same kind, or pull one stat hard both ways (+2 against -2).
export function traitsClash(a: StatTraitDef, b: StatTraitDef): boolean {
  if (a.kind === b.kind) return true;
  return a.mods.some((m, i) => (m >= 2 && b.mods[i] <= -2) || (m <= -2 && b.mods[i] >= 2));
}

// ---- passions ----
export type PassionId = Profession | "soldier" | "builder" | "priest";
export const PASSION_LABEL: Record<PassionId, string> = { ...PROFESSION_LABEL, soldier: "Soldier", builder: "Builder", priest: "Priest" };
// Which stats a trade asks for (its passion's condition, and "best suited first").
type PassionRule = "str" | "craft" | "mind" | "spirit" | "wild" | "soldier";
export const PASSION_RULE: Record<PassionId, PassionRule> = {
  woodcutter: "str", miner: "str", digger: "str", farmer: "str", farmhand: "str", mason: "str", collier: "str", builder: "str",
  smith: "craft", smelter: "craft", founder: "craft", carpenter: "craft", boatwright: "craft", potter: "craft", washer: "craft",
  jeweler: "mind", glassblower: "mind", minter: "mind", tailor: "mind", brewer: "mind", baker: "mind", miller: "mind",
  dairyman: "mind", salter: "mind", smoker: "mind",
  innkeeper: "spirit", priest: "spirit",
  hunter: "wild", forager: "wild", herder: "wild",
  soldier: "soldier",
};
export const PASSIONS = Object.keys(PASSION_RULE) as PassionId[];
export interface StatValues {
  int: number;
  str: number;
  spi: number;
}
// May this person love that trade (only if their stats suit it)?
export function passionFits(p: PassionId, s: StatValues): boolean {
  switch (PASSION_RULE[p]) {
    case "str": return s.str >= 6;
    case "craft": return s.str >= 5 && s.int >= 5 && s.str + s.int >= 12;
    case "mind": return s.int >= 6;
    case "spirit": return s.spi >= 6;
    case "wild": return s.str + s.int >= 11;
    case "soldier": return s.str >= 6 || s.spi >= 6;
  }
}
// How well the stats suit a trade (higher is better; only compared within one trade).
export function jobSuitability(p: PassionId, s: StatValues): number {
  switch (PASSION_RULE[p]) {
    case "str": return s.str;
    case "craft": return (s.str + s.int) / 2;
    case "mind": return s.int;
    case "spirit": return s.spi;
    case "wild": return (s.str + s.int) / 2;
    case "soldier": return Math.max(s.str, s.spi);
  }
}

// A short "how they suit it" for job lists ("♥ loves it", "Str 7"); "" for an average fit (5) with no passion.
const SUIT_WORD: Record<PassionRule, string> = { str: "Str", craft: "Str·Int", mind: "Int", spirit: "Spi", wild: "Str·Int", soldier: "Str/Spi" };
export function jobFitText(p: PassionId, s: StatValues & { p?: PassionId }): string {
  if (s.p === p) return "♥ loves it";
  const v = jobSuitability(p, s);
  return v === STAT_MID ? "" : `${SUIT_WORD[PASSION_RULE[p]]} ${Number.isInteger(v) ? v : v.toFixed(1)}`;
}

// ---- a person's stats (saved with the person) ----
export interface PersonStats {
  // Rolled base, before traits (Intelligence / Strength / Spirit).
  b: StatTriple;
  // Trait ids (0-2).
  t?: string[];
  // Points gained by practice (0..GROW_MAX each), and the practice seconds towards the next point.
  g?: StatTriple;
  x?: StatTriple;
  p?: PassionId;
  // Q3.16 combat skill points (Attack / Defence / Toughness, 0..GROW_MAX) and practice towards the next.
  c?: StatTriple;
  cx?: StatTriple;
  // Current values (base + traits + growth, 1-10): kept in step by refreshStats.
  int: number;
  str: number;
  spi: number;
}
const clampStat = (v: number) => Math.max(STAT_MIN, Math.min(STAT_MAX, Math.round(v)));
// Base + traits (no growth): the starting value growth is capped against.
export function startValues(st: Pick<PersonStats, "b" | "t">): StatTriple {
  const v: StatTriple = [st.b[0], st.b[1], st.b[2]];
  for (const id of st.t ?? []) {
    const d = STAT_TRAIT_BY_ID.get(id);
    if (d) for (let i = 0; i < 3; i++) v[i] += d.mods[i];
  }
  return [clampStat(v[0]), clampStat(v[1]), clampStat(v[2])];
}
export function refreshStats(st: PersonStats): PersonStats {
  const s = startValues(st);
  const g = st.g ?? [0, 0, 0];
  st.int = clampStat(s[0] + g[0]);
  st.str = clampStat(s[1] + g[1]);
  st.spi = clampStat(s[2] + g[2]);
  return st;
}
export function flatStats(): PersonStats {
  return { b: [STAT_MID, STAT_MID, STAT_MID], int: STAT_MID, str: STAT_MID, spi: STAT_MID };
}

// ---- rolling ----
type Rand = () => number;
function pickWeighted(rand: Rand, weights: readonly number[]): number {
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rand() * total;
  for (let i = 0; i < weights.length; i++) if ((r -= weights[i]) < 0) return i;
  return weights.length - 1;
}
const ROLLABLE = STAT_TRAITS.filter((t) => t.id !== COURAGEOUS);
// Traits move the town's average a little (more plus than minus, and the brave are Courageous): every roll takes that
// expected shift off its base, as a chance of -1, so the town's average stays at 5 (tested).
const TRAIT_BIAS: StatTriple = (() => {
  const w = NPC_STATS.TRAIT_COUNT_WEIGHTS;
  const meanCount = (w[1] + 2 * w[2]) / (w[0] + w[1] + w[2]);
  const out: StatTriple = [0, 0, 0];
  for (const kind of ["mind", "body", "spirit"] as const) {
    const list = ROLLABLE.filter((t) => t.kind === kind);
    for (let i = 0; i < 3; i++) out[i] += (meanCount / 3) * (list.reduce((a, t) => a + t.mods[i], 0) / list.length);
  }
  out[2] += NPC_STATS.COURAGE_SHARE * 2;
  return out;
})();
function rollTraits(rand: Rand): string[] {
  const n = pickWeighted(rand, NPC_STATS.TRAIT_COUNT_WEIGHTS);
  const out: StatTraitDef[] = [];
  for (let k = 0; k < n; k++) {
    const pool = ROLLABLE.filter((t) => !out.some((o) => o === t || traitsClash(o, t)));
    if (!pool.length) break;
    out.push(pool[Math.floor(rand() * pool.length)]);
  }
  return out.map((t) => t.id);
}
// A newcomer's stats (parents: a newborn takes after their mean, halfway back to 5).
export function rollPersonStats(rand: Rand = Math.random, parents: StatValues[] = []): PersonStats {
  const b: StatTriple = [STAT_MID, STAT_MID, STAT_MID];
  for (let i = 0; i < 3; i++) {
    const key = STAT_KEYS[i];
    if (parents.length) {
      const mean = parents.reduce((a, p) => a + p[key], 0) / parents.length;
      b[i] = Math.round((mean + STAT_MID) / 2) + pickWeighted(rand, NPC_STATS.CHILD_WEIGHTS) - 1;
    } else b[i] = STAT_MID + pickWeighted(rand, NPC_STATS.BASE_WEIGHTS) - 2;
    const bias = TRAIT_BIAS[i];
    if (rand() < Math.abs(bias)) b[i] -= Math.sign(bias);
  }
  const st: PersonStats = { b, int: STAT_MID, str: STAT_MID, spi: STAT_MID };
  const t = rollTraits(rand);
  if (t.length) st.t = t;
  refreshStats(st);
  const fits = PASSIONS.filter((p) => passionFits(p, st));
  if (fits.length && rand() < NPC_STATS.PASSION_ROLL) st.p = fits[Math.floor(rand() * fits.length)];
  return st;
}
// The brave personality: Courageous takes the place of any spirit trait (and of the second trait when there are two).
// Returns true when it changed anything.
export function makeCourageous(st: PersonStats): boolean {
  const t = st.t ?? [];
  if (t.includes(COURAGEOUS)) return false;
  const kept = t.filter((id) => STAT_TRAIT_BY_ID.get(id)?.kind !== "spirit" && !traitsClash(STAT_TRAIT_BY_ID.get(id)!, STAT_TRAIT_BY_ID.get(COURAGEOUS)!)).slice(0, 1);
  st.t = [...kept, COURAGEOUS];
  refreshStats(st);
  if (st.p && !passionFits(st.p, st)) delete st.p;
  return true;
}
// A saved value made safe (null: not a stats record).
export function sanitizeStats(v: unknown): PersonStats | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Partial<PersonStats>;
  const triple = (a: unknown, lo: number, hi: number): StatTriple | null =>
    Array.isArray(a) && a.length === 3 && a.every((n) => typeof n === "number" && Number.isFinite(n)) ? (a.map((n) => Math.max(lo, Math.min(hi, n))) as StatTriple) : null;
  const b = triple(o.b, STAT_MIN, STAT_MAX);
  if (!b) return null;
  const st: PersonStats = { b: b.map(Math.round) as StatTriple, int: STAT_MID, str: STAT_MID, spi: STAT_MID };
  const t = Array.isArray(o.t) ? o.t.filter((id): id is string => typeof id === "string" && STAT_TRAIT_BY_ID.has(id)).slice(0, 2) : [];
  if (t.length) st.t = t;
  const g = triple(o.g, 0, NPC_STATS.GROW_MAX);
  if (g && g.some((n) => n > 0)) st.g = g.map(Math.floor) as StatTriple;
  const x = triple(o.x, 0, growSecondsFor(NPC_STATS.GROW_MAX - 1));
  if (x) for (let k = 0; k < 3; k++) x[k] = Math.min(x[k], growSecondsFor(st.g?.[k] ?? 0)); // progress never exceeds this point's price
  if (x && x.some((n) => n > 0)) st.x = x;
  if (typeof o.p === "string" && o.p in PASSION_RULE) st.p = o.p as PassionId;
  const c = triple(o.c, 0, NPC_STATS.GROW_MAX);
  if (c && c.some((n) => n > 0)) st.c = c.map(Math.floor) as StatTriple;
  const cx = triple(o.cx, 0, growSecondsFor(NPC_STATS.GROW_MAX - 1));
  if (cx) for (let k = 0; k < 3; k++) cx[k] = Math.min(cx[k], growSecondsFor(st.c?.[k] ?? 0));
  if (cx && cx.some((n) => n > 0)) st.cx = cx;
  return refreshStats(st);
}

// ---- effects (5 = 1 everywhere) ----
export const xpMultFor = (int: number) => 1 + NPC_STATS.XP_PER_INT * (int - STAT_MID);
export const complexSpeedFor = (int: number) => 1 + NPC_STATS.COMPLEX_SPEED_PER_INT * (int - STAT_MID);
export const labourMultFor = (str: number) => 1 + NPC_STATS.LABOUR_PER_STR * (str - STAT_MID);
export const healthMultFor = (str: number) => 1 + NPC_STATS.HEALTH_PER_STR * (str - STAT_MID);
export const damageMultFor = (str: number) => 1 + NPC_STATS.DAMAGE_PER_STR * (str - STAT_MID);
// Q3.16 combat skills (0 points = 1 / 0 everywhere).
export const attackMultFor = (pts: number) => 1 + NPC_STATS.ATTACK_PER_POINT * pts;
export const defenceBlockFor = (pts: number) => NPC_STATS.DEFENCE_BLOCK_PER_POINT * pts;
export const defenceGuardMultFor = (pts: number) => 1 - NPC_STATS.DEFENCE_GUARD_PER_POINT * pts;
export const toughTakenMultFor = (pts: number) => 1 / (1 + NPC_STATS.TOUGH_PER_POINT * pts);
export const swayMultFor = (spi: number) => Math.max(0.2, 1 + NPC_STATS.SWAY_PER_SPI * (spi - STAT_MID));
// Morale drain multiplier for a group: members' mean Spirit and its best member's (lower = steadier).
export function nerveMultFor(meanSpi: number, bestSpi: number): number {
  const k = (1 - NPC_STATS.NERVE_PER_SPI * (meanSpi - STAT_MID)) * (1 - NPC_STATS.LEADER_PER_SPI * (bestSpi - STAT_MID));
  return Math.max(0.5, Math.min(1.5, k));
}

// ---- the person card ----
export interface PersonStatsView {
  int: number;
  str: number;
  spi: number;
  // Base + traits (growth shows as the difference).
  start: StatTriple;
  traits: { label: string; mods: StatTriple }[];
  passion?: string;
  // Practice towards each stat's next point, 0-1 (missing: none yet, or already at the cap).
  practice?: StatTriple;
  // Q3.16 combat skill points (Attack / Defence / Toughness; missing: none yet).
  combat?: StatTriple;
}
export function personStatsView(st: PersonStats): PersonStatsView {
  const start = startValues(st);
  const view: PersonStatsView = {
    int: st.int, str: st.str, spi: st.spi, start,
    traits: (st.t ?? []).map((id) => STAT_TRAIT_BY_ID.get(id)).filter((d): d is StatTraitDef => !!d).map((d) => ({ label: d.label, mods: [...d.mods] as StatTriple })),
  };
  if (st.p) view.passion = PASSION_LABEL[st.p];
  if (st.c?.some((n) => n > 0)) view.combat = [...st.c] as StatTriple;
  if (st.x?.some((n) => n > 0)) view.practice = st.x.map((n, k) => Math.min(1, n / growSecondsFor(st.g?.[k] ?? 0))) as StatTriple;
  return view;
}
const pct = (m: number) => `${m >= 1 ? "+" : "-"}${Math.round(Math.abs(m - 1) * 100)}%`;
// What the scores do, one short line per stat that is not 5 ("XP +16%, quality up, complex work +8%").
export function statEffectLines(s: StatValues): string[] {
  const out: string[] = [];
  if (s.int !== STAT_MID) out.push(`Intelligence ${s.int}: XP ${pct(xpMultFor(s.int))}, complex work ${pct(complexSpeedFor(s.int))}, ${s.int > STAT_MID ? "better" : "worse"} work now and then`);
  if (s.str !== STAT_MID) out.push(`Strength ${s.str}: labour ${pct(labourMultFor(s.str))}, health ${pct(healthMultFor(s.str))}, damage ${pct(damageMultFor(s.str))}`);
  if (s.spi !== STAT_MID) out.push(`Spirit ${s.spi}: ${s.spi > STAT_MID ? "steadier" : "shakier"} in a fight, word carries ${pct(swayMultFor(s.spi))}`);
  return out;
}
export const modText = (mods: StatTriple) =>
  mods.map((m, i) => (m ? `${m > 0 ? "+" : ""}${m} ${["Int", "Str", "Spi"][i]}` : "")).filter(Boolean).join(", ");
