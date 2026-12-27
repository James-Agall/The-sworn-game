import { gameDay } from "./today.js";
import { roomForNewcomer, welcomeImmigrant } from "./people.js";
import { newPerson } from "./colonists.js";
import {llm} from './llm/client.js';
import type {Narration} from './llm/narration.js';
// court.ts: holding court (COURT-2026-11-29.md; tuning and reputation words in shared/src/court.ts). Every
// INTERVAL_MIN..INTERVAL_MAX game days a clan with a hero and a Town Center gets a dispute between two of its named
// adults (village.ts people: trait, opinion of the hero, bonds), built from the colony's real state: its fields,
// Barn, smithy, pastures, houses, Church, the stores, recent deaths, sweethearts and rivals. It waits in the journal;
// the hero rules from the high seat of its own hall (Town Center / Keep interior: furniture.ts throne). Each of 2-3
// rulings moves the parties' opinion of the hero (and, through village.ts addOpinion, their friends' and rivals'; plus
// their family here), may cost or bring goods, may touch happiness for a couple of days and adds reputation points on
// three axes (fair / harsh / generous), each with a modest effect (shared COURT). Unheard for LAPSE_DAYS: it lapses
// and both sides hold it against the hero. Rulings (and lapses) are called by the town crier (kind "ruling").
// Saved as `court` (saves.ts); older saves start with an empty court.
import type { JournalEntry } from "@colony/shared/adventure";
import { TICK_RATE, TileType } from "@colony/shared/protocol";
import { COURT, reputationLead, reputationLine, type CourtAxis, type CourtReputation, type CourtView } from "@colony/shared/court";
import { TRAIT_LABEL, VILLAGE, opinionWord } from "@colony/shared/village";
import type { Colonist, Player, ResourceKey } from "./types.js";
import { colonists, players, state } from "./state.js";

import { clanById, clanIdAt, townCentersOfClan, withClan } from "./clans.js";
import { tileIndicesOfAny } from "./chunks.js";
import { crierAnnounce } from "./crier.js";
import { sendEvent } from "./construction.js";
import { isHouseTile } from "./colonists.js";
import { workRoleLabel } from "./work.js";
import { clanZoneSpots } from "./zones.js";
import { partSweethearts, sweetheartOf } from "./romance.js";
import { addBond, addOpinion, bondOf, familyLinks, hash, kinWord, namedVillagers, rivalsOf, tileOf } from "./village.js";

// ---- state ----
export type CaseKind =
  | "boundary" | "granaryTheft" | "ironFirstPick" | "inheritance" | "betrothal" | "brawl" | "debt" | "livestock" | "poacher"
  | "widow" | "tithe" | "wanderer" | "crusadeCall" | "crusadeLetter" | "crusadeRelic"; // the last three: crusade.ts; wanderer: only when the event director sends one (Q6.6)
export const CASE_KINDS: CaseKind[] = ["boundary", "granaryTheft", "ironFirstPick", "inheritance", "betrothal", "brawl", "debt", "livestock", "poacher", "widow", "tithe"];

export interface Dispute {
  id: number;
  clan: number;
  kind: CaseKind;
  day: number;
  a: string;
  aName: string;
  b: string;
  bName: string;
  // The place the case is about (a field, the Barn, a house...), for the journal marker and the crier's Chronicle line.
  place?: { x: number; y: number; label: string };
  // Template data (goods, names of the dead, ...).
  data: Record<string, string | number>;
}
export interface CourtDone {
  id: number;
  clan: number;
  title: string;
  names: string;
  // The ruling's label, or "lapsed" / "dropped".
  outcome: string;
  day: number;
}
interface ClanCourt {
  rep: CourtReputation;
  // The game day the next case is due.
  nextDay: number;
  // Cases heard lately (newest first), so the same kind does not come round every time.
  recent: CaseKind[];
  // Happiness from rulings: points until a game day (inclusive).
  moods: { pts: number; until: number }[];
}
interface Death {
  clan: number;
  name: string;
  day: number;
  home?: { x: number; y: number };
  // The colonist ids of the kin left behind (with the word: child / spouse / sibling / parent / partner).
  kin: [string, string][];
}
const byClan = new Map<number, ClanCourt>();
export const disputes: Dispute[] = [];
const done: CourtDone[] = [];
const deaths: Death[] = [];
let nextId = 1;
// Tests: the roll that picks the case kind (null: a hash of the day and the clan).
let courtRoll: (() => number) | null = null;
export function setCourtRoll(fn: (() => number) | null) {
  courtRoll = fn;
}

function courtOf(clan: number): ClanCourt {
  let c = byClan.get(clan);
  if (!c) {
    c = { rep: { fair: 0, harsh: 0, generous: 0 }, nextDay: gameDay() + intervalFor(clan, gameDay()), recent: [], moods: [] };
    byClan.set(clan, c);
  }
  return c;
}
// 3 or 4 days (stable for a clan and a day).
function intervalFor(clan: number, day: number): number {
  return COURT.INTERVAL_MIN_DAYS + (hash(`court:${clan}:${day}`) % (COURT.INTERVAL_MAX_DAYS - COURT.INTERVAL_MIN_DAYS + 1));
}
const level = (clan: number, a: CourtAxis) => courtOf(clan).rep[a] / COURT.REP_MAX;
export const disputeOf = (clan: number) => disputes.find((d) => d.clan === clan);

// ---- reputation effects (read by other modules) ----
// colonists.ts colonyHappinessParts (in the clan's context): rulings' moods, minus the harsh axis's weight.
export function courtHappiness(clan: number): number {
  const c = byClan.get(clan);
  if (!c) return 0;
  const day = gameDay();
  let pts = 0;
  for (const m of c.moods) if (m.until >= day) pts += m.pts;
  return pts - COURT.HARSH_HAPPINESS * level(clan, "harsh");
}
// colonists.ts applyMoraleCheck: soldiers' desertion chance is multiplied by this.
export function courtDesertionMult(clan: number): number {
  return byClan.has(clan) ? 1 - COURT.HARSH_DESERTION_CUT * level(clan, "harsh") : 1;
}
export function courtReputation(clan: number): CourtReputation {
  return { ...courtOf(clan).rep };
}
// Tests: set a clan's reputation; read its schedule.
export function setCourtReputation(clan: number, rep: Partial<CourtReputation>) {
  Object.assign(courtOf(clan).rep, rep);
}
export function courtNextDay(clan: number): number {
  return courtOf(clan).nextDay;
}

// ---- the colony's real state ----
const BUILDING_WORD: Partial<Record<TileType, string>> = {
  [TileType.FarmPlot]: "farm plot", [TileType.Orchard]: "orchard", [TileType.Pasture]: "cow pasture", [TileType.PigPasture]: "pig pasture",
  [TileType.SheepPen]: "sheep pen", [TileType.ChickenCoop]: "chicken coop", [TileType.LivestockBarn]: "livestock barn", [TileType.PigSty]: "pigsty",
  [TileType.WoolFarm]: "sheep farm", [TileType.Blacksmith]: "smithy", [TileType.HunterHut]: "hunter's hut", [TileType.BarnPost]: "Barn",
  [TileType.ChurchPost]: "Church", [TileType.Tavern]: "Tavern", [TileType.House]: "house", [TileType.BigHouse]: "big house",
  [TileType.HouseLevel2]: "house",
};
const FIELD_TILES = [TileType.FarmPlot, TileType.Orchard];
const HERD_TILES = [TileType.Pasture, TileType.PigPasture, TileType.SheepPen, TileType.ChickenCoop, TileType.LivestockBarn, TileType.PigSty, TileType.WoolFarm];
const TOOL_KINDS = new Set(["farmer", "farmhand", "lumberjack", "ironMiner", "rockMiner", "builder", "forager"]);
interface Spot { x: number; y: number; label: string }
function clanTiles(clan: number, types: TileType[]): Spot[] {
  const W = state.WORLD_TILES_X;
  const out: Spot[] = [];
  for (const i of tileIndicesOfAny(types)) {
    const x = i % W, y = Math.floor(i / W);
    if (clanIdAt(x, y) === clan) out.push({ x, y, label: `the ${BUILDING_WORD[state.tiles[i] as TileType] ?? "building"}` });
  }
  return out;
}
const fieldsOf = (clan: number): Spot[] => [
  ...clanZoneSpots(clan, "growing").map((z) => ({ x: z.x, y: z.y, label: `the field "${z.name}"` })), ...clanTiles(clan, FIELD_TILES),
];
const herdsOf = (clan: number): Spot[] => [
  ...clanZoneSpots(clan, "animal").map((z) => ({ x: z.x, y: z.y, label: `the animal pen "${z.name}"` })), ...clanTiles(clan, HERD_TILES),
];
const homeOf = (c: Colonist) => (c.person!.homeX >= 0 ? { x: c.person!.homeX, y: c.person!.homeY } : tileOf(c));
const nearTo = (at: { x: number; y: number }) => (a: Colonist, b: Colonist) =>
  Math.hypot(homeOf(a).x - at.x, homeOf(a).y - at.y) - Math.hypot(homeOf(b).x - at.x, homeOf(b).y - at.y) || (a.id < b.id ? -1 : 1);
const postIn = (c: Colonist, spots: Spot[]) => c.kind !== "villager" && spots.some((s) => s.x === c.postX && s.y === c.postY);
// The adults who can bring a case: named (village.ts), grown, alive.
export function courtParties(clan: number): Colonist[] {
  return namedVillagers(clan).filter((c) => !c.person!.child && c.hp > 0).sort((a, b) => (a.id < b.id ? -1 : 1));
}
const traitOf = (c: Colonist) => c.person!.village!.trait;
const stockOf = (clan: number, k: ResourceKey) => withClan(clanById(clan), () => state.stock[k] ?? 0);

// ---- the cases ----
export interface Binding { a: Colonist; b: Colonist; place?: Spot; data?: Record<string, string | number> }
export interface Ruling {
  id: string;
  label: string;
  // Base change of each party's opinion of the hero (before traits and reputation).
  a: number;
  b: number;
  rep: Partial<Record<CourtAxis, number>>;
  // The stores: negative = the court pays it out, positive = it comes in.
  goods?: Partial<Record<ResourceKey, number>>;
  // Colony happiness for MOOD_DAYS.
  mood?: number;
  // A church-minded ruling (devout parties and bystanders like it); a firm one (the brave take it better).
  church?: boolean;
  firm?: boolean;
  // Who loses / gains something material (a greedy party feels it more).
  costA?: boolean;
  costB?: boolean;
  giftA?: boolean;
  giftB?: boolean;
  // The two parties' bond changes by this.
  bond?: number;
  // A plain-words extra effect for the hint, and what the crier calls (after "By order of the court, ").
  note?: string;
  cry: string;
  act?: (d: Dispute, a: Colonist, b: Colonist) => void;
}
export interface Template {
  kind: CaseKind;
  title: (d: Dispute) => string;
  theft?: boolean;
  asked?: true; // never by itself: only when postDispute names it
  bind: (clan: number, people: Colonist[], salt: string) => Binding | null;
  ask: (d: Dispute) => string;
  pleas: (d: Dispute) => [string, string];
  rulings: (d: Dispute) => Ruling[];
}
const pick = <T,>(xs: T[], salt: string): T | undefined => (xs.length ? xs[hash(salt) % xs.length] : undefined);
// Someone other than `a` for the other side: a rival first, then by `prefer`, then anyone.
function otherSide(a: Colonist, people: Colonist[], salt: string, prefer?: (c: Colonist) => boolean): Colonist | undefined {
  const rest = people.filter((o) => o.id !== a.id);
  const rival = rivalsOf(a).find((r) => rest.includes(r));
  if (rival) return rival;
  const preferred = prefer ? rest.filter(prefer) : [];
  return pick(preferred.length ? preferred : rest, salt);
}
const FOOD: ResourceKey[] = ["grain", "fruit", "meat"];
const foodFor = (clan: number, qty: number, order: ResourceKey[] = FOOD): ResourceKey => order.find((k) => stockOf(clan, k) >= qty) ?? order[0];
const n = (d: Dispute, k: string) => Number(d.data[k]);
const s = (d: Dispute, k: string) => String(d.data[k]);

const TEMPLATES: Template[] = [
  {
    kind: "boundary",
    title: () => "A field boundary",
    bind(clan, people, salt) {
      const field = pick(fieldsOf(clan), salt + ":field");
      if (!field) return null;
      const farmers = people.filter((c) => c.kind === "farmer" || c.kind === "farmhand" || postIn(c, clanTiles(clan, FIELD_TILES)));
      const near = [...people].sort(nearTo(field));
      const a = farmers.sort(nearTo(field))[0] ?? near[0];
      const b = near.find((c) => c.id !== a.id);
      return b ? { a, b, place: field } : null;
    },
    ask: (d) => `${d.aName} says the marker stones by ${d.place!.label} were moved in the night; ${d.bName} has been ploughing a strip that was never theirs. ${d.bName} swears the stones were always there.`,
    pleas: (d) => [`The marker stones by ${d.place!.label} were moved; ${d.bName} is ploughing a strip that was never theirs.`, 'The stones were always there.'],
    rulings: (d) => [
      { id: "split", label: "Split the disputed strip between them.", a: -2, b: -2, rep: { fair: 10 }, cry: `the strip by ${d.place!.label} is split between ${d.aName} and ${d.bName}` },
      { id: "stones", label: `The old stones stand: the strip is ${d.aName}'s.`, a: 8, b: -8, rep: { fair: 4, harsh: 4 }, firm: true, cry: `the strip by ${d.place!.label} belongs to ${d.aName}; ${d.bName} must keep to their own land` },
      { id: "buy", label: `The strip is ${d.aName}'s; the court pays ${d.bName} 10 gold for it.`, a: 6, b: 6, giftB: true, goods: { gold: -10 }, rep: { generous: 10 }, cry: `the strip by ${d.place!.label} is ${d.aName}'s, and ${d.bName} is paid for it from the lord's purse` },
    ],
  },
  {
    kind: "granaryTheft",
    theft: true,
    title: () => "Theft from the granary",
    bind(clan, people, salt) {
      const store = clanTiles(clan, [TileType.BarnPost])[0];
      const tc = townCentersOfClan(clan)[0];
      const place: Spot | undefined = store ? { ...store, label: "the Barn's granary" } : tc ? { x: tc.x, y: tc.y, label: "the Town Center stores" } : undefined;
      if (!place) return null;
      const a = pick(people, salt + ":a")!;
      const b = otherSide(a, people, salt + ":b", (c) => traitOf(c) === "greedy");
      if (!b) return null;
      const good = foodFor(clan, 6);
      return { a, b, place, data: { good, qty: 6 } };
    },
    ask: (d) => `${d.aName} caught ${d.bName} leaving ${d.place!.label} at dawn with ${n(d, "qty")} ${s(d, "good")} under a cloak. ${d.bName} says the family had nothing to eat.`,
    pleas: (d) => [`I caught ${d.bName} leaving ${d.place!.label} at dawn with ${n(d, "qty")} ${s(d, "good")} under a cloak.`, 'My family had nothing to eat.'],
    rulings: (d) => [
      { id: "stocks", label: `Flog ${d.bName} and set them in the stocks.`, a: 6, b: -15, firm: true, mood: -2, rep: { harsh: 12 }, note: "the village is uneasy for a couple of days", cry: `${d.bName} is flogged and set in the stocks for stealing ${s(d, "good")} from ${d.place!.label}` },
      { id: "work", label: `${d.bName} works it off; what is left goes back (+3 ${s(d, "good")}).`, a: 4, b: -4, costB: true, goods: { [s(d, "good")]: 3 }, rep: { fair: 10 }, cry: `${d.bName} will work off the ${s(d, "good")} taken from ${d.place!.label}` },
      { id: "forgive", label: `${d.bName} was hungry: forgive them and give them ${n(d, "qty")} ${s(d, "good")}.`, a: -8, b: 10, giftB: true, goods: { [s(d, "good")]: -n(d, "qty") }, rep: { generous: 10 }, cry: `${d.bName} is forgiven for want, and given ${s(d, "good")} from the stores` },
    ],
  },
  {
    kind: "ironFirstPick",
    title: () => "The smith wants first pick of the iron",
    bind(clan, people, salt) {
      const smithies = clanTiles(clan, [TileType.Blacksmith]);
      const smithy = smithies[0];
      if (!smithy) return null;
      const a = people.find((c) => postIn(c, smithies)) ?? [...people].sort(nearTo(smithy))[0];
      const b = pick(people.filter((c) => c.id !== a.id && TOOL_KINDS.has(c.kind)), salt + ":b") ?? otherSide(a, people, salt + ":b");
      return b ? { a, b, place: smithy, data: { iron: stockOf(clan, "iron") } } : null;
    },
    ask: (d) => `${d.aName} wants first pick of every bar of iron for ${d.place!.label}: "Good tools need good iron." ${d.bName} says the workers who use the tools should choose, and they are tired of waiting.`,
    pleas: (d) => [`I ask first pick of the iron for ${d.place!.label}. Good tools need good iron.`, 'We who use the tools should choose; we are tired of waiting.'],
    rulings: (d) => [
      { id: "smith", label: `The smith has first pick of the iron.`, a: 8, b: -6, rep: { fair: 4, harsh: 2 }, firm: true, cry: `${d.aName} of ${d.place!.label} has first pick of the colony's iron` },
      { id: "turns", label: "They take turns, week by week.", a: -3, b: 3, rep: { fair: 10 }, cry: `the iron is shared by turns between the smithy and the workers` },
      { id: "give", label: `Give ${d.bName} 3 iron from the stores for their own tools.`, a: 2, b: 8, giftB: true, goods: { iron: -3 }, rep: { generous: 10 }, cry: `${d.bName} is given iron from the stores for their own tools` },
    ],
  },
  {
    kind: "inheritance",
    title: (d) => `${s(d, "dead")}'s inheritance`,
    bind(clan, people, salt) {
      for (const dth of deaths.filter((x) => x.clan === clan && gameDay() - x.day <= COURT.DEATH_DAYS)) {
        const kin = dth.kin.map(([id, rel]) => [people.find((c) => c.id === id), rel] as const).filter((x): x is readonly [Colonist, string] => !!x[0]);
        if (!kin.length) continue;
        const order = ["child", "spouse", "partner", "sibling", "parent"];
        kin.sort((x, y) => order.indexOf(x[1]) - order.indexOf(y[1]));
        const [a, aRel] = kin[0];
        const b = kin[1]?.[0] ?? (dth.home ? people.find((c) => c.id !== a.id && c.person!.homeX === dth.home!.x && c.person!.homeY === dth.home!.y) : undefined)
          ?? otherSide(a, people, salt + ":b");
        if (!b) continue;
        const bRel = kin.find((k) => k[0] === b)?.[1] ?? "housemate";
        const place = dth.home ? { ...dth.home, label: `${dth.name}'s house` } : undefined;
        return { a, b, ...(place ? { place } : {}), data: { dead: dth.name, aRel, bRel } };
      }
      return null;
    },
    ask: (d) => `${s(d, "dead")} is dead, and ${d.aName} (their ${s(d, "aRel")}) and ${d.bName} (${s(d, "bRel") === "housemate" ? "who shared their roof" : `their ${s(d, "bRel")}`}) both claim what was left: the bed, the tools, the savings under the floor.`,
    pleas: (d) => [`As ${s(d, "dead")}'s ${s(d, "aRel")}, I claim what was left.`, s(d, "bRel") === "housemate" ? `I shared ${s(d, "dead")}'s roof and claim what was left.` : `As ${s(d, "dead")}'s ${s(d, "bRel")}, I claim what was left.`],
    rulings: (d) => [
      { id: "heir", label: `${d.aName} inherits all of ${s(d, "dead")}'s things.`, a: 8, b: -6, costB: true, rep: { fair: 6 }, cry: `${d.aName} is ${s(d, "dead")}'s heir` },
      { id: "split", label: `Split ${s(d, "dead")}'s things evenly between them.`, a: 2, b: 4, rep: { fair: 10 }, cry: `${s(d, "dead")}'s things are shared evenly between ${d.aName} and ${d.bName}` },
      { id: "church", label: `${s(d, "dead")}'s things go to the Church, for the poor.`, a: -6, b: -6, costA: true, costB: true, church: true, mood: 1, rep: { generous: 8 }, note: "the poor are fed: the village is a little happier", cry: `${s(d, "dead")}'s goods are given to the Church for the poor` },
    ],
  },
  {
    kind: "betrothal",
    title: () => "A broken betrothal",
    bind(_clan, people, salt) {
      const pairs = people.map((c) => [c, sweetheartOf(c)] as const).filter((x): x is readonly [Colonist, Colonist] => !!x[1] && people.includes(x[1]) && x[0].id < x[1].id);
      const pair = pick(pairs, salt + ":pair");
      if (!pair) return null;
      // The side whose family objects is b (the one with kin, when only one has).
      const kinOf = (x: Colonist, y: Colonist) => familyLinks(x).find((k) => k.id !== y.id);
      const [a, b] = !kinOf(pair[1], pair[0]) && kinOf(pair[0], pair[1]) ? [pair[1], pair[0]] : pair;
      const objector = kinOf(b, a)?.name ?? "";
      return { a, b, data: { objector } };
    },
    ask: (d) => `${s(d, "objector") ? `${s(d, "objector")}, ${d.bName}'s kin,` : `${d.bName}'s family`} want the match with ${d.aName} broken off. ${d.aName} asks the court to hold ${d.bName} to their promise; ${d.bName} wavers.`,
    pleas: (d) => [`I ask the court to hold ${d.bName} to their promise.`, 'My family wants the match broken off, and I waver.'],
    rulings: (d) => [
      { id: "hold", label: "Hold them to their word: the match stands, blessed by the Church.", a: 8, b: 2, bond: 10, church: true, rep: { fair: 4, harsh: 4 }, cry: `the promise between ${d.aName} and ${d.bName} stands` },
      { id: "release", label: "Release them: the betrothal is broken.", a: -10, b: 2, rep: { fair: 8 }, note: "they are no longer sweethearts", cry: `${d.aName} and ${d.bName} are released from their promise`,
        act: (_d, a, b) => {
          if (a.person!.village!.sweetheart === b.id) partSweethearts(a, b, " by order of the court");
        } },
      { id: "dowry", label: "Pay the family 15 gold so the match stands.", a: 8, b: 8, giftA: true, giftB: true, bond: 10, goods: { gold: -15 }, rep: { generous: 10 }, cry: `the lord pays a dowry so that ${d.aName} and ${d.bName} may marry` },
    ],
  },
  {
    kind: "brawl",
    title: () => "A brawl between rivals",
    bind(clan, people, salt) {
      const pairs: [Colonist, Colonist][] = [];
      for (const c of people) for (const r of rivalsOf(c)) if (c.id < r.id && people.includes(r)) pairs.push([c, r]);
      const pair = pick(pairs, salt + ":pair");
      if (!pair) return null;
      const tavern = clanTiles(clan, [TileType.Tavern])[0];
      return { a: pair[0], b: pair[1], place: tavern ? { ...tavern, label: "the Tavern" } : { ...homeOf(pair[0]), label: `${pair[0].person!.name}'s door` }, data: { food: foodFor(clan, 3, ["meat", "fruit", "grain"]) } };
    },
    ask: (d) => `${d.aName} and ${d.bName}, who never could stand each other, came to blows outside ${d.place!.label}. Each says the other struck first; both have the bruises to show for it.`,
    pleas: (d) => [`${d.bName} struck first. These bruises show it.`, `${d.aName} struck first. These bruises show it.`],
    rulings: (d) => [
      { id: "stocks", label: "Both go in the stocks for a day.", a: -6, b: -6, firm: true, rep: { harsh: 10 }, cry: `${d.aName} and ${d.bName} are set in the stocks for brawling` },
      { id: "meal", label: `They shake hands over a shared meal (3 ${s(d, "food")}).`, a: 3, b: 3, bond: 20, goods: { [s(d, "food")]: -3 }, rep: { generous: 8 }, note: "they may yet make peace", cry: `${d.aName} and ${d.bName} are to share a meal and shake hands` },
      { id: "blame", label: `${d.bName} struck first: ${d.bName} does ${d.aName}'s work for three days.`, a: 6, b: -8, costB: true, rep: { fair: 8, harsh: 2 }, cry: `${d.bName} is found to have struck first and owes ${d.aName} three days' work` },
    ],
  },
  {
    kind: "debt",
    title: () => "An unpaid debt",
    bind(clan, people, salt) {
      const a = pick(people.filter((c) => traitOf(c) === "greedy"), salt + ":a") ?? pick(people, salt + ":a")!;
      const b = otherSide(a, people, salt + ":b");
      if (!b) return null;
      const tools = stockOf(clan, "tools") >= 2;
      return { a, b, data: { good: tools ? "tools" : "grain", qty: tools ? 2 : 8 } };
    },
    ask: (d) => `${d.aName} lent ${d.bName} ${n(d, "qty")} ${s(d, "good")} before the last moon and has not seen them since. ${d.bName} says it was a gift between neighbours.`,
    pleas: (d) => [`I lent ${d.bName} ${n(d, "qty")} ${s(d, "good")} before the last moon and have not seen them since.`, 'It was a gift between neighbours.'],
    rulings: (d) => [
      { id: "repay", label: `${d.bName} repays in full, out of their own share.`, a: 6, b: -6, costB: true, rep: { fair: 8 }, cry: `${d.bName} must repay ${d.aName} in full` },
      { id: "forgive", label: `Forgive the debt; the court repays ${d.aName} (${n(d, "qty")} ${s(d, "good")} from the stores).`, a: 6, b: 6, giftA: true, goods: { [s(d, "good")]: -n(d, "qty") }, rep: { generous: 10 }, cry: `${d.bName}'s debt is forgiven and ${d.aName} repaid from the stores` },
      { id: "stocks", label: `${d.bName} sits in the stocks until it is paid.`, a: 4, b: -12, firm: true, rep: { harsh: 10 }, cry: `${d.bName} is set in the stocks until the debt to ${d.aName} is paid` },
    ],
  },
  {
    kind: "livestock",
    title: () => "Livestock in the crops",
    bind(clan, people, salt) {
      const field = pick(fieldsOf(clan), salt + ":field");
      const herd = pick(herdsOf(clan), salt + ":herd");
      if (!field || !herd) return null;
      // The farmer: a field worker (else whoever lives nearest the field) who does not keep the beasts.
      const herders = people.filter((c) => postIn(c, clanTiles(clan, HERD_TILES)));
      const crop = people.filter((c) => !herders.includes(c)).sort(nearTo(field));
      const a = crop.find((c) => postIn(c, clanTiles(clan, FIELD_TILES))) ?? crop[0];
      if (!a) return null;
      const b = herders.find((c) => c.id !== a.id) ?? [...people].filter((c) => c.id !== a.id).sort(nearTo(herd))[0];
      return b ? { a, b, place: field, data: { herd: herd.label } } : null;
    },
    ask: (d) => `Beasts from ${s(d, "herd")} broke out and trampled ${d.place!.label}. ${d.aName} wants the loss made good; ${d.bName} says the fence was never theirs to mend.`,
    pleas: (d) => [`Beasts from ${s(d, "herd")} trampled ${d.place!.label}; I ask that the loss be made good.`, 'That fence was never mine to mend.'],
    rulings: (d) => [
      { id: "pay", label: `${d.bName} makes good the loss from their own share.`, a: 6, b: -6, costB: true, rep: { fair: 8 }, cry: `${d.bName} must make good ${d.aName}'s trampled crop` },
      { id: "fence", label: "The court builds a proper fence (6 wood).", a: 4, b: 4, goods: { wood: -6 }, rep: { generous: 6, fair: 4 }, cry: `the court will fence ${s(d, "herd")} at the colony's cost` },
      { id: "seize", label: "Seize a beast for the colony (+4 meat to the stores).", a: 3, b: -12, costB: true, firm: true, goods: { meat: 4 }, rep: { harsh: 10 }, cry: `a beast of ${s(d, "herd")} is seized for the colony's larder` },
    ],
  },
  {
    kind: "poacher",
    theft: true,
    title: () => "A poacher",
    bind(clan, people, salt) {
      const hut = clanTiles(clan, [TileType.HunterHut])[0];
      const a = people.find((c) => c.kind === "hunter") ?? pick(people, salt + ":a")!;
      const b = otherSide(a, people, salt + ":b", (c) => traitOf(c) === "greedy" || traitOf(c) === "brave");
      if (!b) return null;
      const tc = townCentersOfClan(clan)[0];
      const place = hut ? { ...hut } : tc ? { x: tc.x, y: tc.y, label: "the lord's woods" } : undefined;
      return { a, b, ...(place ? { place } : {}), data: { game: pick(["a deer", "two hares", "a boar"], salt + ":game")! } };
    },
    ask: (d) => `${d.aName} found ${d.bName} with ${s(d, "game")} taken in the lord's woods without leave. ${d.bName} says the beasts were eating the crops and somebody had to.`,
    pleas: (d) => [`I found ${d.bName} with ${s(d, "game")} taken in the lord's woods without leave.`, 'The beasts were eating the crops; somebody had to act.'],
    rulings: (d) => [
      { id: "fine", label: `Fine ${d.bName}: the game goes to the stores (+3 meat).`, a: 4, b: -8, costB: true, goods: { meat: 3 }, rep: { fair: 6, harsh: 4 }, cry: `${d.bName} is fined for poaching; the game goes to the colony's larder` },
      { id: "banish", label: `Banish ${d.bName} from the hunt and set them in the stocks.`, a: 4, b: -14, firm: true, mood: -1, rep: { harsh: 12 }, note: "the village is uneasy", cry: `${d.bName} is banished from the hunt and set in the stocks for poaching` },
      { id: "licence", label: `Let ${d.bName} hunt for the poor, with your leave.`, a: -6, b: 10, mood: 1, rep: { generous: 8 }, note: "the poor eat better: the village is a little happier", cry: `${d.bName} may hunt the lord's woods to feed the poor` },
    ],
  },
  {
    kind: "wanderer",
    asked: true,
    title: (d) => `${s(d, "name")} asks to join`,
    bind(clan, people, salt) {
      if (!withClan(clanById(clan), () => roomForNewcomer())) return null;
      const a = pick(people, salt + ":a")!, b = otherSide(a, people, salt + ":b", (c) => traitOf(c) === "greedy");
      return b ? { a, b, data: { name: newPerson("immigrant").name, from: pick(["a burned farm", "a war in the east", "a lord who paid nobody", "a hungry valley"], salt + ":from")! } } : null;
    },
    ask: (d) => `${s(d, "name")} came to the gate out of ${s(d, "from")} and asks to join you. ${d.aName} speaks for them: another pair of hands. ${d.bName} says there are mouths enough.`,
    pleas: (d) => [`${s(d, "name")} has walked from ${s(d, "from")}. We can use another pair of hands.`, "We have mouths enough to feed already."],
    rulings: (d) => [
      { id: "join", label: `${s(d, "name")} may stay.`, a: 6, b: -4, rep: { generous: 6 }, note: "a new villager", cry: `${s(d, "name")} is one of us now`,
        act: (q) => void withClan(clanById(q.clan), () => welcomeImmigrant(undefined, "", String(q.data.name))) },
      { id: "feed", label: "Give them bread for the road (4 grain).", a: 2, b: 2, goods: { grain: -4 }, rep: { generous: 4, fair: 2 }, cry: `${s(d, "name")} goes on with bread in the bag` },
      { id: "away", label: "Send them on.", a: -6, b: 4, firm: true, rep: { harsh: 6 }, cry: `${s(d, "name")} is turned away at the gate` },
    ],
  },
  {
    kind: "widow",
    title: (d) => `${d.aName}'s house`,
    bind(clan, people, salt) {
      const day = gameDay();
      const recentSpouse = new Set(deaths.filter((x) => x.clan === clan && day - x.day <= COURT.WIDOW_DAYS).flatMap((x) => x.kin.filter((k) => k[1] === "spouse" || k[1] === "partner").map((k) => k[0])));
      const housed = (c: Colonist) => c.person!.homeX >= 0 && isHouseTile(state.tiles[c.person!.homeY * state.WORLD_TILES_X + c.person!.homeX] as TileType);
      const widows = people.filter((c) => housed(c) && (recentSpouse.has(c.id) || (c.person!.village!.widowedDay !== undefined && day - c.person!.village!.widowedDay! <= COURT.WIDOW_DAYS)));
      const a = pick(widows, salt + ":a");
      if (!a) return null;
      const parents = new Set<string>();
      for (const c of colonists.values()) if (c.person?.child && (c.clan ?? 0) === clan) for (const id of c.person.parents ?? []) parents.add(id);
      const b = pick(people.filter((c) => c.id !== a.id && parents.has(c.id) && !kinWord(a, c)), salt + ":b") ?? otherSide(a, people, salt + ":b");
      if (!b) return null;
      return { a, b, place: { ...homeOf(a), label: `${a.person!.name}'s house` } };
    },
    ask: (d) => `${d.aName} was widowed and now lives alone in a house built for a family. ${d.bName}, with children and no room, asks the court to give the house to those who need it.`,
    pleas: () => ['I was widowed and now live alone in a house built for a family.', 'I have children and no room; I ask that the house go to those who need it.'],
    rulings: (d) => [
      { id: "keep", label: `${d.aName} keeps the house.`, a: 10, b: -6, rep: { fair: 6, generous: 2 }, cry: `${d.aName} the widow keeps their house` },
      { id: "give", label: `The house goes to ${d.bName}'s family; ${d.aName} lodges in the hall.`, a: -12, b: 8, costA: true, firm: true, rep: { harsh: 8 }, cry: `${d.aName}'s house is given to ${d.bName}'s family` },
      { id: "share", label: "They share it; the court adds a room (10 wood).", a: 5, b: 5, goods: { wood: -10 }, rep: { generous: 8, fair: 2 }, cry: `the court will add a room to ${d.aName}'s house, to be shared with ${d.bName}'s family` },
    ],
  },
  {
    kind: "tithe",
    title: () => "The Church's tithe",
    bind(clan, people, salt) {
      const church = clanTiles(clan, [TileType.ChurchPost])[0];
      if (!church) return null;
      const a = pick(people.filter((c) => traitOf(c) === "devout"), salt + ":a");
      if (!a) return null;
      const b = pick(people.filter((c) => c.id !== a.id && traitOf(c) === "greedy"), salt + ":b") ?? otherSide(a, people, salt + ":b", (c) => traitOf(c) !== "devout");
      return b ? { a, b, place: church, data: { food: foodFor(clan, 6) } } : null;
    },
    ask: (d) => `${d.aName} says ${d.place!.label} is owed a tithe of the harvest, as in the old country. ${d.bName} says not one ${s(d, "food")} sack more leaves their hands.`,
    pleas: (d) => [`${d.place!.label} is owed a tithe of the harvest, as in the old country.`, `Not one ${s(d, "food")} sack more leaves my hands.`],
    rulings: (d) => [
      { id: "tithe", label: `A tithe: 6 ${s(d, "food")} from the stores to the Church.`, a: 8, b: -6, costB: true, church: true, goods: { [s(d, "food")]: -6 }, rep: { harsh: 4, fair: 4 }, cry: `a tithe of the harvest is owed to ${d.place!.label}` },
      { id: "none", label: "No tithe: what is harvested stays with the colony.", a: -8, b: 6, rep: { fair: 6 }, cry: `no tithe is owed to the Church` },
      { id: "purse", label: "You pay the tithe from your own purse (10 gold).", a: 6, b: 4, church: true, goods: { gold: -10 }, rep: { generous: 10 }, cry: `the lord pays the Church's tithe from their own purse` },
    ],
  },
];
const TEMPLATE_BY_KIND = new Map(TEMPLATES.map((t) => [t.kind, t]));
// Other files' cases (crusade.ts), heard like the rest.
export function addCases(more: Template[]) {
  for (const t of more) { TEMPLATES.push(t); TEMPLATE_BY_KIND.set(t.kind, t); }
}
// Happiness for MOOD_DAYS from something that is no ruling.
export const clanMood = (clan: number, pts: number) => void courtOf(clan).moods.push({ pts, until: gameDay() + COURT.MOOD_DAYS - 1 });
export const caseTitle = (d: Dispute) => TEMPLATE_BY_KIND.get(d.kind)!.title(d);
export function rulingsOf(d: Dispute): Ruling[] {
  return TEMPLATE_BY_KIND.get(d.kind)!.rulings(d);
}

// ---- posting a case ----
// The cases the colony's state allows now, each with its weight: a theft case less likely under a harsh reputation,
// a kind heard in the last two cases less likely again.
function caseOptions(clan: number, people: Colonist[], salt: string, kind?: CaseKind): { t: Template; bound: Binding; w: number }[] {
  const c = courtOf(clan);
  const options: { t: Template; bound: Binding; w: number }[] = [];
  for (const t of TEMPLATES) {
    if (t.asked && kind !== t.kind) continue;
    if (kind && t.kind !== kind) continue;
    const bound = t.bind(clan, people, `${salt}:${t.kind}`);
    if (!bound || bound.a.id === bound.b.id) continue;
    let w = 1;
    if (t.theft) w *= 1 - COURT.HARSH_THEFT_CUT * level(clan, "harsh");
    if (c.recent.includes(t.kind)) w *= 0.25;
    options.push({ t, bound, w });
  }
  return options;
}
// Tests / the doc: the kinds possible for `clan` now and their weights.
export function courtCaseWeights(clan: number): { kind: CaseKind; w: number }[] {
  return caseOptions(clan, courtParties(clan), `${clan}:${nextId}:${gameDay()}`).map((o) => ({ kind: o.t.kind, w: o.w }));
}
// Tests / the clock: build one case for `clan` (kind optional). Returns it or why not.
export function postDispute(clan: number, kind?: CaseKind): Dispute | string {
  if (disputeOf(clan)) return "A case is already waiting";
  if (!townCentersOfClan(clan).length) return "No hall to hold court in";
  const people = courtParties(clan);
  if (people.length < COURT.MIN_PARTIES) return "Too few villagers";
  const id = nextId;
  const salt = `${clan}:${id}:${gameDay()}`;
  const c = courtOf(clan);
  const options = caseOptions(clan, people, salt, kind);
  if (!options.length) return "No case fits the colony";
  const total = options.reduce((x, o) => x + o.w, 0);
  let r = (courtRoll ? courtRoll() : (hash(`courtroll:${salt}`) % 10000) / 10000) * total;
  let chosen = options[options.length - 1];
  for (const o of options) if ((r -= o.w) < 0) {
    chosen = o;
    break;
  }
  const { t, bound } = chosen;
  nextId++;
  const d: Dispute = {
    id, clan, kind: t.kind, day: gameDay(), a: bound.a.id, aName: bound.a.person!.name, b: bound.b.id, bName: bound.b.person!.name,
    ...(bound.place ? { place: { x: bound.place.x, y: bound.place.y, label: bound.place.label } } : {}), data: { ...(bound.data ?? {}) },
  };
  disputes.push(d);
  c.recent.unshift(t.kind);
  c.recent.length = Math.min(c.recent.length, 2);
  toClan(clan, `A case for your court: ${caseTitle(d)} (${d.aName} and ${d.bName}). Rule from the high seat in your hall within ${COURT.LAPSE_DAYS} days.`);
  return d;
}
function toClan(clan: number, text: string) {
  for (const p of players.values()) if ((p.clan ?? 0) === clan) sendEvent(p, "milestone", text);
}
function close(d: Dispute, outcome: string) {
  const i = disputes.indexOf(d);
  if (i >= 0) disputes.splice(i, 1);
  done.unshift({ id: d.id, clan: d.clan, title: caseTitle(d), names: `${d.aName} and ${d.bName}`, outcome, day: gameDay() });
  done.length = Math.min(done.length, COURT.DONE_KEPT * 4);
}

// ---- effects ----
export interface RulingEffects {
  a: number;
  b: number;
  goods: Partial<Record<ResourceKey, number>>;
  mood: number;
  rep: Partial<Record<CourtAxis, number>>;
  devoutBystander: number;
  bond: number;
  // Trait notes for the hint ("Bram is greedy: paying stings").
  notes: string[];
}
// What a ruling would do now (the hint shows it; courtRule applies it): traits, then reputation.
export function rulingEffects(d: Dispute, r: Ruling): RulingEffects {
  const a = colonists.get(d.a), b = colonists.get(d.b);
  const fairL = level(d.clan, "fair"), genL = level(d.clan, "generous");
  const notes: string[] = [];
  const party = (c: Colonist | undefined, base: number, cost?: boolean, gift?: boolean): number => {
    if (!c?.person?.village) return 0;
    const t = c.person.village.trait, name = c.person.name;
    let v = base;
    if (v < 0) {
      if (t === "greedy" && cost) (v *= COURT.GREEDY_LOSS_MULT), notes.push(`${name} is greedy: the loss stings more`);
      if (t === "brave" && r.firm) (v *= COURT.BRAVE_FIRM_MULT), notes.push(`${name} is brave: respects a firm hand`);
      v *= 1 - COURT.FAIR_GRUMBLE_CUT * fairL;
    } else if (v > 0) {
      if (t === "greedy" && gift) (v *= COURT.GREEDY_GAIN_MULT), notes.push(`${name} is greedy: glad of the gain`);
      v *= 1 + COURT.GENEROUS_OPINION_BONUS * genL;
    }
    if (t === "devout" && r.church) (v += COURT.DEVOUT_CHURCH_PARTY), notes.push(`${name} is devout: glad of the Church's part`);
    return Math.round(v);
  };
  const goods: Partial<Record<ResourceKey, number>> = {};
  for (const [k, q] of Object.entries(r.goods ?? {}) as [ResourceKey, number][]) goods[k] = q < 0 ? -Math.ceil(-q * (1 + COURT.GENEROUS_COST_BONUS * genL)) : q;
  const gossip = [a, b].some((c) => c?.person?.village?.trait === "gossip");
  if (gossip) notes.push("a gossip will spread word of it");
  const rep: Partial<Record<CourtAxis, number>> = {};
  for (const [k, q] of Object.entries(r.rep) as [CourtAxis, number][]) rep[k] = Math.round(q * (gossip ? COURT.GOSSIP_REP_MULT : 1));
  return {
    a: party(a, r.a, r.costA, r.giftA), b: party(b, r.b, r.costB, r.giftB), goods, mood: r.mood ?? 0, rep,
    devoutBystander: r.church ? COURT.DEVOUT_CHURCH_BYSTANDER : 0, bond: r.bond ?? 0, notes: Array.from(new Set(notes)),
  };
}
const feel = (v: number) => (v >= 10 ? "delighted" : v >= 5 ? "pleased" : v >= 2 ? "content" : v > -2 ? "unmoved" : v > -5 ? "unhappy" : v > -10 ? "angry" : "furious");
const GOOD_WORD: Partial<Record<ResourceKey, string>> = { luxuryItems: "luxuries", alcohol: "ale" };
const goodWord = (k: ResourceKey) => GOOD_WORD[k] ?? k;
// Why a ruling can't be given now ("" = it can).
function rulingBlock(d: Dispute, e: RulingEffects): string {
  for (const [k, q] of Object.entries(e.goods) as [ResourceKey, number][]) if (q < 0 && stockOf(d.clan, k) < -q) return `The stores lack ${-q} ${goodWord(k)}`;
  return "";
}
// The ruling's foreseeable effects in plain words.
export function rulingHint(d: Dispute, r: Ruling): string {
  const e = rulingEffects(d, r);
  const parts = [`${d.aName} ${feel(e.a)}, ${d.bName} ${feel(e.b)}`];
  const pay = Object.entries(e.goods).filter(([, q]) => q! < 0).map(([k, q]) => `${-q!} ${goodWord(k as ResourceKey)}`);
  const get = Object.entries(e.goods).filter(([, q]) => q! > 0).map(([k, q]) => `${q} ${goodWord(k as ResourceKey)}`);
  if (pay.length) parts.push(`costs ${pay.join(" and ")} from the stores`);
  if (get.length) parts.push(`brings ${get.join(" and ")} to the stores`);
  if (r.note) parts.push(r.note);
  else if (e.mood > 0) parts.push("the village is a little happier");
  else if (e.mood < 0) parts.push("the village is uneasy");
  if (e.devoutBystander) parts.push("the devout approve");
  const axes = (Object.keys(e.rep) as CourtAxis[]).sort((x, y) => (e.rep[y] ?? 0) - (e.rep[x] ?? 0));
  if (axes.length) parts.push(`you will be thought ${axes.map((x) => x).join(" and ")}`);
  return parts.join("; ") + "." + (e.notes.length ? ` (${e.notes.join("; ")}.)` : "");
}

// ---- ruling ----
// The hero gives ruling `rulingId` on case `id` (from the high seat). Returns the outcome text for the dialogue.
export function courtRule(p: Player, id: number, rulingId: string): string {
  const clan = p.clan ?? 0;
  const d = disputes.find((x) => x.id === id && x.clan === clan);
  if (!d) return "That case is no longer before the court.";
  const a = colonists.get(d.a), b = colonists.get(d.b);
  if (!a?.person?.village || !b?.person?.village || a.hp <= 0 || b.hp <= 0) {
    close(d, "dropped");
    return "One of the parties is gone; the case is dropped.";
  }
  const r = rulingsOf(d).find((x) => x.id === rulingId);
  if (!r) return "There is no such ruling.";
  const e = rulingEffects(d, r);
  const why = rulingBlock(d, e);
  if (why) return why + ".";
  withClan(clanById(clan), () => {
    for (const [k, q] of Object.entries(e.goods) as [ResourceKey, number][]) state.stock[k] = (state.stock[k] ?? 0) + q;
  });
  const title = caseTitle(d).toLowerCase();
  const reason = (v: number) => (v > 0 ? `you ruled for them (${title})` : `you ruled against them (${title})`);
  const applied = { a: addOpinion(a, e.a, reason(e.a)), b: addOpinion(b, e.b, reason(e.b)) };
  // Family of each side feel part of it (no further spread; friends and rivals heard it through addOpinion).
  for (const [c, v] of [[a, applied.a], [b, applied.b]] as const) {
    const share = Math.round(v * COURT.KIN_SHARE);
    if (!share) continue;
    for (const k of familyLinks(c)) {
      const kin = colonists.get(k.id);
      if (kin && kin.id !== a.id && kin.id !== b.id) addOpinion(kin, share, `your ruling ${v > 0 ? "for" : "against"} their ${kinWord(kin, c) ?? "kin"} ${c.person!.name}`, true);
    }
  }
  if (e.devoutBystander) {
    for (const c of namedVillagers(clan)) if (c !== a && c !== b && c.person!.village!.trait === "devout") addOpinion(c, e.devoutBystander, "your ruling honoured the Church", true);
  }
  if (e.bond) addBond(a, b, e.bond);
  const ct = courtOf(clan);
  if (e.mood) ct.moods.push({ pts: e.mood, until: gameDay() + COURT.MOOD_DAYS - 1 });
  for (const [k, q] of Object.entries(e.rep) as [CourtAxis, number][]) ct.rep[k] = Math.min(COURT.REP_MAX, ct.rep[k] + q);
  r.act?.(d, a, b);
  close(d, r.label);
  crierAnnounce(clan, "ruling", `By order of the court, ${r.cry}`, { key: `ruling:${d.id}`, ...(d.place ? { at: { x: d.place.x, y: d.place.y } } : {}) });
  const word = (c: Colonist) => opinionWord(c.person!.village!.opinion);
  const fmt = (v: number) => (v > 0 ? `+${v}` : `${v}`);
  return `You rule: ${r.label}\n${d.aName}: ${fmt(applied.a)} (now ${word(a)}). ${d.bName}: ${fmt(applied.b)} (now ${word(b)}).\n${reputationLine(ct.rep)}`;
}

// A case unheard for LAPSE_DAYS: both sides resent being ignored (a gossip more).
function lapse(d: Dispute) {
  for (const id of [d.a, d.b]) {
    const c = colonists.get(id);
    if (!c?.person?.village) continue;
    addOpinion(c, COURT.LAPSE_OPINION * (c.person.village.trait === "gossip" ? COURT.GOSSIP_LAPSE_MULT : 1), "you never heard their case");
  }
  close(d, "lapsed");
  crierAnnounce(d.clan, "ruling", `The court did not sit: ${d.aName} and ${d.bName}'s quarrel (${caseTitle(d).toLowerCase()}) goes unheard`, { key: `lapse:${d.id}` });
  toClan(d.clan, `${d.aName} and ${d.bName} gave up waiting for your ruling`);
}

// ---- clock ----
// Once a second (sim.ts): lapses, parties gone, new cases when due (per clan with a hero).
export function updateCourt() {
  if (state.cycleTick % TICK_RATE !== 0) return;
  const day = gameDay();
  for (const d of [...disputes]) {
    const a = colonists.get(d.a), b = colonists.get(d.b);
    if (!a || !b || a.hp <= 0 || b.hp <= 0) close(d, "dropped");
    else if (day >= d.day + COURT.LAPSE_DAYS) lapse(d);
  }
  const clans = new Set(Array.from(players.values()).map((p) => p.clan ?? 0));
  for (const clan of clans) {
    const c = courtOf(clan);
    if (day < c.nextDay || disputeOf(clan)) continue;
    const r = postDispute(clan);
    c.nextDay = day + (typeof r === "string" ? COURT.RETRY_DAYS : intervalFor(clan, day));
  }
}
// Dawn (sim.ts): reputation fades; old moods and deaths are forgotten.
export function courtDawn() {
  const day = gameDay();
  for (const c of byClan.values()) {
    for (const a of Object.keys(c.rep) as CourtAxis[]) c.rep[a] = Math.max(0, c.rep[a] - COURT.REP_DECAY_PER_DAY);
    c.moods = c.moods.filter((m) => m.until >= day);
  }
  for (let i = deaths.length - 1; i >= 0; i--) if (day - deaths[i].day > Math.max(COURT.DEATH_DAYS, COURT.WIDOW_DAYS)) deaths.splice(i, 1);
}
// village.ts noteVillagerDeath: remember who they left behind (an inheritance / a widow's case).
export function noteCourtDeath(dead: Colonist) {
  if (!dead.person) return;
  const clan = dead.clan ?? 0;
  const kin: [string, string][] = [];
  for (const c of namedVillagers(clan)) {
    if (c.id === dead.id || c.person!.child) continue;
    const rel = kinWord(c, dead);
    if (rel) kin.push([c.id, rel]);
  }
  const p = dead.person;
  deaths.push({ clan, name: p.name, day: gameDay(), ...(p.homeX >= 0 ? { home: { x: p.homeX, y: p.homeY } } : {}), kin });
  if (deaths.length > 16) deaths.splice(0, deaths.length - 16);
}

// ---- views ----
function partyLine(c: Colonist | undefined, name: string, other: Colonist | undefined): string {
  const m = c?.person?.village;
  if (!c || !m) return `${name} (gone)`;
  const ties: string[] = [];
  if (other) {
    const kin = kinWord(c, other);
    if (kin) ties.push(`${other.person!.name}'s ${kin === "parent" ? "parent" : kin === "child" ? "child" : kin}`);
    else if (m.sweetheart === other.id) ties.push(`${other.person!.name}'s sweetheart`);
    else if (bondOf(c, other.id) >= VILLAGE.FRIEND_AT) ties.push(`a friend of ${other.person!.name}`);
    else if (bondOf(c, other.id) <= VILLAGE.RIVAL_AT) ties.push(`a rival of ${other.person!.name}`);
  }
  const job = workRoleLabel(c).split(" at ")[0].toLowerCase();
  return `${name}: ${job}, ${TRAIT_LABEL[m.trait].toLowerCase()}, ${opinionWord(m.opinion).toLowerCase()} toward you (${m.opinion > 0 ? "+" : ""}${m.opinion})${ties.length ? `; ${ties.join(", ")}` : ""}`;
}
const daysLeft = (d: Dispute) => d.day + COURT.LAPSE_DAYS - gameDay();
export interface CourtSeatChoice { label: string; op: string; arg: string; disabled?: string; hint?: string }
// The high seat's dialogue (furniture.ts): the waiting case with its parties and rulings, or the court's standing.
export function courtSeat(p: Player): { text: string; choices: CourtSeatChoice[]; narration?:Narration } {
  const clan = p.clan ?? 0;
  const ct = courtOf(clan);
  const d = disputeOf(clan);
  const rep = `Your reputation: ${reputationLine(ct.rep)}`;
  if (!d) {
    const left = Math.max(0, ct.nextDay - gameDay());
    return { text: `No one waits to be heard. ${left <= 0 ? "A case may come before you any time now." : `The next case is due in about ${left} day${left === 1 ? "" : "s"}.`}\n\n${rep}`, choices: [] };
  }
  const a = colonists.get(d.a), b = colonists.get(d.b);
  const left = daysLeft(d);
  const text = `${caseTitle(d)}\n${TEMPLATE_BY_KIND.get(d.kind)!.ask(d)}\n\n${partyLine(a, d.aName, b)}\n${partyLine(b, d.bName, a)}\n\n${left <= 0 ? "Rule today, or the case lapses." : `Rule within ${left} day${left === 1 ? "" : "s"}.`} ${rep}`;
  const choices = rulingsOf(d).map((r) => {
    const why = rulingBlock(d, rulingEffects(d, r));
    return { label: r.label, op: "rule", arg: `${d.id}:${r.id}`, hint: rulingHint(d, r), ...(why ? { disabled: why } : {}) };
  });
  if (llm.getMode() === 'off') return { text, choices };
  const template = TEMPLATE_BY_KIND.get(d.kind)!;
  const pleas = template.pleas(d);
  return { text, choices, narration: {
    rows: [d.aName, d.bName].map((name, i) => ({
      act: 'court_plea', name, role: 'party before the court', label: true, claim: pleas[i],
      facts: [template.ask(d), pleas[i], `You are ${name}, one of two parties asking to be heard. Neither guilt nor a ruling has been decided.`],
    })),
    current: () => disputeOf(clan) === d && (colonists.get(d.a)?.hp ?? 0) > 0 && (colonists.get(d.b)?.hp ?? 0) > 0,
  } };
}
// The high seat's "rule" op: arg "<case id>:<ruling id>".
export function courtSeatRule(p: Player, arg: string): string {
  const m = /^(\d+):([a-z]+)$/.exec(arg);
  return m ? courtRule(p, Number(m[1]), m[2]) : "There is no such ruling.";
}

export function courtJournalEntries(p: Player): JournalEntry[] {
  const clan = p.clan ?? 0;
  const out: JournalEntry[] = [];
  const tc = townCentersOfClan(clan)[0];
  const d = disputeOf(clan);
  if (d) {
    const left = daysLeft(d);
    out.push({
      id: `court:${d.id}`,
      title: `Court: ${caseTitle(d)}`,
      status: "available",
      text: TEMPLATE_BY_KIND.get(d.kind)!.ask(d),
      objective: "Go into your hall (the Town Center or the Keep), press E at the high seat and give your ruling.",
      progress: left <= 0 ? "Rule today, or it lapses" : `${left} day${left === 1 ? "" : "s"} before the case lapses`,
      reward: `${rulingsOf(d).length} rulings: each pleases some and angers others, and shapes your reputation`,
      ...(tc ? { marker: { x: tc.x, y: tc.y, label: "Your hall's high seat" } } : {}),
    });
  }
  for (const x of done.filter((y) => y.clan === clan).slice(0, COURT.DONE_KEPT)) {
    out.push({
      id: `court-done:${x.id}`, title: `Court: ${x.title}`, status: "complete", text: `${x.names}. Day ${x.day + 1}.`,
      objective: x.outcome === "lapsed" ? "Left unheard: both sides hold it against you." : x.outcome === "dropped" ? "Dropped: one of them is gone." : `You ruled: ${x.outcome}`,
      progress: x.outcome === "lapsed" ? "Lapsed" : x.outcome === "dropped" ? "Dropped" : "Ruled", reward: "",
    });
  }
  return out;
}
// The hero sheet's court block (HeroLifeSnapshot.court).
export function courtView(clan: number): CourtView {
  const ct = courtOf(clan);
  const d = disputeOf(clan);
  return { rep: { ...ct.rep }, lead: reputationLead(ct.rep), line: reputationLine(ct.rep), ...(d ? { pending: `${caseTitle(d)} (${d.aName} and ${d.bName})` } : {}) };
}

// ---- save / load ----
export function courtForSave() {
  return {
    nextId,
    clans: Array.from(byClan, ([id, c]) => ({ id, rep: { ...c.rep }, nextDay: c.nextDay, recent: [...c.recent], moods: c.moods.map((m) => ({ ...m })) })),
    disputes: disputes.map((d) => ({ ...d, data: { ...d.data }, ...(d.place ? { place: { ...d.place } } : {}) })),
    done: done.map((x) => ({ ...x })),
    deaths: deaths.map((x) => ({ ...x, kin: x.kin.map((k) => [...k] as [string, string]) })),
  };
}
// Older saves (no `court`): an empty court; each clan's first case is due 3-4 days after it is first looked at.
export function restoreCourt(saved: ReturnType<typeof courtForSave> | undefined) {
  byClan.clear();
  disputes.length = 0;
  done.length = 0;
  deaths.length = 0;
  nextId = Number(saved?.nextId) || 1;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  for (const c of saved?.clans ?? []) {
    if (typeof c?.id !== "number") continue;
    byClan.set(c.id, {
      rep: { fair: num(c.rep?.fair), harsh: num(c.rep?.harsh), generous: num(c.rep?.generous) },
      nextDay: num(c.nextDay),
      recent: Array.isArray(c.recent) ? c.recent.filter((k) => TEMPLATE_BY_KIND.has(k)) : [],
      moods: Array.isArray(c.moods) ? c.moods.filter((m) => typeof m?.pts === "number" && typeof m?.until === "number").map((m) => ({ ...m })) : [],
    });
  }
  for (const d of saved?.disputes ?? []) if (d && TEMPLATE_BY_KIND.has(d.kind) && typeof d.a === "string" && typeof d.b === "string") disputes.push({ ...d, data: { ...(d.data ?? {}) } });
  for (const x of saved?.done ?? []) if (x && typeof x.id === "number") done.push({ ...x });
  for (const x of saved?.deaths ?? []) if (x && Array.isArray(x.kin)) deaths.push({ ...x, kin: x.kin.map((k) => [...k] as [string, string]) });
}
