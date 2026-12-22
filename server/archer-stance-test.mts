// Q2.1 (QUEUE-2026-12-19.md): archer fire by stance, for soldiers on their posts and for a hero's followers. Whole
// fights stepped in-process on a hand-built map (as combat-fixes-test.mts), 12 seeds each:
//   Hold (defensive): stays put, never runs after the archers, and ends on its slot.
//   Neutral (normal, the default): on posts, steps back out of bow range while shot at, takes less from the arrows
//     than when it answered the fire (2026-12-17 rule), and is back on its slot after. Followers hold the hero's
//     ground instead (James, Q2.1 follow-up): they take on only archers that come within it, and end on their slots.
//   Aggressive: charges the archers and fights them.
import assert from "node:assert/strict";
import { TileType as T, TILE_SIZE as TS, TICK_RATE } from "@colony/shared/protocol";
import type { Stance } from "@colony/shared/protocol";
import { GAME_DAY_TICKS } from "./src/constants.js";
import "./src/groupTactics/index.js";
import { buildingHp, colonists, hearths, mobs, players, raidGroups, regiments, respawnQueue, sites, state, orderGroups, battleRegiments, commandedTargets, attackerSlots, slotClaims, orderGroupOfUnit } from "./src/state.js";
import { markTileRegistryStale, setTile } from "./src/chunks.js";
import { updateColonist } from "./src/colonists.js";
import { spawnSoldierAt } from "./src/creative.js";
import { updateOrderGroups } from "./src/orders.js";
import { updateSquadMarch } from "./src/units.js";
import { updateBattleBrains, updateFormationMarch } from "./src/battle.js";
import { updatePlayerMorale, updateRegiments } from "./src/tactics.js";
import { createRaidMob, updateRaidGroups } from "./src/raids.js";
import { updateMob } from "./src/mobs.js";
import { separateBodies } from "./src/pathfinding.js";
import { pruneSlotClaims, withHostileMover } from "./src/combat.js";
import * as F from "./src/followers.js";
import { lifeOf } from "./src/herolife.js";
import type { Colonist, Mob, Player } from "./src/types.js";
const W = 90, H = 70, px = (t: number) => (t + 0.5) * TS;
const SEEDS = 12;
let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
function rng(a: number) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let hero: Player | undefined;
function fresh(seed: number, withHero: boolean) {
  Math.random = rng(seed * 7919 + 13);
  Object.assign(state, { WORLD_TILES_X: W, WORLD_TILES_Y: H, worldWidth: W * TS, worldHeight: H * TS, tiles: new Uint8Array(W * H), biomes: new Uint8Array(W * H), cellHead: new Int32Array(W * H).fill(-1), cellNext: new Int32Array(256), siteGrounds: new Uint8Array(W * H), hostileMover: false, seasonsOff: true, routeCost: new Float64Array(W * H), testPlayersIgnored: false });
  for (const m of [colonists, mobs, players, hearths, buildingHp, raidGroups, regiments, sites, orderGroups, battleRegiments, commandedTargets, attackerSlots, slotClaims, orderGroupOfUnit] as Map<any, any>[]) m.clear();
  respawnQueue.length = 0; markTileRegistryStale();
  state.townCenters = [{ x: 8, y: 8, level: 1, hp: 1e6, maxHp: 1e6, clan: 0 } as any];
  setTile(8 * W + 8, T.TownCenter);
  state.buildingTargetsDirty = true; state.cycleTick = 10 * GAME_DAY_TICKS + 100; F.resetFollowers();
  hero = undefined;
  if (withHero) {
    hero = { id: "hero1", profileKey: "lab", clan: 0, dead: false, hp: 100000, x: px(45), y: px(37), input: { dx: 0, dy: 0 }, poisonTicksRemaining: 0, attackCooldownTicks: 0, socket: { readyState: 1, OPEN: 1, send() {} } } as unknown as Player;
    players.set(hero.id, hero); lifeOf(hero).pack = {};
  }
}
const sol = (k: any, x: number, y: number, stance: Stance) => { const c = spawnSoldierAt(k, px(x), px(y), 0, { stance })!; c.x += Math.random() * 12 - 6; c.y += Math.random() * 12 - 6; c.rallyX = c.x; c.rallyY = c.y; c.rallyTileX = x; c.rallyTileY = y; return c; };
const archer = (x: number, y: number) => { const m = createRaidMob("banditArcher", { x, y }, "", false); m.x += Math.random() * 16 - 8; m.y += Math.random() * 16 - 8; m.groupId = null; m.passive = false; m.regimentId = "e1"; return m; };
const dt = 1 / TICK_RATE;
function tick() {
  state.cycleTick++; state.spellTick++;
  updatePlayerMorale(); updateOrderGroups(); updateSquadMarch(); updateFormationMarch(); updateBattleBrains();
  F.stepFollowersInside();
  for (const c of [...colonists.values()]) updateColonist(c, dt);
  withHostileMover(() => { updateRegiments(); updateRaidGroups(dt); for (const m of [...mobs.values()]) updateMob(m, dt); });
  separateBodies();
  if (state.cycleTick % TICK_RATE === 0) pruneSlotClaims();
}
const tiles = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) / TS;
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);

interface Fight { damage: number; drift: number; pickedFar: number; endOff: number[]; reached: boolean; archerHurt: boolean; left: number }
// Four militia (on posts, or following a hero who stands still) and three bandit archers 8 tiles off.
function fight(seed: number, stance: Stance, followers: boolean): Fight {
  fresh(seed, followers);
  let u: Colonist[] = [0, 1, 2, 3].map((i) => sol("militia", 43 + i, 35, stance));
  if (followers) { F.handleFollow(hero!, u.map((c) => c.id), true); for (let i = 0; i < 3 * TICK_RATE; i++) tick(); }
  const slot = () => new Map(u.map((c) => [c.id, { x: c.rallyX, y: c.rallyY }]));
  const home = slot();
  const ms: Mob[] = [0, 1, 2].map((i) => archer(43 + i * 1.5, 27));
  // Men on Hold are shot down where they stand in the end: made tough, to see where they stand.
  if (stance === "defensive") for (const c of u) c.hp = c.maxHp = 1e4;
  const hp = new Map(u.map((c) => [c.id, c.hp]));
  let damage = 0, drift = 0, reached = false, pickedFar = 0;
  const had = new Map<string, string | null>();
  for (let i = 0; i < 90 * TICK_RATE; i++) {
    tick();
    for (const c of u) {
      const was = hp.get(c.id)!;
      const now = colonists.has(c.id) ? c.hp : 0;
      if (now < was) damage += was - now;
      hp.set(c.id, now);
      if (!colonists.has(c.id)) continue;
      drift = Math.max(drift, tiles(c, home.get(c.id)!));
      // How far from both its slot and the hero an archer was when a follower took it on.
      const m = c.targetMobId ? mobs.get(c.targetMobId) : undefined;
      if (m && had.get(c.id) !== c.targetMobId && hero) pickedFar = Math.max(pickedFar, Math.min(tiles(m, { x: c.rallyX, y: c.rallyY }), tiles(m, hero)));
      had.set(c.id, c.targetMobId);
      for (const m of ms) if (mobs.has(m.id) && tiles(c, m) < 1.5) reached = true;
    }
  }
  const at = slot();
  u = u.filter((c) => colonists.has(c.id));
  return { damage, drift, pickedFar, endOff: u.map((c) => tiles(c, at.get(c.id)!)), reached, archerHurt: ms.some((m) => !mobs.has(m.id) || m.hp < m.maxHp), left: u.length };
}
const t0 = performance.now();
// Neutral before Q2.1 (posts answered the fire and ran at the archers, followers went for them), measured on f732f16d
// with this very test: mean hp lost to the arrows over the 12 seeds.
// Followers on Q2.1's first cut (fb9dd682, stepping back like the posts): 41.5.
const BEFORE: Record<string, number> = { posts: 96.2, followers: 48.3 };
for (const followers of [false, true]) {
  const who = followers ? "followers" : "posts";
  const runs = (stance: Stance) => Array.from({ length: SEEDS }, (_, s) => fight(s, stance, followers));
  const hold = runs("defensive");
  const holdOff = hold.flatMap((r) => r.endOff), holdDrift = Math.max(...hold.map((r) => r.drift));
  ok(holdOff.length > 0 && holdOff.every((d) => d < 1) && holdDrift < 3, `${who}, Hold: they stay and end on their slots (${holdOff.length} left, ${Math.max(...holdOff).toFixed(2)} tiles off at the end, ${holdDrift.toFixed(1)} at most)`);
  const neutral = runs("normal");
  const nd = mean(neutral.map((r) => r.damage)), nOff = neutral.flatMap((r) => r.endOff), nDrift = Math.max(...neutral.map((r) => r.drift));
  console.log(`  ${who}, Neutral: ${nDrift.toFixed(1)} tiles from the start at most`);
  console.log(`  ${who}, Neutral: ${nd.toFixed(1)} hp lost to arrows on average (before Q2.1: ${BEFORE[who]})`);
  if (!followers) ok(nd < BEFORE[who], `${who}, Neutral: less from the arrows than before (${nd.toFixed(1)} < ${BEFORE[who]})`);
  else {
    const far = Math.max(...neutral.map((r) => r.pickedFar));
    ok(far < 4.5, `${who}, Neutral: they hold the hero's ground, taking on only archers that come near (${far.toFixed(1)} tiles from slot or hero at most)`);
  }
  ok(nOff.length > 0 && nOff.every((d) => d < 1), `${who}, Neutral: back on their slots after (${nOff.length} left, ${Math.max(...nOff).toFixed(2)} tiles off at most)`);
  const aggr = runs("aggressive");
  ok(aggr.every((r) => r.reached && r.archerHurt), `${who}, Aggressive: they reach the archers and fight them (${aggr.filter((r) => r.reached && r.archerHurt).length} of ${SEEDS})`);
}
console.log(`ALL PASS (${passed}) in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
process.exit(0);
