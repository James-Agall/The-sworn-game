// In-process regression for holding court (COURT-2026-11-29.md; shared/src/court.ts, server/src/court.ts). No server,
// no sockets: a hand-built map (Town Center, fields, Barn, smithy, pasture, hunter's hut, houses, Church), named
// villagers of the village-people system and a stub hero.
//   A  cadence: the first case 3-4 days after the court is first looked at, then one every 3-4 days (40 days)
//   B  real parties and buildings: every one of the 11 case kinds is built from the map's real buildings, people,
//      deaths, sweethearts and rivals, with named parties of the clan
//   C  every ruling of every kind: the parties' opinions move as foreseen (traits, reputation), goods leave / reach the
//      stores, reputation points are added, kin share the change, the extra effects happen (betrothal broken, bonds,
//      moods), the crier gets "By order of the court, ..."
//   D  trait colouring: greedy (loss x1.5 / gain x1.25), devout (+5 for a church ruling, +2 to devout bystanders),
//      brave (a firm ruling's loss x0.6), gossip (reputation x1.5, a lapse x1.5); the hint names the traits
//   E  lapse after 2 days: both sides lose opinion, the journal says so, the crier calls it, the next case follows
//   F  the crier delivers the ruling to the clan's players only
//   G  reputation effects: fair cuts grumbling, harsh (happiness, desertion, fewer theft cases), generous (opinion up,
//      costs up), moods in colony happiness, dawn fade; the hero sheet's view
//   H  per clan: two clans each get their own case and reputation; a hero cannot rule the other clan's case
//   I  too few villagers (or a child): no case; no Town Center: no case
//   J  journal entry (marker, progress) and the high seat (furniture.ts throne): the ruling dialogue with hints, a
//      ruling given from it; another lord's seat does not hold court
//   S  save / load (the world snapshot carries `court`), a waiting case can be ruled after a load; an older save loads
import assert from "node:assert/strict";
import { TileType as T, TILE_SIZE, TICK_RATE } from "@colony/shared/protocol";
import { COURT } from "@colony/shared/court";
import { CRIER_GAP_SECONDS, CRIER_PREFIX } from "@colony/shared/crier";
import { VILLAGE, type VillagerTrait } from "@colony/shared/village";
import { GAME_DAY_TICKS } from "./src/constants.js";
import { buildingHp, clans, colonists, hearths, makeClan, mobs, parkedMobs, players, raidGroups, respawnQueue, sites, state, tileClan } from "./src/state.js";
import { markTileRegistryStale, setTile } from "./src/chunks.js";
import { colonyHappinessParts, newPerson, spawnColonistForPost } from "./src/colonists.js";
import { restoreChronicle } from "./src/chronicle.js";
import { damageColonist } from "./src/combat.js";
import { gameDay } from "./src/diplomacy.js";
import { withClan, clanById } from "./src/clans.js";
import { useFurniture } from "./src/furniture.js";
import { snapshotWorld } from "./src/saves.js";
import * as V from "./src/village.js";
import * as R from "./src/romance.js";
import * as TS from "./src/threat.js";
import * as PR from "./src/prowlers.js";
import * as C from "./src/crier.js";
import * as K from "./src/court.js";
import type { Colonist, Player } from "./src/types.js";

// Reproducible runs: a seeded Math.random (colonist spawning, names).
let seed = Number(process.env.COURT_SEED) || 12345;
Math.random = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32);
const W = 200, H = 160, TCX = 100, TCY = 80;
let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
const sent: any[] = [];
const otherSent: any[] = [];
let hero: Player;
const NAMES = ["Ada", "Bram", "Cecily", "Dunstan", "Edith", "Fulk", "Gilda", "Hamo", "Isolde", "Jory", "Kenelm", "Lettice", "Maud", "Nob", "Osric", "Petra", "Quill", "Rowena", "Sim", "Tibb", "Ulric", "Wenna"];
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
  state.colonyHappiness = 70;
  state.difficulty = "normal";
  for (const k of Object.keys(state.stock)) (state.stock as any)[k] = 0;
  Object.assign(state.stock, { grain: 500, meat: 100, fruit: 100, wood: 200, iron: 50, gold: 500, tools: 10 });
  restoreChronicle(undefined);
  V.restoreVillage(undefined);
  V.setVillageRequestRoll(() => 0.99);
  R.setRomanceRoll(() => 1);
  TS.restoreThreat(undefined);
  PR.restoreProwlers(undefined);
  C.restoreCrier(undefined);
  K.restoreCourt(undefined);
  K.setCourtRoll(null);
  sent.length = 0; otherSent.length = 0;
  born = 0;
  hero = {
    id: "hero1", profileKey: "court-test-hero", clan: 0, dead: false, hp: 100, x: (TCX + 0.5) * TILE_SIZE, y: (TCY + 3.5) * TILE_SIZE,
    input: { dx: 0, dy: 0 }, socket: { readyState: 1, OPEN: 1, send: (m: string) => sent.push(JSON.parse(m)) },
  } as unknown as Player;
  players.set(hero.id, hero);
}
function person(x: number, y: number, kind: Colonist["kind"] = "villager", trait?: VillagerTrait, clan = 0): Colonist {
  const c = spawnColonistForPost(TCX, TCY, kind);
  // Ids from the seeded random (the game's are UUIDs; the cases pick people by a hash of them).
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
const tile = (x: number, y: number, t: T) => setTile(y * W + x, t);
const op = (c: Colonist) => c.person!.village!.opinion;
const resetOpinions = () => { for (const c of colonists.values()) if (c.person?.village) (c.person.village.opinion = 0), (c.person.village.reasons = []); };
const repZero = (clan = 0) => K.setCourtReputation(clan, { fair: 0, harsh: 0, generous: 0 });
function nextDay(n = 1) {
  for (let i = 0; i < n; i++) {
    state.cycleTick += GAME_DAY_TICKS;
    K.courtDawn();
    K.updateCourt();
  }
}
const ruleReason = (c: Colonist) => c.person!.village!.reasons.find((r) => /^you ruled (for|against) them/.test(r.text));
const calls = () => sent.filter((m) => m.type === "event" && m.category === "crier").map((m) => m.text as string);

// The full map: every building a case can be about.
const FARM = { x: TCX - 6, y: TCY }, BARN = { x: TCX - 6, y: TCY + 4 }, SMITHY = { x: TCX + 6, y: TCY }, PASTURE = { x: TCX - 10, y: TCY },
  HUT = { x: TCX + 10, y: TCY + 6 }, CHURCH = { x: TCX, y: TCY - 8 }, TAVERN = { x: TCX + 4, y: TCY - 4 }, HOUSE1 = { x: TCX + 3, y: TCY + 8 }, HOUSE2 = { x: TCX - 3, y: TCY + 8 };
let P: Record<string, Colonist>;
function fullWorld() {
  freshWorld();
  tile(FARM.x, FARM.y, T.FarmPlot); tile(BARN.x, BARN.y, T.BarnPost); tile(SMITHY.x, SMITHY.y, T.Blacksmith); tile(PASTURE.x, PASTURE.y, T.Pasture);
  tile(HUT.x, HUT.y, T.HunterHut); tile(CHURCH.x, CHURCH.y, T.ChurchPost); tile(TAVERN.x, TAVERN.y, T.Tavern);
  tile(HOUSE1.x, HOUSE1.y, T.House); tile(HOUSE2.x, HOUSE2.y, T.House);
  P = {};
  P.farmer = person(FARM.x + 1, FARM.y, "farmer", "brave");
  P.farmer.postX = BARN.x; P.farmer.postY = BARN.y;
  P.smith = person(SMITHY.x, SMITHY.y + 1, "artisan", "greedy");
  P.smith.postX = SMITHY.x; P.smith.postY = SMITHY.y;
  P.woodman = person(TCX + 2, TCY + 2, "lumberjack", "devout");
  P.herder = person(PASTURE.x, PASTURE.y + 1, "farmer", "gossip");
  P.herder.postX = PASTURE.x; P.herder.postY = PASTURE.y;
  P.hunter = person(HUT.x, HUT.y + 1, "hunter", "brave");
  P.hunter.postX = HUT.x; P.hunter.postY = HUT.y;
  P.devout = person(CHURCH.x, CHURCH.y + 1, "villager", "devout");
  P.greedy = person(TCX + 1, TCY + 1, "villager", "greedy");
  P.idle1 = person(TCX - 1, TCY + 2, "villager", "gossip");
  P.idle2 = person(TCX - 2, TCY + 2, "villager", "brave");
  // Homes: the farmer lives by the field (house 2).
  P.farmer.person!.homeX = HOUSE2.x; P.farmer.person!.homeY = HOUSE2.y;
}

// ---- A: cadence ----
freshWorld();
for (let i = 0; i < 6; i++) person(TCX + 2 + i, TCY + 3);
const day0 = gameDay();
K.updateCourt();
const first = K.courtNextDay(0);
ok(first - day0 >= COURT.INTERVAL_MIN_DAYS && first - day0 <= COURT.INTERVAL_MAX_DAYS, `A: the first case is due ${first - day0} days after the court is first looked at (3-4)`);
const posted: number[] = [];
for (let d = 0; d < 40; d++) {
  nextDay();
  const dsp = K.disputeOf(0);
  if (dsp) {
    posted.push(dsp.day);
    const r = K.rulingsOf(dsp).find((x) => !Object.values(x.goods ?? {}).some((q) => q! < 0)) ?? K.rulingsOf(dsp)[0];
    K.courtRule(hero, dsp.id, r.id);
  }
}
const gaps = posted.slice(1).map((d, i) => d - posted[i]);
ok(posted[0] === first, `A: the first case arrives on the day it was due (day ${posted[0]})`);
ok(posted.length >= 9 && posted.length <= 14, `A: ${posted.length} cases in 40 days`);
ok(gaps.every((g) => g >= COURT.INTERVAL_MIN_DAYS && g <= COURT.INTERVAL_MAX_DAYS), `A: every gap between cases is 3-4 days (${gaps.join(",")})`);
ok(gaps.includes(3) && gaps.includes(4), "A: both 3- and 4-day gaps occur");
ok(sent.some((m) => m.type === "event" && /A case for your court/.test(m.text)), "A: the clan's hero is told when a case arises");

// ---- B: real parties and buildings, every kind ----
fullWorld();
// A death with kin (inheritance): a parent with two grown children; killed through the real combat hook.
const parent = person(TCX + 5, TCY + 5, "villager", "brave");
parent.person!.homeX = HOUSE1.x; parent.person!.homeY = HOUSE1.y;
const kid1 = person(TCX + 6, TCY + 5, "villager", "greedy"), kid2 = person(TCX + 7, TCY + 5, "villager", "gossip");
kid1.person!.parents = [parent.id]; kid2.person!.parents = [parent.id];
const parentName = parent.person!.name;
damageColonist(parent, 1e6);
ok(!colonists.has(parent.id), "B: the parent is killed through combat's damageColonist (noteVillagerDeath hook)");
// A widow: married couple in house 1; the husband dies; a parent of a small child wants the house.
const widow = person(HOUSE1.x, HOUSE1.y + 1, "villager", "devout"), husband = person(HOUSE1.x + 1, HOUSE1.y + 1, "villager", "brave");
for (const [x, y] of [[widow, husband], [husband, widow]] as const) (x.person!.spouse = y.id), (x.person!.partner = y.id), (x.person!.homeX = HOUSE1.x), (x.person!.homeY = HOUSE1.y);
damageColonist(husband, 1e6);
const mum = person(TCX - 4, TCY + 4, "villager", "brave");
const babe = person(TCX - 4, TCY + 5, "villager");
babe.person!.child = true; babe.person!.parents = [mum.id];
// Sweethearts (betrothal) and rivals (brawl).
const sw1 = person(TCX + 1, TCY - 2, "villager", "brave"), sw2 = person(TCX + 2, TCY - 2, "villager", "gossip");
V.addBond(sw1, sw2, 60);
R.becomeSweethearts(sw1, sw2);
const sib = person(TCX + 3, TCY - 2, "villager", "devout");
sib.person!.parents = ["ancestor"]; sw2.person!.parents = ["ancestor"];
const r1 = person(TCX - 3, TCY - 3, "villager", "greedy"), r2 = person(TCX - 4, TCY - 3, "villager", "greedy");
V.addBond(r1, r2, -50);
const parties0 = new Set(K.courtParties(0).map((c) => c.id));
ok(!parties0.has(babe.id), "B: a child is never a party");
ok(K.courtCaseWeights(0).length === K.CASE_KINDS.length, `B: with the full map all ${K.CASE_KINDS.length} kinds are possible (${K.courtCaseWeights(0).map((x) => x.kind).join(", ")})`);
const expectPlace: Partial<Record<K.CaseKind, (d: K.Dispute) => boolean>> = {
  boundary: (d) => d.place!.x === FARM.x && d.place!.y === FARM.y && /farm plot/.test(d.place!.label),
  granaryTheft: (d) => d.place!.x === BARN.x && /Barn's granary/.test(d.place!.label),
  ironFirstPick: (d) => d.place!.x === SMITHY.x && d.a === P.smith.id,
  inheritance: (d) => d.data.dead === parentName && [kid1.id, kid2.id].includes(d.a) && [kid1.id, kid2.id].includes(d.b) && d.place!.x === HOUSE1.x,
  betrothal: (d) => [sw1.id, sw2.id].includes(d.a) && [sw1.id, sw2.id].includes(d.b) && d.data.objector === sib.person!.name,
  brawl: (d) => [r1.id, r2.id].includes(d.a) && [r1.id, r2.id].includes(d.b) && /Tavern/.test(d.place!.label),
  debt: (d) => !!d.data.good && Number(d.data.qty) > 0,
  livestock: (d) => d.place!.x === FARM.x && /cow pasture/.test(String(d.data.herd)) && d.b === P.herder.id,
  poacher: (d) => d.a === P.hunter.id && d.place!.x === HUT.x,
  widow: (d) => d.a === widow.id && d.b === mum.id && d.place!.x === HOUSE1.x,
  tithe: (d) => d.place!.x === CHURCH.x && colonists.get(d.a)!.person!.village!.trait === "devout",
};
for (const kind of K.CASE_KINDS) {
  const d = K.postDispute(0, kind);
  assert(typeof d !== "string", `${kind}: ${d}`);
  const a = colonists.get(d.a)!, b = colonists.get(d.b)!;
  ok(a.person!.village && b.person!.village && a.id !== b.id && (a.clan ?? 0) === 0 && (b.clan ?? 0) === 0 && d.aName === a.person!.name && d.bName === b.person!.name,
    `B: ${kind}: two named villagers of the clan (${d.aName} and ${d.bName})`);
  ok(expectPlace[kind]!(d), `B: ${kind}: built from the real state (${d.place?.label ?? JSON.stringify(d.data)})`);
  ok(K.rulingsOf(d).length >= 2 && K.rulingsOf(d).length <= 3, `B: ${kind}: ${K.rulingsOf(d).length} rulings`);
  K.disputes.splice(K.disputes.indexOf(d), 1);
}
// No Church / no devout: no tithe; no Blacksmith: no smith's case; no sweethearts: no betrothal.
tile(CHURCH.x, CHURCH.y, T.Empty); tile(SMITHY.x, SMITHY.y, T.Empty);
R.partSweethearts(sw1, sw2, "");
const kinds = K.courtCaseWeights(0).map((x) => x.kind);
ok(!kinds.includes("tithe") && !kinds.includes("ironFirstPick") && !kinds.includes("betrothal"), "B: no Church / smithy / sweethearts: no tithe, smith or betrothal case");

// ---- C: every ruling of every kind ----
fullWorld();
const p2 = person(TCX + 5, TCY + 5, "villager", "brave");
p2.person!.homeX = HOUSE1.x; p2.person!.homeY = HOUSE1.y;
const k1 = person(TCX + 6, TCY + 5, "villager", "greedy"), k2 = person(TCX + 7, TCY + 5, "villager", "gossip");
k1.person!.parents = [p2.id]; k2.person!.parents = [p2.id];
damageColonist(p2, 1e6);
const wd = person(HOUSE1.x, HOUSE1.y + 1, "villager", "devout"), hb = person(HOUSE1.x + 1, HOUSE1.y + 1, "villager", "brave");
for (const [x, y] of [[wd, hb], [hb, wd]] as const) (x.person!.spouse = y.id), (x.person!.partner = y.id), (x.person!.homeX = HOUSE1.x), (x.person!.homeY = HOUSE1.y);
damageColonist(hb, 1e6);
const m2 = person(TCX - 4, TCY + 4, "villager", "brave"), b2 = person(TCX - 4, TCY + 5, "villager");
b2.person!.child = true; b2.person!.parents = [m2.id];
const s1 = person(TCX + 1, TCY - 2, "villager", "brave"), s2 = person(TCX + 2, TCY - 2, "villager", "brave");
const rv1 = person(TCX - 3, TCY - 3, "villager", "greedy"), rv2 = person(TCX - 4, TCY - 3, "villager", "brave");
let ruled = 0;
for (const kind of K.CASE_KINDS) {
  const d0 = K.postDispute(0, kind);
  assert(typeof d0 !== "string", `C: ${kind}: ${d0}`);
  const n = K.rulingsOf(d0).length;
  K.disputes.length = 0;
  for (let i = 0; i < n; i++) {
    // Fresh relationships each time (a ruling may change them).
    V.addBond(s1, s2, 60 - V.bondOf(s1, s2.id));
    if (!R.sweetheartOf(s1)) R.becomeSweethearts(s1, s2);
    V.addBond(rv1, rv2, -50 - V.bondOf(rv1, rv2.id));
    resetOpinions();
    repZero();
    const d = K.postDispute(0, kind) as K.Dispute;
    assert(typeof d !== "string", `C: ${kind} #${i}: ${d}`);
    const r = K.rulingsOf(d)[i];
    const a = colonists.get(d.a)!, b = colonists.get(d.b)!;
    const e = K.rulingEffects(d, r);
    const stock0 = { ...state.stock };
    const bond0 = V.bondOf(a, b.id);
    const mood0 = K.courtHappiness(0);
    sent.length = 0;
    const text = K.courtRule(hero, d.id, r.id);
    ok(/^You rule: /.test(text) && !K.disputeOf(0), `C: ${kind}/${r.id}: ruled ("${r.label}")`);
    const ra = ruleReason(a), rb = ruleReason(b);
    ok((e.a === 0 ? !ra : ra?.d === e.a) && (e.b === 0 ? !rb : rb?.d === e.b), `C: ${kind}/${r.id}: ${d.aName} ${e.a >= 0 ? "+" : ""}${e.a}, ${d.bName} ${e.b >= 0 ? "+" : ""}${e.b} as foreseen`);
    // The base direction holds (traits and reputation only scale it; devout + church only adds).
    ok(Math.sign(e.a) === Math.sign(r.a) || (r.church && e.a > r.a) || r.a === 0, `C: ${kind}/${r.id}: ${d.aName} moves the way the ruling says (base ${r.a})`);
    const goodsOk = Object.entries(e.goods).every(([k, q]) => (state.stock as any)[k] - (stock0 as any)[k] === q);
    ok(goodsOk, `C: ${kind}/${r.id}: the stores change by ${JSON.stringify(e.goods)}`);
    const rep = K.courtReputation(0);
    ok(Object.entries(e.rep).every(([k, q]) => (rep as any)[k] === q) && Object.keys(r.rep).length > 0, `C: ${kind}/${r.id}: reputation ${JSON.stringify(rep)}`);
    if (r.bond) ok(Math.round(V.bondOf(a, b.id) - bond0) === r.bond || V.bondOf(a, b.id) === VILLAGE.BOND_MAX, `C: ${kind}/${r.id}: their bond ${r.bond > 0 ? "+" : ""}${r.bond}`);
    if (kind === "betrothal" && r.id === "release") ok(!R.sweetheartOf(a) && !R.sweetheartOf(b), "C: betrothal/release: they are no longer sweethearts");
    if (kind === "betrothal" && r.id !== "release") ok(R.sweetheartOf(a)?.id === b.id, `C: betrothal/${r.id}: still sweethearts`);
    if (e.mood) ok(Math.abs(K.courtHappiness(0) + (COURT.HARSH_HAPPINESS * rep.harsh) / COURT.REP_MAX - mood0 - e.mood) < 1e-9, `C: ${kind}/${r.id}: colony mood ${e.mood} today`);
    const q = C.crierPending(0).queue.find((x) => x.kind === "ruling");
    ok(!!q && q.texts.some((t) => t === `By order of the court, ${r.cry}`), `C: ${kind}/${r.id}: the crier calls "By order of the court, ${r.cry}"`);
    // A fresh crier between rulings (same game day: the deaths stay recent).
    C.restoreCrier(undefined);
    ruled++;
  }
}
ok(ruled >= 30, `C: ${ruled} rulings checked across ${K.CASE_KINDS.length} kinds`);
// Kin share: the inheritance heir's own child hears of it.
resetOpinions(); repZero();
const grandkid = person(TCX + 8, TCY + 5, "villager", "brave");
const dI = K.postDispute(0, "inheritance") as K.Dispute;
grandkid.person!.parents = [dI.a];
K.courtRule(hero, dI.id, "heir");
const heirApplied = ruleReason(colonists.get(dI.a)!)!.d;
// (Checked by its reason: a gossiping other side may also reach the child through village.ts's neighbour gossip.)
const kinReason = grandkid.person!.village!.reasons.find((r) => /your ruling for their parent/.test(r.text));
ok(kinReason?.d === Math.round(heirApplied * COURT.KIN_SHARE), `C: kin share: the heir's child ${kinReason?.d} (${kinReason?.text})`);
// Friends hear it through village.ts spread; rivals hear it inverted.
resetOpinions(); repZero();
const dS = K.postDispute(0, "debt") as K.Dispute;
const lender = colonists.get(dS.a)!;
const pal = person(TCX + 9, TCY + 9, "villager", "brave");
V.addBond(lender, pal, 80);
K.courtRule(hero, dS.id, "forgive");
ok(op(pal) > 0 && /heard from their friend/.test(pal.person!.village!.reasons[0].text), `C: the lender's friend hears of it (${op(pal)})`);
// A ruling that would empty the stores is refused.
resetOpinions(); repZero();
state.stock.gold = 3;
const dB = K.postDispute(0, "betrothal") as K.Dispute;
ok(/lack 15 gold/.test(K.courtRule(hero, dB.id, "dowry")) && !!K.disputeOf(0) && state.stock.gold === 3, "C: a ruling the stores cannot pay for is refused (nothing changes)");
K.disputes.length = 0;
state.stock.gold = 500;

// ---- D: trait colouring ----
fullWorld();
resetOpinions(); repZero();
const dg = K.postDispute(0, "debt") as K.Dispute;
const setT = (id: string, t: VillagerTrait) => (colonists.get(id)!.person!.village!.trait = t);
const rRepay = K.rulingsOf(dg).find((x) => x.id === "repay")!, rForgive = K.rulingsOf(dg).find((x) => x.id === "forgive")!, rStocks = K.rulingsOf(dg).find((x) => x.id === "stocks")!;
setT(dg.b, "greedy"); setT(dg.a, "devout");
ok(K.rulingEffects(dg, rRepay).b === Math.round(rRepay.b * COURT.GREEDY_LOSS_MULT), `D: greedy pays: ${rRepay.b} -> ${K.rulingEffects(dg, rRepay).b}`);
setT(dg.a, "greedy");
ok(K.rulingEffects(dg, rForgive).a === Math.round(rForgive.a * COURT.GREEDY_GAIN_MULT), "D: greedy gains: x1.25");
setT(dg.b, "brave");
ok(K.rulingEffects(dg, rStocks).b === Math.round(rStocks.b * COURT.BRAVE_FIRM_MULT), `D: brave in the stocks: ${rStocks.b} -> ${K.rulingEffects(dg, rStocks).b}`);
setT(dg.b, "devout"); setT(dg.a, "devout");
ok(K.rulingEffects(dg, rStocks).b === rStocks.b, "D: devout and a non-church ruling: unchanged");
setT(dg.a, "gossip");
ok(K.rulingEffects(dg, rRepay).rep.fair === Math.round(rRepay.rep.fair! * COURT.GOSSIP_REP_MULT), "D: a gossip party spreads the word: reputation x1.5");
ok(/a gossip will spread word/.test(K.rulingHint(dg, rRepay)), `D: the hint says so: ${K.rulingHint(dg, rRepay)}`);
setT(dg.a, "brave"); setT(dg.b, "greedy");
ok(K.rulingHint(dg, rRepay).includes(`${dg.bName} is greedy: the loss stings more`), `D: the hint names a greedy loser: ${K.rulingHint(dg, rRepay)}`);
K.disputes.length = 0;
// Devout and the Church's tithe: the devout party +5, other devout villagers +2.
person(TCX + 12, TCY + 12, "villager", "devout"); person(TCX + 13, TCY + 12, "villager", "devout"); person(TCX + 14, TCY + 12, "villager", "greedy");
resetOpinions(); repZero();
const dt = K.postDispute(0, "tithe") as K.Dispute;
const rT = K.rulingsOf(dt).find((x) => x.id === "tithe")!;
const eT = K.rulingEffects(dt, rT);
ok(eT.a === rT.a + COURT.DEVOUT_CHURCH_PARTY, `D: devout and a church ruling: ${rT.a} -> ${eT.a}`);
const bystander = [...colonists.values()].find((c) => c.person?.village?.trait === "devout" && c.id !== dt.a && c.id !== dt.b && !c.person.child)!;
const by0 = op(bystander);
K.courtRule(hero, dt.id, "tithe");
ok(op(bystander) - by0 === COURT.DEVOUT_CHURCH_BYSTANDER && /honoured the Church/.test(bystander.person!.village!.reasons[0].text), `D: a devout bystander (${bystander.person!.name}) +${COURT.DEVOUT_CHURCH_BYSTANDER}`);
const greedyNotDevout = [...colonists.values()].find((c) => c.person?.village?.trait === "greedy" && c.id !== dt.a && c.id !== dt.b)!;
ok(!greedyNotDevout.person!.village!.reasons.some((r) => /Church/.test(r.text)), "D: a greedy bystander does not care");
// The hint in plain words.
const dh = K.postDispute(0, "granaryTheft") as K.Dispute;
const hints = K.rulingsOf(dh).map((r) => K.rulingHint(dh, r));
ok(hints.every((h) => h.includes(dh.aName) && h.includes(dh.bName) && /you will be thought/.test(h)) && hints.some((h) => /costs \d+ \w+ from the stores/.test(h)) && hints.some((h) => /uneasy/.test(h)),
  `D: plain-words hints: ${hints.join(" | ")}`);
ok(!hints.some((h) => /[+-]\d+ opinion/.test(h)), "D: hints use words, not opinion numbers");
K.disputes.length = 0;

// ---- E: lapse after 2 days ----
fullWorld();
resetOpinions();
const dl = K.postDispute(0, "debt") as K.Dispute;
const la = colonists.get(dl.a)!, lb = colonists.get(dl.b)!;
la.person!.village!.trait = "brave"; lb.person!.village!.trait = "gossip";
nextDay(1);
ok(!!K.disputeOf(0) && op(la) === 0, "E: still waiting after 1 day");
sent.length = 0;
nextDay(1);
ok(!K.disputeOf(0), "E: lapsed after 2 days");
ok(op(la) === COURT.LAPSE_OPINION && op(lb) === Math.round(COURT.LAPSE_OPINION * COURT.GOSSIP_LAPSE_MULT), `E: both sides lose opinion (${op(la)}, gossip ${op(lb)})`);
ok(/never heard their case/.test(la.person!.village!.reasons[0].text), "E: the reason says so");
const ej = K.courtJournalEntries(hero).find((x) => x.id === `court-done:${dl.id}`);
ok(ej?.status === "complete" && /unheard/.test(ej.objective), "E: the journal shows it lapsed");
ok(C.crierPending(0).queue.some((q) => q.kind === "ruling" && q.texts.some((t) => /did not sit/.test(t))), "E: the crier calls the lapse");
ok(sent.some((m) => m.type === "event" && /gave up waiting for your ruling/.test(m.text)), "E: the hero is told");

// ---- F: the crier delivers to the clan only ----
fullWorld();
players.set("other", { id: "other", profileKey: "other", clan: 1, dead: false, hp: 100, x: 0, y: 0, input: { dx: 0, dy: 0 },
  socket: { readyState: 1, OPEN: 1, send: (m: string) => otherSent.push(JSON.parse(m)) } } as unknown as Player);
const df = K.postDispute(0, "boundary") as K.Dispute;
K.courtRule(hero, df.id, "split");
for (let i = 0; i < CRIER_GAP_SECONDS + 2; i++) {
  state.cycleTick += TICK_RATE - (state.cycleTick % TICK_RATE);
  C.updateCrier();
}
ok(calls().some((t) => t.startsWith(CRIER_PREFIX + "By order of the court, the strip by")), `F: the crier calls the ruling: ${calls().find((t) => /court/.test(t))}`);
ok(!otherSent.some((m) => m.type === "event" && m.category === "crier" && /court/.test(m.text)), "F: another clan's player does not hear it");
ok(C.crierLog().some((l) => l.kind === "ruling"), "F: logged as a ruling call");

// ---- G: reputation effects ----
fullWorld();
resetOpinions();
const dr = K.postDispute(0, "debt") as K.Dispute;
setT(dr.a, "brave"); setT(dr.b, "brave");
const rr = K.rulingsOf(dr).find((x) => x.id === "repay")!;
repZero();
const base = K.rulingEffects(dr, rr);
K.setCourtReputation(0, { fair: 100 });
ok(K.rulingEffects(dr, rr).b === Math.round(rr.b * (1 - COURT.FAIR_GRUMBLE_CUT)) && K.rulingEffects(dr, rr).a === base.a, `G: fair 100: the loser grumbles less (${base.b} -> ${K.rulingEffects(dr, rr).b}); the winner unchanged`);
repZero();
K.setCourtReputation(0, { generous: 100 });
const rf = K.rulingsOf(dr).find((x) => x.id === "forgive")!;
const eg = K.rulingEffects(dr, rf);
ok(eg.a === Math.round(rf.a * (1 + COURT.GENEROUS_OPINION_BONUS)), `G: generous 100: a pleased party more so (${rf.a} -> ${eg.a})`);
const costKey = Object.keys(rf.goods!)[0];
ok((eg.goods as any)[costKey] === -Math.ceil(-(rf.goods as any)[costKey] * (1 + COURT.GENEROUS_COST_BONUS)), `G: generous 100: payouts cost more (${(rf.goods as any)[costKey]} -> ${(eg.goods as any)[costKey]})`);
repZero();
ok(K.courtHappiness(0) === 0 && K.courtDesertionMult(0) === 1, "G: no reputation: no happiness change, desertion unchanged");
K.setCourtReputation(0, { harsh: 100 });
ok(Math.abs(K.courtHappiness(0) + COURT.HARSH_HAPPINESS) < 1e-9 && K.courtDesertionMult(0) === 1 - COURT.HARSH_DESERTION_CUT, `G: harsh 100: happiness -${COURT.HARSH_HAPPINESS}, desertion x${K.courtDesertionMult(0)}`);
ok(Math.abs(withClan(clanById(0), colonyHappinessParts).court + COURT.HARSH_HAPPINESS) < 1e-9, "G: colony happiness carries the court term");
K.disputes.length = 0;
const wHarsh = K.courtCaseWeights(0);
repZero();
const wNone = K.courtCaseWeights(0);
const tw = (ws: { kind: string; w: number }[], k: string) => ws.find((x) => x.kind === k)?.w ?? 0;
ok(tw(wHarsh, "granaryTheft") < tw(wNone, "granaryTheft") && Math.abs(tw(wHarsh, "poacher") - tw(wNone, "poacher") * (1 - COURT.HARSH_THEFT_CUT)) < 1e-9 && tw(wHarsh, "debt") === tw(wNone, "debt"),
  `G: harsh: theft cases rarer (granary ${tw(wNone, "granaryTheft")} -> ${tw(wHarsh, "granaryTheft")}), others the same`);
// Over many posts the theft share falls.
function theftShare(harsh: number) {
  let theft = 0;
  const N = 200;
  for (let i = 0; i < N; i++) {
    K.setCourtReputation(0, { harsh, fair: 0, generous: 0 });
    K.setCourtRoll(() => (i + 0.5) / N);
    const d = K.postDispute(0) as K.Dispute;
    if (d.kind === "granaryTheft" || d.kind === "poacher") theft++;
    K.disputes.length = 0;
  }
  K.setCourtRoll(null);
  return theft / N;
}
const share0 = theftShare(0), share100 = theftShare(100);
ok(share100 < share0 * 0.7, `G: theft cases ${Math.round(share0 * 100)}% of cases -> ${Math.round(share100 * 100)}% when harsh`);
// Moods last MOOD_DAYS; reputation fades at dawn.
repZero();
const dm = K.postDispute(0, "granaryTheft") as K.Dispute;
K.courtRule(hero, dm.id, "stocks");
const harshNow = K.courtReputation(0).harsh;
ok(harshNow >= 12 && Math.abs(K.courtHappiness(0) - (-2 - (COURT.HARSH_HAPPINESS * harshNow) / COURT.REP_MAX)) < 1e-9, `G: the stocks: mood -2 (and harsh ${harshNow}): ${K.courtHappiness(0)}`);
const moodOnly = () => K.courtHappiness(0) + (COURT.HARSH_HAPPINESS * K.courtReputation(0).harsh) / COURT.REP_MAX;
state.cycleTick += GAME_DAY_TICKS; K.courtDawn();
ok(Math.abs(moodOnly() + 2) < 1e-9, "G: the mood lasts into the next day");
state.cycleTick += GAME_DAY_TICKS; K.courtDawn();
ok(Math.abs(moodOnly()) < 1e-9, "G: and is gone after 2 days");
ok(K.courtReputation(0).harsh === harshNow - 2 * COURT.REP_DECAY_PER_DAY, `G: reputation fades ${COURT.REP_DECAY_PER_DAY} a dawn (harsh ${K.courtReputation(0).harsh})`);
K.setCourtReputation(0, { fair: 40, harsh: 10, generous: 5 });
const view = K.courtView(0);
ok(view.lead === "fair" && /Known as fair/.test(view.line), `G: the hero sheet's view: ${view.line}`);
repZero();
ok(K.courtView(0).lead === null && /Not yet known/.test(K.courtView(0).line), "G: no reputation yet: not known");

// ---- H: per clan ----
fullWorld();
clans.push(makeClan(1, "Rivals", 0x3366cc));
state.townCenters.push({ x: 40, y: 40, level: 1, hp: 1000, name: "Elmstead", clan: 1 } as any);
setTile(40 * W + 40, T.TownCenter);
tileClan.set(40 * W + 40, 1);
const other = { id: "hero2", profileKey: "court-test-hero-2", clan: 1, dead: false, hp: 100, x: 40.5 * TILE_SIZE, y: 43.5 * TILE_SIZE, input: { dx: 0, dy: 0 },
  socket: { readyState: 1, OPEN: 1, send: (m: string) => otherSent.push(JSON.parse(m)) } } as unknown as Player;
players.set(other.id, other);
for (let i = 0; i < 4; i++) person(42 + i, 42, "villager", undefined, 1);
const d0 = K.postDispute(0, "debt") as K.Dispute, d1 = K.postDispute(1, "debt") as K.Dispute;
ok(typeof d1 !== "string" && d1.clan === 1 && colonists.get(d1.a)!.clan === 1 && colonists.get(d1.b)!.clan === 1, `H: clan 1 gets its own case between its own people (${d1.aName} and ${d1.bName})`);
ok(K.disputeOf(0) === d0 && K.disputeOf(1) === d1, "H: one waiting case per clan");
ok(/no longer before the court/.test(K.courtRule(hero, d1.id, "repay")) && !!K.disputeOf(1), "H: clan 0's hero cannot rule clan 1's case");
K.courtRule(other, d1.id, "stocks");
ok(K.courtReputation(1).harsh >= 10 && K.courtReputation(0).harsh === 0, `H: reputation is per clan (clan 1 harsh ${K.courtReputation(1).harsh}, clan 0 harsh 0)`);
ok(K.courtJournalEntries(hero).every((e) => !e.id.endsWith(`:${d1.id}`)) && K.courtJournalEntries(other).some((e) => e.id === `court-done:${d1.id}`), "H: each clan's journal shows only its own cases");
clans.length = 1;

// ---- I: too few villagers ----
freshWorld();
person(TCX + 2, TCY + 2);
const kid = person(TCX + 3, TCY + 2);
kid.person!.child = true;
ok(K.postDispute(0) === "Too few villagers", "I: one adult and a child: no case");
K.updateCourt();
nextDay(6);
ok(!K.disputeOf(0) && K.courtNextDay(0) === gameDay() + COURT.RETRY_DAYS, "I: the clock keeps trying a day at a time and no case arises");
person(TCX + 4, TCY + 2);
nextDay(1);
ok(!!K.disputeOf(0), "I: a second adult arrives: a case follows");
freshWorld();
state.townCenters = [];
for (let i = 0; i < 4; i++) person(TCX + i, TCY + 2);
ok(K.postDispute(0) === "No hall to hold court in", "I: no Town Center: no case");

// ---- J: journal and the high seat ----
fullWorld();
const dj = K.postDispute(0, "boundary") as K.Dispute;
const je = K.courtJournalEntries(hero).find((x) => x.id === `court:${dj.id}`)!;
ok(je.status === "available" && je.marker?.x === TCX && /high seat/.test(je.objective) && /2 days before the case lapses/.test(je.progress!), `J: journal entry: "${je.title}", ${je.progress}`);
ok(K.courtView(0).pending?.includes(dj.aName) === true, "J: the hero sheet shows the waiting case");
const hall = {
  templateId: "hall", label: "Hall", level: 1, variant: 0, storey: 0, w: 6, h: 6, floor: "wood", wall: "wood",
  cells: "######" + "#....#" + "#....#" + "#....#" + "#....#" + "######",
  props: [{ prop: "throne", x: 2, y: 1 }], slots: [], exit: { x: 2, y: 4 }, spawn: { x: 2, y: 3 }, stairs: null,
} as any;
hero.interior = { key: `${TCX},${TCY}`, tx: TCX, ty: TCY, tile: T.TownCenter, level: 1, variant: 0, storey: 0, x: 2.5 * TILE_SIZE, y: 2.5 * TILE_SIZE } as any;
const ctx = (own: boolean) => ({ map: hall, own, hostile: false, refresh: () => {}, work: () => false });
sent.length = 0;
useFurniture(hero, hall.props[0], ctx(true));
const dlg = sent.filter((m) => m.type === "dialogue" && m.dialogue).at(-1)?.dialogue;
ok(dlg && dlg.text.includes(dj.aName) && dlg.text.includes(dj.bName) && /toward you/.test(dlg.text) && /(brave|greedy|devout|gossip)/.test(dlg.text), `J: the high seat shows the case and both parties: ${dlg?.text.split("\n").slice(2, 4).join(" / ")}`);
const nR = K.rulingsOf(dj).length;
ok(dlg.choices.length === nR + 2 && dlg.choices.slice(0, nR).every((c: any) => c.hint && /you will be thought/.test(c.hint)) && /Rest/.test(dlg.choices[nR].label) && /Close/.test(dlg.choices[nR + 1].label),
  `J: one choice per ruling with its plain-words hint, then Rest and Close (${dlg.choices.map((c: any) => c.label).join(" | ")})`);
sent.length = 0;
useFurniture(hero, hall.props[0], ctx(true), "rule", `${dj.id}:split`);
const after = sent.filter((m) => m.type === "dialogue" && m.dialogue).at(-1)?.dialogue;
ok(!K.disputeOf(0) && /You rule: Split/.test(after.text) && /No one waits to be heard/.test(after.text), "J: ruling from the high seat applies it and shows the outcome");
ok(sent.some((m) => m.type === "adventureJournal" && m.journal.entries.some((e: any) => e.id === `court-done:${dj.id}`)), "J: the journal is sent with the ruled case");
sent.length = 0;
useFurniture(hero, hall.props[0], ctx(false));
ok(/lord’s seat/.test(sent.filter((m) => m.type === "dialogue" && m.dialogue).at(-1)?.dialogue.text), "J: another lord's high seat holds no court");
hero.interior = undefined;

// ---- S: save / load ----
fullWorld();
K.setCourtReputation(0, { fair: 30, generous: 12 });
const ds = K.postDispute(0, "livestock") as K.Dispute;
const snap = JSON.parse(JSON.stringify(snapshotWorld()));
ok(snap.court && snap.court.disputes.length === 1 && snap.court.clans[0].rep.fair === 30, "S: the world snapshot carries the court (case, reputation)");
K.restoreCourt(undefined);
ok(!K.disputeOf(0) && K.courtReputation(0).fair === 0, "S: (cleared)");
K.restoreCourt(snap.court);
const back = K.disputeOf(0)!;
ok(back && back.id === ds.id && back.kind === "livestock" && back.aName === ds.aName && back.place?.x === ds.place?.x, "S: the waiting case is back");
ok(K.courtReputation(0).fair === 30 && K.courtReputation(0).generous === 12 && K.courtNextDay(0) === snap.court.clans[0].nextDay, "S: reputation and schedule are back");
ok(/^You rule:/.test(K.courtRule(hero, back.id, "fence")), "S: it can be ruled after the load");
const ds2 = K.postDispute(0, "debt") as K.Dispute;
ok(ds2.id > ds.id, "S: case ids keep counting after a load");
K.restoreCourt(undefined);
const dayOld = gameDay();
ok(!K.disputeOf(0) && K.courtReputation(0).fair === 0, "S: an older save (no court) loads with an empty court");
const due = K.courtNextDay(0) - dayOld;
ok(due >= COURT.INTERVAL_MIN_DAYS && due <= COURT.INTERVAL_MAX_DAYS, `S: ...and its first case is due in ${due} days`);
K.restoreCourt({ nextId: 5, clans: [{ id: 0, rep: { fair: "x" } as any, nextDay: 3, recent: ["nope"] as any, moods: [{ pts: 1 } as any] }], disputes: [{ kind: "bogus" } as any], done: [], deaths: [{} as any] } as any);
ok(!K.disputeOf(0) && K.courtReputation(0).fair === 0, "S: a malformed save is cleaned on load");

console.log(`\ncourt-regression: ${passed} checks passed`);
