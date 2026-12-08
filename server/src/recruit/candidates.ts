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

export function wantFrom(t: Traits, r: () => number): ArgumentId {
  const score: [ArgumentId, number][] = [["pay", t.greed], ["safety", t.fear], ["glory", t.ambition], ["faith", t.faith], ["kin", t.kinship], ["home", t.loyalty], ["shared_enemy", (t.ambition + t.fear) / 2]];
  score.sort((a, b) => b[1] - a[1]);
  return score[0][1] < 40 ? WANTS[Math.floor(r() * WANTS.length)] : score[0][0];
}

// The wanderers sitting in a tavern during a given refresh period. `worldSeed` keeps different worlds different.
export function tavernCandidates(worldSeed: number, tavernKey: string, day: number, taken: ReadonlySet<string> = new Set()): Candidate[] {
  const period = Math.floor(Math.max(0, day) / REFRESH_DAYS);
  const out: Candidate[] = [];
  for (let i = 0; i < POOL_SIZE; i++) {
    const id = `tav:${tavernKey}:${period}:${i}`;
    if (taken.has(id)) continue;
    const r = rng(hash(`${worldSeed}|${id}`)), t = () => Math.floor(r() * 101);
    const traits: Traits = { greed: t(), loyalty: t(), faith: t(), fear: t(), ambition: t(), kinship: t() };
    const level = 1 + Math.floor(r() * 4), cls = CLASSES[Math.floor(r() * CLASSES.length)];
    const want = wantFrom(traits, r);
    out.push({
      id, name: `${FIRST[Math.floor(r() * FIRST.length)]} ${BY[Math.floor(r() * BY.length)]}`, source: "tavern", cls, level, traits, want,
      asking: Math.round((40 + level * 25) * (0.7 + traits.greed / 150)), backstory: STORY[want][Math.floor(r() * 2)],
    });
  }
  return out;
}
