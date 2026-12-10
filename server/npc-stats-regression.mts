// In-process regression for NPC stats, traits and passions (PLAN-NPC-STATS-2026-12-10.md). No server, no sockets: the
// modules run on a hand-built map.
//   A  the tables: 50 traits, one per kind, opposites never together, passions only where stats suit them
//   B  rolling: town average 5 (with the brave made Courageous), 0-2 traits, about 1 in 5 with a passion, children take
//      after their parents, flat mode (tests) is 5 / 5 / 5 with no dice thrown
//   C  people get stats: newPerson, a newborn, the brave personality is Courageous
//   D  save / load: stats round-trip, old saves rolled once, bad saved values made safe
import assert from "node:assert/strict";
import { TileType as T, TILE_SIZE } from "@colony/shared/protocol";
import {
  COURAGEOUS, NPC_STATS, PASSIONS, PASSION_RULE, STAT_TRAITS, STAT_TRAIT_BY_ID, flatStats, makeCourageous, passionFits, refreshStats,
  rollPersonStats, sanitizeStats, startValues, traitsClash, type PersonStats,
} from "@colony/shared/npcStats";
import { GAME_DAY_TICKS } from "./src/constants.js";
import { buildingHp, colonists, hearths, mobs, players, respawnQueue, state } from "./src/state.js";
import { markTileRegistryStale, setTile } from "./src/chunks.js";
import { newPerson, spawnColonistForPost } from "./src/colonists.js";
import {
  atPassion, complexWorkMult, jobFit, jobOfPost, ensurePersonStats, healthTakenMult, labourMult, newPersonStats, onPersonality, passionHappiness, qualityShift,
  regimentNerveMult, statsConfig, strengthDamageMult, swayMult, xpGainMult,
} from "./src/personStats.js";
import { PROGRESSION } from "@colony/shared/progression";
import { VILLAGE } from "@colony/shared/village";
import { damageColonist } from "./src/combat.js";
import { workSpeed } from "./src/progression.js";
import { builderRate } from "./src/colonists.js";
import { playerMoraleResist } from "./src/tactics.js";
import { chooseWorkerFor, freeFighterFor } from "./src/work.js";
import { statEffectLines } from "@colony/shared/npcStats";
import * as V from "./src/village.js";
import type { Colonist, Player } from "./src/types.js";
import { heroProfileOf, recomputeHeroProfile, restoreHeroProfiles, serializeHeroProfiles } from "./src/heroes.js";
import { gainSkill, lifeOf } from "./src/herolife.js";
import { heroStatValues, practise, updateStatPractice } from "./src/personStats.js";

const W = 80, H = 60, TCX = 40, TCY = 30;
let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };

function freshWorld() {
  state.WORLD_TILES_X = W; state.WORLD_TILES_Y = H; state.worldWidth = W * TILE_SIZE; state.worldHeight = H * TILE_SIZE;
  state.tiles = new Uint8Array(W * H); state.biomes = new Uint8Array(W * H);
  state.cellHead = new Int32Array(W * H).fill(-1); state.cellNext = new Int32Array(64);
  state.siteGrounds = new Uint8Array(W * H); state.hostileMover = false; state.seasonsOff = true;
  state.routeCost = new Float64Array(W * H);
  colonists.clear(); mobs.clear(); players.clear(); hearths.clear(); buildingHp.clear(); respawnQueue.length = 0;
  markTileRegistryStale();
  state.townCenters = [{ x: TCX, y: TCY, level: 1, hp: 1000 } as any];
  setTile(TCY * W + TCX, T.TownCenter);
  state.buildingTargetsDirty = true;
  state.cycleTick = 10 * GAME_DAY_TICKS + 100;
}
let born = 0;
function person(kind: Colonist["kind"] = "villager"): Colonist {
  const c = spawnColonistForPost(TCX, TCY, kind);
  c.person = newPerson("start", -1000 + born++);
  return c;
}
// A seeded generator (mulberry32) so the statistics are the same every run.
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

// ---- A: the tables ----
ok(STAT_TRAITS.length === 50 && STAT_TRAIT_BY_ID.size === 50, `A: 50 traits (${STAT_TRAITS.length})`);
ok(STAT_TRAITS.filter((t) => t.kind === "mind").length === 16 && STAT_TRAITS.filter((t) => t.kind === "body").length === 16 && STAT_TRAITS.filter((t) => t.kind === "spirit").length === 18, "A: 16 mind, 16 body, 18 spirit traits");
const g = STAT_TRAIT_BY_ID.get("genius")!, slow = STAT_TRAIT_BY_ID.get("slow")!, ox = STAT_TRAIT_BY_ID.get("oxStrong")!, sickly = STAT_TRAIT_BY_ID.get("sickly")!;
ok(g.mods.join() === "3,0,0" && STAT_TRAIT_BY_ID.get("brawler")!.mods.join() === "-2,2,1" && STAT_TRAIT_BY_ID.get("humble")!.mods.join() === "1,1,-1", "A: trait numbers as agreed (Genius +3/0/0, Brawler -2/+2/+1, Humble +1/+1/-1)");
ok(traitsClash(g, slow) && traitsClash(ox, sickly) && traitsClash(STAT_TRAIT_BY_ID.get("courageous")!, STAT_TRAIT_BY_ID.get("coward")!), "A: opposites clash (Genius / Slow, Ox-strong / Sickly, Courageous / Coward)");
ok(traitsClash(STAT_TRAIT_BY_ID.get("bookish")!, STAT_TRAIT_BY_ID.get("brawler")!) && !traitsClash(g, ox), "A: a hard pull both ways clashes across kinds (Bookish / Brawler); Genius + Ox-strong may meet");
ok(PASSIONS.length === 30 && PASSION_RULE.soldier && PASSION_RULE.builder && PASSION_RULE.priest, `A: one passion per profession plus Soldier, Builder, Priest (${PASSIONS.length})`);
const s = (int: number, str: number, spi: number) => ({ int, str, spi });
ok(passionFits("miner", s(5, 6, 5)) && !passionFits("miner", s(9, 5, 9)), "A: miner needs Strength 6+");
ok(passionFits("smith", s(6, 6, 1)) && !passionFits("smith", s(7, 4, 5)) && !passionFits("smith", s(6, 5, 5)), "A: smith needs Str 5+, Int 5+, total 12+");
ok(passionFits("jeweler", s(6, 1, 1)) && !passionFits("jeweler", s(5, 10, 10)), "A: jeweler needs Intelligence 6+");
ok(passionFits("priest", s(1, 1, 6)) && !passionFits("innkeeper", s(10, 10, 5)), "A: priest / innkeeper need Spirit 6+");
ok(passionFits("hunter", s(5, 6, 1)) && !passionFits("hunter", s(5, 5, 10)), "A: hunter needs Str + Int 11+");
ok(passionFits("soldier", s(1, 6, 1)) && passionFits("soldier", s(1, 1, 6)) && !passionFits("soldier", s(10, 5, 5)), "A: soldier needs Str 6+ or Spirit 6+");

// ---- B: rolling ----
{
  const rand = seeded(12345);
  const N = 40000;
  const people: PersonStats[] = [];
  for (let i = 0; i < N; i++) {
    const st = rollPersonStats(rand);
    // village.ts gives the four personalities in turn: a quarter are brave.
    if (i % 4 === 0) makeCourageous(st);
    people.push(st);
  }
  const avg = [mean(people.map((p) => p.int)), mean(people.map((p) => p.str)), mean(people.map((p) => p.spi))];
  ok(avg.every((a) => Math.abs(a - 5) < 0.1), `B: town average stays 5 (Int ${avg[0].toFixed(3)}, Str ${avg[1].toFixed(3)}, Spi ${avg[2].toFixed(3)})`);
  ok(people.every((p) => [p.int, p.str, p.spi].every((v) => Number.isInteger(v) && v >= 1 && v <= 10)), "B: every score is a whole number 1-10");
  ok(people.every((p) => (p.t?.length ?? 0) <= 2), "B: 0-2 traits each");
  const clash = people.find((p) => p.t && p.t.length === 2 && traitsClash(STAT_TRAIT_BY_ID.get(p.t[0])!, STAT_TRAIT_BY_ID.get(p.t[1])!));
  ok(!clash, `B: opposites never together ${clash ? JSON.stringify(clash.t) : ""}`);
  const counts = [0, 1, 2].map((n) => people.filter((p, i) => i % 4 !== 0 && (p.t?.length ?? 0) === n).length / (N * 0.75));
  ok(Math.abs(counts[0] - 0.35) < 0.02 && Math.abs(counts[1] - 0.45) < 0.02 && Math.abs(counts[2] - 0.2) < 0.02, `B: trait counts about 35/45/20% (${counts.map((c) => (c * 100).toFixed(1)).join("/")})`);
  ok(people.every((p, i) => (i % 4 === 0) === !!p.t?.includes(COURAGEOUS)), "B: only the brave are Courageous");
  const used = new Set(people.flatMap((p) => p.t ?? []));
  ok(used.size === 50, `B: every trait turns up (${used.size})`);
  const passionate = people.filter((p) => p.p);
  ok(Math.abs(passionate.length / N - NPC_STATS.PASSION_CHANCE) < 0.03, `B: about 1 in 5 has a passion (${((passionate.length / N) * 100).toFixed(1)}%)`);
  ok(passionate.every((p) => passionFits(p.p!, p)), "B: every passion suits its person's stats");
  ok(new Set(passionate.map((p) => p.p)).size === 30, "B: every passion turns up, nobody guaranteed one");
  // Children: a strong couple's children are stronger than average, but closer to 5 than their parents.
  const strong = s(5, 9, 5);
  const kids = Array.from({ length: 4000 }, () => rollPersonStats(rand, [strong, strong]));
  const kidStr = mean(kids.map((k) => k.str));
  ok(kidStr > 6.2 && kidStr < 8, `B: children take after their parents (Str 9 parents: children average ${kidStr.toFixed(2)})`);
  // The same dice give the same person.
  ok(JSON.stringify(rollPersonStats(seeded(7))) === JSON.stringify(rollPersonStats(seeded(7))), "B: a roll is a pure function of the dice");
  // Flat (tests): 5 / 5 / 5, no trait, no passion, no dice.
  let calls = 0;
  const real = Math.random;
  Math.random = () => (calls++, real());
  statsConfig.flat = true;
  const flat = newPersonStats();
  statsConfig.flat = false;
  Math.random = real;
  ok(flat.int === 5 && flat.str === 5 && flat.spi === 5 && !flat.t && !flat.p && calls === 0, "B: flat mode is 5 / 5 / 5 with no trait or passion and throws no dice");
}

// ---- C: people get stats ----
freshWorld();
{
  const a = person(), b = person();
  ok(!!a.person!.stats && !!b.person!.stats, "C: a new person has stats");
  ok([a, b].every((c) => { const st = c.person!.stats!; const v = startValues(st); return v[0] === st.int && v[1] === st.str && v[2] === st.spi; }), "C: scores are base + traits (no growth yet)");
  // Named: the brave get Courageous.
  for (let i = 0; i < 6; i++) person();
  V.ensureNamedVillagers();
  const brave = [...colonists.values()].filter((c) => c.person?.village?.trait === "brave");
  ok(brave.length >= 1 && brave.every((c) => c.person!.stats!.t?.includes(COURAGEOUS)), `C: the brave (${brave.length}) are Courageous`);
  ok([...colonists.values()].filter((c) => c.person?.village?.trait !== "brave").every((c) => !c.person!.stats!.t?.includes(COURAGEOUS)), "C: nobody else is");
  const before = JSON.stringify(brave[0].person!.stats);
  onPersonality(brave[0].person!);
  ok(JSON.stringify(brave[0].person!.stats) === before, "C: made Courageous once only");
}

// ---- D: save / load ----
{
  const c = [...colonists.values()][0];
  c.person!.stats = refreshStats({ b: [7, 3, 6], t: ["clever", "frail"], g: [1, 0, 2], x: [100, 0, 50], p: "jeweler", int: 0, str: 0, spi: 0 });
  const saved = JSON.parse(JSON.stringify(c.person));
  const old = [...colonists.values()][1];
  delete old.person!.stats;
  const bad = [...colonists.values()][2];
  (bad.person as any).stats = { b: [99, -4, "x"], t: ["nope"] };
  const bent = [...colonists.values()][3];
  (bent.person as any).stats = { b: [12, 0, 5], t: ["genius", "nope", "oxStrong", "calm"], g: [9, -1, 1], p: "astronaut", int: 1, str: 1, spi: 1 };
  c.person = saved;
  ensurePersonStats();
  const st = c.person!.stats!;
  ok(st.b.join() === "7,3,6" && st.t!.join() === "clever,frail" && st.g!.join() === "1,0,2" && st.x!.join() === "100,0,50" && st.p === "jeweler", "D: stats round-trip through a save");
  ok(st.int === 10 && st.str === 1 && st.spi === 8, `D: scores recomputed on load (${st.int}/${st.str}/${st.spi})`);
  ok(!!old.person!.stats && Number.isInteger(old.person!.stats.int), "D: a person from an old save is rolled once on load");
  const rolled = JSON.stringify(old.person!.stats);
  ensurePersonStats();
  ok(JSON.stringify(old.person!.stats) === rolled, "D: ... and keeps those stats on the next load");
  ok(!!bad.person!.stats && Number.isInteger(bad.person!.stats.str), "D: an unreadable saved record is rolled afresh");
  const b2 = bent.person!.stats!;
  ok(b2.b.join() === "10,1,5" && b2.t!.join() === "genius,oxStrong" && b2.g!.join() === "3,0,1" && !b2.p, `D: out-of-range values clamped, unknown traits / passion dropped (${JSON.stringify(b2)})`);
  ok(JSON.stringify(sanitizeStats(flatStats())) === JSON.stringify(flatStats()), "D: flat stats round-trip unchanged");
}

// ---- E: effects ----
freshWorld();
{
  const at = (c: Colonist, int: number, str: number, spi: number, p?: PersonStats["p"]) => {
    c.person!.stats = refreshStats({ b: [int, str, spi], int: 0, str: 0, spi: 0, ...(p ? { p } : {}) });
    return c;
  };
  const five = at(person(), 5, 5, 5), smart = at(person(), 7, 5, 5, "jeweler"), dull = at(person(), 1, 5, 5), strong = at(person(), 5, 9, 5), weak = at(person(), 5, 1, 5);
  const recipe = PROGRESSION.recipes.find((r) => (r.workerLevel ?? 1) >= 2)!, simple = PROGRESSION.recipes.find((r) => (r.workerLevel ?? 1) < 2 && (r.stationLevel ?? 1) < 2)!;
  // A score of 5 (and non-people, and enemies) changes nothing, and throws no dice.
  let dice = 0;
  const real = Math.random;
  Math.random = () => (dice++, real());
  const mobLike = { id: "m", kind: "villager" } as unknown as Colonist;
  const fiveAll = [xpGainMult(five, "miner"), complexWorkMult(five, recipe), labourMult(five), healthTakenMult(five), strengthDamageMult(five), swayMult(five), regimentNerveMult([five, five]),
    xpGainMult(mobLike, "miner"), labourMult(mobLike), healthTakenMult(mobLike), strengthDamageMult(mobLike), regimentNerveMult([mobLike])];
  const q5 = qualityShift(five) + qualityShift(mobLike);
  Math.random = real;
  ok(fiveAll.every((m) => m === 1) && q5 === 0 && dice === 0, `E: a score of 5 (or no stats) is x1 everywhere, no dice (${fiveAll.join(",")})`);
  // Intelligence.
  ok(Math.abs(xpGainMult(smart, "miner") - 1.16) < 1e-9 && Math.abs(xpGainMult(dull, "miner") - 0.68) < 1e-9, "E: Intelligence: XP +8% a point (7: x1.16, 1: x0.68)");
  ok(Math.abs(xpGainMult(smart, "jeweler") - 1.16 * 1.5) < 1e-9, "E: passion: +50% XP in the trade they love");
  ok(Math.abs(complexWorkMult(smart, recipe) - 1.08) < 1e-9 && complexWorkMult(smart, simple) === 1, "E: Intelligence speeds complex recipes only (+4% a point)");
  Math.random = () => 0;
  const up = qualityShift(smart), down = qualityShift(dull);
  Math.random = () => 0.999;
  const none = qualityShift(smart);
  Math.random = real;
  ok(up === 1 && down === -1 && none === 0, "E: Intelligence: now and then a grade better (above 5) or worse (below 5)");
  let ups = 0;
  for (let i = 0; i < 20000; i++) ups += qualityShift(smart);
  ok(Math.abs(ups / 20000 - 0.08) < 0.01, `E: ... about 4% a point (Int 7: ${((ups / 20000) * 100).toFixed(1)}% of batches)`);
  // Strength.
  ok(Math.abs(labourMult(strong) - 1.18) < 1e-9 && Math.abs(labourMult(weak) - 0.82) < 1e-9, "E: Strength: labour +4.5% a point");
  ok(Math.abs(strengthDamageMult(strong) - 1.16) < 1e-9 && Math.abs(strengthDamageMult(weak) - 0.84) < 1e-9, "E: Strength: damage +4% a point");
  for (const c of [five, strong, weak]) { c.hp = c.maxHp = 100; damageColonist(c, 12); }
  ok(five.hp === 88 && Math.abs(strong.hp - (100 - 12 / 1.2)) < 1e-9 && Math.abs(weak.hp - (100 - 12 / 0.8)) < 1e-9, `E: Strength: health (+5% a point): a 12 blow costs ${100 - five.hp} / ${(100 - strong.hp).toFixed(1)} / ${(100 - weak.hp).toFixed(1)} at 5 / 9 / 1`);
  state.testUnlockAll = true;
  for (const c of [five, strong]) { c.kind = "lumberjack"; c.postX = 10; c.postY = 10; }
  setTile(10 * W + 10, T.LumberjackPost);
  const ws5 = workSpeed(five), ws9 = workSpeed(strong);
  ok(Math.abs(ws9 / ws5 - 1.18) < 1e-9, `E: a woodcutter's work speed follows Strength (${ws5.toFixed(3)} -> ${ws9.toFixed(3)})`);
  setTile(10 * W + 10, T.Bakery);
  ok(workSpeed(strong) === workSpeed(five), "E: ... a baker's does not");
  state.testUnlockAll = false;
  for (const c of [five, strong]) c.kind = "villager";
  const b5 = builderRate(five), b9 = builderRate(strong);
  ok(Math.abs(b9 / b5 - 1.18) < 1e-9, "E: building speed follows Strength");
  // Spirit: nerve and leading.
  const brave = [0, 1, 2].map(() => at(person("militia"), 5, 5, 8)), shaky = [0, 1, 2].map(() => at(person("militia"), 5, 5, 2));
  const led = [at(person("militia"), 5, 5, 9), ...[0, 1].map(() => at(person("militia"), 5, 5, 5))];
  ok(regimentNerveMult(brave) < 0.85 && regimentNerveMult(shaky) > 1.15, `E: Spirit: a steady regiment loses morale slower (${regimentNerveMult(brave).toFixed(2)}), a shaky one faster (${regimentNerveMult(shaky).toFixed(2)})`);
  ok(regimentNerveMult(led) < 1, `E: a good leader steadies the rest (${regimentNerveMult(led).toFixed(2)})`);
  for (const c of [...brave, ...shaky]) { c.x = (TCX + 0.5) * TILE_SIZE; c.y = (TCY + 20.5) * TILE_SIZE; }
  const far = { x: (TCX + 0.5) * TILE_SIZE, y: (TCY + 20.5) * TILE_SIZE };
  state.testPlayersIgnored = true;
  const r5 = playerMoraleResist([five], far.x, far.y), r8 = playerMoraleResist(brave, far.x, far.y);
  ok(Math.abs(r8 / r5 - regimentNerveMult(brave)) < 1e-9, `E: the regiment's morale drain takes it (${r5.toFixed(3)} -> ${r8.toFixed(3)})`);
  // Spirit: sway.
  const teller = person(), plain = person(), f1 = person(), f2 = person();
  // Named first (the brave would be made Courageous), then the scores under test.
  V.ensureNamedVillagers();
  at(teller, 5, 5, 9);
  at(plain, 5, 5, 5);
  for (const c of [teller, plain, f1, f2]) { const m = c.person!.village!; m.trait = "devout"; m.opinion = 0; m.reasons = []; delete m.bonds; }
  V.addBond(teller, f1, 100);
  V.addBond(plain, f2, 100);
  V.addOpinion(teller, 30, "test deed");
  V.addOpinion(plain, 30, "test deed");
  const heard1 = f1.person!.village!.opinion, heard2 = f2.person!.village!.opinion;
  ok(heard1 > heard2 && heard2 === Math.round(30 * VILLAGE.FRIEND_SHARE), `E: Spirit: a villager's word carries further (friend hears ${heard1} vs ${heard2})`);
  // Passion: happiness at the work they love.
  colonists.clear();
  const soldier = at(person("militia"), 5, 7, 5, "soldier");
  person("villager");
  ok(atPassion(soldier) && Math.abs(passionHappiness(0) - NPC_STATS.PASSION_HAPPY_MAX / 2) < 1e-9, `E: passion: a happiness lift while doing it (${passionHappiness(0)})`);
  soldier.person!.stats!.p = "baker";
  ok(!atPassion(soldier) && passionHappiness(0) === 0, "E: ... none away from it");
}

// ---- F: the person card and best-suited-first ----
freshWorld();
{
  const at = (c: Colonist, int: number, str: number, spi: number, p?: PersonStats["p"], t?: string[]) => {
    c.person!.stats = refreshStats({ b: [int, str, spi], int: 0, str: 0, spi: 0, ...(p ? { p } : {}), ...(t ? { t } : {}) });
    return c;
  };
  const a = at(person(), 6, 4, 5, "miner", ["clever"]);
  a.person!.stats!.g = [1, 0, 0];
  refreshStats(a.person!.stats!);
  const card = V.personCard(0, a.id)!;
  ok(card.stats!.int === 9 && card.stats!.str === 4 && card.stats!.spi === 5 && card.stats!.start.join() === "8,4,5", `F: the card shows exact scores and growth (${JSON.stringify(card.stats)})`);
  ok(card.stats!.traits.length === 1 && card.stats!.traits[0].label === "Clever" && card.stats!.traits[0].mods.join() === "2,0,0" && card.stats!.passion === "Miner", "F: ... traits and passion");
  ok(statEffectLines({ int: 9, str: 4, spi: 5 }).length === 2 && statEffectLines({ int: 5, str: 5, spi: 5 }).length === 0, "F: effect lines only for scores that are not 5");
  // A soldier's card too.
  const sol = at(person("militia"), 5, 7, 5);
  ok(V.personCard(0, sol.id)?.stats?.str === 7, "F: soldiers have a card with stats");
  // Assignment: a Quarry post (mason, strength work).
  colonists.clear();
  setTile(12 * W + 12, T.RockMinePost);
  const job = jobOfPost("rockMiner", 12, 12);
  const weakNear = at(person(), 5, 3, 5), strongFar = at(person(), 5, 8, 5), lover = at(person(), 5, 6, 5, job);
  weakNear.postX = 12; weakNear.postY = 13;
  for (const c of [strongFar, lover]) { c.postX = 40; c.postY = 50; }
  ok(job !== undefined && jobFit(lover, job).love === 1 && jobFit(strongFar, job).suit === 8, `F: a post's trade (${job}) and how people suit it`);
  ok(jobFit(lover, job).text === "♥ loves it" && jobFit(strongFar, job).text === "Str 8" && jobFit(at(person(), 5, 5, 5), job).text === "", "F: fit text for lists");
  let pick = chooseWorkerFor(0, 12, 12, "rockMiner");
  ok(pick === lover, `F: auto-assign prefers who loves the trade (${pick?.person?.name})`);
  delete lover.person!.stats!.p;
  pick = chooseWorkerFor(0, 12, 12, "rockMiner");
  ok(pick === strongFar, "F: ... then the best suited (Strength for quarrying), before the nearest");
  for (const c of [...colonists.values()]) at(c, 5, 5, 5);
  pick = chooseWorkerFor(0, 12, 12, "rockMiner");
  ok(pick === weakNear, "F: all at 5: the nearest, as before");
  strongFar.person!.xp = { miner: 120 };
  at(lover, 5, 9, 5);
  pick = chooseWorkerFor(0, 12, 12, "rockMiner");
  ok(pick === strongFar, "F: a higher skill level still beats better stats");
  // Soldiering: love, then Str / Spirit.
  for (const c of [...colonists.values()]) at(c, 5, 5, 5);
  at(strongFar, 5, 5, 8);
  ok(freeFighterFor(0, 12, 12) === strongFar, "F: soldier training takes the steadiest first");
}

// ---- G: growth by practice, the hero ----
{
  freshWorld();
  const st = flatStats();
  let grew = 0;
  practise(st, 1, NPC_STATS.GROW_SECONDS - 1, () => grew++);
  ok(st.str === 5 && grew === 0, "G: no point before a full stint of practice");
  practise(st, 1, 1, () => grew++);
  ok(st.str === 6 && grew === 1 && st.g![1] === 1 && st.x![1] === 0, "G: +1 Strength after GROW_SECONDS of it");
  for (let i = 0; i < 5; i++) practise(st, 1, NPC_STATS.GROW_SECONDS);
  ok(st.str === 5 + NPC_STATS.GROW_MAX && st.g![1] === NPC_STATS.GROW_MAX, `G: growth stops at +${NPC_STATS.GROW_MAX}`);
  const hi = flatStats(); hi.b = [10, 5, 5]; refreshStats(hi);
  practise(hi, 0, NPC_STATS.GROW_SECONDS);
  ok(hi.int === 10 && !hi.g?.[0], "G: never above 10");
  ok(sanitizeStats(JSON.parse(JSON.stringify(st)))!.str === st.str, "G: growth survives a save");

  // A day's practice through the once-a-second update: a builder grows Strength, a fighter Spirit.
  const b = person("builder"), f = person("soldier");
  for (const c of [b, f]) c.person!.stats = flatStats();
  b.state = "building"; f.state = "attacking";
  for (let i = 0; i < NPC_STATS.GROW_SECONDS; i++) updateStatPractice();
  ok(b.person!.stats!.str === 6 && b.person!.stats!.int === 5, `G: building is Strength practice (${b.person!.stats!.str})`);
  ok(f.person!.stats!.spi === 5 + NPC_STATS.GROW_MAX && f.person!.stats!.str === 5, `G: fighting is Spirit practice, faster (${f.person!.stats!.spi})`);
  statsConfig.flat = true;
  const before = JSON.stringify(b.person!.stats);
  for (let i = 0; i < NPC_STATS.GROW_SECONDS; i++) updateStatPractice();
  ok(JSON.stringify(b.person!.stats) === before, "G: no growth with flat stats (tests)");
  statsConfig.flat = false;

  // The hero: 5 / 5 / 5, no traits; Strength into health and damage; Intelligence into skill XP; saved.
  const p = { id: "statsHero", profileKey: "statsHero", clan: 0, x: TCX * TILE_SIZE, y: TCY * TILE_SIZE, hp: 100, dead: false, input: { dx: 0, dy: 0 },
    socket: { OPEN: 1, readyState: 1, send: () => {} } } as unknown as Player;
  players.set(p.id, p);
  const prof = heroProfileOf(p);
  const v = heroStatValues(p);
  ok(v.int === 5 && v.str === 5 && v.spi === 5 && !prof.npcStats!.t, "G: the hero starts 5 / 5 / 5 with no traits");
  const hp5 = prof.stats.maxHp, dmg5 = prof.stats.damageMult;
  const skillXp = () => lifeOf(p).skills.trading ?? 0;
  const x0 = skillXp();
  gainSkill(p, "trading", 10);
  const x1 = skillXp();
  prof.npcStats!.b = [8, 8, 5]; refreshStats(prof.npcStats!);
  recomputeHeroProfile(prof);
  ok(prof.stats.maxHp > hp5 && prof.stats.damageMult > dmg5, `G: hero Strength 8: more health (${hp5} -> ${prof.stats.maxHp}) and damage`);
  gainSkill(p, "trading", 10);
  const x2 = skillXp();
  ok(x2 - x1 > x1 - x0 && x1 - x0 === 10, `G: hero Intelligence 8 learns faster (${x1 - x0} -> ${x2 - x1})`);
  restoreHeroProfiles(JSON.parse(JSON.stringify(serializeHeroProfiles())));
  const back = heroProfileOf(p);
  ok(back.npcStats?.int === 8 && back.stats.maxHp === prof.stats.maxHp, "G: hero stats survive a save (and still count)");
  ok(regimentNerveMult([person("soldier")].map((c) => ((c.person!.stats = flatStats()), c)), 9) < 1, "G: a high-Spirit hero leading steadies a regiment (less morale drain)");
  players.delete(p.id);
}

console.log(`\n${passed} checks passed`);
process.exit(0);
