// Q4b.4 The steward's orders as words: what a typed line to the steward means, read by code alone (it works with the
// language model off). An order is never guessed: two objectives at once, or a "don't", is unclear and gets a question
// back. Also the saved part of the steward's work (progress.steward). A leaf file: no imports from the simulation.
import type { StewardObjective } from "@colony/shared/partyLife";

// F26: what the town needs most now (stewardAdvice.ts fills it in; the active clan).
export const adviceHooks: { say: () => string } = { say: () => "" };

export interface StewardTally { upgrades: number; soldiers: number; arms: number; tax: number; repairs: number; raids: number }
export interface StewardState {
  objective: StewardObjective;
  // The host is away, since this day; what was done since then and today; the reports sent (newest last).
  away?: boolean; since?: number; tally: StewardTally; today: string[]; log: { day: number; text: string }[]; reported?: number;
}
export const newTally = (): StewardTally => ({ upgrades: 0, soldiers: 0, arms: 0, tax: 0, repairs: 0, raids: 0 });
export const STEWARD_TAX_MOOD = 8, STEWARD_LOG = 8;
// Happiness points while the steward taxes the households.
export const taxMood = (s: StewardState | undefined) => (s?.objective === "taxes" && s.away ? -STEWARD_TAX_MOOD : 0);

export type StewardWord = { kind: "order"; objective: StewardObjective } | { kind: "yes" | "no" | "report" | "needs" | "unclear" | "chat" };

// The plain name of an objective settles it; other words of its trade count only when no objective is named.
const NAMED: [StewardObjective, RegExp][] = [
  ["army", /\b(?:army|soldiers?|troops?|garrison|militia)\b/],
  ["taxes", /\b(?:tax|taxes|taxation|taxing|tithes?)\b/],
  ["industry", /\b(?:industry|industries|production|workshops?|economy)\b/],
];
const TRADE: [StewardObjective, RegExp][] = [
  ["army", /\b(?:knights?|archers?|guards?|recruits?|train|training|barracks|weapons?|armou?r|swords?|spears?|defen[cs]es?|war|fighters?)\b/],
  ["taxes", /\b(?:gold|coins?|money|treasury|coffers|revenue|income)\b/],
  ["industry", /\b(?:buildings?|build|upgrades?|mines?|mining|farms?|farming|lumber|wood|iron|stone|goods|crafts?|produce)\b/],
];
const NEGATED = /\b(?:not|never|don'?t|stop|less|instead|rather|enough|except|without|no more|nor)\b/;
const YES = /^(?:yes|aye|yep|yeah|ok|okay|do it|do that|do so|go ahead|agreed|right|correct|exactly|that'?s right|that is right|please do|so be it|make it so|good)\b/;
const NO = /^(?:no|nay|nope|wait|hold on|never ?mind|forget it|cancel|not that)\b/;
const STEADY = /\b(?:no orders?|as you were|stop (?:that|everything|your work)|set (?:the|my|that) orders? aside|only (?:the )?repairs?|just (?:the )?repairs?)\b/;
const ASKS = /^(?:how|what|why|who|when|where|is|are|did|do|have|has|any)\b/;
const NEEDS = /\b(?:needs?|lack(?:s|ing)?|short of|advice|advise|counsel|should (?:i|we)|(?:what|which) (?:is )?next)\b/;
const TOWN = /\b(?:town|home|news|report|happened|done|away|raids?|raiders|doing|going)\b/;
const COMMAND = /\b(?:orders?|focus|priority|first|see to|look after|take care|run|manage|spend|put|raise|while i|make sure|work on)\b/;

const found = (list: [StewardObjective, RegExp][], s: string) => list.filter(([, re]) => re.test(s)).map(([id]) => id);

export function readOrder(said: string, pending?: StewardObjective): StewardWord {
  const s = said.toLowerCase().replace(/[’`]/g, "'").replace(/[^a-z' ]+/g, " ").replace(/\s+/g, " ").trim();
  const named = found(NAMED, s), about = named.length ? named : found(TRADE, s), negated = NEGATED.test(s);
  if (pending) {
    if (YES.test(s) && !negated && !/\b(?:but|if|unless|wait)\b/.test(s) && about.every((o) => o === pending)) return { kind: "yes" };
    if (NO.test(s) && !about.length) return { kind: "no" };
  }
  if (STEADY.test(s)) return { kind: "order", objective: "steady" };
  if ((ASKS.test(s) || /\b(?:advice|advise|counsel)\b/.test(s)) && NEEDS.test(s)) return { kind: "needs" };
  if (ASKS.test(s)) return { kind: about.length || TOWN.test(s) ? "report" : "chat" };
  // "No, the army": what follows the no is the order.
  const rest = s.replace(NO, "");
  if (about.length === 1 && !NEGATED.test(rest)) return { kind: "order", objective: about[0] };
  if (about.length || COMMAND.test(s)) return { kind: "unclear" };
  return { kind: pending ? "unclear" : "chat" };
}

const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? Math.max(0, Math.min(1e9, Math.floor(x))) : 0);
const text = (x: unknown) => (typeof x === "string" ? x.slice(0, 300) : "");
export function sanitizeSteward(raw: unknown): StewardState | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Partial<StewardState>, tally = newTally();
  if (!["industry", "army", "taxes", "steady"].includes(r.objective as string)) return undefined;
  for (const k of Object.keys(tally) as (keyof StewardTally)[]) tally[k] = num(r.tally?.[k]);
  return {
    objective: r.objective as StewardObjective, tally,
    ...(r.away === true ? { away: true, since: num(r.since) } : {}),
    ...(r.reported !== undefined ? { reported: num(r.reported) } : {}),
    today: (Array.isArray(r.today) ? r.today : []).slice(-STEWARD_LOG).map(text).filter(Boolean),
    log: (Array.isArray(r.log) ? r.log : []).slice(-STEWARD_LOG).flatMap((l) => (l && text(l.text) ? [{ day: num(l.day), text: text(l.text) }] : [])),
  };
}
