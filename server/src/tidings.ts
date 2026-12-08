// Tidings (PLAN-CONVERSATIONS-2026-12-08.md, QUEUE-ALL C2): each happening is recorded once: what, where, who saw it,
// when others hear of it, and how it ended. Villagers talk from this record; the journal keeps what you were told.
// Code only: nothing here uses the model.
import { TILE_SIZE } from "@colony/shared/protocol";
import type { JournalEntry } from "@colony/shared/adventure";
import type { Colonist, Player } from "./types.js";
import { colonists, sites, state } from "./state.js";
import { GAME_DAY_TICKS } from "./constants.js";
import { townCentersOfClan } from "./clans.js";

export type TidingKind = "raid" | "death" | "camp" | "word";
export interface Tiding {
  id: number; clan: number; kind: TidingKind; key: string; tick: number; x: number; y: number;
  what: string; // a plain sentence, true when recorded
  saw: string[]; // colonist ids who were there
  told: string[]; // hero profile keys who have been told
  ended?: { tick: number; how: string };
  // A hero gave their word about it, to the villager `by`.
  promise?: { hero: string; by: string; tick: number; settled?: "kept" | "broken" };
}
export const PROMISE_TICKS = GAME_DAY_TICKS * 4;
export const WITNESS_TILES = 20;
export const SPREAD_TICKS = GAME_DAY_TICKS / 2; // then everyone in the clan has heard
export const KEEP_TICKS = GAME_DAY_TICKS * 5;
export const ENDED_KEEP_TICKS = GAME_DAY_TICKS * 2;
export const CAMP_TILES = 90;

const tidings: Tiding[] = [];
let nextId = 1;

const compass = (dx: number, dy: number) => Math.hypot(dx, dy) < 6 ? "close by" : "to the " + ["east", "north-east", "north", "north-west", "west", "south-west", "south", "south-east"][Math.round(((Math.atan2(-dy, dx) * 180) / Math.PI + 360) % 360 / 45) % 8];

export function addTiding(clan: number, kind: TidingKind, key: string, what: string, at: { x: number; y: number }, notWitness?: string): Tiding | undefined {
  if (tidings.some((t) => t.clan === clan && t.key === key)) return undefined;
  const saw = [...colonists.values()]
    .filter((c) => c.person && c.hp > 0 && c.id !== notWitness && (c.clan ?? 0) === clan && Math.hypot(c.x / TILE_SIZE - at.x, c.y / TILE_SIZE - at.y) <= WITNESS_TILES)
    .map((c) => c.id);
  const t: Tiding = { id: nextId++, clan, kind, key, tick: state.cycleTick, x: Math.round(at.x), y: Math.round(at.y), what: what.slice(0, 200), saw, told: [] };
  tidings.push(t);
  return t;
}

export function endTiding(clan: number, key: string, how: string) {
  const t = tidings.find((q) => q.clan === clan && q.key === key);
  if (t && !t.ended) { t.ended = { tick: state.cycleTick, how }; t.told = []; } // the ending is news again
}

// How `c` knows of it: "saw", "heard", or not at all (yet).
export function knowsHow(t: Tiding, c: Colonist): "saw" | "heard" | null {
  if ((c.clan ?? 0) !== t.clan || !c.person) return null;
  if (t.saw.includes(c.id)) return "saw";
  return state.cycleTick - t.tick >= SPREAD_TICKS ? "heard" : null;
}

const live = (t: Tiding) => (t.ended ? state.cycleTick - t.ended.tick < ENDED_KEEP_TICKS : t.kind === "camp" || state.cycleTick - t.tick < KEEP_TICKS);
const WEIGHT: Record<TidingKind, number> = { death: 3, raid: 2, camp: 1, word: 0 };
// What this person has on their mind, most pressing first: unsettled, then weight, then newest.
export function tidingsKnownBy(c: Colonist): Tiding[] {
  return tidings.filter((t) => live(t) && knowsHow(t, c))
    .sort((a, b) => Number(!!a.ended) - Number(!!b.ended) || WEIGHT[b.kind] - WEIGHT[a.kind] || b.tick - a.tick);
}

// Their own angle on it.
function angle(t: Tiding, c: Colonist): string {
  if (t.ended || t.kind === "word") return "";
  const trait = c.person?.village?.trait as string | undefined;
  if (t.kind === "death") return trait === "devout" ? " I have been praying for them." : " It is hard to think of anything else.";
  const raid = t.kind === "raid";
  if (trait === "brave") return raid ? " Next time I want a spear in my hand." : " Someone ought to go out and meet them, and I would.";
  if (c.kind === "farmer" || c.kind === "farmhand") return raid ? " We were lucky it was not the fields." : " I fear for the fields and the beasts.";
  return raid ? " I have not slept properly since." : " I bar my door at night now.";
}

// The written line (used with the model off, and as the fact the model words).
export function tellingLine(t: Tiding, c: Colonist): string {
  const how = knowsHow(t, c) === "saw" ? "I saw it myself." : "I only had it from others.";
  return t.ended ? `${t.what} ${t.ended.how}` : `${t.what} ${how}${angle(t, c)}`;
}
export const tidingFacts = (c: Colonist): string[] => tidingsKnownBy(c).slice(0, 3).map((t) =>
  `News you ${knowsHow(t, c) === "saw" ? "saw yourself" : "heard from others"}: ${t.what}${t.ended ? " " + t.ended.how : ""}`);

export const newsFor = (c: Colonist, hero: string): Tiding | undefined => tidingsKnownBy(c).find((t) => !t.told.includes(hero));
export function markTold(t: Tiding, hero: string) { if (!t.told.includes(hero)) t.told.push(hero); }
export const tidingById = (id: number) => tidings.find((t) => t.id === id);

// Where it is, from where this person stands.
export function tidingPlace(t: Tiding, c: Colonist): string {
  const dx = t.x - c.x / TILE_SIZE, dy = t.y - c.y / TILE_SIZE, d = Math.hypot(dx, dy);
  if (d < 6) return "Right here, a few steps from us.";
  return `It is ${compass(dx, dy)}, ${d < 25 ? "very close" : d < 60 ? "a short walk away" : "a long walk away"}.`;
}
// The lore (shared/src/lore.ts) that explains why this matters.
export const campLoreFor = (t: Tiding): string[] =>
  t.kind === "death" ? ["mecuma"] : t.kind === "word" ? ["perren"] : /orc/i.test(t.what) ? ["wardstones", "crusade"] : t.kind === "raid" ? ["wardstones", "crusade"] : ["crusade", "tithe"];

export function promiseOn(t: Tiding, hero: string, by: string): boolean {
  if (t.ended || t.promise) return false;
  t.promise = { hero, by, tick: state.cycleTick };
  return true;
}
export const openPromise = (hero: string, by: string) => tidings.find((t) => !t.ended && t.promise && !t.promise.settled && t.promise.hero === hero && t.promise.by === by);
// Kept once the matter ends, broken after PROMISE_TICKS; either way the village hears of it.
export function promisesDue(settle: (t: Tiding, kept: boolean) => string | undefined) {
  for (const t of [...tidings]) {
    const pr = t.promise;
    if (!pr || pr.settled) continue;
    const kept = !!t.ended;
    if (!kept && state.cycleTick - pr.tick < PROMISE_TICKS) continue;
    pr.settled = kept ? "kept" : "broken";
    const name = settle(t, kept);
    if (name) addTiding(t.clan, "word", `word:${t.id}`, `The hero ${kept ? "kept" : "broke"} their word to ${name}.`, { x: t.x, y: t.y });
  }
}

// A few words for it, for looking back on a talk.
export const tidingTopic = (t: Tiding) => (t.kind === "camp" ? "the camp that threatens us" : t.kind === "raid" ? "the raid" : t.kind === "death" ? "the death among us" : "your word");

// Camps: a hostile camp near a Town Center is news until it is cleared or taken. Old tidings are forgotten.
export function tidingsDawn(clanIds: number[]): Tiding[] {
  const fresh: Tiding[] = [];
  for (const clan of clanIds) {
    const centres = townCentersOfClan(clan);
    for (const s of sites.values()) {
      if (s.faction === "human") continue;
      const x = (s.x0 + s.x1) / 2, y = (s.y0 + s.y1) / 2, key = `camp:${s.id}`;
      if (s.cleared || s.captured) { endTiding(clan, key, s.captured ? "It has been taken and rebuilt." : "It has been cleared out."); continue; }
      const near = centres.find((tc) => Math.hypot(tc.x - x, tc.y - y) <= CAMP_TILES);
      const added = near && addTiding(clan, "camp", key, `${s.name}, a ${s.faction === "bandit" ? "bandit" : "orc"} camp, lies ${compass(x - near.x, y - near.y)} of us.`, { x, y });
      if (added) fresh.push(added);
    }
  }
  for (let i = tidings.length - 1; i >= 0; i--) if (!live(tidings[i])) tidings.splice(i, 1);
  return fresh;
}

export function tidingJournalEntries(p: Player): JournalEntry[] {
  const clan = p.clan ?? 0;
  return tidings.filter((t) => t.clan === clan && live(t) && t.told.includes(p.profileKey)).map((t) => ({
    id: `tiding:${t.id}`,
    title: t.kind === "raid" ? "News of a raid" : t.kind === "death" ? "News of a death" : t.kind === "word" ? "Your word" : "A camp nearby",
    status: t.ended ? "complete" : "active",
    text: t.ended ? `${t.what} ${t.ended.how}` : t.what,
    objective: t.ended || t.kind === "word" ? "Nothing more to do." : t.kind === "camp" ? (t.promise?.hero === p.profileKey && !t.promise.settled ? "You gave your word: deal with the camp." : "Deal with the camp.") : t.kind === "raid" ? "See to the walls and the wounded." : "Pay your respects.",
    reward: "What you have been told.",
    ...(t.ended ? {} : { marker: { x: t.x, y: t.y, label: t.kind === "camp" ? "Camp" : "Where it happened" } }),
  }));
}

export const tidingsForSave = () => ({ nextId, tidings: tidings.map((t) => ({ ...t, saw: [...t.saw], told: [...t.told] })) });
export function restoreTidings(saved?: ReturnType<typeof tidingsForSave>) {
  tidings.length = 0;
  for (const t of saved?.tidings ?? []) if (t && typeof t.key === "string" && typeof t.what === "string") tidings.push({ ...t, saw: [...(t.saw ?? [])], told: [...(t.told ?? [])] });
  nextId = saved?.nextId ?? 1;
}
