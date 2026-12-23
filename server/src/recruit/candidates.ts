// Tavern wanderers: a small pool of named candidates per tavern, deterministic from (seed, tavern, refresh period),
// so reloading never rerolls them. Pure: no state access.
import type { ArgumentId, Candidate, RecruitClass, Traits } from "@colony/shared/recruit";

const FIRST = ["Garrick", "Mira", "Tobias", "Ysolde", "Bram", "Edda", "Corwin", "Hild", "Osric", "Wynn", "Perrin", "Sabine", "Alaric", "Maud", "Rolf", "Isolde", "Fenn", "Brenna", "Ivo", "Tamsin"];
const BY = ["the Lame", "of the Marches", "Redhand", "the Quiet", "Greycloak", "the Tall", "of Fellmarch", "Ironshod", "the Younger", "Saltwind", "Blackthorn", "the Unpaid"];
const STORY: Record<ArgumentId, string[]> = {
  pay: ["A sell-sword who counts coins before friends.", "Left the last captain over a short purse."],
  safety: ["Has buried too many comrades and wants to live to be old.", "Lost a farm to raiders and wants walls behind them."],
  glory: ["Wants their name sung in a hall one day.", "Failed to make a name in the Crusade and still burns to."],
  faith: ["Carries a saint's token and prays before every fight.", "Fled a burning chapel and wants to serve a just cause."],
  kin: ["Looking for people to call their own.", "Lost their company and misses the fire and the jokes."],
  shared_enemy: ["Hunting the bandit chief who took everything.", "Swore revenge on the raiders of the Greyfen Marches."],
  home: ["Tired of roads and inns; wants a bed that is theirs.", "Dreams of a hearth and a door that locks."],
  threat: ["Hard to scare, and prouder for it.", "Suspicious of anyone who talks big."],
  honest_story: ["Distrusts smooth talkers; respects a straight answer.", "Has heard every promise and believes few."],
};
function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export const REFRESH_DAYS = 4;
export const POOL_SIZE = 3;
const WANTS: ArgumentId[] = ["pay", "safety", "glory", "faith", "kin", "shared_enemy", "home"];
const CLASSES: RecruitClass[] = ["fighter", "fighter", "ranger", "healer"];

// Share of each kind who insist on being paid every week (the rest settle for one payment), and that pay.
const WAGE_SHARE = { tavern: 0.7, mercenary: 1, bandit: 0.6, settlement: 0.6 } as const;
const wageOf = (source: keyof typeof WAGE_SHARE, asking: number, roll: number) => (roll < WAGE_SHARE[source] ? { wage: Math.max(2, Math.round(asking / 12)) } : {});
// Adds the pay they insist on, rolled after everything else so the people themselves stay as they were. Q3.5: fighters
// and rangers draw the army's daily TROOPS wage once hired, so only healers (not soldiers) ask a weekly one.
const withWage = (c: Candidate, r: () => number): Candidate => {
  const w = wageOf(c.source, c.asking, r());
  return c.cls === "healer" ? { ...c, ...w } : c;
};

export function wantFrom(t: Traits, r: () => number): ArgumentId {
  const score: [ArgumentId, number][] = [["pay", t.greed], ["safety", t.fear], ["glory", t.ambition], ["faith", t.faith], ["kin", t.kinship], ["home", t.loyalty], ["shared_enemy", (t.ambition + t.fear) / 2]];
  score.sort((a, b) => b[1] - a[1]);
  return score[0][1] < 40 ? WANTS[Math.floor(r() * WANTS.length)] : score[0][0];
}

// The wanderers sitting in a tavern during a given refresh period. `worldSeed` keeps different worlds different.
// `extra` seats (Q3b.6 renown, renown.ts renownTavernSeats) add wanderers after the first POOL_SIZE (the same ones stay).
export function tavernCandidates(worldSeed: number, tavernKey: string, day: number, taken: ReadonlySet<string> = new Set(), extra = 0): Candidate[] {
  const period = Math.floor(Math.max(0, day) / REFRESH_DAYS);
  const out: Candidate[] = [];
  for (let i = 0; i < POOL_SIZE + Math.max(0, Math.floor(extra)); i++) {
    const id = `tav:${tavernKey}:${period}:${i}`;
    if (taken.has(id)) continue;
    const r = rng(hash(`${worldSeed}|${id}`)), t = () => Math.floor(r() * 101);
    const traits: Traits = { greed: t(), loyalty: t(), faith: t(), fear: t(), ambition: t(), kinship: t() };
    const level = 1 + Math.floor(r() * 4), cls = CLASSES[Math.floor(r() * CLASSES.length)];
    const want = wantFrom(traits, r);
    out.push(withWage({
      id, name: `${FIRST[Math.floor(r() * FIRST.length)]} ${BY[Math.floor(r() * BY.length)]}`, source: "tavern", cls, level, traits, want,
      asking: Math.round((40 + level * 25) * (0.7 + traits.greed / 150)), missLimit: 3, backstory: STORY[want][Math.floor(r() * 2)],
    }, r));
  }
  return out;
}

const hi = (r: () => number, lo: number, hiV: number) => Math.floor(lo + r() * (hiV - lo + 1));
// Sellswords: skilled, greedy, want pay, and quit after two unpaid weeks. Two sit in each tavern per refresh period.
export function mercenaryCandidates(worldSeed: number, tavernKey: string, day: number, taken: ReadonlySet<string> = new Set()): Candidate[] {
  const period = Math.floor(Math.max(0, day) / REFRESH_DAYS), out: Candidate[] = [];
  for (let i = 0; i < 2; i++) {
    const id = `mer:${tavernKey}:${period}:${i}`;
    if (taken.has(id)) continue;
    const r = rng(hash(`${worldSeed}|${id}`));
    const traits: Traits = { greed: hi(r, 70, 100), loyalty: hi(r, 5, 45), faith: hi(r, 0, 60), fear: hi(r, 0, 40), ambition: hi(r, 30, 80), kinship: hi(r, 0, 40) };
    const level = hi(r, 2, 4), cls = CLASSES[Math.floor(r() * 3)];
    out.push(withWage({ id, name: `${FIRST[Math.floor(r() * FIRST.length)]} ${BY[Math.floor(r() * BY.length)]}`, source: "mercenary", cls, level, traits, want: "pay",
      asking: Math.round((60 + level * 30) * 1.3), missLimit: 2, backstory: "A sell-sword who follows the best purse and says so openly." }, r));
  }
  return out;
}
// Former bandits: only after you have broken at least one camp. Cheap, frightened, and gone after a single unpaid week.
export function banditCandidates(worldSeed: number, tavernKey: string, day: number, camps: number, taken: ReadonlySet<string> = new Set()): Candidate[] {
  const period = Math.floor(Math.max(0, day) / REFRESH_DAYS), out: Candidate[] = [], n = Math.min(2, Math.max(0, camps));
  for (let i = 0; i < n; i++) {
    const id = `ban:${tavernKey}:${period}:${i}`;
    if (taken.has(id)) continue;
    const r = rng(hash(`${worldSeed}|${id}`));
    const traits: Traits = { greed: hi(r, 30, 80), loyalty: hi(r, 0, 25), faith: hi(r, 0, 40), fear: hi(r, 60, 100), ambition: hi(r, 10, 60), kinship: hi(r, 10, 60) };
    const level = hi(r, 1, 3), want: ArgumentId = r() < 0.5 ? "safety" : "home";
    out.push(withWage({ id, name: `${FIRST[Math.floor(r() * FIRST.length)]} ${BY[Math.floor(r() * BY.length)]}`, source: "bandit", cls: CLASSES[Math.floor(r() * 3)], level, traits, want,
      asking: Math.round((30 + level * 15) * 0.7), missLimit: 1, backstory: "Ran with the bandits you broke. Wants out before someone else hangs them." }, r));
  }
  return out;
}

export const SETTLEMENT_PERIOD_DAYS = 7;
// Residents of another settlement who might leave with you. Two per settlement per week; the site's own name seeds them.
export function settlementCandidates(worldSeed: number, siteId: string, day: number, taken: ReadonlySet<string> = new Set()): Candidate[] {
  const period = Math.floor(Math.max(0, day) / SETTLEMENT_PERIOD_DAYS), out: Candidate[] = [];
  for (let i = 0; i < 2; i++) {
    const id = `set:${siteId}:${period}:${i}`;
    if (taken.has(id)) continue;
    const r = rng(hash(`${worldSeed}|${id}`)), t = () => Math.floor(r() * 101);
    const traits: Traits = { greed: t(), loyalty: t(), faith: t(), fear: t(), ambition: t(), kinship: t() };
    const level = hi(r, 1, 3), cls = CLASSES[Math.floor(r() * CLASSES.length)], want = wantFrom(traits, r);
    out.push(withWage({ id, name: `${FIRST[Math.floor(r() * FIRST.length)]} ${BY[Math.floor(r() * BY.length)]}`, source: "settlement", cls, level, traits, want,
      asking: Math.round((25 + level * 15) * (0.7 + traits.greed / 150)), missLimit: 3, backstory: STORY[want][Math.floor(r() * 2)] }, r));
  }
  return out;
}
