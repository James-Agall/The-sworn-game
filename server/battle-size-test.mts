// Q3.0c battle size limit: a seeded 300-soldier fight stepped in-process on a hand-built map (no server), modelled on
// combat-fixes-test.mts. A raid of 150 meets 150 soldiers; at most battleSize.limit units are on the map at once, the
// rest come in as the fallen leave places, and the fight ends with the reserves used. Prints the step time.
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { TileType as T, TILE_SIZE as TS, TICK_RATE } from "@colony/shared/protocol";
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
import { createRaidMob, engageRaidGroup, updateRaidGroups } from "./src/raids.js";
import { updateMob } from "./src/mobs.js";
import { separateBodies } from "./src/pathfinding.js";
import { pruneSlotClaims, withHostileMover } from "./src/combat.js";
import * as F from "./src/followers.js";
import { battleSize, battles, battleReservesForSave, updateBattles } from "./src/battleSize.js";
import type { RaidGroup } from "./src/types.js";

const W = 90, H = 70, px = (t: number) => (t + 0.5) * TS;
let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
function rng(a: number) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

Math.random = rng(3019);
Object.assign(state, { WORLD_TILES_X: W, WORLD_TILES_Y: H, worldWidth: W * TS, worldHeight: H * TS, tiles: new Uint8Array(W * H), biomes: new Uint8Array(W * H), cellHead: new Int32Array(W * H).fill(-1), cellNext: new Int32Array(256), siteGrounds: new Uint8Array(W * H), hostileMover: false, seasonsOff: true, routeCost: new Float64Array(W * H), testPlayersIgnored: false });
for (const m of [colonists, mobs, players, hearths, buildingHp, raidGroups, regiments, sites, orderGroups, battleRegiments, commandedTargets, attackerSlots, slotClaims, orderGroupOfUnit] as Map<any, any>[]) m.clear();
respawnQueue.length = 0; markTileRegistryStale();
state.townCenters = [{ x: 8, y: 35, level: 1, hp: 100000, maxHp: 100000, clan: 0 } as any];
setTile(35 * W + 8, T.TownCenter);
state.buildingTargetsDirty = true; state.cycleTick = 10 * GAME_DAY_TICKS + 100; F.resetFollowers();

const LIMIT = battleSize.limit;
const kinds = ["militia", "spearman", "archer"] as const;
for (let i = 0; i < 150; i++) {
  const x = 22 + (i % 10), y = 28 + Math.floor(i / 10) % 15;
  const c = spawnSoldierAt(kinds[i % 3] as any, px(x), px(y), 0)!;
  c.x += Math.random() * 12 - 6; c.y += Math.random() * 12 - 6;
}
const group: RaidGroup = { id: "g1", faction: "banditBand", isHorde: true, edge: "east", memberIds: [], homes: new Map(), aggroTick: 0, state: "marching", leaderId: null, offsets: new Map(), repathCooldown: 0, raidClan: 0, raidId: "r1", clan: 0 } as RaidGroup;
const foes = ["banditClubman", "banditClubman", "banditArcher", "banditElite"];
for (let i = 0; i < 150; i++) {
  const t = { x: 40 + (i % 10), y: 28 + Math.floor(i / 10) % 15 };
  const m = createRaidMob(foes[i % 4] as any, t, group.id, false);
  m.passive = false; m.raidClan = 0; m.regimentId = group.id;
  group.memberIds.push(m.id); group.homes.set(m.id, { x: 84, y: 35 });
}
raidGroups.set(group.id, group);
ok(colonists.size + mobs.size === 300, "300 soldiers on the map before contact");

const dt = 1 / TICK_RATE;
const steps: number[] = [];
function tick() {
  const t0 = performance.now();
  state.cycleTick++; state.spellTick++;
  updatePlayerMorale(); updateOrderGroups(); updateSquadMarch(); updateFormationMarch(); updateBattleBrains();
  F.stepFollowersInside();
  for (const c of [...colonists.values()]) if (!c.ghost) updateColonist(c, dt);
  withHostileMover(() => { updateRegiments(); updateRaidGroups(dt); updateBattles(); for (const m of [...mobs.values()]) updateMob(m, dt); });
  separateBodies();
  if (state.cycleTick % TICK_RATE === 0) pruneSlotClaims();
  steps.push(performance.now() - t0);
}

engageRaidGroup(group);
const battle = battles.get("raid:r1")!;
ok(battle, "contact starts a battle (300 > the limit)");
const [own, foe] = battle.sides;
ok(colonists.size + mobs.size === LIMIT && own.share === 100 && foe.share === 100, `the limit (${LIMIT}) is split by side size: ${own.share} / ${foe.share}`);
ok(own.reserve.length === 50 && foe.reserve.length === 50 && own.reserve.every((c: any) => c.ghost), "the rest wait off the map as ghosts (50 a side)");
const saved = battleReservesForSave();
ok(saved.colonists.length === 50 && saved.mobs.length === 50 && saved.colonists.every((c) => !c.ghost), "waiting units are saved with the live ones");

let peak = 0, firstSent = -1, secs = 0;
const maxTicks = 900 * TICK_RATE;
for (let i = 0; i < maxTicks && battles.has("raid:r1"); i++) {
  tick();
  const n = colonists.size + mobs.size;
  peak = Math.max(peak, n);
  if (firstSent < 0 && own.sent + foe.sent > 0) firstSent = i / TICK_RATE;
  secs = i / TICK_RATE;
}
ok(peak <= LIMIT, `on-map count never over the limit (peak ${peak} of ${LIMIT})`);
ok(firstSent >= 0, `reinforcements join as units fall (first at ${firstSent.toFixed(0)} s; sent ${own.sent} soldiers, ${foe.sent} raiders)`);
ok(!battles.has("raid:r1"), `the fight ends (${secs.toFixed(0)} s)`);
const loser = colonists.size === 0 ? own : foe;
ok(loser.reserve.length === 0 && loser.sent === 50, "the losing side used all its reserves");
ok([...colonists.values()].every((c) => !c.ghost), "nobody left a ghost");

const sorted = [...steps].sort((a, b) => a - b);
const avg = steps.reduce((a, b) => a + b, 0) / steps.length;
console.log(`STEP ${steps.length} ticks: avg ${avg.toFixed(2)} ms, p95 ${sorted[Math.floor(sorted.length * 0.95)].toFixed(2)} ms, max ${sorted[sorted.length - 1].toFixed(2)} ms`);
console.log(`battle-size: ${passed} passed`);
