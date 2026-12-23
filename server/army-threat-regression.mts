// Q3.10 army and threat: in-process, seeded. A hand-built map with one Town Center, a hero, 20 villagers, the same
// fame and wealth (a level-10 Keep hero, 2500 stock) and 20 / 60 / 150 soldiers (spearmen and archers) round the town.
// Records per army size: threat level, the day-10 raid (its size and a spawned raid), the prowler packs round the town
// and the road-ambush chance with the army escorting the hero; then an aggressive neighbour town over 10 dawns.
// The threat follows fame and wealth, not the army, so the level is the same; more soldiers bring fewer packs and
// smaller raids; the aggressive town answers a big army (relation falls, it buys more soldiers).
//   ARMY_QUICK=1                 one seed, a day of prowlers (the quick set)
//   ARMY_SEEDS=1,2,3 ARMY_DAYS=3 (defaults) the longer run (npm test)
import assert from "node:assert/strict";
import { TileType as T, TILE_SIZE, TICK_RATE } from "@colony/shared/protocol";
import * as TH from "@colony/shared/threat";
import { GAME_DAY_TICKS } from "./src/constants.js";
import { buildingHp, buildingLevel, clans, colonists, hearths, heroProfiles, mobs, parkedMobs, players, raidGroups, respawnQueue, sites, state } from "./src/state.js";
import { markTileRegistryStale, setTile } from "./src/chunks.js";
import { spawnColonistForPost } from "./src/colonists.js";
import { raidSizeForDay, spawnRaid } from "./src/raids.js";
import { withClan } from "./src/clans.js";
import { spawnGuardian } from "./src/worldgen.js";
import { settlementsDawn } from "./src/diplomacy.js";
import { relationOf } from "./src/sites.js";
import * as TS from "./src/threat.js";
import * as PR from "./src/prowlers.js";
import { resetFollowers } from "./src/followers.js";
import { seedDice, unseedDice } from "./src/repeatable.js";
import type { Colonist, Player, SiteState } from "./src/types.js";

const quick = process.env.ARMY_QUICK === "1";
const SEEDS = (process.env.ARMY_SEEDS ?? (quick ? "1" : "1,2,3")).split(",").map(Number);
const DAYS = Number(process.env.ARMY_DAYS ?? (quick ? 1 : 3));
const SIZES = [20, 60, 150];
const W = 160, H = 120, TCX = 80, TCY = 60;
let hero: Player;

function freshWorld() {
  state.WORLD_TILES_X = W; state.WORLD_TILES_Y = H; state.worldWidth = W * TILE_SIZE; state.worldHeight = H * TILE_SIZE;
  state.tiles = new Uint8Array(W * H); state.biomes = new Uint8Array(W * H);
  state.cellHead = new Int32Array(W * H).fill(-1); state.cellNext = new Int32Array(64);
  state.siteGrounds = new Uint8Array(W * H); state.hostileMover = false; state.seasonsOff = true;
  state.routeCost = new Float64Array(W * H);
  colonists.clear(); mobs.clear(); parkedMobs.clear(); players.clear(); hearths.clear(); buildingHp.clear(); respawnQueue.length = 0;
  raidGroups.clear(); heroProfiles.clear(); buildingLevel.clear(); sites.clear();
  markTileRegistryStale();
  state.townCenters = [{ x: TCX, y: TCY, level: 1, hp: 1000 } as any];
  setTile(TCY * W + TCX, T.TownCenter);
  state.buildingTargetsDirty = true;
  state.cycleTick = 0;
  state.difficulty = "normal";
  for (const k of Object.keys(state.stock)) (state.stock as any)[k] = 0;
  state.stock.wood = 1500; state.stock.rock = 1000;
  clans[0].relations = {};
  resetFollowers();
  TS.restoreThreat(undefined);
  PR.restoreProwlers(undefined);
  hero = {
    id: "hero1", profileKey: "army-threat-hero", clan: 0, dead: false, hp: 100, x: (TCX + 0.5) * TILE_SIZE, y: (TCY + 3.5) * TILE_SIZE,
    input: { dx: 0, dy: 0 }, socket: { readyState: 1, OPEN: 1, send: () => {} },
  } as unknown as Player;
  players.set(hero.id, hero);
}
function unit(kind: Colonist["kind"], x: number, y: number): Colonist {
  const c = spawnColonistForPost(TCX, TCY, kind);
  c.x = (x + 0.5) * TILE_SIZE; c.y = (y + 0.5) * TILE_SIZE;
  return c;
}
// Fame: a level-10 Keep hero; people: 20 villagers; the army: n spearmen / archers by turns within 12 tiles.
function settle(n: number): Colonist[] {
  const keep = unit("hero", TCX + 4, TCY + 4);
  heroProfiles.set("hero:" + keep.id, { key: "hero:" + keep.id, level: 10, equipment: {}, stats: { maxHp: 100 } } as any);
  for (let i = 0; i < 20; i++) unit("villager", TCX - 10 + i, TCY - 3);
  const army: Colonist[] = [];
  for (let i = 0; i < n; i++) army.push(unit(i % 2 ? "archer" : "spearman", TCX - 12 + (i % 25), TCY + 5 + Math.floor(i / 25)));
  TS.updateThreat();
  return army;
}

interface Row { n: number; strength: number; level: number; oldLevel: number; raidSize: number; oldRaid: number; raiders: number; packs: number; packsMax: number; oldPacks: number; ambush: number; relation: number; townSoldiers: number }
function runSize(n: number, seed: number): Row {
  seedDice(seed * 1000 + n);
  try {
    freshWorld();
    const army = settle(n);
    const info = TS.threatInfo(), b = TS.threatSnapshot();
    const strength = TS.homeArmyStrength();
    // Before Q3.10 the army was in the power (and so the threat); the raid had no scare.
    const oldEx = TH.threatExcess(b.power + b.parts.army), oldLevel = TH.threatLevelOf(oldEx);
    const raidSize = raidSizeForDay(10);
    const oldRaid = Math.round((raidSize / TH.raidArmyScareMult(strength)) * TH.raidThreatSizeMult(oldEx) / TH.raidThreatSizeMult(info.excess));
    // A raid spawned on night 10.
    const before = new Set(mobs.keys());
    state.cycleTick = 10 * GAME_DAY_TICKS + 100;
    spawnRaid(10);
    const raiders = Array.from(mobs.values()).filter((m) => !before.has(m.id)).length;
    for (const id of Array.from(mobs.keys())) if (!before.has(id)) mobs.delete(id);
    raidGroups.clear();
    // Prowlers round the town for DAYS game days (the hero stays home, so none wake).
    state.cycleTick = 0;
    state.testProwlersEnabled = true;
    let packsMax = 0;
    for (let t = TICK_RATE; t <= DAYS * GAME_DAY_TICKS; t += TICK_RATE) {
      state.cycleTick = t;
      PR.updateProwlers(0.05);
      packsMax = Math.max(packsMax, PR.prowlPacks().length);
    }
    const packs = PR.prowlPacks().length;
    state.testProwlersEnabled = false;
    // The army escorting the hero on a far road: the ambush chance there.
    for (const c of army) { c.x += 50 * TILE_SIZE; }
    const ambush = TH.ambushChance(info.level, withClan(clans[0], () => TS.armyStrengthNear([{ x: TCX + 50, y: TCY + 6 }], TH.ARMY_NEAR_HERO_TILES)));
    for (const c of army) { c.x -= 50 * TILE_SIZE; }
    // An aggressive neighbour 50 tiles off, over 10 dawns with gold to spend (and, since Q3.11's upkeep, food to feed
    // what it buys: a mining town grows only enough for 6).
    const id = "settlement:army-rival", x = TCX + 50, y = TCY;
    const garrison = [0, 1, 2].map((k) => spawnGuardian(k < 2 ? "townGuard" : "townArcher", { x: x + k, y: y + 1 }, id, "fort").id);
    const town = {
      id, num: 1, kind: "fort", faction: "human", template: "ironhold", name: "Rival", personality: "aggressive",
      x0: x - 3, y0: y - 3, x1: x + 3, y1: y + 3, apron: 2, keepX: x, keepY: y, homeX: 0, homeY: 0, tier: 1, growthTick: 0,
      awake: false, lastSimTick: 0, provoked: false, stock: { grain: 40, gold: 0 }, garrisonRoster: { townGuard: 2, townArcher: 1 },
      garrisonMax: 3, garrison, workers: [], posts: [], sighted: true, cleared: false, captured: false, owner: null,
    } as unknown as SiteState;
    sites.set(id, town);
    for (let d = 0; d < 10; d++) {
      town.stock.gold = 500;
      town.stock.grain = 2000;
      state.cycleTick += GAME_DAY_TICKS;
      withClan(clans[0], () => settlementsDawn());
    }
    const townSoldiers = town.garrison.filter((g) => mobs.has(g) || parkedMobs.has(g)).length;
    return { n, strength, level: info.level, oldLevel, raidSize, oldRaid, raiders, packs, packsMax, oldPacks: TH.prowlPackTarget(oldLevel), ambush, relation: relationOf(0, id), townSoldiers };
  } finally {
    unseedDice();
  }
}

const avg = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
const table: string[] = [];
for (const seed of SEEDS) {
  const rows = SIZES.map((n) => runSize(n, seed));
  for (const r of rows) {
    table.push(`seed ${seed} | ${r.n} soldiers (strength ${r.strength}) | threat level ${r.level} (was ${r.oldLevel}) | day-10 raid ${r.raidSize} (was ~${r.oldRaid}), spawned ${r.raiders} | packs ${r.packs} (max ${r.packsMax}; was ${r.oldPacks}) | ambush ${(r.ambush * 100).toFixed(1)}% | rival relation ${r.relation}, soldiers ${r.townSoldiers}`);
  }
  const [a, b, c] = rows;
  assert.ok(a.level === b.level && b.level === c.level, `seed ${seed}: the threat follows fame and wealth: the same level with any army (${rows.map((r) => r.level)})`);
  assert.ok(a.raidSize > b.raidSize && b.raidSize > c.raidSize, `seed ${seed}: more soldiers, smaller raids (${rows.map((r) => r.raidSize)})`);
  assert.ok(a.raiders >= b.raiders && b.raiders >= c.raiders && a.raiders > c.raiders, `seed ${seed}: spawned raids shrink (${rows.map((r) => r.raiders)})`);
  assert.ok(a.packsMax >= b.packsMax && b.packsMax >= c.packsMax && a.packsMax > c.packsMax, `seed ${seed}: more soldiers, fewer packs (${rows.map((r) => r.packsMax)})`);
  assert.ok(a.ambush > b.ambush && b.ambush > c.ambush, `seed ${seed}: an escort cuts the ambush chance (${rows.map((r) => r.ambush.toFixed(3))})`);
  assert.ok(rows.every((r) => r.raidSize <= r.oldRaid && r.packs <= r.oldPacks), `seed ${seed}: never more than before Q3.10`);
  // The rival: no alarm at 20 soldiers (strength 30 < 40); a big army cools it and makes it arm.
  assert.equal(a.relation, 0, `seed ${seed}: 20 soldiers do not alarm the aggressive neighbour`);
  assert.ok(b.relation < 0 && c.relation <= b.relation, `seed ${seed}: a big army cools it (relation ${rows.map((r) => r.relation)})`);
  assert.ok(c.townSoldiers > a.townSoldiers, `seed ${seed}: it raises more troops against a big army (${rows.map((r) => r.townSoldiers)})`);
}

// A big army arriving home: packs over the new count move on (out of the players' sight).
seedDice(SEEDS[0]);
try {
  freshWorld();
  settle(0);
  state.testProwlersEnabled = true;
  for (let t = TICK_RATE; t <= GAME_DAY_TICKS / 2; t += TICK_RATE) { state.cycleTick = t; PR.updateProwlers(0.05); }
  const full = PR.prowlPacks().length;
  for (let i = 0; i < 150; i++) unit(i % 2 ? "archer" : "spearman", TCX - 12 + (i % 25), TCY + 5 + Math.floor(i / 25));
  const end = state.cycleTick + GAME_DAY_TICKS / 2;
  for (let t = state.cycleTick + TICK_RATE; t <= end; t += TICK_RATE) { state.cycleTick = t; PR.updateProwlers(0.05); }
  const after = PR.prowlPacks().length, target = TH.prowlPackTarget(TS.threatInfo().level, TS.homeArmyStrength());
  table.push(`150 soldiers come home: packs ${full} -> ${after} (count ${target}; a pack within ${PR.PROWL_SPAWN_MIN_PLAYER_TILES} tiles of the hero stays)`);
  assert.ok(full >= 3 && after <= target + 1 && after < full, `packs move on when a big army comes home (${full} -> ${after}, count ${target})`);
  state.testProwlersEnabled = false;
} finally {
  unseedDice();
}

for (const line of table) console.log(line);
if (SEEDS.length > 1) console.log(`avg packs ${SIZES.map((n, i) => avg(SEEDS.map((_, s) => Number(table[s * 3 + i].match(/max (\d+)/)![1]))).toFixed(1)).join(" / ")}`);
console.log("PASS army and threat (Q3.10)");
process.exit(0);
