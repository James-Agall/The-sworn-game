// Q4.7: garrisons (garrison.ts). In-process on a hand-built open map, stepped like army-march-test.mts: soldiers left in a
// town stay when the hero walks off, meet a raid, go home, draw upkeep, are topped up, released and moved on.
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { TileType as T, TILE_SIZE as TS, TICK_RATE } from "@colony/shared/protocol";
import { ARMY_MARCH_BEHIND_TILES, GAME_DAY_TICKS } from "./src/constants.js";
import "./src/groupTactics/index.js";
import { attackerSlots, battleRegiments, buildingHp, colonists, commandedTargets, hearths, mobs, orderGroupOfUnit, orderGroups, players, raidGroups, regiments, respawnQueue, sites, slotClaims, state } from "./src/state.js";
import { markTileRegistryStale, setTile } from "./src/chunks.js";
import { updateColonist } from "./src/colonists.js";
import { spawnSoldierAt } from "./src/creative.js";
import { handleArmyOrder, handleRegimentOrder, updateOrderGroups } from "./src/orders.js";
import { updateSquadMarch } from "./src/units.js";
import { updateBattleBrains, updateFormationMarch } from "./src/battle.js";
import { updatePlayerMorale } from "./src/tactics.js";
import { createRaidMob } from "./src/raids.js";
import { separateBodies } from "./src/pathfinding.js";
import { pruneSlotClaims } from "./src/combat.js";
import { hired } from "./src/townLedger.js";
import { armySnapshot, handleArmyMarch, townWagesDawn } from "./src/townRecruit.js";
import { FORESIGHT_SCOUT_TICKS, raidSpottedTick } from "./src/foresight.js";
import { GARRISON_DEFEND_TILES, handleArmyGarrison, stepGarrisons } from "./src/garrison.js";
import { clanById, withClan } from "./src/clans.js";
import * as F from "./src/followers.js";
import type { Colonist, Player } from "./src/types.js";

const W = 140, H = 50, px = (t: number) => (t + 0.5) * TS;
let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
function rng(a: number) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

Math.random = rng(4707);
Object.assign(state, { WORLD_TILES_X: W, WORLD_TILES_Y: H, worldWidth: W * TS, worldHeight: H * TS, tiles: new Uint8Array(W * H), biomes: new Uint8Array(W * H), cellHead: new Int32Array(W * H).fill(-1), cellNext: new Int32Array(256), siteGrounds: new Uint8Array(W * H), hostileMover: false, seasonsOff: true, routeCost: new Float64Array(W * H), testPlayersIgnored: false });
for (const m of [colonists, mobs, players, hearths, buildingHp, raidGroups, regiments, sites, orderGroups, battleRegiments, commandedTargets, attackerSlots, slotClaims, orderGroupOfUnit] as Map<any, any>[]) m.clear();
respawnQueue.length = 0; markTileRegistryStale();
state.townCenters = [[1, 6], [2, 125]].map(([n, x]) => ({ id: `tc:${n}`, x, y: 25, level: 1, hp: 100000, maxHp: 100000, clan: 0, owner: { clan: 0 } }) as any);
for (const t of state.townCenters) setTile(t.y * W + t.x, T.TownCenter);
state.buildingTargetsDirty = true; state.cycleTick = 10 * GAME_DAY_TICKS + 100; F.resetFollowers();

const sent: any[] = [];
const hero = {
  id: "hero1", profileKey: "garrison-test-hero", clan: 0, dead: false, hp: 100, x: px(20), y: px(25), input: { dx: 0, dy: 0 },
  orderWindowAt: 0, orderWindowCount: 0, socket: { readyState: 1, OPEN: 1, send: (m: string) => sent.push(JSON.parse(m)) },
} as unknown as Player;
players.set(hero.id, hero);

const dt = 1 / TICK_RATE;
const steps: number[] = [];
let jumps = 0;
function tick(vx = 0) {
  const t0 = performance.now();
  state.cycleTick++; state.spellTick++;
  hero.x += vx * dt;
  const before = new Map(Array.from(colonists.values(), (c) => [c.id, { x: c.x, y: c.y }]));
  updatePlayerMorale(); updateOrderGroups(); stepGarrisons(); F.stepArmyMarch(); updateSquadMarch(); updateFormationMarch(); updateBattleBrains();
  F.stepFollowersInside();
  for (const c of [...colonists.values()]) updateColonist(c, dt);
  separateBodies();
  if (state.cycleTick % TICK_RATE === 0) pruneSlotClaims();
  steps.push(performance.now() - t0);
  for (const c of colonists.values()) {
    const b = before.get(c.id);
    if (b && Math.hypot(c.x - b.x, c.y - b.y) > 2 * TS) jumps++;
  }
}
const run = (seconds: number, vx = 0) => { for (let i = 0; i < seconds * TICK_RATE; i++) tick(vx); };
const centroid = (list: Colonist[]) => ({ x: list.reduce((n, c) => n + c.x, 0) / list.length, y: list.reduce((n, c) => n + c.y, 0) / list.length });
const tiles = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) / TS;

const [home, far] = state.townCenters;
const kinds = ["militia", "spearman", "archer", "knight"] as const;
const all: Colonist[] = [];
const hire = (i: number, x: number, y: number) => withClan(clanById(0)!, () => {
  const c = spawnSoldierAt(kinds[i % 4] as any, px(x), px(y), 0)!;
  hired.set(c.id, { clan: 0, kind: kinds[i % 4], unpaid: 0 });
  return c;
});
for (let i = 0; i < 12; i++) { const c = hire(i, 14 + (i % 6), 23 + Math.floor(i / 6)); withClan(clanById(0)!, () => F.joinHeroArmy(c, hero)); all.push(c); }
const inTown = (t = home) => [...colonists.values()].filter((c) => c.garrison === t.id && c.hp > 0);
const at = (t: { x: number; y: number }) => ({ x: px(t.x), y: px(t.y) });
const farthest = (list: Colonist[], t = home) => Math.max(...list.map((c) => tiles(c, at(t))));
const wagesOf = (list: Colonist[]) => { const rows = armySnapshot(hero).members.filter((m) => list.some((c) => c.id === m.id)); return rows.reduce((n, m) => n + m.wage, 0); };

// ---- Leave five at home; the hero walks away with the rest ----
handleArmyGarrison(hero, home.id, 5);
const left = inTown();
ok(left.length === 5 && left.every((c) => !c.follow && !c.marchWith) && F.followersOf(hero).length === 7, `5 of 12 stay in the town, ${F.followersOf(hero).length} still follow`);
run(4);
run(14, 5 * TS);
ok(hero.x / TS > 85 && inTown().length === 5 && farthest(inTown()) <= GARRISON_DEFEND_TILES, `the hero is ${Math.round(tiles(hero, at(home)))} tiles off; the garrison stays (farthest ${farthest(inTown()).toFixed(1)} tiles from the Town Center)`);
const snap = armySnapshot(hero), row = snap.garrisons.find((g) => g.id === home.id)!;
ok(snap.members.filter((m) => m.place === "garrison" && m.where.startsWith("Garrison: ")).length === 5 && row.have === 5 && row.want === 5, `the Army window lists them: ${row.name} ${row.have} of ${row.want}`);

// ---- Upkeep: the garrison's wage and food are in the army's, and the dawn takes the gold ----
ok(row.wage > 0 && row.food > 0 && Math.abs(row.wage - wagesOf(left)) < 0.11 && snap.army.soldiers === 12, `upkeep: ${row.food} food and ${row.wage} gold a day, part of the army's ${snap.army.wages}`);
withClan(clanById(0)!, () => { state.stock.gold = 1000; townWagesDawn(0); });
ok(Math.abs(1000 - state.stock.gold - snap.army.wages) <= 1, `dawn: ${1000 - state.stock.gold} gold paid for all 12, garrison included`);

// ---- A raid comes while the hero is away ----
const gathering = createRaidMob("goblin" as any, { x: 28, y: 32 }, "raid0"); mobs.set(gathering.id, gathering);
run(3);
ok(farthest(inTown()) <= 10, "raiders still gathering are left alone");
mobs.delete(gathering.id);
const foes = [0, 1, 2, 3].map((i) => { const m = createRaidMob("goblin" as any, { x: 27, y: 23 + i }, "raid1"); m.raidClan = 0; m.passive = false; mobs.set(m.id, m); return m; });
for (let s = 0; s < 45 && foes.some((m) => mobs.has(m.id)); s++) { run(1); }
ok(foes.every((m) => !mobs.has(m.id)), `the garrison fights the raid off (${inTown().length} of 5 standing)`);
run(25);
ok(farthest(inTown()) <= 10, `and goes back to the Town Center (farthest ${farthest(inTown()).toFixed(1)} tiles)`);

// ---- Losses are made up from soldiers idle at home, not from the army ----
const lost = inTown()[0];
colonists.delete(lost.id);
const following = F.followersOf(hero).length, before = inTown().length;
for (let i = before; i < 5; i++) hire(1, 9, 30);
const spare = hire(1, 10, 30);
run(3);
ok(inTown().length === 5 && F.followersOf(hero).length === following && !spare.garrison, `a loss is made up from soldiers standing at home (${before} back to ${inTown().length}); one spare stays free and the army keeps its ${following}`);

// ---- Q4.15: a rider in a garrison is a scout: the raid is spotted sooner; a rider elsewhere is not ----
withClan(clanById(0)!, () => {
  const midday = 225 * TICK_RATE, rider = spawnSoldierAt("cavalry" as any, px(8), px(20), 0)!;
  const free = raidSpottedTick(midday);
  rider.garrison = home.id;
  ok(free === midday && raidSpottedTick(midday) === midday - FORESIGHT_SCOUT_TICKS, `a garrison's rider spots a raid ${FORESIGHT_SCOUT_TICKS / TICK_RATE} s sooner`);
  colonists.delete(rider.id);
});

// ---- Fewer, moving on, and a second town ----
handleArmyGarrison(hero, home.id, 2);
run(2);
ok(inTown().length === 2, "set to 2: the rest are free again");
const one = inTown()[0];
handleArmyMarch(hero, one.id, true);
handleArmyGarrison(hero, home.id, 1);
run(1);
ok(!one.garrison && one.marchWith === hero.profileKey && inTown().length === 1, "a garrison soldier told to march leaves the garrison");
handleArmyMarch(hero, one.id, false);
handleArmyGarrison(hero, far.id, 3);
run(3);
ok(inTown(far).length === 3 && inTown().length === 1, `the second town takes 3 from the army near it (${F.followersOf(hero).length} still follow)`);
handleArmyGarrison(hero, "tc:9", 5);
handleArmyGarrison(hero, far.id, NaN);
ok(armySnapshot(hero).garrisons.map((g) => g.want).join() === "1,3", "a town that is not yours, or no number, changes nothing");
state.townCenters = [home];
run(2);
ok(inTown(far).length === 0, "a lost town has no garrison");
console.log(`\nALL PASS (${passed})`);
process.exit(0);
