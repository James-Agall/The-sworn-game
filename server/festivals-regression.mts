// In-process regression for festivals and market days (FESTIVALS-2026-11-30.md; shared/src/festivals.ts,
// server/src/festivals.ts). No server, no sockets: a hand-built map (a Town Center, houses, a field zone), named
// villagers of the village-people system, soldiers, and a stub hero.
//   A  the hall's panel row: own Town Center only; six kinds with cost and blurb; another clan's hall / a house: none
//   B  calendar rules: harvest feast in autumn only, midwinter fire in winter only, one festival a season (any kind),
//      the next season opens again; not during a raid; one at a time
//   C  costs: exactly paid (food from the fullest of grain / meat / fruit), refused with the reason when short (nothing
//      taken)
//   D  props: on free ground round the hall (Empty, not in a zone, not on the hall's footprint), PROP_GAP apart, the
//      kind's set; the snapshot `festival` is sent once, then null when it ends
//   E  while it runs: colony happiness has the festival's mood; the crier calls it; the clan is told
//   F  the end: every named villager's opinion (+ trait bonus: greedy at a market), the outcome line, the crier, a
//      settler arrives (roll 0, a free bed) or not (roll 0.99); the mood lasts moodDays then goes
//   G  contests on current combat: the right people enter (archers for archery, ...), the hero when entered, stats
//      decide most (geared knight vs bare knight, archer vs farmer, a bow vs none over 300 seeded runs), luck some;
//      winner's opinion, the purse; the hero winning returns the purse and lifts everyone; sparring knockout lines;
//      too few people: refused
//   H  market day: Trade at the hall (BuildingInfo.trade with market), prices better than neutral, buying / selling
//      moves goods, gold, stock, caps and purse; after the market the hall trades no more
//   I  two clans: own festivals and seasons; a hero cannot call one at another clan's hall
//   S  save / load: the world snapshot carries `festivals`; a running festival comes back (props, contestants, market,
//      end time) and ends after the load; an older save loads empty; a malformed save is cleaned
import assert from "node:assert/strict";
import { TileType as T, TILE_SIZE, TICK_RATE, TRADE_GOODS } from "@colony/shared/protocol";
import { FESTIVAL, FESTIVALS, FESTIVAL_KINDS, type FestivalKind } from "@colony/shared/festivals";
import type { VillagerTrait } from "@colony/shared/village";
import { GAME_DAY_TICKS, TRADE_BASE_PRICE, TRADE_BUY_MARKUP, TRADE_SELL_FACTOR } from "./src/constants.js";
import { buildingHp, clans, colonists, hearths, makeClan, mobs, parkedMobs, players, raidGroups, respawnQueue, sites, state, tileClan } from "./src/state.js";
import { markTileRegistryStale, setTile } from "./src/chunks.js";
import { colonyHappinessParts, newPerson, settlementStats, spawnColonistForPost } from "./src/colonists.js";
import { restoreChronicle } from "./src/chronicle.js";
import { withClan, clanById } from "./src/clans.js";
import { setCalendar } from "./src/calendar.js";
import { snapshotWorld } from "./src/saves.js";
import { buildingInfoFor } from "./src/construction.js";
import { heroProfileFor } from "./src/heroes.js";
import { createZone, addZoneTiles, restoreZones } from "./src/zones.js";
import * as V from "./src/village.js";
import * as R from "./src/romance.js";
import * as TS from "./src/threat.js";
import * as PR from "./src/prowlers.js";
import * as C from "./src/crier.js";
import * as K from "./src/court.js";
import * as F from "./src/festivals.js";
import type { Colonist, Player } from "./src/types.js";

// Reproducible runs: a seeded Math.random (spawning, names, contest luck).
let seed = Number(process.env.FESTIVAL_SEED) || 4242;
Math.random = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32);
const W = 200, H = 160, TCX = 100, TCY = 80;
let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
const sent: any[] = [];
const otherSent: any[] = [];
let hero: Player;
const NAMES = ["Ada", "Bram", "Cecily", "Dunstan", "Edith", "Fulk", "Gilda", "Hamo", "Isolde", "Jory", "Kenelm", "Lettice", "Maud", "Nob"];
let born = 0;

function freshWorld() {
  state.WORLD_TILES_X = W; state.WORLD_TILES_Y = H; state.worldWidth = W * TILE_SIZE; state.worldHeight = H * TILE_SIZE;
  state.tiles = new Uint8Array(W * H); state.biomes = new Uint8Array(W * H);
  state.cellHead = new Int32Array(W * H).fill(-1); state.cellNext = new Int32Array(64);
  state.siteGrounds = new Uint8Array(W * H); state.hostileMover = false; state.seasonsOff = true;
  state.routeCost = new Float64Array(W * H);
  state.explored = new Uint8Array(W * H); state.pendingExplored = [];
  colonists.clear(); mobs.clear(); parkedMobs.clear(); players.clear(); hearths.clear(); buildingHp.clear(); respawnQueue.length = 0;
  raidGroups.clear(); sites.clear(); tileClan.clear();
  clans.length = 1;
  markTileRegistryStale();
  state.townCenters = [{ x: TCX, y: TCY, level: 1, hp: 1000, name: "Ashford" } as any];
  setTile(TCY * W + TCX, T.TownCenter);
  state.buildingTargetsDirty = true;
  state.cycleTick = 10 * GAME_DAY_TICKS;
  state.calendarOffset = 0;
  state.colonyHappiness = 70;
  state.difficulty = "normal";
  for (const k of Object.keys(state.stock)) (state.stock as any)[k] = 0;
  Object.assign(state.stock, { grain: 100, meat: 60, fruit: 40, wood: 200, iron: 50, gold: 500, tools: 10 });
  restoreChronicle(undefined);
  restoreZones(undefined);
  V.restoreVillage(undefined);
  V.setVillageRequestRoll(() => 0.99);
  R.setRomanceRoll(() => 1);
  TS.restoreThreat(undefined);
  PR.restoreProwlers(undefined);
  C.restoreCrier(undefined);
  K.restoreCourt(undefined);
  F.restoreFestivals(undefined);
  F.setFestivalRoll(null);
  sent.length = 0; otherSent.length = 0;
  born = 0;
  hero = {
    id: "hero1", profileKey: `fest-test-hero-${Math.floor(Math.random() * 1e9)}`, clan: 0, dead: false, hp: 100, x: (TCX + 0.5) * TILE_SIZE, y: (TCY + 4.5) * TILE_SIZE,
    input: { dx: 0, dy: 0 }, socket: { readyState: 1, OPEN: 1, send: (m: string) => sent.push(JSON.parse(m)) },
  } as unknown as Player;
  players.set(hero.id, hero);
}
function person(x: number, y: number, kind: Colonist["kind"] = "villager", trait?: VillagerTrait, clan = 0): Colonist {
  const c = spawnColonistForPost(TCX, TCY, kind);
  colonists.delete(c.id);
  c.id = `p${born}-${Math.floor(Math.random() * 1e9).toString(36)}`;
  colonists.set(c.id, c);
  c.person = newPerson("start", -1000 + born);
  c.person.name = NAMES[born % NAMES.length] + (born >= NAMES.length ? ` ${Math.floor(born / NAMES.length) + 1}` : "");
  born++;
  c.x = (x + 0.5) * TILE_SIZE; c.y = (y + 0.5) * TILE_SIZE;
  c.person.homeX = TCX; c.person.homeY = TCY;
  if (clan) c.clan = clan;
  V.ensureNamedVillagers();
  if (trait) c.person.village!.trait = trait;
  return c;
}
// A soldier (no person): kind, castle level, gear tiers.
function soldier(kind: Colonist["kind"], weaponTier = 0, armourTier = 0, clan = 0): Colonist {
  const c = spawnColonistForPost(TCX, TCY, kind);
  colonists.delete(c.id);
  c.id = `s${born++}-${kind}`;
  colonists.set(c.id, c);
  c.person = undefined;
  c.castleLevel = 1;
  c.weaponTier = weaponTier;
  c.armourTier = armourTier;
  if (clan) c.clan = clan;
  return c;
}
const op = (c: Colonist) => c.person!.village!.opinion;
const food = () => state.stock.grain + state.stock.meat + state.stock.fruit;
const season = (s: number) => setCalendar(s, 1);
const call = (kind: FestivalKind, enter = false, p: Player = hero, x = TCX, y = TCY) => F.callFestival(p, x, y, kind, enter);
// Run the clock to the festival's end (whole seconds, so updateFestivals fires).
function runOut(clan = 0) {
  const f = F.festivalOf(clan);
  if (!f) return;
  state.cycleTick = f.endTick;
  F.updateFestivals();
}
const crierTexts = (clan = 0) => C.crierPending(clan).queue.filter((q) => q.kind === "festival").flatMap((q) => q.texts);
const panel = (clan = 0, x = TCX, y = TCY) => withClan(clanById(clan), () => F.festivalHallInfo(x, y, clan));
const option = (kind: FestivalKind, clan = 0) => panel(clan)!.options.find((o) => o.kind === kind)!;
function village() {
  freshWorld();
  const people: Record<string, Colonist> = {};
  people.greedy = person(TCX + 6, TCY + 6, "villager", "greedy");
  people.devout = person(TCX + 7, TCY + 6, "villager", "devout");
  people.brave = person(TCX + 8, TCY + 6, "villager", "brave");
  people.gossip = person(TCX + 9, TCY + 6, "villager", "gossip");
  people.farmer = person(TCX + 10, TCY + 6, "farmer");
  people.lumber = person(TCX + 11, TCY + 6, "lumberjack");
  people.hunter = person(TCX + 12, TCY + 6, "hunter");
  return people;
}

// ---- A: the hall's panel row ----
village();
const pA = panel()!;
ok(pA && pA.options.length === FESTIVAL_KINDS.length && pA.options.every((o) => o.cost && o.blurb && o.label), `A: own Town Center: the Festivals row lists all ${FESTIVAL_KINDS.length} kinds with cost and blurb`);
ok(/one festival a season/.test(pA.season) && pA.recent.length === 0 && !pA.active, `A: season line "${pA.season}", nothing held yet`);
setTile(TCY * W + TCX + 20, T.House);
ok(panel(0, TCX + 20, TCY) === undefined, "A: a house has no festival row");
const infoTC = withClan(clanById(0), () => buildingInfoFor(TCX, TCY, hero));
ok(infoTC?.festival?.options.length === FESTIVAL_KINDS.length && !infoTC.trade, "A: buildingInfoFor(Town Center) carries the festival row (no trade before a market)");

// ---- B: calendar rules ----
village();
season(0);
ok(!option("harvestFeast").enabled && /Only in Autumn/.test(option("harvestFeast").reason), `B: spring: harvest feast refused ("${option("harvestFeast").reason}")`);
ok(!option("midwinterFire").enabled && /Only in Winter/.test(option("midwinterFire").reason), "B: spring: midwinter fire refused (winter only)");
ok(option("marketDay").enabled && option("archery").enabled, "B: spring: market day and contests open");
ok(!call("harvestFeast").ok && !F.festivalOf(0), "B: calling a harvest feast in spring does nothing");
season(2);
ok(option("harvestFeast").enabled && !option("midwinterFire").enabled, "B: autumn: harvest feast open, midwinter fire not");
const rB = call("harvestFeast");
ok(rB.ok && F.festivalOf(0)?.kind === "harvestFeast", `B: autumn: the harvest feast is called ("${rB.text}")`);
ok(!option("marketDay").enabled && /under way/.test(option("marketDay").reason), "B: one at a time: nothing else while it runs");
runOut();
ok(!F.festivalOf(0) && !option("marketDay").enabled && /One festival a season/.test(option("marketDay").reason), `B: after it, one a season ("${option("marketDay").reason}")`);
ok(F.festivalSeasonUsed(0) && /\(held\)/.test(panel()!.season), "B: the season line says held");
season(3);
ok(option("midwinterFire").enabled && option("marketDay").enabled && !F.festivalSeasonUsed(0), "B: winter: a new season opens again (midwinter fire allowed)");
mobs.set("raider1", { id: "raider1", raidClan: 0, hp: 10 } as any);
ok(!option("midwinterFire").enabled && /raiders/.test(option("midwinterFire").reason), `B: not during a raid ("${option("midwinterFire").reason}")`);
mobs.delete("raider1");
ok(option("midwinterFire").enabled, "B: the raid gone: allowed again");

// ---- C: costs ----
village();
season(2);
Object.assign(state.stock, { grain: 30, meat: 20, fruit: 5 });
call("harvestFeast");
ok(food() === 55 - 40 && state.stock.fruit === 5, `C: harvest feast: 40 food taken from the fullest first (grain ${state.stock.grain}, meat ${state.stock.meat}, fruit ${state.stock.fruit} left)`);
ok(Math.abs(state.stock.grain - state.stock.meat) <= 1, "C: ...grain and meat drawn down evenly (variety kept)");
village();
season(3);
const w0 = state.stock.wood, f0 = food();
call("midwinterFire");
ok(state.stock.wood === w0 - 30 && food() === f0 - 20, "C: midwinter fire: 30 wood and 20 food");
village();
season(1);
Object.assign(state.stock, { grain: 5, meat: 0, fruit: 0, gold: 3 });
const rC = call("marketDay");
ok(!rC.ok && /lack 20 food \(have 5\), 10 gold \(have 3\)/.test(rC.text) && state.stock.grain === 5 && state.stock.gold === 3 && !F.festivalOf(0),
  `C: short: refused with the reason, nothing taken ("${rC.text}")`);
ok(!option("marketDay").enabled && /The stores lack/.test(option("marketDay").reason), "C: the panel greys it out with the same reason");
Object.assign(state.stock, { grain: 40, gold: 100 });
ok(call("marketDay").ok && state.stock.gold === 90 && state.stock.grain === 20, "C: market day: 20 food and 10 gold");

// ---- D: props ----
village();
season(2);
const zone = createZone(0, "growing", "wheat");
const zoneTiles: number[] = [];
for (let y = TCY - 4; y <= TCY + 4; y++) for (let x = TCX + 4; x <= TCX + 8; x++) zoneTiles.push(y * W + x);
addZoneTiles(zone, zoneTiles);
setTile((TCY - 3) * W + TCX - 3, T.House);
call("harvestFeast");
const fD = F.festivalOf(0)!;
const kinds = fD.props.map((p) => p.k).sort().join(",");
ok(fD.props.length === FESTIVALS.harvestFeast.props.length && kinds === [...FESTIVALS.harvestFeast.props].sort().join(","), `D: the harvest feast's ${fD.props.length} props are placed (${kinds})`);
ok(fD.props.every((p) => state.tiles[p.y * W + p.x] === T.Empty), "D: every prop on empty ground (not the house, not the hall)");
ok(fD.props.every((p) => !zoneTiles.includes(p.y * W + p.x)), "D: none in the field zone");
ok(fD.props.every((p) => Math.max(Math.abs(p.x - TCX), Math.abs(p.y - TCY)) <= FESTIVAL.PROP_MAX_DIST + 3 && Math.max(Math.abs(p.x - TCX), Math.abs(p.y - TCY)) >= FESTIVAL.PROP_MIN_DIST), "D: all round the hall");
ok(fD.props.every((p, i) => fD.props.every((q, j) => i === j || Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y)) >= FESTIVAL.PROP_GAP)), "D: props stand at least PROP_GAP apart");
ok(new Set(fD.props.map((p) => Math.sign(p.x - TCX - 1) + "," + Math.sign(p.y - TCY - 1))).size >= 3, "D: spread round the compass, not in one clump");
const s1 = F.festivalPayloadFor(hero);
ok(s1 && JSON.parse(s1).kind === "harvestFeast" && JSON.parse(s1).props.length === fD.props.length, "D: the snapshot carries the festival and its props");
ok(F.festivalPayloadFor(hero) === null, "D: ...sent only once while unchanged");
runOut();
ok(F.festivalPayloadFor(hero) === "null" && F.festivalPayloadFor(hero) === null, "D: when it ends the snapshot clears the props (null once)");
const fresh = { ...hero, id: "late" } as Player;
ok(F.festivalPayloadFor(fresh) === null, "D: a player joining with no festival gets nothing");

// ---- E: while it runs ----
const PE = village();
season(2);
const h0 = colonyHappinessParts().festival;
call("harvestFeast");
ok(h0 === 0 && withClan(clanById(0), () => colonyHappinessParts().festival) === FESTIVALS.harvestFeast.mood, `E: colony happiness has the feast's +${FESTIVALS.harvestFeast.mood}`);
ok(crierTexts().some((t) => /^By the lord's leave, a harvest feast at the hall/.test(t)), `E: the crier calls it ("${crierTexts()[0]}")`);
ok(sent.some((m) => m.type === "event" && /Harvest feast at the hall of Ashford/.test(m.text)), "E: the clan is told");
const info = panel()!;
ok(info.active?.kind === "harvestFeast" && info.active.secondsLeft === FESTIVALS.harvestFeast.seconds, `E: the panel shows it under way (${info.active?.secondsLeft} s left)`);
ok(op(PE.greedy) === 0, "E: opinions move only when it ends");

// ---- F: the end ----
F.setFestivalRoll(() => 0.99);
const opBefore = new Map(Array.from(colonists.values()).filter((c) => c.person?.village).map((c) => [c.id, op(c)]));
const pop0 = colonists.size;
runOut();
ok(!F.festivalOf(0) && colonists.size === pop0, "F: the feast ends; roll 0.99: no settler");
ok(Array.from(opBefore).every(([id, v]) => op(colonists.get(id)!) === v + FESTIVALS.harvestFeast.opinion), `F: every named villager +${FESTIVALS.harvestFeast.opinion} ("the harvest feast at the hall")`);
ok(PE.greedy.person!.village!.reasons[0].text === "the harvest feast at the hall", "F: the reason in their memory");
ok(crierTexts().some((t) => /^The harvest feast is over/.test(t)), "F: the crier calls the end");
ok(F.festivalsDone(0)[0]?.kind === "harvestFeast" && /^Day \d+, Harvest feast:/.test(panel()!.recent[0]), `F: the outcome is kept ("${panel()!.recent[0]}")`);
state.cycleTick += GAME_DAY_TICKS * FESTIVALS.harvestFeast.moodDays;
F.festivalsDawn();
ok(withClan(clanById(0), () => colonyHappinessParts().festival) === 0, `F: the mood is gone after ${FESTIVALS.harvestFeast.moodDays} days`);
// A settler (roll 0, a free bed) and the greedy villager's market bonus.
const PF = village();
season(1);
F.setFestivalRoll(() => 0);
const room = withClan(clanById(0), () => settlementStats().some((s) => s.used < s.cap));
const g0 = op(PF.greedy), d0 = op(PF.devout);
const n0 = colonists.size;
call("marketDay");
runOut();
ok(op(PF.greedy) - g0 === FESTIVALS.marketDay.opinion + FESTIVAL.TRAIT_BONUS && op(PF.devout) - d0 === FESTIVALS.marketDay.opinion, `F: market day: greedy +${op(PF.greedy) - g0}, devout +${op(PF.devout) - d0}`);
ok(room && colonists.size === n0 + 1 && /came for it and stayed/.test(F.festivalsDone(0)[0].line), `F: roll 0 and a free bed: a settler arrives ("${F.festivalsDone(0)[0].line}")`);
ok(C.crierPending(0).news.some((n) => n.kind === "arrival" && /drawn by word of the market day/.test(n.text)), "F: the arrival is village news for the crier's digest");

// ---- G: contests ----
// Who enters.
let PG = village();
const archer = soldier("archer", 3);
const knight = soldier("knight", 3, 3);
season(0);
call("archery");
const eA = F.festivalOf(0)!.entrants!;
ok(eA[0].id === archer.id && eA[1].id === PG.hunter.id && eA.length === Math.min(FESTIVAL.CONTEST_FIELD, 9), `G: archery: the archer and the hunter lead the field (${eA.map((e) => e.name).join(", ")})`);
ok(!eA.some((e) => e.hero), "G: the hero is not entered unless asked");
F.restoreFestivals(undefined);
call("strength", true);
const eS = F.festivalOf(0)!.entrants!;
ok(eS[0].hero && eS[0].id === `p:${hero.profileKey}`, `G: hero entered: first in the field ("${eS[0].name}")`);
ok(eS.findIndex((e) => e.id === PG.lumber.id) < eS.findIndex((e) => e.id === PG.greedy.id), "G: strength: the lumberjack ranks above an idle villager");
F.restoreFestivals(undefined);
call("sparring");
ok(F.festivalOf(0)!.entrants![0].id === knight.id, "G: sparring: the armoured knight leads the field");
// Stats decide most, luck some (seeded rolls).
const wins = (a: string, n: number, kind: "archery" | "strength" | "sparring", ents: { id: string; name: string; hero?: true }[]) => {
  let w = 0;
  for (let i = 0; i < n; i++) if (F.resolveContest(kind, ents)!.winner.id === a) w++;
  return w / n;
};
const bare = soldier("knight", 0, 0);
const wk = wins(knight.id, 300, "sparring", [{ id: knight.id, name: "Geared" }, { id: bare.id, name: "Bare" }]);
ok(wk > 0.6 && wk < 1, `G: sparring: a knight with T3 arms and armour beats a bare knight ${Math.round(wk * 100)}% of 300 bouts (real gear; not always)`);
const wf = wins(archer.id, 300, "archery", [{ id: archer.id, name: "Archer" }, { id: PG.farmer.id, name: "Farmer" }]);
ok(wf > 0.95, `G: archery: the archer outshoots a farmer ${Math.round(wf * 100)}% of 300`);
const prof = heroProfileFor(hero.profileKey);
const heroE = [{ id: `p:${hero.profileKey}`, name: "Hero", hero: true as const }, { id: PG.hunter.id, name: "Hunter" }];
prof.equipment.weapon = undefined as any;
const noBow = wins(heroE[0].id, 300, "archery", heroE);
prof.equipment.weapon = { id: "bow1", slot: "weapon", name: "Bow", tier: 1, stats: {}, kind: "bow", icon: "x" } as any;
const withBow = wins(heroE[0].id, 300, "archery", heroE);
ok(withBow > noBow + 0.3, `G: the hero with a bow wins archery ${Math.round(withBow * 100)}% vs ${Math.round(noBow * 100)}% without`);
const spar8 = F.resolveContest("sparring", F.festivalOf(0)!.entrants!)!;
ok(spar8.lines.length === 3 && spar8.ranking.length === F.festivalOf(0)!.entrants!.length && /beat/.test(spar8.lines[0]), `G: sparring: 8 in, three knockout rounds ("${spar8.lines.at(-1)}")`);
ok(/^1st .* points\), 2nd/.test(F.resolveContest("archery", eA)!.lines[0]), `G: archery: a podium of points ("${F.resolveContest("archery", eA)!.lines[0]}")`);
// The winner: a villager (purse paid, +6), or the hero (purse back, everyone +2 more).
PG = village();
season(0);
F.setFestivalRoll(() => 0.5);
const gold0 = state.stock.gold;
call("archery");
const champ = colonists.get(F.festivalOf(0)!.entrants![0].id)!;
const before = op(champ), other0 = op(PG.greedy);
runOut();
ok(op(champ) - before === FESTIVALS.archery.opinion + FESTIVAL.WINNER_OPINION + (champ.person!.village!.trait === "brave" ? FESTIVAL.TRAIT_BONUS : 0), `G: the villager champion ${champ.person!.name} gets +${op(champ) - before} (crowned)`);
ok(op(PG.greedy) - other0 === FESTIVALS.archery.opinion && state.stock.gold === gold0 - 20, "G: the others +2; the 20 gold purse is spent");
ok(/won the archery contest and the 20 gold purse/.test(F.festivalsDone(0)[0].line) && crierTexts().some((t) => /won the archery contest/.test(t)), `G: the crier names the winner ("${F.festivalsDone(0)[0].line.slice(0, 70)}...")`);
PG = village();
season(0);
const hp = heroProfileFor(hero.profileKey);
hp.xp = 1e6; hp.level = 10;
hp.equipment.weapon = { id: "bow2", slot: "weapon", name: "Bow", tier: 3, stats: {}, kind: "bow", icon: "x" } as any;
hp.life = { pack: {}, food: 100, rest: 100, skills: { hunting: 1e6 }, flags: {}, builds: [] };
F.setFestivalRoll(() => 0.5);
const goldH = state.stock.gold, braveH = op(PG.brave), greedyH = op(PG.greedy);
call("archery", true);
runOut();
ok(F.festivalsDone(0)[0].line.includes("gave the 20 gold purse back") && state.stock.gold === goldH, `G: the hero wins: the purse back to the stores ("${F.festivalsDone(0)[0].line.slice(0, 60)}...")`);
ok(op(PG.greedy) - greedyH === FESTIVALS.archery.opinion + FESTIVAL.HERO_WIN_OPINION && op(PG.brave) - braveH === FESTIVALS.archery.opinion + FESTIVAL.HERO_WIN_OPINION + FESTIVAL.TRAIT_BONUS,
  `G: ...everyone +${FESTIVALS.archery.opinion + FESTIVAL.HERO_WIN_OPINION}, the brave +${op(PG.brave) - braveH} ("the archery contest, which you won yourself")`);
// Too few people.
freshWorld();
season(0);
person(TCX + 5, TCY + 5);
ok(/Too few people|too few contestants/.test(call("strength").text) && !F.festivalOf(0), "G: one villager and no hero: no contest");
const rG = call("strength", true);
ok(rG.ok && F.festivalOf(0)!.entrants!.length === 2, "G: one villager and the hero: a contest of two");

// ---- H: market day ----
village();
season(1);
Object.assign(state.stock, { grain: 100, wool: 40, gold: 500 });
call("marketDay");
const tr = withClan(clanById(0), () => buildingInfoFor(TCX, TCY, hero))!.trade!;
ok(tr && tr.market && tr.canTrade && tr.goods.length === TRADE_GOODS.length, "H: the hall's Trade panel opens on market day (visiting traders)");
const g = tr.goods.find((x) => x.good === "iron")!;
ok(g.buy < TRADE_BASE_PRICE.iron * TRADE_BUY_MARKUP && g.sell > TRADE_BASE_PRICE.iron * TRADE_SELL_FACTOR && g.buy > g.sell, `H: better than neutral prices (iron buy ${g.buy} < ${TRADE_BASE_PRICE.iron * TRADE_BUY_MARKUP}, sell ${g.sell} > ${TRADE_BASE_PRICE.iron * TRADE_SELL_FACTOR}), buy above sell`);
const ir0 = state.stock.iron, gd0 = state.stock.gold;
const rb = withClan(clanById(0), () => F.handleMarketTrade(hero, TCX, TCY, "iron", 10, "buy"))!;
ok(rb.ok && state.stock.iron === ir0 + 10 && gd0 - state.stock.gold === Math.ceil(Array.from({ length: 10 }, (_, i) => TRADE_BASE_PRICE.iron * TRADE_BUY_MARKUP * (1 - FESTIVAL.MARKET_BONUS) * (1 + FESTIVAL.MARKET_STEP * i)).reduce((a, b) => a + b)), `H: bought 10 iron ("${rb.text}")`);
const wo0 = state.stock.wool, gd1 = state.stock.gold;
const rs = withClan(clanById(0), () => F.handleMarketTrade(hero, TCX, TCY, "wool", 20, "sell"))!;
ok(rs.ok && state.stock.wool === wo0 - 20 && state.stock.gold > gd1, `H: sold 20 wool ("${rs.text}")`);
const after = withClan(clanById(0), () => F.marketTradeInfo(TCX, TCY, 0))!;
ok(after.goods.find((x) => x.good === "iron")!.stock === FESTIVAL.MARKET_STOCK - 10 && after.goods.find((x) => x.good === "wool")!.sellLeft === FESTIVAL.MARKET_BUY_CAP - 20
  && after.gold === FESTIVAL.MARKET_PURSE + (gd0 - gd1) - (state.stock.gold - gd1), `H: the traders' stock, buying cap and purse follow (purse ${after.gold})`);
ok(after.goods.find((x) => x.good === "iron")!.buy > g.buy, "H: the price rises as you buy");
withClan(clanById(0), () => F.handleMarketTrade(hero, TCX, TCY, "iron", 50, "buy"));
const rx = withClan(clanById(0), () => F.handleMarketTrade(hero, TCX, TCY, "iron", 1, "buy"))!;
ok(!rx.ok && /no iron left/.test(rx.text), `H: their stock runs out ("${rx.text}")`);
runOut();
ok(withClan(clanById(0), () => F.handleMarketTrade(hero, TCX, TCY, "iron", 1, "buy")) === null && !withClan(clanById(0), () => buildingInfoFor(TCX, TCY, hero))!.trade, "H: after the market the hall trades no more (falls back to settlement trade)");

// ---- I: two clans ----
village();
clans.push(makeClan(1, "Rivals", 0x3366cc));
state.townCenters.push({ x: 40, y: 40, level: 1, hp: 1000, name: "Elmstead", clan: 1 } as any);
setTile(40 * W + 40, T.TownCenter);
tileClan.set(40 * W + 40, 1);
const other = { id: "hero2", profileKey: "fest-test-hero-2", clan: 1, dead: false, hp: 100, x: 40.5 * TILE_SIZE, y: 43.5 * TILE_SIZE, input: { dx: 0, dy: 0 },
  socket: { readyState: 1, OPEN: 1, send: (m: string) => otherSent.push(JSON.parse(m)) } } as unknown as Player;
players.set(other.id, other);
for (let i = 0; i < 3; i++) person(42 + i, 42, "villager", undefined, 1);
season(1);
ok(!call("marketDay", false, hero, 40, 40).ok && /own hall/.test(call("marketDay", false, hero, 40, 40).text), "I: a hero cannot call a festival at another clan's hall");
ok(panel(0, 40, 40) === undefined && panel(1, 40, 40) !== undefined, "I: the other clan's hall shows its own row only to that clan");
withClan(clanById(1), () => Object.assign(state.stock, { grain: 50, gold: 50 }));
const r0 = call("marketDay"), r1 = call("archery", false, other, 40, 40);
ok(r0.ok && r1.ok, `I: each clan holds its own festival at once ("${r1.text.slice(0, 50)}...")`);
ok(withClan(clanById(1), () => state.stock.gold) === 30, "I: clan 1 pays from its own stores");
ok(F.festivalOf(0)!.kind === "marketDay" && F.festivalOf(1)!.kind === "archery" && F.festivalOf(1)!.entrants!.every((e) => colonists.get(e.id)?.clan === 1), "I: clan 1's contestants are its own people");
ok(otherSent.some((m) => m.type === "event" && /Archery contest/.test(m.text)) && !otherSent.some((m) => m.type === "event" && /Market day/.test(m.text)), "I: each clan hears only its own festival");
clans.length = 1;

// ---- S: save / load ----
village();
season(1);
Object.assign(state.stock, { grain: 100, gold: 500 });
call("marketDay");
withClan(clanById(0), () => F.handleMarketTrade(hero, TCX, TCY, "iron", 5, "buy"));
state.cycleTick += 20 * TICK_RATE;
const running = F.festivalOf(0)!;
const snap = JSON.parse(JSON.stringify(snapshotWorld()));
ok(snap.festivals && snap.festivals.running.length === 1 && snap.festivals.running[0].market.bought.iron === 5, "S: the world snapshot carries the running festival and its market");
F.restoreFestivals(undefined);
ok(!F.festivalOf(0) && !F.festivalSeasonUsed(0), "S: (cleared)");
F.restoreFestivals(snap.festivals);
const back = F.festivalOf(0)!;
ok(back && back.id === running.id && back.endTick === running.endTick && JSON.stringify(back.props) === JSON.stringify(running.props), "S: the festival is back with its props and end time");
ok(back.market!.bought.iron === 5 && back.market!.purse === running.market!.purse && F.festivalSeasonUsed(0), "S: the market's sales, purse and the season's call are back");
ok(withClan(clanById(0), () => F.handleMarketTrade(hero, TCX, TCY, "iron", 5, "buy"))!.ok && back.market!.bought.iron === 10, "S: trading goes on after the load");
ok(F.festivalPayloadFor(hero) !== null, "S: the props are sent again after a load");
runOut();
ok(!F.festivalOf(0) && F.festivalsDone(0)[0].kind === "marketDay", "S: it ends after the load");
village();
season(0);
call("sparring", true);
const snap2 = JSON.parse(JSON.stringify(snapshotWorld()));
F.restoreFestivals(snap2.festivals);
ok(JSON.stringify(F.festivalOf(0)!.entrants) === JSON.stringify(snap2.festivals.running[0].entrants) && F.festivalOf(0)!.entrants![0].hero, "S: a contest's field (with the hero) is back");
runOut();
ok(/won the sparring tourney/.test(F.festivalsDone(0)[0].line), `S: ...and is decided after the load ("${F.festivalsDone(0)[0].line.slice(0, 60)}...")`);
F.restoreFestivals(undefined);
ok(!F.festivalOf(0) && F.festivalsDone(0).length === 0 && option("marketDay").enabled, "S: an older save (no festivals) loads empty, a festival can be called");
F.restoreFestivals({ nextId: 3, clans: [{ id: 0, lastSeason: "x", moods: [{ pts: 1 }], done: [{ kind: "bogus" }] }], running: [{ kind: "nope" }, { kind: "archery" }] } as any);
ok(!F.festivalOf(0) && F.festivalsDone(0).length === 0 && !F.festivalSeasonUsed(0), "S: a malformed save is cleaned on load");

console.log(`\nfestivals-regression: ${passed} checks passed`);
