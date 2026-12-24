// Tidings (PLAN-CONVERSATIONS-2026-12-08.md, QUEUE-ALL C2): each happening is recorded once: what, where, who saw it,
// when others hear of it, and how it ended. Villagers talk from this record; the journal keeps what you were told.
// Code only: nothing here uses the model.
import { TILE_SIZE } from "@colony/shared/protocol";
import type { JournalEntry } from "@colony/shared/adventure";
import type { Colonist, Player } from "./types.js";
import { colonists, sites, state } from "./state.js";
import { GAME_DAY_TICKS } from "./constants.js";
import { townCentersOfClan } from "./clans.js";

export type TidingKind = "raid" | "death" | "camp" | "word" | "food" | "cold" | "homes" | "wolves" | "quarrel" | "wedding" | "festival" | "lead" | "news";
export interface Tiding {
  id: number; clan: number; kind: TidingKind; key: string; tick: number; x: number; y: number;
  what: string; // a plain sentence, true when recorded
  saw: string[]; // colonist ids who were there
  told: string[]; // hero profile keys who have been told
  about?: string[]; // the people it is about: not news to them
  // lapsed: over by itself, so a word given on it is neither kept nor broken.
  ended?: { tick: number; how: string; lapsed?: boolean };
  // A hero gave their word about it, to the villager `by`.
  promise?: { hero: string; by: string; tick: number; settled?: "kept" | "broken" | "lapsed" };
}
// Troubles that stay news until they are over (townNews.ts and tidingsDawn check), and those a hero can give their word
// on, with the days they have for it.
const OPEN_KINDS = new Set<TidingKind>(["camp", "food", "cold", "homes", "wolves", "quarrel"]);
export const PROMISE_DAYS: Partial<Record<TidingKind, number>> = { camp: 4, food: 3, cold: 2, homes: 5, wolves: 4 };
export const PROMISE_TICKS = PROMISE_DAYS.camp! * GAME_DAY_TICKS;
export const canPromise = (t: Tiding | undefined): t is Tiding => !!t && !t.ended && !t.promise && PROMISE_DAYS[t.kind] !== undefined;
export const openTidings = (clan: number, kind: TidingKind) => tidings.filter((t) => t.clan === clan && t.kind === kind && !t.ended);
export const WITNESS_TILES = 20;
export const SPREAD_TICKS = GAME_DAY_TICKS / 2; // then everyone in the clan has heard
export const KEEP_TICKS = GAME_DAY_TICKS * 5;
export const ENDED_KEEP_TICKS = GAME_DAY_TICKS * 2;
export const CAMP_TILES = 90;

const tidings: Tiding[] = [];
let nextId = 1;

const compass = (dx: number, dy: number) => Math.hypot(dx, dy) < 6 ? "close by" : "to the " + ["east", "north-east", "north", "north-west", "west", "south-west", "south", "south-east"][Math.round(((Math.atan2(-dy, dx) * 180) / Math.PI + 360) % 360 / 45) % 8];

export function addTiding(clan: number, kind: TidingKind, key: string, what: string, at: { x: number; y: number }, opts: { notWitness?: string; about?: string[]; saw?: string[] } = {}): Tiding | undefined {
  if (tidings.some((t) => t.clan === clan && t.key === key)) return undefined;
  const saw = opts.saw ?? [...colonists.values()]
    .filter((c) => c.person && c.hp > 0 && c.id !== opts.notWitness && (c.clan ?? 0) === clan && Math.hypot(c.x / TILE_SIZE - at.x, c.y / TILE_SIZE - at.y) <= WITNESS_TILES)
    .map((c) => c.id);
  const t: Tiding = { id: nextId++, clan, kind, key, tick: state.cycleTick, x: Math.round(at.x), y: Math.round(at.y), what: what.slice(0, 200), saw, told: [], ...(opts.about ? { about: opts.about } : {}) };
  tidings.push(t);
  return t;
}

export function endTiding(clan: number, key: string, how: string, lapsed = false) {
  const t = tidings.find((q) => q.clan === clan && q.key === key);
  if (t && !t.ended) { t.ended = { tick: state.cycleTick, how, ...(lapsed ? { lapsed } : {}) }; t.told = []; } // the ending is news again
}

// How `c` knows of it: "saw", "heard", or not at all (yet).
export function knowsHow(t: Tiding, c: Colonist): "saw" | "heard" | null {
  if ((c.clan ?? 0) !== t.clan || !c.person) return null;
  if (t.saw.includes(c.id)) return "saw";
  if (t.kind === "lead") return null; // told once, by the one who knew
  return state.cycleTick - t.tick >= SPREAD_TICKS ? "heard" : null;
}

const live = (t: Tiding) => (t.ended ? state.cycleTick - t.ended.tick < ENDED_KEEP_TICKS : OPEN_KINDS.has(t.kind) || state.cycleTick - t.tick < KEEP_TICKS);
const WEIGHT: Record<TidingKind, number> = { death: 6, food: 5, raid: 4, cold: 4, wolves: 3, camp: 2, homes: 2, quarrel: 1, wedding: 1, festival: 0, word: 0, lead: 0, news: 2 };
// What this person has on their mind, most pressing first: unsettled, then weight, then newest.
export function tidingsKnownBy(c: Colonist): Tiding[] {
  return tidings.filter((t) => t.kind !== "lead" && live(t) && !t.about?.includes(c.id) && knowsHow(t, c))
    .sort((a, b) => Number(!!a.ended) - Number(!!b.ended) || WEIGHT[b.kind] - WEIGHT[a.kind] || b.tick - a.tick);
}

// Their own angle on it.
function angle(t: Tiding, c: Colonist): string {
  if (t.ended || t.kind === "word") return "";
  const trait = c.person?.village?.trait as string | undefined;
  if (t.kind === "death") return trait === "devout" ? " I have been praying for them." : " It is hard to think of anything else.";
  if (t.kind === "food") return c.person?.child ? " I am always hungry." : trait === "greedy" ? " I am paying for it out of my own plate." : " I give my share to the little ones first.";
  if (t.kind === "cold") return trait === "devout" ? " I pray for a mild night." : " You wake with ice in the water jug.";
  if (t.kind === "homes") return " It is no way to live, all in one hall.";
  if (t.kind === "wolves") return trait === "brave" ? " Give me a spear and I would go after them." : " I do not walk out after dark.";
  if (t.kind === "quarrel") return trait === "gossip" ? " Ask me what it was about. No, better not." : " It makes for a sour evening.";
  if (t.kind === "wedding") return trait === "greedy" ? " The ale was free, at least." : " It did us all good to see.";
  if (t.kind === "festival") return " We could do with more of those.";
  if (t.kind === "news") return trait === "gossip" ? " There is more to it, there always is." : trait === "devout" ? " I pray for them all." : " I wonder what it will mean for us.";
  const raid = t.kind === "raid";
  if (trait === "brave") return raid ? " Next time I want a spear in my hand." : " Someone ought to go out and meet them, and I would.";
  if (c.kind === "farmer" || c.kind === "farmhand") return raid ? " We were lucky it was not the fields." : " I fear for the fields and the beasts.";
  return raid ? " I have not slept properly since." : " I bar my door at night now.";
}

// The written line (used with the model off, and as the fact the model words).
export function tellingLine(t: Tiding, c: Colonist): string {
  // What everyone lives with needs no witness.
  const how = OPEN_KINDS.has(t.kind) && t.kind !== "camp" && t.kind !== "wolves" ? "" : knowsHow(t, c) === "saw" ? " I saw it myself." : " I only had it from others.";
  return t.ended ? `${t.what} ${t.ended.how}` : `${t.what}${how}${angle(t, c)}`;
}
export const tidingFacts = (c: Colonist): string[] => tidingsKnownBy(c).slice(0, 3).map((t) =>
  `News you ${knowsHow(t, c) === "saw" ? "saw yourself" : "heard from others"}: ${t.what}${t.ended ? " " + t.ended.how : ""}`);

export const newsFor = (c: Colonist, hero: string): Tiding | undefined => tidingsKnownBy(c).find((t) => !t.told.includes(hero));
export function markTold(t: Tiding, hero: string) { if (!t.told.includes(hero)) t.told.push(hero); }
// Q4.17: news from elsewhere the clan has heard by now, newest first (tavern rumours).
export const newsHeard = (clan: number): Tiding[] => tidings.filter((t) => t.clan === clan && t.kind === "news" && live(t) && state.cycleTick - t.tick >= SPREAD_TICKS).sort((a, b) => b.tick - a.tick);
export const tidingById = (id: number) => tidings.find((t) => t.id === id);

// Where it is, from where this person stands.
export function tidingPlace(t: Tiding, c: Colonist): string {
  const dx = t.x - c.x / TILE_SIZE, dy = t.y - c.y / TILE_SIZE, d = Math.hypot(dx, dy);
  if (["food", "cold", "homes", "quarrel"].includes(t.kind)) return "Here, in the village itself.";
  if (d < 6) return "Right here, a few steps from us.";
  return `It is ${compass(dx, dy)}, ${d < 25 ? "very close" : d < 60 ? "a short walk away" : "a long walk away"}.`;
}
// Why it matters, where plain sense says it better than any lore.
export const WHY: Partial<Record<TidingKind, string>> = {
  food: "Hungry people cannot work, and then there is less food still. That is how a village dies.",
  cold: "People fall sick in a cold house, and the old and the small go first.",
  homes: "Nobody raises a family on a hall floor. People without a home do not stay for ever.",
  wolves: "They take the beasts first. Then they take whoever is out alone.",
  quarrel: "Those two have to work side by side. It sours everyone around them.",
  wedding: "A wedding means children one day, and a village that lasts.",
  festival: "People work better when they have something to look forward to.",
  news: "What happens to them can happen to us. And it is them we trade with.",
};
// The lore (shared/src/lore.ts) that explains why this matters.
export const campLoreFor = (t: Tiding): string[] =>
  WHY[t.kind] ? [] : t.kind === "death" ? ["mecuma"] : t.kind === "word" ? ["perren"] : /orc/i.test(t.what) ? ["wardstones", "crusade"] : t.kind === "raid" ? ["wardstones", "crusade"] : ["crusade", "tithe"];

export function promiseOn(t: Tiding, hero: string, by: string): boolean {
  if (!canPromise(t)) return false;
  t.promise = { hero, by, tick: state.cycleTick };
  return true;
}
export const openPromise = (hero: string, by: string) => tidings.find((t) => !t.ended && t.promise && !t.promise.settled && t.promise.hero === hero && t.promise.by === by);
// Kept once the matter ends, broken after its PROMISE_DAYS; either way the village hears of it.
export function promisesDue(settle: (t: Tiding, kept: boolean) => string | undefined) {
  for (const t of [...tidings]) {
    const pr = t.promise;
    if (!pr || pr.settled) continue;
    if (t.ended?.lapsed) { pr.settled = "lapsed"; continue; }
    const kept = !!t.ended;
    if (!kept && state.cycleTick - pr.tick < (PROMISE_DAYS[t.kind] ?? 4) * GAME_DAY_TICKS) continue;
    pr.settled = kept ? "kept" : "broken";
    const name = settle(t, kept);
    if (name) addTiding(t.clan, "word", `word:${t.id}`, `The hero ${kept ? "kept" : "broke"} their word to ${name}.`, { x: t.x, y: t.y });
  }
}

const VIEW: Record<TidingKind, { title: string; topic: string; todo: string; label?: string }> = {
  camp: { title: "A camp nearby", topic: "the camp that threatens us", todo: "Deal with the camp.", label: "Camp" },
  raid: { title: "News of a raid", topic: "the raid", todo: "See to the walls and the wounded.", label: "Where it happened" },
  death: { title: "News of a death", topic: "the death among us", todo: "Pay your respects.", label: "Where it happened" },
  word: { title: "Your word", topic: "your word", todo: "Nothing more to do.", label: "Where it happened" },
  food: { title: "Food is short", topic: "how little food there is", todo: "Fill the stores: food for four days or more." },
  cold: { title: "Cold homes", topic: "the cold homes", todo: "Stock wood, coal or charcoal for every home." },
  homes: { title: "People without a home", topic: "those without a home", todo: "Build houses until everyone has one." },
  wolves: { title: "Wolves about", topic: "the wolves", todo: "Hunt the pack down.", label: "Wolves" },
  quarrel: { title: "A quarrel", topic: "the quarrel", todo: "Talk to one of them and ask them to make peace." },
  wedding: { title: "News of a wedding", topic: "the wedding", todo: "Nothing more to do." },
  festival: { title: "News of a festival", topic: "the festival", todo: "Nothing more to do." },
  news: { title: "News from elsewhere", topic: "the news from elsewhere", todo: "Nothing more to do.", label: "Where it happened" },
  lead: { title: "Something worth a look", topic: "what I told you of", todo: "Go and see for yourself.", label: "Worth a look" },
};
// A few words for it, for looking back on a talk.
export const tidingTopic = (t: Tiding) => VIEW[t.kind].topic;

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

function daysLeft(t: Tiding): string {
  const n = Math.max(0, Math.ceil((t.promise!.tick + (PROMISE_DAYS[t.kind] ?? 4) * GAME_DAY_TICKS - state.cycleTick) / GAME_DAY_TICKS));
  return `(${n} day${n === 1 ? "" : "s"} left)`;
}
export function tidingJournalEntries(p: Player): JournalEntry[] {
  const clan = p.clan ?? 0;
  return tidings.filter((t) => t.clan === clan && live(t) && t.told.includes(p.profileKey)).map((t) => ({
    id: `tiding:${t.id}`,
    title: VIEW[t.kind].title,
    status: t.ended ? "complete" : "active",
    text: t.ended ? `${t.what} ${t.ended.how}` : t.what,
    objective: t.ended ? "Nothing more to do." : t.promise?.hero === p.profileKey && !t.promise.settled
      ? `You gave your word: ${VIEW[t.kind].todo.charAt(0).toLowerCase()}${VIEW[t.kind].todo.slice(1)} ${daysLeft(t)}` : VIEW[t.kind].todo,
    reward: "What you have been told.",
    ...(t.ended || !VIEW[t.kind].label ? {} : { marker: { x: t.x, y: t.y, label: VIEW[t.kind].label! } }),
  }));
}

export const tidingsForSave = () => ({ nextId, tidings: tidings.map((t) => ({ ...t, saw: [...t.saw], told: [...t.told] })) });
export function restoreTidings(saved?: ReturnType<typeof tidingsForSave>) {
  tidings.length = 0;
  for (const t of saved?.tidings ?? []) if (t && typeof t.key === "string" && typeof t.what === "string") tidings.push({ ...t, saw: [...(t.saw ?? [])], told: [...(t.told ?? [])] });
  nextId = saved?.nextId ?? 1;
}
