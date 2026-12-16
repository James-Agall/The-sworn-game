// What a talk can bring about (QUEUE-ENGINE-2026-12-16.md E9): credit for a talk worth having, leads from people who trust
// you, a change of job asked for in so many words, and talking someone round. Code decides the outcome; conversation.ts
// asks for a button before anything changes.
import { townCentersOfClan } from "./clans.js";
import { VILLAGE } from "@colony/shared/village";
import { TILE_SIZE } from "@colony/shared/protocol";
import { GAME_DAY_TICKS } from "./constants.js";
import { lifeOf, skillLevel } from "./herolife.js";
import { rumourTopics } from "./rumours.js";
import { circleOffsets, revealAround } from "./net.js";
import { colonists, state } from "./state.js";
import { addTiding, endTiding, markTold } from "./tidings.js";
import type { Colonist, Player } from "./types.js";
import { addBond, addOpinion, bondOf, rivalsOf } from "./village.js";
import { assignWorkerTo, jobPlacesFor, unassignWorker, type JobPlace } from "./work.js";

const today = () => Math.floor(state.cycleTick / GAME_DAY_TICKS);
const speech = (p: Player) => skillLevel(lifeOf(p), "speech");

// ---- a talk worth having: opinion for what was said, each thing once a day, at most TALK_CAP a day ----
export const TALK_CAP = 3;
export function creditTalk(c: Colonist, worth: number, reason: string): string {
  const m = c.person?.village;
  if (!m) return "";
  if (m.talkDay !== today()) { m.talkDay = today(); m.talkGain = 0; m.talkFor = []; }
  const d = Math.min(worth, TALK_CAP - (m.talkGain ?? 0));
  if (d <= 0 || m.talkFor?.includes(reason)) return "";
  m.talkGain = (m.talkGain ?? 0) + d;
  (m.talkFor ??= []).push(reason);
  addOpinion(c, d, reason);
  return `(${c.person!.name}'s opinion +${d}: ${reason})`;
}

// ---- leads: one true thing about the land a day, from someone who thinks well of the hero ----
const LEADS = new Set(["camp", "ore", "cave", "prowlers", "town", "ruin"]);
export function leadFrom(c: Colonist, p: Player): string | null {
  const m = c.person?.village;
  if (!m || m.leadDay === today()) return null;
  const told = (m.leadsTold ??= []), clan = c.clan ?? 0;
  for (const t of rumourTopics(p.x / TILE_SIZE, p.y / TILE_SIZE, clan)) {
    if (!LEADS.has(t.topic) || !t.at) continue;
    const key = `lead:${t.topic}:${Math.round(t.at.x)},${Math.round(t.at.y)}`;
    if (told.includes(key)) continue;
    const text = t.truth().replace(/^"|"$/g, "");
    const note = addTiding(clan, "lead", key, text, t.at, { saw: [c.id] });
    if (!note) continue; // another villager has told it already
    markTold(note, p.profileKey);
    m.leadDay = today();
    told.push(key);
    if (told.length > 8) told.shift();
    revealAround(Math.round(t.at.x), Math.round(t.at.y), circleOffsets(t.at.r));
    return text;
  }
  return null;
}

// ---- "could you work at the bakery?" ----
export function jobAsked(c: Colonist, said: string): JobPlace | undefined {
  const words = said.toLowerCase().match(/[a-z]{4,}/g) ?? [];
  const stem = (w: string) => w.replace(/(?:ies|ery|ing|er|s|y|e)$/, "");
  return jobPlacesFor(c.clan ?? 0, c.id)
    .map((j) => ({ j, hits: (j.name.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter((w) => words.some((q) => stem(q) === stem(w) && stem(w).length > 2)).length }))
    .filter((x) => x.hits > 0).sort((a, b) => b.hits - a.hits || a.j.dist - b.j.dist)[0]?.j;
}
// Why they will not, or "" when they agree.
export function jobRefusal(c: Colonist, j: JobPlace): string {
  const o = c.person?.village?.opinion ?? 0;
  if (c.person?.child) return "I am too young for that.";
  if (o <= -10) return "For you? No.";
  if (j.love < 0 && o < 20) return "That work is not for me. Ask someone else.";
  return "";
}
export function takeJob(c: Colonist, j: JobPlace): string {
  const clan = c.clan ?? 0;
  // The place may have gone since they offered: nobody leaves their post for nothing.
  if (!jobPlacesFor(clan, c.id).some((x) => x.tx === j.tx && x.ty === j.ty)) return "someone else has taken the place";
  // Leaving a post goes by way of the Town Center; without one they would leave the clan for good.
  if (!townCentersOfClan(clan).length) return "there is no Town Center to go by";
  if (c.kind !== "villager") { const why = unassignWorker(clan, c.id); if (why) return why; }
  return assignWorkerTo(clan, c.id, j.tx, j.ty);
}

// ---- talking someone round: opinion, speech skill and temper against a fixed bar, one try a day ----
export const PERSUADE_AT = 30;
const temper = (c: Colonist) => ({ devout: 10, gossip: 0, greedy: -5, brave: -5 })[c.person!.village!.trait] ?? 0;
export const persuasion = (c: Colonist, p: Player) => (c.person?.village ? c.person.village.opinion + speech(p) * 5 + temper(c) : -100);
function triedToday(c: Colonist, what: string): boolean {
  const m = c.person!.village!;
  if (m.askedToday?.day !== today()) m.askedToday = { day: today(), what: [] };
  if (m.askedToday.what.includes(what)) return true;
  m.askedToday.what.push(what);
  return false;
}
export type Persuaded = "yes" | "no" | "again" | "none";
export function makePeace(c: Colonist, p: Player, name?: string): { result: Persuaded; with?: string } {
  const foe = rivalsOf(c).find((x) => !name || x.person!.name.toLowerCase() === name.toLowerCase());
  if (!foe) return { result: "none" };
  const other = foe.person!.name;
  if (triedToday(c, `peace:${foe.id}`)) return { result: "again", with: other };
  if (persuasion(c, p) < PERSUADE_AT) return { result: "no", with: other };
  addBond(c, foe, VILLAGE.RIVAL_AT / 2 - bondOf(c, foe.id));
  endTiding(c.clan ?? 0, `quarrel:${[c.id, foe.id].sort().join("+")}`, "They have made their peace.");
  addOpinion(foe, 3, `you made peace between them and ${c.person!.name}`);
  return { result: "yes", with: other };
}
// Someone about to leave the colony: opinion is at its lowest, so only the hero's way with words and their temper count.
export const isLeaving = (c: Colonist) => (c.person?.village?.lowDays ?? 0) > 0 && (c.person!.village!.opinion <= VILLAGE.LEAVE_AT);
export const STAY_SPEECH = 3, STAY_EVERY_DAYS = 10;
export function askToStay(c: Colonist, p: Player): Persuaded {
  const m = c.person?.village;
  if (!m || !isLeaving(c)) return "none";
  if (m.stayedDay !== undefined && today() - m.stayedDay < STAY_EVERY_DAYS) return "again";
  if (triedToday(c, "stay")) return "again";
  if (speech(p) * 5 + temper(c) < STAY_SPEECH * 5) return "no";
  m.stayedDay = today();
  m.lowDays = 0;
  addOpinion(c, VILLAGE.LEAVE_AT + 10 - m.opinion, "you asked them to stay");
  return "yes";
}
export const personNamed = (c: Colonist, said: string) =>
  [...colonists.values()].find((o) => o.person && o !== c && (o.clan ?? 0) === (c.clan ?? 0) && new RegExp(`\\b${o.person.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(said))?.person!.name;
