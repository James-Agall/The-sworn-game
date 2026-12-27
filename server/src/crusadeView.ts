// crusadeView.ts (Q7.11): what is kept of the Crusade's quest line, its journal entry and what villagers know of it. The quest
// line itself is crusade.ts; this file imports nothing of the village's, so the talk and the journal can read it.
import type { JournalEntry } from "@colony/shared/adventure";
import { TILE_SIZE } from "@colony/shared/protocol";
import type { Colonist, Player } from "./types.js";
import { foundingDay, mobs, state } from "./state.js";
import { clanById } from "./clans.js";
import { gameDay } from "./today.js";

export interface CrusadeState {
  // called: the envoy waits; gone: over the sea; letter: it waits for an answer; answered; home: the relic waits for a
  // ruling; followed: the hunt; done.
  stage: "called" | "gone" | "letter" | "answered" | "home" | "followed" | "done";
  day: number; // of the last step
  way: "sent" | "one" | "refused";
  men: Colonist[]; // away, as they left
  names: string[]; // all who went
  help?: "stores" | "blessing" | "none";
  dead?: string[];
  relic?: "hero" | "hall" | "abbey";
  hunter?: string; // the mob that followed
}
const STAGES = ["called", "gone", "letter", "answered", "home", "followed", "done"];
// For saves, both ways: a copy, or nothing when it is not one.
export function sanitizeCrusade(c: CrusadeState | undefined): CrusadeState | undefined {
  if (!c || !STAGES.includes(c.stage) || !Number.isFinite(c.day) || !Array.isArray(c.men) || !Array.isArray(c.names)) return undefined;
  return structuredClone({ ...c, men: c.men.filter((m) => m && typeof m.id === "string" && !!m.person) });
}
export const CRUSADE = { DAY: 12, PEOPLE: 12, LETTER_AFTER: 5, HOME_AFTER: 6, HUNT_AFTER: 1, HUNT_HOUR: 0.55, HUNT_REWARD: 40, ENVOY: "Canon Osmund" };
export const crusadeOf = (clan: number) => clanById(clan).progress.crusade;
// Q7b.3: the envoy is heard of before he comes, once nothing but the day is wanting.
export const ENVOY_TALK_DAYS = 4;
export const envoyNear = (clan: number, people: number) => !state.creative && !crusadeOf(clan) && people >= CRUSADE.PEOPLE && gameDay() - foundingDay() >= CRUSADE.DAY - ENVOY_TALK_DAYS;
export const list = (xs: string[]) => (xs.length < 2 ? xs[0] ?? "" : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
export const travellers = (c: CrusadeState) => ({ who: list(c.names), many: c.names.length > 1 });

export function crusadeJournalEntries(p: Player): JournalEntry[] {
  const clan = p.clan ?? 0, c = crusadeOf(clan);
  if (!c || c.stage === "called" || c.stage === "letter") return []; // (the court's own entry says it)
  const { who, many } = travellers(c), left = (n: number) => Math.max(1, c.day + n - gameDay()), days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;
  const base = { id: "crusade", title: "The Crusade's call", reward: "" };
  if (c.stage === "gone") return [{ ...base, status: "active", text: `${who} went with the Church's convoy to the First Wound.`, objective: "Wait for word from over the sea.", progress: `A letter could come in about ${days(left(CRUSADE.LETTER_AFTER))}` }];
  if (c.stage === "answered") return [{ ...base, status: "active", text: `${who} stand${many ? "" : "s"} the Vigil in the Hallowlands.${c.help === "stores" ? " Your chest is on its way." : c.help === "blessing" ? " The abbey says the watch for them." : ""}`, objective: "Wait for them to come home.", progress: `About ${days(left(CRUSADE.HOME_AFTER))}` }];
  if (c.stage === "home") return [{ ...base, status: "active", text: `They are home${c.dead?.length ? `, all but ${list(c.dead)}` : ""}, and brought something with them.`, objective: "Hear them from the high seat in your hall.", progress: "" }];
  if (c.stage === "followed") {
    const m = c.hunter ? mobs.get(c.hunter) : undefined;
    return [{ ...base, status: "active", text: "The relic is in your town, and something was behind it on the road.", objective: m ? "Kill the marked beast before dawn." : "Be home, armed, when the next night falls.", progress: m ? "It is here" : "Not yet", reward: `${CRUSADE.HUNT_REWARD} gold from the Church`,
      ...(m ? { marker: { x: Math.floor(m.x / TILE_SIZE), y: Math.floor(m.y / TILE_SIZE), label: "The thing that followed" } } : {}) }];
  }
  const end = c.relic === "abbey" ? "The relic went on to the abbey." : c.relic === "hall" ? "A saint's bone lies in your hall." : c.relic === "hero" ? "You carry the relic they brought." : "The envoy went home without an answer.";
  return [{ ...base, status: "complete", text: `${c.names.length ? `${who} went to the Hallowlands.${c.dead?.length ? ` ${list(c.dead)} did not come home.` : ""} ` : ""}${end}`, objective: "", progress: "Over" }];
}
// Villagers know who is away, and why (llm/knowledge.ts).
export function crusadeFact(clan: number): string {
  const c = crusadeOf(clan);
  return c && c.men.length ? `${list(c.names)} ${c.names.length > 1 ? "are" : "is"} away over the sea, with the Crusade in the Hallowlands.` : "";
}
