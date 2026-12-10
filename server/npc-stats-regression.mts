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
import { ensurePersonStats, newPersonStats, onPersonality, statsConfig } from "./src/personStats.js";
import * as V from "./src/village.js";
import type { Colonist } from "./src/types.js";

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

console.log(`\n${passed} checks passed`);
process.exit(0);
