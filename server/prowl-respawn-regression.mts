// Q2.7 hostile respawn balance: in-process, seeded measurement of prowler packs round the home town (server/src/prowlers.ts).
// No server, no sockets: a hand-built grass map with one Town Center, one hero who roams the home area (a new goal
// every 30 s, up to HOME_ROAM tiles from the Town Center) and wins every fight FIGHT_S seconds after a pack wakes.
// Measures over DAYS game days, per seed: the gap between hostile arrivals (a pack waking on the hero) and the spawn
// distance of every new pack (from the Town Center and from the hero).
//   PROWL_DAYS=3 PROWL_SEEDS=1,...,6 (defaults) — the full measurement, printed
//   PROWL_QUICK=1                   one seed, one day: the fast check
import assert from "node:assert/strict";
import { TileType as T, TILE_SIZE } from "@colony/shared/protocol";
import { GAME_DAY_TICKS } from "./src/constants.js";
import { colonists, hearths, buildingHp, heroProfiles, mobs, parkedMobs, players, raidGroups, respawnQueue, state, buildingLevel } from "./src/state.js";
import { markTileRegistryStale, setTile } from "./src/chunks.js";
import * as TS from "./src/threat.js";
import * as PR from "./src/prowlers.js";
import { resetFollowers } from "./src/followers.js";
import { seedDice, unseedDice } from "./src/repeatable.js";
import type { Player } from "./src/types.js";

const quick = process.env.PROWL_QUICK === "1";
const DAYS = Number(process.env.PROWL_DAYS ?? (quick ? 1 : 3));
const SEEDS = (process.env.PROWL_SEEDS ?? (quick ? "1" : "1,2,3,4,5,6")).split(",").map(Number);
const W = 160, H = 120, TCX = 80, TCY = 60, HOME_ROAM = 40, FIGHT_S = 20, HERO_TILES_PER_S = 3;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function freshWorld(): Player {
  state.WORLD_TILES_X = W; state.WORLD_TILES_Y = H; state.worldWidth = W * TILE_SIZE; state.worldHeight = H * TILE_SIZE;
  state.tiles = new Uint8Array(W * H); state.biomes = new Uint8Array(W * H);
  state.cellHead = new Int32Array(W * H).fill(-1); state.cellNext = new Int32Array(64);
  state.siteGrounds = new Uint8Array(W * H); state.hostileMover = false; state.seasonsOff = true;
  state.routeCost = new Float64Array(W * H);
  colonists.clear(); mobs.clear(); parkedMobs.clear(); players.clear(); hearths.clear(); buildingHp.clear(); respawnQueue.length = 0;
  raidGroups.clear(); heroProfiles.clear(); buildingLevel.clear();
  markTileRegistryStale();
  state.townCenters = [{ x: TCX, y: TCY, level: 1, hp: 1000 } as any];
  setTile(TCY * W + TCX, T.TownCenter);
  state.buildingTargetsDirty = true;
  state.cycleTick = 0;
  state.difficulty = "normal";
  resetFollowers();
  TS.restoreThreat(undefined);
  PR.restoreProwlers(undefined);
  const hero = {
    id: "hero1", profileKey: "prowl-respawn-hero", clan: 0, dead: false, hp: 100, x: (TCX + 0.5) * TILE_SIZE, y: (TCY + 3.5) * TILE_SIZE,
    input: { dx: 0, dy: 0 }, socket: { readyState: 1, OPEN: 1, send: () => {} },
  } as unknown as Player;
  players.set(hero.id, hero);
  state.testProwlersEnabled = true;
  TS.updateThreat();
  return hero;
}

interface Run { arrivals: number[]; spawnTc: number[]; spawnHero: number[]; level: number }
function runSeed(seed: number): Run {
  // The server's own seeded dice (repeatable.ts): Math.random and the ids follow from the seed.
  seedDice(seed);
  try {
    const hero = freshWorld();
    const rng = mulberry32(seed * 7919 + 1);
    const seen = new Set<string>(), woke = new Map<string, number>();
    const out: Run = { arrivals: [], spawnTc: [], spawnHero: [], level: TS.threatInfo().level };
    let goal = { x: hero.x, y: hero.y };
    const end = Math.round(DAYS * GAME_DAY_TICKS);
    for (let tick = 1; tick <= end; tick++) {
      state.cycleTick = tick;
      // The hero roams the home area: building, gathering, exploring.
      if (tick % (30 * 20) === 1) {
        const a = rng() * Math.PI * 2, r = rng() * HOME_ROAM;
        goal = { x: (TCX + 0.5 + Math.cos(a) * r) * TILE_SIZE, y: (TCY + 0.5 + Math.sin(a) * r) * TILE_SIZE };
      }
      const dx = goal.x - hero.x, dy = goal.y - hero.y, d = Math.hypot(dx, dy), step = (HERO_TILES_PER_S * TILE_SIZE) / 20;
      if (d > step) { hero.x += (dx / d) * step; hero.y += (dy / d) * step; }
      PR.updateProwlers(0.05);
      const byPack = new Map<string, typeof members>();
      const members = Array.from(mobs.values()).filter((m) => m.prowl && m.prowl !== "ambush" && m.siteId && m.hp > 0);
      for (const m of members) {
        const list = byPack.get(m.siteId!);
        if (list) list.push(m); else byPack.set(m.siteId!, [m]);
      }
      for (const [id, list] of byPack) {
        if (!seen.has(id)) {
          seen.add(id);
          out.spawnTc.push(Math.min(...list.map((m) => Math.hypot(m.x / TILE_SIZE - TCX - 0.5, m.y / TILE_SIZE - TCY - 0.5))));
          out.spawnHero.push(Math.min(...list.map((m) => Math.hypot(m.x - hero.x, m.y - hero.y) / TILE_SIZE)));
        }
        if (!woke.has(id) && list.some((m) => m.guardianActive)) {
          woke.set(id, tick);
          out.arrivals.push(tick);
        }
        // The hero wins the fight FIGHT_S seconds after the pack woke.
        if ((woke.get(id) ?? Infinity) + FIGHT_S * 20 <= tick) for (const m of list) mobs.delete(m.id);
      }
    }
    return out;
  } finally {
    unseedDice();
  }
}

const gaps = (a: number[]) => a.slice(1).map((t, i) => (t - a[i]) / 20);
const avg = (a: number[]) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN);
const allGaps: number[] = [], allTc: number[] = [], allHero: number[] = [];
let arrivals = 0;
for (const seed of SEEDS) {
  const r = runSeed(seed);
  const g = gaps(r.arrivals);
  allGaps.push(...g); allTc.push(...r.spawnTc); allHero.push(...r.spawnHero); arrivals += r.arrivals.length;
  console.log(`seed ${seed} (threat level ${r.level}): ${r.arrivals.length} arrivals in ${DAYS} days, avg gap ${avg(g).toFixed(0)} s; ` +
    `${r.spawnTc.length} packs spawned, min ${Math.min(...r.spawnTc).toFixed(1)} tiles from the Town Center, min ${Math.min(...r.spawnHero).toFixed(1)} from the hero`);
}
const avgGap = avg(allGaps), minTc = Math.min(...allTc), minHero = Math.min(...allHero);
console.log(`ALL: ${arrivals} arrivals, avg gap ${avgGap.toFixed(0)} s (${(avgGap / 60).toFixed(1)} min); min spawn distance ${minTc.toFixed(1)} tiles from the Town Center, ${minHero.toFixed(1)} from the hero`);

// Q2.7 floors. Before Q2.7 (3 days x seeds 1-6): 47 arrivals, avg gap 189 s, min spawn 17.7 tiles from the Town
// Center and 17.7 from the hero. After: 31 arrivals, 286 s, 20.1 and 19.6. The gap floor needs the full run (one day has too few arrivals to average).
assert(arrivals >= DAYS * SEEDS.length, `the world is not empty: ${arrivals} arrivals (at least one a game day)`);
if (DAYS >= 3) assert(avgGap > 250, `avg gap between hostile arrivals ${avgGap.toFixed(0)} s > 250 s (189 s before Q2.7)`);
assert(minTc > 17.7 && minHero > 17.7, `spawns farther than before Q2.7 (17.7 tiles from the Town Center and from the hero)`);
assert(minTc >= PR.PROWL_RING_MIN_TILES - 1.5, `no pack spawns closer than ${PR.PROWL_RING_MIN_TILES} tiles to the Town Center (${minTc.toFixed(1)})`);
assert(minHero >= PR.PROWL_SPAWN_MIN_PLAYER_TILES - 1.5, `no pack spawns closer than ${PR.PROWL_SPAWN_MIN_PLAYER_TILES} tiles to the hero (${minHero.toFixed(1)})`);
console.log("PASS prowl respawn balance");
