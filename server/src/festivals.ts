// festivals.ts: festivals and market days (FESTIVALS-2026-11-30.md; tuning, kinds and text in shared/src/festivals.ts).
// The hero calls a festival from its own hall's building panel (Town Center / Castle / Keep: BuildingInfo.festival,
// message callFestival). It costs food / goods, at most one per calendar season per clan, never during a raid, one at
// a time. While it runs (FESTIVALS[kind].seconds) props stand on free ground around the hall (snapshot `festival`,
// drawn by the client) and colony happiness gets the festival's mood (colonists.ts `festival` term, for moodDays).
// When it ends: every named villager's opinion of the hero (village.ts addOpinion, trait colouring), a chance of a new
// settler (people.ts welcomeImmigrant), contests resolved, the props cleared. Market day: visiting traders trade at the
// hall at better prices (the panel's Trade button: BuildingInfo.trade with `market`, message tradeWithSite routed here).
// Contests (archery / strength / sparring) are quick resolved events on the CURRENT combat numbers: the hero (if
// entered) and the colony's best, scored from damage, HP, armour, bows, levels and skills with some luck.
// The town crier calls each festival and its outcome (kind "festival"; each call is also a Chronicle line).
// Saved as `festivals` (saves.ts); older saves start with none.
import { addRenown } from "./renown.js";
import { noteTrade } from "./townLedger.js";
import { TICK_RATE, TileType, TRADE_GOODS, type BuildingInfo, type TradeGood } from "@colony/shared/protocol";
import {
  FESTIVAL, FESTIVAL_KINDS, CONTEST_GAME, FESTIVALS, festivalCostText, isContestKind, marketUnitPrice,
  type ContestKind, type FestivalCost, type FestivalKind, type FestivalPanelInfo, type FestivalPropKind, type FestivalSnapshot,
} from "@colony/shared/festivals";
import { SEASON_LABEL, SEASONS, calendarOf } from "@colony/shared/calendar";
import { levelForXp } from "@colony/shared/progression";
import { calendarDayNow, gameDay } from "./today.js";
import { isGuardOrMilitiaKind, isSiegeKind } from "./unitKinds.js";
import type { Colonist, HeroProfile, Player, ResourceKey } from "./types.js";
import { colonists, players, state } from "./state.js";
import { HERO_CLASS_STATS, PLAYER_ATTACK_DAMAGE, TRADE_BASE_PRICE, TRADE_BUY_MARKUP, TRADE_SELL_FACTOR } from "./constants.js";
import { clanById, clanIdAt, withClan } from "./clans.js";


import { ownerAt, inBounds, tileIndex, anchorOfTile, footprintSizeAt } from "./tiles.js";
import { crierAnnounce } from "./crier.js";
import { addTiding } from "./tidings.js";
import { sendEvent } from "./construction.js";
import { nightlyRaidActive } from "./raids.js";
import { waterAt } from "./fishing.js";
import { familyOf } from "./family.js";
import { heroKey, heroProfileFor, weaponDamageMult, armourDamageTakenMult } from "./heroes.js";
import { guardStats, unitStats } from "./units.js";
import { workerLevel } from "./progression.js";
import { welcomeImmigrant } from "./people.js";
import { tileInZone } from "./zones.js";
import { addOpinion, namedVillagers } from "./village.js";

// ---- state ----
interface Entrant {
  // A colonist id, or "p:<profile key>" for the hero who called it.
  id: string;
  name: string;
  hero?: true; 
  // Q7b.36: the hero's mini game score (0-100), once played.
  score?: number;
}
interface Prop { k: FestivalPropKind; x: number; y: number; v: number }
export interface Festival {
  id: number;
  clan: number;
  kind: FestivalKind;
  // The hall's anchor tile and name.
  tx: number;
  ty: number;
  hall: string;
  startTick: number;
  endTick: number;
  props: Prop[];
  // Contests: who takes part (the hero first when entered).
  entrants?: Entrant[];
  // Market day: units bought from / sold to the traders per good, and their purse.
  market?: { bought: Partial<Record<TradeGood, number>>; sold: Partial<Record<TradeGood, number>>; purse: number };
}
interface Done { id: number; kind: FestivalKind; day: number; line: string }
interface ClanFest {
  // year * 4 + season of the last festival called (-1 none).
  lastSeason: number;
  // Happiness: points until a game day (inclusive).
  moods: { pts: number; until: number }[];
  done: Done[];
}
const byClan = new Map<number, ClanFest>();
export const festivals: Festival[] = [];
let nextId = 1;
// Tests: the luck of contests and the settler roll (null: Math.random).
let festRoll: (() => number) | null = null;
export function setFestivalRoll(fn: (() => number) | null) {
  festRoll = fn;
}
const roll = () => (festRoll ?? Math.random)();

function festOf(clan: number): ClanFest {
  let c = byClan.get(clan);
  if (!c) byClan.set(clan, (c = { lastSeason: -1, moods: [], done: [] }));
  return c;
}
export const festivalOf = (clan: number) => festivals.find((f) => f.clan === clan);
const seasonKey = () => {
  const d = calendarOf(calendarDayNow());
  return (d.year - 1) * 4 + d.season;
};
const seasonName = () => SEASON_LABEL[SEASONS[calendarOf(calendarDayNow()).season]];

// ---- effects read by other modules ----
// colonists.ts colonyHappinessParts (in the clan's context): the festivals' moods.
export function festivalHappiness(clan: number): number {
  const c = byClan.get(clan);
  if (!c) return 0;
  const day = gameDay();
  let pts = 0;
  for (const m of c.moods) if (m.until >= day) pts += m.pts;
  return pts;
}

// ---- the hall ----
const HALL_TILES = new Set<TileType>([TileType.TownCenter, TileType.CastleLevel2, TileType.CastleLevel3, TileType.Keep]);
// The clan's own hall at (tx, ty) (any of its tiles), as its anchor; null when it is not one.
export function ownHallAt(tx: number, ty: number, clan: number): { x: number; y: number } | null {
  if (!inBounds(tx, ty)) return null;
  const a = anchorOfTile(tx, ty);
  const i = tileIndex(a.x, a.y);
  if (!HALL_TILES.has(state.tiles[i] as TileType) || ownerAt(i) !== 0 || clanIdAt(a.x, a.y) !== clan) return null;
  return a;
}
function hallName(x: number, y: number): string {
  const tc = state.townCenters.find((t) => t.x === x && t.y === y);
  return tc?.name ? `the hall of ${tc.name}` : "the hall";
}

// ---- costs ----
const FOOD: ResourceKey[] = ["grain", "meat", "fruit"];
const stockOf = (k: ResourceKey) => state.stock[k] ?? 0;
const foodInStore = () => FOOD.reduce((s, k) => s + Math.floor(stockOf(k)), 0);
// Why the stores can't pay (in the clan's context; "" = they can).
function costBlock(c: FestivalCost): string {
  const short: string[] = [];
  if ((c.food ?? 0) > foodInStore()) short.push(`${c.food} food (have ${foodInStore()})`);
  if ((c.wood ?? 0) > Math.floor(stockOf("wood"))) short.push(`${c.wood} wood (have ${Math.floor(stockOf("wood"))})`);
  if ((c.gold ?? 0) > Math.floor(stockOf("gold"))) short.push(`${c.gold} gold (have ${Math.floor(stockOf("gold"))})`);
  return short.length ? `The stores lack ${short.join(", ")}` : "";
}
// Food comes from the fullest of grain / meat / fruit, one unit at a time (keeps variety).
function pay(c: FestivalCost) {
  for (let n = c.food ?? 0; n > 0; n--) {
    const k = FOOD.reduce((best, x) => (stockOf(x) > stockOf(best) ? x : best), FOOD[0]);
    state.stock[k] = stockOf(k) - 1;
  }
  if (c.wood) state.stock.wood = stockOf("wood") - c.wood;
  if (c.gold) state.stock.gold = stockOf("gold") - c.gold;
}

// Why `kind` can't be called now at the clan's hall ("" = it can). In the clan's context.
function callBlock(clan: number, kind: FestivalKind, hall: { x: number; y: number }): string {
  const def = FESTIVALS[kind];
  const run = festivalOf(clan);
  if (run) return `${FESTIVALS[run.kind].label} is under way`;
  if (festOf(clan).lastSeason === seasonKey()) return `One festival a season: the next in ${SEASON_LABEL[SEASONS[(calendarOf(calendarDayNow()).season + 1) % 4]]}`;
  if (def.season !== null && calendarOf(calendarDayNow()).season !== def.season) return `Only in ${SEASON_LABEL[SEASONS[def.season]]}`;
  if (kind === "fishing" && !waterAt(hall.x, hall.y, FESTIVAL.FISHING_WATER)) return `No water within ${FESTIVAL.FISHING_WATER} tiles of the hall`;
  if (nightlyRaidActive(clan)) return "Not while raiders are about";
  if (isContestKind(kind) && contestCandidates(clan).length < FESTIVAL.CONTEST_MIN - 1) return "Too few people to hold a contest";
  return costBlock(def.cost);
}

// ---- props ----
// Free ground around the hall: Empty, not a site's grounds, not in a zone, within PROP_MAX_DIST of the hall's
// footprint, PROP_GAP apart. Nearest first, round the compass (stable for a hall).
function placeProps(hx: number, hy: number, kinds: FestivalPropKind[]): Prop[] {
  const fp = footprintSizeAt(hx, hy) ?? { w: 1, h: 1 };
  const x0 = hx, y0 = hy, x1 = hx + fp.w - 1, y1 = hy + fp.h - 1;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const cand: { x: number; y: number; d: number; a: number }[] = [];
  for (let y = y0 - FESTIVAL.PROP_MAX_DIST; y <= y1 + FESTIVAL.PROP_MAX_DIST; y++) {
    for (let x = x0 - FESTIVAL.PROP_MAX_DIST; x <= x1 + FESTIVAL.PROP_MAX_DIST; x++) {
      if (!inBounds(x, y)) continue;
      const d = Math.max(x0 - x, x - x1, y0 - y, y - y1);
      if (d < FESTIVAL.PROP_MIN_DIST) continue;
      const i = tileIndex(x, y);
      if (state.tiles[i] !== TileType.Empty || state.siteGrounds[i] || ownerAt(i) !== 0 || tileInZone(i)) continue;
      cand.push({ x, y, d, a: Math.atan2(y - cy, x - cx) });
    }
  }
  cand.sort((p, q) => p.d - q.d || p.a - q.a);
  const out: Prop[] = [];
  // Spread round the hall: each prop takes the nearest free spot in the next eighth of the compass, then any.
  const taken = (x: number, y: number) => out.some((p) => Math.max(Math.abs(p.x - x), Math.abs(p.y - y)) < FESTIVAL.PROP_GAP);
  const counts = new Map<FestivalPropKind, number>();
  kinds.forEach((k, n) => {
    const sector = ((n * 3) % 8) - 4;
    const inSector = cand.find((c) => !taken(c.x, c.y) && Math.floor((c.a / Math.PI) * 4) === sector);
    const spot = inSector ?? cand.find((c) => !taken(c.x, c.y));
    if (!spot) return;
    const v = counts.get(k) ?? 0;
    counts.set(k, v + 1);
    out.push({ k, x: spot.x, y: spot.y, v });
  });
  return out;
}

// ---- contests: scores from the current combat numbers ----
const skillOf = (prof: HeroProfile, s: "hunting" | "woodcutting" | "mining" | "fishing") => levelForXp(prof.life?.skills[s] ?? 0);
// A hero profile (the player, or a recruited hero colonist "hero:<id>").
function profileScore(prof: HeroProfile, kind: ContestKind): number {
  const lv = prof.level, st = prof.stats;
  const weapon = prof.equipment.weapon?.kind;
  if (kind === "archery") return 4 + lv * 1.5 + skillOf(prof, "hunting") * 2.5 + (weapon === "bow" ? 6 : 0) + (prof.heroClass === "marksman" ? 4 : 0);
  if (kind === "strength") return 4 + lv * 1.5 + st.maxHp / 25 + (skillOf(prof, "woodcutting") + skillOf(prof, "mining")) * 1.5;
  if (kind === "joust") return 5 + lv * 1.5 + (weapon ? 2 : 0);
  if (kind === "fishing") return 5 + lv * 0.5 + skillOf(prof, "fishing") * 2.5;
  if (kind === "harvestRace") return 5 + lv * 0.5 + levelForXp(prof.life?.skills.farming ?? 0) * 2.5;
  const base = prof.heroClass ? HERO_CLASS_STATS[prof.heroClass].damage : PLAYER_ATTACK_DAMAGE * (weapon === "axe" ? 1.25 : 1);
  return Math.sqrt((st.maxHp / st.damageTakenMult) * base * st.damageMult);
}
const STRONG_KINDS = new Set(["lumberjack", "ironMiner", "rockMiner", "builder", "knight", "pikeman", "cavalry"]);
function colonistScore(c: Colonist, kind: ContestKind): number {
  if (c.kind === "hero") return profileScore(heroProfileFor(heroKey(c.id)), kind);
  const soldier = isGuardOrMilitaryUnit(c);
  if (kind === "archery") {
    if (c.kind === "archer") return 8 + (Math.max(1, c.castleLevel) - 1) * 2 + Math.max(0, (c.weaponTier ?? 0) - 1);
    if (c.kind === "hunter") return 6 + workerLevel(c) * 2;
    return 2 + (soldier ? 1 : 0);
  }
  if (kind === "strength") {
    const dmg = soldier ? unitStats(c).damage : 0;
    return c.maxHp / 25 + (STRONG_KINDS.has(c.kind) ? 4 : 0) + workerLevel(c) * 1.5 + dmg / 6;
  }
  if (kind === "joust") return (c.kind === "cavalry" ? 9 : c.kind === "knight" ? 6 : soldier ? 3 : 1.5) + workerLevel(c);
  if (kind === "fishing") return (c.kind === "artisan" && state.tiles[tileIndex(c.postX, c.postY)] === TileType.Dock ? 8 : soldier ? 2 : 4) + workerLevel(c) * 1.5;
  if (kind === "harvestRace") return (/farm/i.test(c.kind) ? 8 : soldier ? 2 : 4) + workerLevel(c) * 1.5;
  // Sparring: soldiers fight with their real stats, gear and level; civilians with fists.
  if (soldier) {
    const s = unitStats(c);
    return Math.sqrt((s.maxHp / armourDamageTakenMult(c)) * s.damage * weaponDamageMult(c));
  }
  return Math.sqrt(c.maxHp * guardStats("militia", 1).damage * 0.5);
}
const isGuardOrMilitaryUnit = (c: Colonist) => isGuardOrMilitiaKind(c.kind) && !isSiegeKind(c.kind);
// Who could enter: grown, alive people and soldiers of the clan (not wagons, levies, summons or the dead).
function contestCandidates(clan: number): Colonist[] {
  const out: Colonist[] = [];
  for (const c of colonists.values()) {
    if ((c.clan ?? 0) !== clan || c.hp <= 0 || c.levyOf || c.creativeDummy || c.adventureOwner) continue;
    if (c.kind === "wagon" || isSiegeKind(c.kind) || c.person?.child) continue;
    if (!c.person && !isGuardOrMilitaryUnit(c)) continue;
    out.push(c);
  }
  return out;
}
// The best first.
function contestPool(clan: number, kind: ContestKind): Colonist[] {
  const scored = contestCandidates(clan).map((c) => ({ c, s: colonistScore(c, kind) }));
  return scored.sort((a, b) => b.s - a.s || (a.c.id < b.c.id ? -1 : 1)).map((x) => x.c);
}
// A soldier without a person: "an archer", "a knight".
const nameOfColonist = (c: Colonist) => c.person?.name ?? c.heroName ?? `${/^[aeiou]/i.test(c.kind) ? "an" : "a"} ${c.kind.replace(/[A-Z]/g, (ch) => " " + ch.toLowerCase())}`;

function pickEntrants(clan: number, kind: ContestKind, hero: Player | null): Entrant[] {
  const out: Entrant[] = [];
  if (hero) out.push({ id: `p:${hero.profileKey}`, name: familyOf(hero).name ?? "the lord", hero: true });
  for (const c of contestPool(clan, kind)) {
    if (out.length >= FESTIVAL.CONTEST_FIELD) break;
    out.push({ id: c.id, name: nameOfColonist(c) });
  }
  return out;
}
function entrantScore(e: Entrant, kind: ContestKind): number | null {
  if (e.id.startsWith("p:")) return profileScore(heroProfileFor(e.id.slice(2)), kind);
  const c = colonists.get(e.id);
  return c && c.hp > 0 ? colonistScore(c, kind) : null;
}
const luck = (s: number) => s * (1 + FESTIVAL.CONTEST_LUCK * (roll() * 2 - 1));

export interface ContestResult { winner: Entrant; lines: string[]; ranking: Entrant[] }
// Quick resolved: archery three ends (sum), strength two lifts (sum), sparring knockout bouts.
export function resolveContest(kind: ContestKind, entrants: Entrant[]): ContestResult | null {
  const field = entrants.map((e) => ({ e, s: entrantScore(e, kind) })).filter((x): x is { e: Entrant; s: number } => x.s !== null);
  if (field.length < FESTIVAL.CONTEST_MIN) return null;
  // Q7b.36: a hero who played their part stands by that alone: no stats, no luck.
  const best = Math.max(...field.filter((x) => x.e.score === undefined).map((x) => x.s), 1);
  for (const x of field) if (x.e.score !== undefined) x.s = best * (FESTIVAL.HERO_LOW + ((FESTIVAL.HERO_HIGH - FESTIVAL.HERO_LOW) * x.e.score) / 100);
  const lines: string[] = [];
  if (kind !== "sparring") {
    const rounds = kind === "strength" ? 2 : 3;
    const tot = field.map((x) => {
      let t = 0;
      for (let r = 0; r < rounds; r++) t += x.e.score === undefined ? luck(x.s) : x.s;
      return { e: x.e, t: Math.round(t * 10) };
    });
    tot.sort((a, b) => b.t - a.t);
    const unit = kind === "strength" ? "lbs" : kind === "fishing" ? "lbs of fish" : "points";
    lines.push(tot.slice(0, 3).map((x, i) => `${["1st", "2nd", "3rd"][i]} ${x.e.name} (${x.t} ${unit})`).join(", "));
    return { winner: tot[0].e, lines, ranking: tot.map((x) => x.e) };
  }
  // Sparring: seeded by skill (best meets worst), knockout until one stands.
  let round = [...field].sort((a, b) => b.s - a.s);
  const out: Entrant[] = [];
  while (round.length > 1) {
    const next: typeof round = [];
    const bouts: string[] = [];
    if (round.length % 2) next.push(round[0]);
    const rest = round.length % 2 ? round.slice(1) : round;
    for (let i = 0; i < rest.length / 2; i++) {
      const a = rest[i], b = rest[rest.length - 1 - i];
      const pa = a.s ** FESTIVAL.SPAR_POWER / (a.s ** FESTIVAL.SPAR_POWER + b.s ** FESTIVAL.SPAR_POWER);
      // a (seeded higher) is at least as strong: a bout the hero fought themselves has no luck in it.
      const played = a.e.score !== undefined || b.e.score !== undefined;
      const [w, l] = (played ? a.s >= b.s : roll() < pa) ? [a, b] : [b, a];
      next.push(w);
      out.unshift(l.e);
      bouts.push(`${w.e.name} beat ${l.e.name}`);
    }
    lines.push(bouts.join("; "));
    round = next.sort((a, b) => b.s - a.s);
  }
  out.unshift(round[0].e);
  return { winner: round[0].e, lines, ranking: out };
}

// Q7b.36: the running contest at the hall (tx, ty) in which this hero still has their part to play.
function heroEntry(p: Player, tx: number, ty: number): { f: Festival; e: Entrant } | null {
  const f = festivals.find((q) => q.clan === (p.clan ?? 0) && q.entrants), hall = f && ownHallAt(tx, ty, f.clan);
  const e = f?.entrants?.find((q) => q.id === `p:${p.profileKey}`);
  return f && e && e.score === undefined && hall && hall.x === f.tx && hall.y === f.ty ? { f, e } : null;
}
export function contestGameAt(p: Player, tx: number, ty: number): string | null {
  const q = heroEntry(p, tx, ty);
  return q ? CONTEST_GAME[q.f.kind as ContestKind] : null;
}
export function playContest(p: Player, tx: number, ty: number, score: number): string {
  const q = heroEntry(p, tx, ty);
  if (!q) return "The contest is over";
  q.e.score = Math.round(score);
  return `Your part in the ${FESTIVALS[q.f.kind].label.toLowerCase()} is done: ${q.e.score} of 100. The winner is called when it ends.`;
}

// ---- calling ----
function toClan(clan: number, text: string) {
  for (const p of players.values()) if ((p.clan ?? 0) === clan) sendEvent(p, "milestone", text);
}
// The hero calls `kind` at its hall (tx, ty). heroEnters: the hero competes (contests). ok false: the refusal (the
// caller's toast); ok true: the call (already toasted to the clan).
export function callFestival(p: Player, tx: number, ty: number, kind: unknown, heroEnters = false): { ok: boolean; text: string } {
  if (!FESTIVAL_KINDS.includes(kind as FestivalKind)) return { ok: false, text: "No such festival" };
  const k = kind as FestivalKind;
  const clan = p.clan ?? 0;
  const hall = ownHallAt(tx, ty, clan);
  if (!hall) return { ok: false, text: "Festivals are called from your own hall (Town Center, Castle or Keep)" };
  return withClan(clanById(clan), (): { ok: boolean; text: string } => {
    const why = callBlock(clan, k, hall);
    if (why) return { ok: false, text: `Cannot hold the ${FESTIVALS[k].label.toLowerCase()}: ${why}` };
    const def = FESTIVALS[k];
    const f: Festival = {
      id: nextId++, clan, kind: k, tx: hall.x, ty: hall.y, hall: hallName(hall.x, hall.y),
      startTick: state.cycleTick, endTick: state.cycleTick + def.seconds * TICK_RATE, props: placeProps(hall.x, hall.y, def.props),
    };
    if (isContestKind(k)) {
      f.entrants = pickEntrants(clan, k, heroEnters && !p.dead ? p : null);
      if (f.entrants.length < FESTIVAL.CONTEST_MIN) return { ok: false, text: `Cannot hold the ${def.label.toLowerCase()}: too few contestants (enter the hero too)` };
    }
    if (k === "marketDay") f.market = { bought: {}, sold: {}, purse: FESTIVAL.MARKET_PURSE };
    pay(def.cost);
    festivals.push(f);
    const fc = festOf(clan);
    fc.lastSeason = seasonKey();
    fc.moods.push({ pts: def.mood, until: gameDay() + def.moodDays - 1 });
    const who = f.entrants ? ` Contestants: ${f.entrants.map((e) => e.name).join(", ")}.` : "";
    crierAnnounce(clan, "festival", `By the lord's leave, ${def.cry}`, { key: `festival:${f.id}`, at: { x: hall.x, y: hall.y } });
    const text = `${def.label} at ${f.hall}: it runs for ${def.seconds >= 120 ? `${Math.round(def.seconds / 60)} minutes` : `${def.seconds} seconds`} (${festivalCostText(def.cost)} spent).${who}`;
    toClan(clan, text);
    return { ok: true, text };
  });
}

// ---- ending ----
const TRAIT_LIKES: Partial<Record<FestivalKind, string>> = { marketDay: "greedy", midwinterFire: "devout", archery: "brave", strength: "brave", sparring: "brave", joust: "brave" };
function finish(f: Festival) {
  const i = festivals.indexOf(f);
  if (i >= 0) festivals.splice(i, 1);
  const def = FESTIVALS[f.kind];
  const label = def.label.toLowerCase();
  const parts: string[] = def.after ? [def.after] : [];
  if (f.market) {
    const n = (o: Partial<Record<TradeGood, number>>) => Object.values(o).reduce((s, q) => s + (q ?? 0), 0);
    parts.push(`you bought ${n(f.market.bought)} and sold ${n(f.market.sold)} goods at their stalls`);
  }
  withClan(clanById(f.clan), () => {
    // Contest first (the winner's opinion on top of everyone's).
    let heroWon = false, playedWell = false;
    if (f.entrants) {
      const r = resolveContest(f.kind as ContestKind, f.entrants);
      if (!r) parts.push(`the ${label} was called off: too few contestants`);
      else {
        const w = r.winner;
        heroWon = !!w.hero;
        playedWell = heroWon && w.score !== undefined;
        const prize = def.cost.gold ?? 0;
        if (heroWon) {
          if (prize) state.stock.gold = stockOf("gold") + prize;
          if (playedWell) addRenown(clanById(f.clan), FESTIVAL.WIN_RENOWN);
          parts.push(`${w.name} won the ${label}${playedWell ? ` (+${FESTIVAL.WIN_RENOWN} renown)` : ""} and gave the ${prize} gold purse back to the stores`);
        } else {
          const c = colonists.get(w.id);
          if (c) addOpinion(c, FESTIVAL.WINNER_OPINION, `you crowned them champion of the ${label}`, true);
          parts.push(`${w.name} won the ${label} and the ${prize} gold purse`);
        }
        parts.push(...r.lines);
      }
    }
    const like = TRAIT_LIKES[f.kind];
    for (const c of namedVillagers(f.clan)) {
      let d = def.opinion + (heroWon ? FESTIVAL.HERO_WIN_OPINION : 0);
      if (like && c.person!.village!.trait === like) d += FESTIVAL.TRAIT_BONUS;
      addOpinion(c, d, heroWon ? `the ${label}, which you won yourself` : `the ${label} at the hall`, true);
    }
    // The hero's win is talked about: likelier that somebody comes to stay.
    if (roll() < def.settlerChance * (playedWell ? 1.5 : 1)) {
      const v = welcomeImmigrant(undefined, `drawn by word of the ${label}`);
      if (v) parts.push(`${v.person!.name} came for it and stayed`);
    }
  });
  const line = parts.join("; ");
  const cap = line.charAt(0).toUpperCase() + line.slice(1);
  const fc = festOf(f.clan);
  fc.done.unshift({ id: f.id, kind: f.kind, day: gameDay(), line: cap });
  fc.done.length = Math.min(fc.done.length, FESTIVAL.DONE_KEPT);
  crierAnnounce(f.clan, "festival", `The ${label} is over: ${line}`, { key: `festival-end:${f.id}`, at: { x: f.tx, y: f.ty } });
  addTiding(f.clan, "festival", `festival:${f.id}`, `We held the ${label}.`, { x: f.tx, y: f.ty });
  toClan(f.clan, `The ${label} is over: ${line}`);
}

// ---- clock ----
// Once a second (sim.ts): festivals end on time, or when their hall is gone.
export function updateFestivals() {
  if (state.cycleTick % TICK_RATE !== 0) return;
  for (const f of [...festivals]) if (state.cycleTick >= f.endTick || !ownHallAt(f.tx, f.ty, f.clan)) finish(f);
}
// Dawn (sim.ts): old moods are forgotten.
export function festivalsDawn() {
  const day = gameDay();
  for (const c of byClan.values()) c.moods = c.moods.filter((m) => m.until >= day);
}

// ---- the market ----
const round2 = (v: number) => Math.round(v * 100) / 100;
const unit = (g: TradeGood, side: "buy" | "sell", n: number) => marketUnitPrice(TRADE_BASE_PRICE[g], side, n, TRADE_BUY_MARKUP, TRADE_SELL_FACTOR);
function batch(g: TradeGood, side: "buy" | "sell", n0: number, qty: number): number {
  let sum = 0;
  for (let i = 0; i < qty; i++) sum += unit(g, side, n0 + i);
  return side === "buy" ? Math.ceil(sum) : Math.floor(sum);
}
// The hall's Trade panel on market day (BuildingInfo.trade with `market`); undefined when no market runs there.
export function marketTradeInfo(tx: number, ty: number, clan: number): BuildingInfo["trade"] | undefined {
  const f = festivalOf(clan);
  if (!f?.market || !ownHallAt(tx, ty, clan) || f.tx !== anchorOfTile(tx, ty).x || f.ty !== anchorOfTile(tx, ty).y) return undefined;
  const m = f.market;
  return {
    siteName: "visiting traders", relation: 0, tier: "friendly", discount: 1 - FESTIVAL.MARKET_BONUS, gold: m.purse, canTrade: true, reason: "", market: true,
    goods: TRADE_GOODS.map((g) => {
      const stock = FESTIVAL.MARKET_STOCK - (m.bought[g] ?? 0);
      return {
        good: g, stock, cap: FESTIVAL.MARKET_STOCK, buy: round2(unit(g, "buy", m.bought[g] ?? 0)), sell: round2(unit(g, "sell", m.sold[g] ?? 0)),
        buyLeft: Math.max(0, stock), sellLeft: Math.max(0, FESTIVAL.MARKET_BUY_CAP - (m.sold[g] ?? 0)),
      };
    }),
  };
}
// tradeWithSite at the clan's own hall on market day (index.ts; in the sender's clan context). null: no market there.
export function handleMarketTrade(p: Player, tx: number, ty: number, good: unknown, qtyIn: unknown, side: unknown): { ok: boolean; text: string } | null {
  const clan = p.clan ?? 0;
  const f = festivalOf(clan);
  const hall = ownHallAt(tx, ty, clan);
  if (!f?.market || !hall || hall.x !== f.tx || hall.y !== f.ty) return null;
  if (!TRADE_GOODS.includes(good as TradeGood) || (side !== "buy" && side !== "sell")) return { ok: false, text: "Bad trade" };
  if (typeof qtyIn !== "number" || !Number.isInteger(qtyIn) || qtyIn < 1 || qtyIn > 50) return { ok: false, text: "Trade 1-50 units" };
  const g = good as TradeGood;
  const m = f.market;
  let qty: number;
  let gold: number;
  if (side === "buy") {
    const n0 = m.bought[g] ?? 0;
    qty = Math.min(qtyIn, FESTIVAL.MARKET_STOCK - n0);
    if (qty <= 0) return { ok: false, text: `The traders have no ${g} left` };
    gold = batch(g, "buy", n0, qty);
    if (stockOf("gold") < gold) return { ok: false, text: `Not enough gold (${gold} needed)` };
    state.stock.gold = stockOf("gold") - gold;
    state.stock[g] = stockOf(g) + qty;
    m.bought[g] = n0 + qty;
    m.purse += gold;
    noteTrade(p.clan ?? 0, g, qty, gold);
  } else {
    const n0 = m.sold[g] ?? 0;
    qty = Math.min(qtyIn, Math.floor(stockOf(g)), FESTIVAL.MARKET_BUY_CAP - n0);
    if (qty <= 0) return { ok: false, text: stockOf(g) < 1 ? `You have no ${g}` : `The traders buy no more ${g}` };
    gold = batch(g, "sell", n0, qty);
    while (qty > 0 && gold > m.purse) gold = batch(g, "sell", n0, --qty);
    if (qty <= 0) return { ok: false, text: `The traders cannot afford it (purse ${m.purse} gold)` };
    if (gold <= 0) return { ok: false, text: "Too little to be worth it: sell more at once" };
    state.stock[g] = stockOf(g) - qty;
    state.stock.gold = stockOf("gold") + gold;
    m.sold[g] = n0 + qty;
    m.purse -= gold;
    noteTrade(p.clan ?? 0, g, -qty, gold);
  }
  const text = `Market day: ${side === "buy" ? "bought" : "sold"} ${qty} ${g} for ${gold} gold`;
  sendEvent(p, "build", text);
  return { ok: true, text };
}

// ---- views ----
// The hall's festival row (BuildingInfo.festival): own hall only. In the clan's context.
export function festivalHallInfo(tx: number, ty: number, clan: number): FestivalPanelInfo | undefined {
  const hall = ownHallAt(tx, ty, clan);
  if (!hall) return undefined;
  const fc = festOf(clan);
  const used = fc.lastSeason === seasonKey();
  const run = festivalOf(clan);
  const info: FestivalPanelInfo = {
    season: `${seasonName()}: one festival a season${used ? " (held)" : " (not yet held)"}`,
    options: FESTIVAL_KINDS.map((k) => {
      const why = callBlock(clan, k, hall);
      const def = FESTIVALS[k];
      return { kind: k, label: def.label, cost: festivalCostText(def.cost), enabled: why === "", reason: why, blurb: def.blurb, contest: isContestKind(k) };
    }),
    recent: fc.done.map((d) => `Day ${d.day + 1}, ${FESTIVALS[d.kind].label}: ${d.line}`),
  };
  if (run) {
    const def = FESTIVALS[run.kind];
    info.active = {
      kind: run.kind, label: def.label, secondsLeft: Math.max(0, Math.ceil((run.endTick - state.cycleTick) / TICK_RATE)),
      line: run.kind === "marketDay" ? `Traders' stalls at ${run.hall}: use Trade for better prices` : run.entrants ? `At ${run.hall}: the contest is decided when it ends` : `Celebrating at ${run.hall}`,
      ...(run.entrants ? { entrants: run.entrants.map((e) => e.name), heroPlays: run.entrants.some((e) => e.id.startsWith("p:") && e.score === undefined) } : {}),
    };
  }
  return info;
}
// Snapshot `festival` for a player: the clan's running festival and its props (only when it changed; null = none).
const sentKey = new WeakMap<Player, string>();
export function festivalPayloadFor(p: Player): string | null {
  const f = festivalOf(p.clan ?? 0);
  const snap: FestivalSnapshot | null = f ? { kind: f.kind, label: FESTIVALS[f.kind].label, props: f.props.map((x) => ({ ...x })) } : null;
  const json = JSON.stringify(snap);
  const before = sentKey.get(p);
  if (before === json || (before === undefined && snap === null)) return null;
  sentKey.set(p, json);
  return json;
}
// Tests / the hero sheet: the clan's past festivals.
export function festivalsDone(clan: number): readonly Done[] {
  return festOf(clan).done;
}
export function festivalSeasonUsed(clan: number): boolean {
  return festOf(clan).lastSeason === seasonKey();
}

// ---- save / load ----
export function festivalsForSave() {
  return {
    nextId,
    clans: Array.from(byClan, ([id, c]) => ({ id, lastSeason: c.lastSeason, moods: c.moods.map((m) => ({ ...m })), done: c.done.map((d) => ({ ...d })) })),
    running: festivals.map((f) => ({
      ...f, props: f.props.map((x) => ({ ...x })),
      ...(f.entrants ? { entrants: f.entrants.map((e) => ({ ...e })) } : {}),
      ...(f.market ? { market: { bought: { ...f.market.bought }, sold: { ...f.market.sold }, purse: f.market.purse } } : {}),
    })),
  };
}
// Older saves (no `festivals`): none held, none running.
export function restoreFestivals(saved: ReturnType<typeof festivalsForSave> | undefined) {
  byClan.clear();
  festivals.length = 0;
  nextId = Number(saved?.nextId) || 1;
  const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
  for (const c of saved?.clans ?? []) {
    if (typeof c?.id !== "number") continue;
    byClan.set(c.id, {
      lastSeason: num(c.lastSeason, -1),
      moods: Array.isArray(c.moods) ? c.moods.filter((m) => typeof m?.pts === "number" && typeof m?.until === "number").map((m) => ({ ...m })) : [],
      done: Array.isArray(c.done) ? c.done.filter((d) => d && FESTIVAL_KINDS.includes(d.kind) && typeof d.line === "string").map((d) => ({ ...d })) : [],
    });
  }
  for (const f of saved?.running ?? []) {
    if (!f || !FESTIVAL_KINDS.includes(f.kind) || typeof f.tx !== "number" || typeof f.ty !== "number") continue;
    festivals.push({
      id: num(f.id), clan: num(f.clan), kind: f.kind, tx: f.tx, ty: f.ty, hall: typeof f.hall === "string" ? f.hall : "the hall",
      startTick: num(f.startTick), endTick: num(f.endTick),
      props: Array.isArray(f.props) ? f.props.filter((x) => x && typeof x.x === "number" && typeof x.y === "number").map((x) => ({ ...x })) : [],
      ...(Array.isArray(f.entrants) ? { entrants: f.entrants.filter((e) => typeof e?.id === "string").map((e) => ({ ...e })) } : {}),
      ...(f.market ? { market: { bought: { ...(f.market.bought ?? {}) }, sold: { ...(f.market.sold ?? {}) }, purse: num(f.market.purse, FESTIVAL.MARKET_PURSE) } } : {}),
    });
  }
}
