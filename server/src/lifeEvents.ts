// Q7.14: the few big things in a villager's life (saved by the hero, lost a child, married), kept on the person and saved
// with them. Code writes them when they happen; talk (conversation.ts, llm/speak.ts) and the person card read them.
import type { Colonist, Player } from "./types.js";
import { gameDay } from "./today.js";

export type LifeKind = "saved" | "lost" | "friend" | "married" | "child" | "home" | "crusade";
// what: the danger, the person's name or the kin word with the name ("son Tom to a wolf"); by: the hero's profile key.
export interface LifeEvent { day: number; kind: LifeKind; what: string; by?: string }
export const LIFE_KEPT = 8;
// What goes first when the list is full: the smallest matters, then the oldest.
const WEIGHT: Record<LifeKind, number> = { lost: 5, married: 4, child: 4, saved: 3, friend: 2, home: 1, crusade: 5 };

export function noteLife(c: Colonist, kind: LifeKind, what: string, by?: string) {
  const m = c.person?.village;
  if (!m) return;
  const list = [...(m.life ?? []).filter((e) => !(e.kind === kind && e.what === what && e.day === gameDay())), { day: gameDay(), kind, what: what.slice(0, 60), ...(by ? { by } : {}) }];
  while (list.length > LIFE_KEPT) list.splice(list.reduce((low, e, i) => (WEIGHT[e.kind] < WEIGHT[list[low].kind] ? i : low), 0), 1);
  m.life = list;
}
export const lifeOfVillager = (c: Colonist): LifeEvent[] => c.person?.village?.life ?? [];

export function whenWords(day: number): string {
  const ago = gameDay() - day;
  return ago <= 0 ? "today" : ago === 1 ? "yesterday" : ago < 7 ? "a few days ago" : ago < 28 ? "some weeks ago" : "long ago";
}
// Said to the hero, in their own words.
export function lifeLine(e: LifeEvent, hero?: string): string {
  const when = whenWords(e.day);
  if (e.kind === "saved") return `${!e.by || e.by === hero ? "You" : "A hero"} saved me from ${e.what} ${when}. I would not be here else.`;
  if (e.kind === "lost") return `I lost my ${e.what} ${when}. That does not leave you.`;
  if (e.kind === "friend") return `My friend ${e.what} was killed ${when}. I still look for that face.`;
  if (e.kind === "married") return `${e.what === "the hero" ? "You and I" : `${e.what} and I`} were married ${when}. That was a good day.`;
  if (e.kind === "child") return `My child ${e.what} was born ${when}. Nothing was the same after.`;
  if (e.kind === "crusade") return `I stood on the wall at the First Wound, ${e.what}. I came home ${when}. The songs leave most of it out.`;
  return `My home was destroyed ${when}. You do not forget the sound of it.`;
}
// The same as a fact for the model, told to the villager.
export function lifeFact(e: LifeEvent, hero?: string): string {
  const when = whenWords(e.day);
  if (e.kind === "saved") return `${!e.by || e.by === hero ? "The hero" : "Another hero"} saved your life from ${e.what} ${when}.`;
  if (e.kind === "lost") return `You lost your ${e.what} ${when}.`;
  if (e.kind === "friend") return `Your friend ${e.what} was killed ${when}.`;
  if (e.kind === "married") return `You and ${e.what} were married ${when}.`;
  if (e.kind === "child") return `Your child ${e.what} was born ${when}.`;
  if (e.kind === "crusade") return `You went to the Hallowlands with the Crusade, stood on the wall at the First Wound, ${e.what.replace("us", "you")}, and came home ${when}.`;
  return `Your home was destroyed ${when}.`;
}
// For the person card.
export function lifeNote(e: LifeEvent): string {
  const text = e.kind === "saved" ? `saved from ${e.what} by a hero` : e.kind === "lost" ? `lost their ${e.what}` : e.kind === "friend" ? `lost their friend ${e.what}`
    : e.kind === "married" ? `married ${e.what === "the hero" ? "the hero" : e.what}` : e.kind === "child" ? `their child ${e.what} was born` : e.kind === "crusade" ? "came home from the Crusade" : "their home was destroyed";
  return `Day ${e.day}: ${text}`;
}
export const ASKS_LIFE = /\b(?:worst|best|biggest|hardest|happiest|saddest|proudest) (?:thing|day|time|moment|memory)\b|\btell me (?:about |of )?your life\b|\bwhat has happened to you\b|\bhow has life (?:treated|been)\b|\bwhat (?:have you|you(?:'|’)ve) been through\b|\byour (?:life )?story\b|\bever been in danger\b|\bwho saved you\b/i;
const GOOD = /\b(?:best|happiest|proudest)\b/i, BAD = /\b(?:worst|hardest|saddest|danger|saved)\b/i;
// The event a question about their life is answered with.
export function lifeAnswer(c: Colonist, said: string, p: Player): LifeEvent | undefined {
  const all = lifeOfVillager(c), fits = all.filter((e) => (/\bsaved you|danger\b/i.test(said) ? e.kind === "saved" : GOOD.test(said) ? ["married", "child", "saved"].includes(e.kind) : BAD.test(said) ? ["lost", "friend", "home", "saved"].includes(e.kind) : true));
  return fits.sort((a, b) => WEIGHT[b.kind] - WEIGHT[a.kind] || Number(b.by === p.profileKey) - Number(a.by === p.profileKey) || b.day - a.day)[0];
}
export const savedBy = (c: Colonist, hero: string): LifeEvent | undefined => lifeOfVillager(c).filter((e) => e.kind === "saved" && (!e.by || e.by === hero)).at(-1);
