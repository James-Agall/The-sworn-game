// Q2.3 (QUEUE-2026-12-19.md): the hero is indoors, a melee follower is left outside (resting, hurt). On Follow it fights near its post
// (the guard AI); on Retreat it withdraws to its slot and never takes the enemy on. In-process on a hand-built map.
import assert from "node:assert/strict";
import { TileType as T, TILE_SIZE as TS, TICK_RATE } from "@colony/shared/protocol";
import { GAME_DAY_TICKS } from "./src/constants.js";
import "./src/groupTactics/index.js";
import { buildingHp, colonists, hearths, mobs, players, raidGroups, regiments, respawnQueue, sites, state, orderGroups, battleRegiments, commandedTargets, attackerSlots, slotClaims, orderGroupOfUnit } from "./src/state.js";
import { markTileRegistryStale, setTile } from "./src/chunks.js";
import { updateColonist } from "./src/colonists.js";
import { spawnSoldierAt } from "./src/creative.js";
import { updateRaidGroups, createRaidMob } from "./src/raids.js";
import { updateMob } from "./src/mobs.js";
import { separateBodies } from "./src/pathfinding.js";
import { withHostileMover } from "./src/combat.js";
import * as F from "./src/followers.js";
import { lifeOf } from "./src/herolife.js";
import type { Player } from "./src/types.js";
const W = 90, H = 70, px = (t: number) => (t + 0.5) * TS;
let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
function rng(a: number) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const dt = 1 / TICK_RATE;
function run(seed: number, order: "follow" | "retreat") {
  Math.random = rng(seed * 7919 + 13);
  Object.assign(state, { WORLD_TILES_X: W, WORLD_TILES_Y: H, worldWidth: W * TS, worldHeight: H * TS, tiles: new Uint8Array(W * H), biomes: new Uint8Array(W * H), cellHead: new Int32Array(W * H).fill(-1), cellNext: new Int32Array(256), siteGrounds: new Uint8Array(W * H), hostileMover: false, seasonsOff: true, routeCost: new Float64Array(W * H), testPlayersIgnored: false });
  for (const m of [colonists, mobs, players, hearths, buildingHp, raidGroups, regiments, sites, orderGroups, battleRegiments, commandedTargets, attackerSlots, slotClaims, orderGroupOfUnit] as Map<any, any>[]) m.clear();
  respawnQueue.length = 0; markTileRegistryStale();
  state.townCenters = [{ x: 8, y: 8, level: 1, hp: 1e6, maxHp: 1e6, clan: 0 } as any];
  setTile(8 * W + 8, T.TownCenter);
  state.buildingTargetsDirty = true; state.cycleTick = 10 * GAME_DAY_TICKS + 100; F.resetFollowers();
  const hero = { id: "hero1", profileKey: "lab", clan: 0, dead: false, hp: 100000, x: px(45), y: px(37), input: { dx: 0, dy: 0 }, poisonTicksRemaining: 0, attackCooldownTicks: 0, socket: { readyState: 1, OPEN: 1, send() {} } } as unknown as Player;
  players.set(hero.id, hero); lifeOf(hero).pack = {};
  const c = spawnSoldierAt("militia", px(44), px(38), 0, { stance: "normal" })!;
  F.handleFollow(hero, [c.id], true);
  // The hero steps into a house: the world x / y stay at the door.
  hero.interior = { key: "house", variant: 0, storey: 0, tx: 45, ty: 36, x: 100, y: 100 } as any;
  // Left outside: hurt and resting (stepFollowersInside leaves it be), as when it was too hurt to follow in.
  c.hp = c.maxHp * 0.4; c.followRest = true;
  c.partyOrder = order; c.holdFire = order === "retreat";
  const m = createRaidMob("goblin", { x: 44, y: 33 }, "", false);
  m.groupId = null; m.passive = false; m.regimentId = "e1";
  let engaged = false, hurt = false;
  const hp0 = m.hp;
  for (let i = 0; i < 15 * TICK_RATE; i++) {
    state.cycleTick++; state.spellTick++;
    F.stepFollowersInside();
    for (const k of [...colonists.values()]) updateColonist(k, dt);
    withHostileMover(() => { updateRaidGroups(dt); for (const x of [...mobs.values()]) updateMob(x, dt); });
    separateBodies();
    if (c.targetMobId) engaged = true;
    if (!mobs.has(m.id) || m.hp < hp0) hurt = true;
  }
  return { engaged, hurt, alive: colonists.has(c.id) };
}
const follow = [0, 1, 2, 3].map((s) => run(s, "follow"));
ok(follow.some((r) => r.engaged), "control, Follow: with the hero indoors the follower takes the enemy on");
const retreat = [0, 1, 2, 3].map((s) => run(s, "retreat"));
ok(retreat.every((r) => !r.engaged && !r.hurt), "Retreat: with the hero indoors the follower withdraws and never engages");
console.log(`ALL PASS (${passed})`);
process.exit(0);
