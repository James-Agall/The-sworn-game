// Q3.8 town personalities: every NPC town is aggressive or passive (SiteState.personality, saved with the town).
// Aggressive towns spend their purse on troops: they buy soldiers (refilling losses, then extra places), offer more
// and better volunteers, send bands of spare soldiers against camps (warbands.ts) and win feuds (strife.ts). Passive
// towns spend it on investment: more output, slower use of their stores, bigger stores and more caravans to other
// towns (diplomacy.ts), so they hold more stock and sell it cheaper. (NPC towns have no buildings to invest in.) Assigned at worldgen (half and half, ranked by a hash of the site id with a lean by
// profile: Ironhold leans aggressive, Riverwatch passive) and on load for towns that have none (old saves), the same
// way, so it is deterministic from the site ids. A leaf module: it imports nothing that could import it back.
import type { SiteState, SiteTemplateId, TownPersonality } from "./types.js";
import { sites } from "./state.js";

// Gold an aggressive town pays at dawn for one soldier (a lost one replaced, else a new place), at most one a day,
// and how many places beyond its own it buys at most.
export const AGGRESSIVE_SOLDIER_GOLD = 40;
export const AGGRESSIVE_EXTRA_SOLDIERS_MAX = 6;
// Aggressive towns' volunteers: one more of each soldier kind, a level higher (capped).
export const AGGRESSIVE_VOLUNTEER_EXTRA = 1;
export const AGGRESSIVE_VOLUNTEER_LEVEL_BONUS = 1;
export const VOLUNTEER_LEVEL_MAX = 3;
// Passive towns invest this much gold a dawn (when they have it) for output x PASSIVE_OUTPUT_FACTOR, stores used up
// at PASSIVE_CONSUME_FACTOR the usual rate and holding up to PASSIVE_STOCK_CAP_FACTOR the usual cap.
export const PASSIVE_INVEST_GOLD = 10;
export const PASSIVE_OUTPUT_FACTOR = 1.5;
export const PASSIVE_CONSUME_FACTOR = 0.5;
export const PASSIVE_STOCK_CAP_FACTOR = 1.5;
// strife.ts: feuds with an aggressive side roll this many times as often, and the aggressive side wins this often
// against a passive one.
export const AGGRESSIVE_FEUD_FACTOR = 2;
export const AGGRESSIVE_FEUD_WIN = 0.7;
// warbands.ts town bands: an aggressive COLD town with at least TOWN_BAND_MIN soldiers beyond its own garrison rolls
// TOWN_BAND_CHANCE a dawn to send up to TOWN_BAND_MAX of them against the nearest camp within TOWN_BAND_RANGE_TILES
// (whose walls count as TOWN_BAND_CAMP_WALLS defenders).
export const TOWN_BAND_MIN = 3;
export const TOWN_BAND_MAX = 6;
export const TOWN_BAND_CHANCE = 0.25;
export const TOWN_BAND_RANGE_TILES = 120;
export const TOWN_BAND_CAMP_WALLS = 4;
// diplomacy.ts townCaravansDawn: each standing town rolls this a dawn (passive towns invest in caravans) to send
// up to CARAVAN_LOAD of its most-stocked own good to the nearest standing town within CARAVAN_RANGE_TILES that holds
// less than CARAVAN_WANT of it; the buyer pays CARAVAN_PRICE x base price from its purse.
export const PASSIVE_CARAVAN_CHANCE = 0.4;
export const AGGRESSIVE_CARAVAN_CHANCE = 0.1;
export const CARAVAN_LOAD = 30;
export const CARAVAN_WANT = 60;
export const CARAVAN_RANGE_TILES = 160;
export const CARAVAN_PRICE = 0.8;

// Q3.10 rival towns answer a big army (diplomacy.ts settlementsDawn): an aggressive town within
// RIVAL_ALARM_RANGE_TILES of a clan's Town Center, while that clan's army (shared/src/threat.ts army strength: soldiers
// by kind weight + party followers) is RIVAL_ALARM_STRENGTH or more, cools toward the clan by RIVAL_ALARM_RELATION_PER_DAY
// a dawn (no drift back meanwhile; never below RIVAL_ALARM_RELATION_FLOOR, so wary but not hostile; not toward its
// liege) and may buy one more place beyond AGGRESSIVE_EXTRA_SOLDIERS_MAX per RIVAL_ALARM_STRENGTH_PER_SOLDIER of that
// army, up to RIVAL_ALARM_EXTRA_MAX more.
export const RIVAL_ALARM_RANGE_TILES = 160;
export const RIVAL_ALARM_STRENGTH = 40;
export const RIVAL_ALARM_RELATION_PER_DAY = 2;
export const RIVAL_ALARM_RELATION_FLOOR = -40;
export const RIVAL_ALARM_STRENGTH_PER_SOLDIER = 25;
export const RIVAL_ALARM_EXTRA_MAX = 6;
export function rivalAlarmExtraSoldiers(armyStrength: number): number {
  return armyStrength < RIVAL_ALARM_STRENGTH ? 0 : Math.min(RIVAL_ALARM_EXTRA_MAX, Math.floor(armyStrength / RIVAL_ALARM_STRENGTH_PER_SOLDIER));
}

const LEAN: Partial<Record<SiteTemplateId, number>> = { ironhold: 0.25, riverwatch: -0.25 };

function hash01(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return (h >>> 0) / 2 ** 32;
}

export const isAggressive = (s: SiteState) => s.personality === "aggressive";
export const isPassive = (s: SiteState) => s.personality === "passive";

// Every human town without a personality gets one: the higher-scoring half aggressive, the rest passive (a lone
// newcomer: aggressive when its score is 0.5 or more).
export function assignTownPersonalities() {
  const score = (s: SiteState) => hash01(s.id) + (LEAN[s.template] ?? 0);
  const todo = [...sites.values()].filter((s) => s.faction === "human" && !s.personality);
  todo.sort((a, b) => score(b) - score(a) || (a.id < b.id ? -1 : 1));
  const n = todo.length === 1 ? (score(todo[0]) >= 0.5 ? 1 : 0) : Math.round(todo.length / 2);
  todo.forEach((s, i) => (s.personality = i < n ? "aggressive" : "passive"));
}
