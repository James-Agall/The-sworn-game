// Night raids strike the weak point of the walls (QUEUE-2026-12-19 Q2.6): in-process on a hand-built map (no server, no
// language model). A wooden ring round the Town Center with, per seeded run, one gap (or one battered gate) somewhere
// on it and the raid coming from a random edge point: where the raid strikes is counted over 12 seeds.
// "Strikes": the raid's march goal (its objective's approach, else the Town Center) and then the first thing its
// leader picks from there (pickBuildingTarget: the wall / gate it breaks, or for a gap the route in through it).
import assert from "node:assert/strict";
import { TileType as T, TILE_SIZE } from "@colony/shared/protocol";
import { buildingHp, colonists, gates, mobs, players, raidGroups, state } from "./src/state.js";
import { markTileRegistryStale, setTile } from "./src/chunks.js";
import { colonyWeakSpots, pickRaidAssault } from "./src/groupTactics/assault.js";
import { pickBuildingTarget } from "./src/mobs.js";
import { breachStepCost, isBreachObstacle } from "./src/combat.js";
import { findAdjacentWalkable, findPath } from "./src/pathfinding.js";
import { BUILDING_HP_GATE } from "./src/constants.js";
import type { Colonist, Mob, RaidGroup, TileCoord } from "./src/types.js";

const W = 70, H = 60, TCX = 35, TCY = 30, R = 7, SEEDS = 12, NEED = 9;
let passed = 0;
const judge = { obstacle: isBreachObstacle, cost: breachStepCost };
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
// mulberry32
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

function freshWorld() {
  state.WORLD_TILES_X = W; state.WORLD_TILES_Y = H; state.worldWidth = W * TILE_SIZE; state.worldHeight = H * TILE_SIZE;
  state.tiles = new Uint8Array(W * H); state.biomes = new Uint8Array(W * H);
  state.cellHead = new Int32Array(W * H).fill(-1); state.cellNext = new Int32Array(64);
  state.siteGrounds = new Uint8Array(W * H); state.hostileMover = false; state.seasonsOff = true;
  state.routeCost = new Float64Array(W * H);
  colonists.clear(); mobs.clear(); players.clear(); raidGroups.clear(); gates.clear(); buildingHp.clear();
  markTileRegistryStale();
  state.townCenters = [{ x: TCX, y: TCY, level: 1, hp: 1000 } as any];
  setTile(TCY * W + TCX, T.TownCenter);
  for (let d = -R; d <= R; d++) for (const [x, y] of [[TCX + d, TCY - R], [TCX + d, TCY + R], [TCX - R, TCY + d], [TCX + R, TCY + d]]) setTile(y * W + x, T.Wall);
  state.buildingTargetsDirty = true;
  state.difficulty = "normal";
}
// A random tile of the ring, never a corner.
function ringTile(r: () => number): TileCoord {
  const d = -R + 1 + Math.floor(r() * (2 * R - 1)), side = Math.floor(r() * 4);
  return [{ x: TCX + d, y: TCY - R }, { x: TCX + d, y: TCY + R }, { x: TCX - R, y: TCY + d }, { x: TCX + R, y: TCY + d }][side];
}
// A random point on the map's edge (where raids gather).
function edgeTile(r: () => number): TileCoord {
  const side = Math.floor(r() * 4), u = r();
  return [{ x: 1, y: 1 + Math.floor(u * (H - 2)) }, { x: W - 2, y: 1 + Math.floor(u * (H - 2)) }, { x: 1 + Math.floor(u * (W - 2)), y: 1 }, { x: 1 + Math.floor(u * (W - 2)), y: H - 2 }][side];
}
function raid(home: TileCoord): RaidGroup {
  const g = { id: "h", faction: "banditBand", isHorde: true, edge: "west", memberIds: ["h0", "h1", "h2", "h3"], homes: new Map([["h0", home]]),
    aggroTick: 0, state: "passive", leaderId: null, offsets: new Map(), repathCooldown: 0, raidId: "r", clan: 0 } as unknown as RaidGroup;
  raidGroups.set(g.id, g);
  return g;
}
// Where the raid's march ends, then where its leader goes in from there (raiders: gates shut to them).
function strike(g: RaidGroup, home: TileCoord): { through: TileCoord[]; breach: string | null } {
  const o = g.objective as (RaidGroup["objective"] & { at?: TileCoord }) | undefined;
  const start = o?.at ?? home;
  state.hostileMover = true;
  try {
    const beside = findAdjacentWalkable(TCX, TCY)!;
    const route = findPath(start, beside) ?? [];
    const leader = { id: "h0", x: (start.x + 0.5) * TILE_SIZE, y: (start.y + 0.5) * TILE_SIZE } as unknown as Mob;
    const pick = route.length ? null : pickBuildingTarget(leader, []);
    return { through: [start, ...route], breach: pick && pick.type === "building" ? pick.id : null };
  } finally { state.hostileMover = false; }
}

// 1: one gap in the ring (a fallen section); the gate stands.
let gapHits = 0;
for (let s = 1; s <= SEEDS; s++) {
  const r = rng(s * 7919);
  freshWorld();
  const gap = ringTile(r);
  let gate = ringTile(r);
  while (gate.x === gap.x && gate.y === gap.y) gate = ringTile(r);
  setTile(gate.y * W + gate.x, T.Gate);
  setTile(gap.y * W + gap.x, T.Rubble);
  const home = edgeTile(r);
  const g = raid(home);
  pickRaidAssault([g], 0, "r", r, judge);
  const st = strike(g, home);
  const hit = st.through.some((t) => t.x === gap.x && t.y === gap.y);
  if (hit) gapHits++;
  console.log(`  gap seed ${s}: gap ${gap.x},${gap.y} from ${home.x},${home.y} -> ${hit ? "through the gap" : `breach ${st.breach}`}`);
}
ok(gapHits >= NEED, `a gap in the walls: the raid goes in through it (${gapHits} of ${SEEDS})`);

// 2: no gap; one battered gate (a quarter of its HP) in the wooden ring.
let gateHits = 0;
for (let s = 1; s <= SEEDS; s++) {
  const r = rng(s * 104729);
  freshWorld();
  const gate = ringTile(r);
  setTile(gate.y * W + gate.x, T.Gate);
  buildingHp.set(`${gate.x},${gate.y}`, Math.round(BUILDING_HP_GATE / 4));
  const home = edgeTile(r);
  const g = raid(home);
  pickRaidAssault([g], 0, "r", r, judge);
  const st = strike(g, home);
  const hit = st.breach === `${gate.x},${gate.y}`;
  if (hit) gateHits++;
  console.log(`  gate seed ${s}: gate ${gate.x},${gate.y} from ${home.x},${home.y} -> ${hit ? "the gate" : `breach ${st.breach}`}`);
}
ok(gateHits >= NEED, `a battered gate: the raid breaks it rather than the nearest wall (${gateHits} of ${SEEDS})`);

// 3: two battered gates, three guards at one of them: the raid goes for the other.
let guardHits = 0;
for (let s = 1; s <= SEEDS; s++) {
  const r = rng(s * 31337);
  freshWorld();
  const a = { x: TCX, y: TCY - R }, b = { x: TCX, y: TCY + R };
  for (const t of [a, b]) { setTile(t.y * W + t.x, T.Gate); buildingHp.set(`${t.x},${t.y}`, Math.round(BUILDING_HP_GATE / 4)); }
  const [held, free] = r() < 0.5 ? [a, b] : [b, a];
  for (const id of ["k1", "k2", "k3"]) colonists.set(id, { id, kind: "knight", x: (held.x + 0.5) * TILE_SIZE, y: (held.y + (held === a ? 1.5 : -0.5)) * TILE_SIZE, hp: 100 } as unknown as Colonist);
  const home = edgeTile(r);
  const g = raid(home);
  pickRaidAssault([g], 0, "r", r, judge);
  if (strike(g, home).breach === `${free.x},${free.y}`) guardHits++;
}
ok(guardHits >= NEED, `two battered gates, one held by guards: the raid goes for the unheld one (${guardHits} of ${SEEDS})`);

// 4: easy raids keep to the old way (no weak-point pick).
freshWorld();
state.difficulty = "easy";
{
  const g = raid({ x: 1, y: TCY });
  pickRaidAssault([g], 0, "r", rng(1), judge);
  ok(!g.objective, "easy: no weak-point objective");
}

// 5 (Q4.14): the player's weak-point overlay shows every spot a raid goes for, wherever it gathers and however its
// leader misjudges; with a gap it shows only gaps.
{
  const box = { x0: 1, y0: 1, x1: W - 2, y1: H - 2 };
  let raids = 0, shown = 0, first = 0, most = 0, gapsOnly = true;
  for (let s = 1; s <= SEEDS * 3; s++) {
    const r = rng(s * 15485863);
    freshWorld();
    const spot = ringTile(r);
    setTile(spot.y * W + spot.x, s % 3 === 0 ? T.Rubble : T.Gate);
    if (s % 3 === 1) buildingHp.set(`${spot.x},${spot.y}`, Math.round(BUILDING_HP_GATE / 4));
    const { spots } = colonyWeakSpots(0, box, judge);
    most = Math.max(most, spots.length);
    if (s % 3 === 0 && spots.some((w) => w.kind !== "gap")) gapsOnly = false;
    for (let k = 0; k < 6; k++) {
      raidGroups.clear();
      const g = raid(edgeTile(r));
      pickRaidAssault([g], 0, "r", r, judge);
      if (!g.objective) continue;
      raids++;
      const on = spots.find((w) => w.x === g.objective!.x && w.y === g.objective!.y);
      if (on) shown++;
      if (on?.first) first++;
    }
  }
  ok(raids >= SEEDS * 12 && shown === raids && gapsOnly, `the overlay shows where every raid strikes (${shown} of ${raids} raids; ${first} at a red spot; at most ${most} spots shown)`);
  freshWorld();
  state.difficulty = "easy";
  ok(colonyWeakSpots(0, box, judge).spots.length === 0, "easy: the overlay shows no weak points");
}

console.log(`\nALL PASS (${passed})`);
process.exit(0);
