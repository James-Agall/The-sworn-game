// In-process regression for the town crier and tavern rumours (CRIER-2026-11-29.md; shared/src/crier.ts,
// server/src/crier.ts, server/src/rumours.ts). No server, no sockets: a hand-built map, a stub hero.
//   K  each announcement kind is called once: raid forecast at dusk, raid outcome at dawn (with the night's dead),
//      threat up / down, ruling, and the dusk news digest (birth, death, wedding, leaving, arrival) from the real
//      hooks (combat death, leaveColony, an immigrant at dawn) and direct calls
//   M  rate limit and merging: one call per CRIER_GAP_SECONDS, same-kind calls merged, dedupe keys, threat replaced,
//      the toast goes to the clan's players only, the Chronicle gets the line
//   R  rumour topics drawn from real state: camp strength (weakened / strong), camps near, town, siege, ore, cavern,
//      wagon, prowlers, gossip; the place named is revealed; fresh talk in the evening
//   W  wrong rumours: about 20% over many seeded draws; every lie only overstates (never calls a camp weak, never
//      shrinks a pack); a lie still names a real place
//   S  save / load of the crier (waiting calls, news, threat level); an older save (no crier) loads quiet
import assert from "node:assert/strict";
import { TileType as T, TILE_SIZE, TICK_RATE } from "@colony/shared/protocol";
import { CRIER_GAP_SECONDS, CRIER_KINDS, CRIER_PREFIX, RUMOUR_WRONG_SHARE, crierDigestText, crierMergedText, crierNameList } from "@colony/shared/crier";
import { GAME_DAY_TICKS } from "./src/constants.js";
import { buildingHp, colonists, hearths, mobs, parkedMobs, players, raidGroups, respawnQueue, sites, state } from "./src/state.js";
import { markTileRegistryStale, setTile } from "./src/chunks.js";
import { newPerson, spawnColonistForPost } from "./src/colonists.js";
import { chronicleEntries, restoreChronicle } from "./src/chronicle.js";
import { damageColonist } from "./src/combat.js";
import { peopleDawnForClan } from "./src/people.js";
import { isNightNow } from "./src/tiles.js";
import { isDuskNow } from "./src/structures.js";
import * as V from "./src/village.js";
import * as R from "./src/romance.js";
import * as TS from "./src/threat.js";
import * as PR from "./src/prowlers.js";
import * as C from "./src/crier.js";
import * as RU from "./src/rumours.js";
import type { Colonist, Player } from "./src/types.js";

const W = 200, H = 160, TCX = 100, TCY = 80;
let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
const sent: any[] = [];
const otherSent: any[] = [];
let hero: Player;

function freshWorld() {
  state.WORLD_TILES_X = W; state.WORLD_TILES_Y = H; state.worldWidth = W * TILE_SIZE; state.worldHeight = H * TILE_SIZE;
  state.tiles = new Uint8Array(W * H); state.biomes = new Uint8Array(W * H);
  state.cellHead = new Int32Array(W * H).fill(-1); state.cellNext = new Int32Array(64);
  state.siteGrounds = new Uint8Array(W * H); state.hostileMover = false; state.seasonsOff = true;
  state.routeCost = new Float64Array(W * H);
  state.explored = new Uint8Array(W * H); state.pendingExplored = [];
  colonists.clear(); mobs.clear(); parkedMobs.clear(); players.clear(); hearths.clear(); buildingHp.clear(); respawnQueue.length = 0;
  raidGroups.clear(); sites.clear();
  markTileRegistryStale();
  state.townCenters = [{ x: TCX, y: TCY, level: 1, hp: 1000, name: "Ashford" } as any];
  setTile(TCY * W + TCX, T.TownCenter);
  state.buildingTargetsDirty = true;
  state.cycleTick = 10 * GAME_DAY_TICKS;
  state.colonyHappiness = 70;
  state.difficulty = "normal";
  for (const k of Object.keys(state.stock)) (state.stock as any)[k] = 0;
  state.stock.grain = 500;
  restoreChronicle(undefined);
  V.restoreVillage(undefined);
  V.setVillageRequestRoll(() => 0.99);
  R.setRomanceRoll(() => 0);
  TS.restoreThreat(undefined);
  PR.restoreProwlers(undefined);
  C.restoreCrier(undefined);
  sent.length = 0; otherSent.length = 0;
  hero = {
    id: "hero1", profileKey: "crier-test-hero", clan: 0, dead: false, hp: 100, x: (TCX + 0.5) * TILE_SIZE, y: (TCY + 3.5) * TILE_SIZE,
    input: { dx: 0, dy: 0 }, socket: { readyState: 1, OPEN: 1, send: (m: string) => sent.push(JSON.parse(m)) },
  } as unknown as Player;
  players.set(hero.id, hero);
  // A player of another clan: never hears clan 0's crier.
  players.set("other", { id: "other", profileKey: "other", clan: 1, dead: false, hp: 100, x: 0, y: 0, input: { dx: 0, dy: 0 },
    socket: { readyState: 1, OPEN: 1, send: (m: string) => otherSent.push(JSON.parse(m)) } } as unknown as Player);
}
let born = 0;
function person(x: number, y: number, kind: Colonist["kind"] = "villager"): Colonist {
  const c = spawnColonistForPost(TCX, TCY, kind);
  c.person = newPerson("start", -1000 + born++);
  c.x = (x + 0.5) * TILE_SIZE; c.y = (y + 0.5) * TILE_SIZE;
  c.person.homeX = TCX; c.person.homeY = TCY;
  V.ensureNamedVillagers();
  return c;
}
const calls = () => sent.filter((m) => m.type === "event" && m.category === "crier").map((m) => m.text as string);
// Steps whole seconds through updateCrier.
function seconds(n: number) {
  for (let i = 0; i < n; i++) {
    state.cycleTick += TICK_RATE - (state.cycleTick % TICK_RATE);
    C.updateCrier();
  }
}
// To the next tick (a whole second) where `pred` holds.
function until(pred: () => boolean, max = GAME_DAY_TICKS * 2) {
  for (let i = 0; i < max / TICK_RATE; i++) {
    if (pred()) return;
    state.cycleTick += TICK_RATE - (state.cycleTick % TICK_RATE);
  }
  throw new Error("until: never");
}
const isDay = () => !isDuskNow() && !isNightNow();

// ---- pure helpers ----
ok(crierNameList(["A"]) === "A" && crierNameList(["A", "B"]) === "A and B" && crierNameList(["A", "B", "C"]) === "A, B and C", "names: A / A and B / A, B and C");
ok(crierNameList(["a", "b", "c", "d", "e", "f", "g"]) === "a, b, c, d, e and 2 others", "names: past five, 'and N others'");
ok(crierMergedText(["x", "x"]) === "x" && /\(and 1 earlier call: x\)/.test(crierMergedText(["x", "y"])), "merge: duplicates collapse; two calls become one");
ok(crierDigestText([{ kind: "birth", text: "t1", subject: "Ann" }, { kind: "death", text: "t2", subject: "Bob" }, { kind: "birth", text: "t3", subject: "Cy" }]) === "News of the day: born Ann and Cy; mourned Bob", "digest: grouped by kind");

// ---- K: each kind once ----
freshWorld();
for (let i = 0; i < 20; i++) person(TCX + 2 + (i % 5), TCY + 4 + Math.floor(i / 5), "militia").person = undefined;
state.stock.gold = 2500; // Q3.10: the army no longer raises the power; wealth (capped at 25) lets the threat reach 30
until(isDay);
seconds(1); // the first threat read is silent
ok(calls().length === 0, "K: the first threat read is silent (a loaded / new world does not announce its level)");
const lvl0 = TS.threatInfo().level;
TS.setThreatForTest(0, lvl0 >= 1 ? 5 : 30);
seconds(1);
const threatCall1 = calls().filter((t) => /threat:/.test(t));
ok(threatCall1.length === 1 && threatCall1[0].startsWith(CRIER_PREFIX), `K: threat level change called once: ${threatCall1[0]}`);
TS.setThreatForTest(0, lvl0 >= 1 ? 30 : 5);
seconds(CRIER_GAP_SECONDS + 1);
const threatCalls = calls().filter((t) => /threat:/.test(t));
ok(threatCalls.length === 2 && threatCalls.some((t) => /more dangerous/.test(t)) && threatCalls.some((t) => /calmer/.test(t)), "K: threat up and threat down both called");
ok(!otherSent.some((m) => m.type === "event" && m.category === "crier"), "M: another clan's player hears none of it");
seconds(CRIER_GAP_SECONDS * 2);
sent.length = 0;
// The day's news: a real death, a real leaving, a real immigrant, plus a birth and a wedding called directly.
const dead = person(TCX + 6, TCY + 6);
const deadName = dead.person!.name;
damageColonist(dead, 1e6);
const leaver = person(TCX + 7, TCY + 6);
const leaverName = leaver.person!.name;
V.leaveColony(leaver);
// Room for an immigrant: the threat test's soldiers go (the threat falls back to level 0, already called today).
for (const c of [...colonists.values()]) if (c.kind === "militia") colonists.delete(c.id);
peopleDawnForClan({ immigrant: true });
C.crierAnnounce(0, "birth", "A child is born in Ashford: Tilly", { subject: "Tilly", key: "birth:x" });
C.crierAnnounce(0, "wedding", "Ann and Bob are wed at the Church", { subject: "Ann and Bob" });
const news = C.crierPending().news;
ok(news.some((n) => n.kind === "death" && n.subject === deadName), `K: a named villager's death (combat) goes to the day's news (${deadName})`);
ok(news.some((n) => n.kind === "leaving" && n.subject === leaverName), "K: leaveColony goes to the day's news");
const arrived = news.find((n) => n.kind === "arrival");
ok(!!arrived, `K: an immigrant at dawn goes to the day's news (${arrived?.subject})`);
seconds(3);
ok(calls().length === 0, "K: village news waits for dusk");
// A raid committed for tonight.
raidGroups.set("g1", { id: "g1", memberIds: ["rm1"], faction: "banditBand", edge: "north", raidClan: 0 } as any);
mobs.set("rm1", { id: "rm1", hp: 10, x: 0, y: 0, raidClan: 0 } as any);
until(isDuskNow);
seconds(1);
const forecast = calls().filter((t) => /Raiders march on us tonight/.test(t));
ok(forecast.length === 1 && /bandits from the north/.test(forecast[0]), `K: dusk raid forecast called once: ${forecast[0]}`);
ok(C.crierPending().raidPending, "K: the raid is pending for the night");
seconds(CRIER_GAP_SECONDS + 1);
const digest = calls().filter((t) => /News of the day/.test(t));
ok(digest.length === 1 && digest[0].includes(`mourned ${deadName}`) && digest[0].includes(`left us ${leaverName}`) && digest[0].includes("born Tilly")
  && digest[0].includes("wed Ann and Bob") && digest[0].includes("welcomed"), `K: dusk digest names born / wed / mourned / left / welcomed: ${digest[0]}`);
ok(chronicleEntries().filter((e) => e.kind === "crier").some((e) => e.text.startsWith("News of the day")), "K: the digest is in the Chronicle");
// The night: a named villager dies in the raid; the raiders are gone by dawn.
const nightDead = person(TCX + 3, TCY + 3);
until(isNightNow);
damageColonist(nightDead, 1e6);
const soldier = person(TCX + 4, TCY + 3, "militia");
soldier.person = undefined;
damageColonist(soldier, 1e6);
mobs.delete("rm1");
raidGroups.clear();
seconds(5);
ok(calls().filter((t) => /Raiders march/.test(t)).length === 1, "K: the forecast is not called again that night");
until(isDay);
seconds(2);
const outcome = calls().filter((t) => /raiders are beaten back/.test(t));
ok(outcome.length === 1 && outcome[0].includes(nightDead.person!.name) && /and 1 more/.test(outcome[0]), `K: dawn raid outcome once, naming the night's dead: ${outcome[0]}`);
ok(!C.crierPending().news.some((n) => n.subject === nightDead.person!.name), "K: a death named at dawn is not repeated in the next digest");
seconds(CRIER_GAP_SECONDS * 3);
ok(calls().filter((t) => /beaten back|still lurk/.test(t)).length === 1, "K: the outcome is called once");
// A ruling (the court's hook).
sent.length = 0;
ok(C.crierAnnounce(0, "ruling", "By order of the court, Wat the miller is fined 10 gold for short weight", { key: "ruling:1" }), "K: ruling accepted");
seconds(1);
ok(calls().length === 1 && calls()[0] === `${CRIER_PREFIX}By order of the court, Wat the miller is fined 10 gold for short weight`, `K: ruling called: ${calls()[0]}`);
const kindsSeen = new Set(C.crierLog().map((l) => l.kind));
ok(["raidForecast", "raidOutcome", "threat", "ruling", "digest"].every((k) => kindsSeen.has(k as any)) && CRIER_KINDS.length === 10 && CRIER_KINDS.includes("festival"), `K: every kind reached the crier (festival called by festivals.ts) (${[...kindsSeen].join(", ")})`);

// ---- M: rate limit and merge ----
sent.length = 0;
seconds(CRIER_GAP_SECONDS + 1);
ok(!C.crierAnnounce(0, "ruling", "dup", { key: "ruling:1" }), "M: a key heard already is dropped");
C.crierAnnounce(0, "ruling", "Ruling one");
C.crierAnnounce(0, "ruling", "Ruling two");
C.crierAnnounce(0, "threat", "threat old");
C.crierAnnounce(0, "threat", "threat new");
seconds(1);
ok(calls().length === 1 && calls()[0].includes("Ruling two") && calls()[0].includes("Ruling one"), `M: two rulings in one slot are one merged call: ${calls()[0]}`);
seconds(CRIER_GAP_SECONDS - 2);
ok(calls().length === 1, `M: nothing more within ${CRIER_GAP_SECONDS} s`);
seconds(3);
ok(calls().length === 2 && calls()[1] === `${CRIER_PREFIX}threat new`, "M: a waiting threat call is replaced by the newer one");
for (let i = 0; i < 50; i++) C.crierAnnounce(0, "ruling", `spam ${i}`);
seconds(CRIER_GAP_SECONDS * 3);
ok(calls().length === 3, "M: a burst of 50 rulings is one call");

// ---- R: rumour topics from real state ----
freshWorld();
const px = TCX, py = TCY;
// A weakened bandit camp (2 of 8 alive) 30 tiles east.
const camp = { id: "camp1", faction: "bandit", keepX: px + 30, keepY: py, garrison: ["c1", "c2"], garrisonMax: 8, tier: 2, cleared: false, captured: false, name: "Redfang" } as any;
sites.set(camp.id, camp);
mobs.set("c1", { id: "c1", hp: 10 } as any); mobs.set("c2", { id: "c2", hp: 10 } as any);
const topics = () => RU.rumourTopics(px, py, 0);
const tp = (t: string) => topics().find((x) => x.topic === t);
ok(RU.campStrength(camp) === "weakened" && /took a beating/.test(tp("camp")!.truth()) && /30 tiles east/.test(tp("camp")!.truth()), `R: a weakened camp is told as weakened: ${tp("camp")!.truth()}`);
ok(/2 camps|3 camps/.test(tp("camps")!.lie().text) && /1 camp within/.test(tp("camps")!.truth()), "R: camps within a day's walk counted");
for (let i = 3; i <= 8; i++) { camp.garrison.push(`c${i}`); mobs.set(`c${i}`, { id: `c${i}`, hp: 10 } as any); }
ok(RU.campStrength(camp) === "strong" && /Stay clear/.test(tp("camp")!.truth()), "R: a full camp of 8 is told as strong");
const town = { id: "town1", faction: "human", keepX: px - 40, keepY: py, garrison: [], garrisonMax: 0, tier: 1, cleared: false, captured: false, name: "Millbrook", threat: { by: "camp1", fallTick: 1e9 } } as any;
sites.set(town.id, town);
ok(/Millbrook, 40 tiles west/.test(tp("town")!.truth()), "R: the nearest settlement");
ok(/Millbrook, 40 tiles west, is under siege by the bandits/.test(tp("strife")!.truth()), `R: a settlement under siege: ${tp("strife")!.truth()}`);
setTile((py + 20) * W + px, T.IronOre);
markTileRegistryStale();
ok(/iron in the rocks 20 tiles south/.test(tp("ore")!.truth()), "R: the nearest iron ore");
setTile((py - 25) * W + px, T.CaveEntrance);
markTileRegistryStale();
ok(/cavern 25 tiles north/.test(tp("cave")!.truth()), "R: a cavern not cleared: ore and loot");
const wag = spawnColonistForPost(TCX, TCY, "villager");
wag.x = (px + 10.5) * TILE_SIZE; wag.y = (py + 10.5) * TILE_SIZE;
wag.wagon = { level: 1, leg: "out", dest: "s:town1", destName: "Millbrook", route: [], danger: 0, cargo: {}, value: 40, proceeds: {}, waitUntil: 0 };
ok(/trade wagon is on the road 14 tiles south-east, bound for Millbrook, carrying about 40 gold/.test(tp("wagon")!.truth()), `R: a wagon on the road: ${tp("wagon")!.truth()}`);
PR.spawnProwlPack("wolves", { x: px, y: py + 35 }, 3);
ok(/a pack of 3 wolves/.test(tp("prowlers")!.truth()), `R: a prowling pack: ${tp("prowlers")!.truth()}`);
const a = person(TCX - 3, TCY + 3), b = person(TCX - 2, TCY + 3);
R.becomeSweethearts(a, b);
const g = tp("gossip")!.truth();
ok(g.includes(a.person!.name) && g.includes(b.person!.name) && /making eyes/.test(g), `R: gossip about the colony's sweethearts: ${g}`);
ok(new Set(topics().map((t) => t.topic)).size === 9, `R: all nine topics drawn from the world (${topics().map((t) => t.topic).join(", ")})`);
// Place marking: a told rumour that names a place reveals it on the minimap.
const revealedTopics = new Set<string>();
for (let i = 0; i < 200 && revealedTopics.size < 4; i++) {
  state.explored.fill(0);
  const r = RU.tellRumour(px, py, 0, `teller${i}:1:day`)!;
  if (!r.at || revealedTopics.has(r.topic)) continue;
  ok(state.explored[Math.round(r.at.y) * W + Math.round(r.at.x)] === 1, `R: the ${r.topic} rumour reveals its place on the minimap`);
  revealedTopics.add(r.topic);
}
// Fresh talk in the evening: the same patron tells different things day vs evening (for most patrons).
let differ = 0;
for (let i = 0; i < 40; i++) if (RU.drawRumour(px, py, 0, `p${i}:3:day`)!.text !== RU.drawRumour(px, py, 0, `p${i}:3:evening`)!.text) differ++;
ok(differ >= 20, `R: evening talk is fresh (${differ}/40 patrons tell something else than by day)`);
ok(RU.drawRumour(px, py, 0, "same:1:day")!.text === RU.drawRumour(px, py, 0, "same:1:day")!.text, "R: the same patron repeats the same thing until the evening");

// ---- W: wrong rumours ----
let wrong = 0;
const N = 4000;
for (let i = 0; i < N; i++) if (RU.drawRumour(px, py, 0, `Patron${i % 37}:${Math.floor(i / 37)}:${i % 2 ? "evening" : "day"}`)!.wrong) wrong++;
const share = wrong / N;
ok(Math.abs(share - RUMOUR_WRONG_SHARE) < 0.03, `W: ${(share * 100).toFixed(1)}% of ${N} seeded rumours are wrong (target ${RUMOUR_WRONG_SHARE * 100}%)`);
// Every lie overstates: a camp is never called weak; a pack is never smaller; a cave lie still points at a real cave.
camp.garrison = ["c1", "c2"];
ok(!/took a beating|finish it/.test(tp("camp")!.lie().text) && /Stay clear/.test(tp("camp")!.lie().text), `W: a weakened camp's lie exaggerates it as strong: ${tp("camp")!.lie().text}`);
ok(/a pack of 9 wolves/.test(tp("prowlers")!.lie().text), "W: a pack's lie triples it, never shrinks it");
ok(/gold/.test(tp("ore")!.lie().text) && /20 tiles south/.test(tp("ore")!.lie().text), "W: an ore lie (iron told as gold) still names the real seam");
ok(/25 tiles north/.test(tp("cave")!.lie().text) && tp("cave")!.lie().at?.x === px, "W: a cavern lie still points at a real cavern");
ok(/fallen/.test(tp("strife")!.lie().text) && /laden with silver/.test(tp("wagon")!.lie().text), "W: a siege lie is stale (fallen), a wagon lie exaggerates the cargo");
const forced = RU.drawRumour(px, py, 0, "forced", true)!;
ok(forced.wrong && forced.text.length > 10, `W: a forced lie: ${forced.text}`);
const goldBefore = state.stock.gold;
for (let i = 0; i < 200; i++) RU.tellRumour(px, py, 0, `harmless${i}`, );
ok(state.stock.gold === goldBefore && mobs.size === 8 + 3, "W: telling 200 rumours (lies included) costs nothing and spawns nothing");

// ---- S: save / load ----
freshWorld();
C.crierAnnounce(0, "ruling", "Saved ruling");
C.crierAnnounce(0, "birth", "born text", { subject: "Saved Baby", key: "birth:s" });
seconds(0);
const saved = JSON.parse(JSON.stringify(C.crierForSave()));
C.restoreCrier(undefined);
ok(C.crierPending().queue.length === 0 && C.crierPending().news.length === 0, "S: an older save (no crier) loads an empty crier");
C.restoreCrier(saved);
ok(C.crierPending().queue[0]?.texts[0] === "Saved ruling" && C.crierPending().news[0]?.subject === "Saved Baby", "S: waiting calls and today's news survive a save / load");
ok(!C.crierAnnounce(0, "birth", "again", { key: "birth:s" }), "S: dedupe keys survive a save / load");
until(isDay);
seconds(1);
ok(calls().some((t) => t.includes("Saved ruling")), "S: a restored waiting call is delivered");
// An older save in a dangerous world: the threat level is read silently, not announced on load.
freshWorld();
for (let i = 0; i < 25; i++) person(TCX + 2 + (i % 5), TCY + 4 + Math.floor(i / 5), "militia").person = undefined;
state.stock.gold = 2500; // Q3.10: wealth, not the army, lets the threat reach 34
TS.setThreatForTest(0, 34);
C.restoreCrier(undefined);
until(isDay);
seconds(3);
ok(calls().length === 0, `S: an older save at threat level ${TS.threatInfo().level} loads without a threat call`);

console.log(`\ncrier regression: ${passed} checks passed`);
