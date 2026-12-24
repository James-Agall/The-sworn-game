// Q4.16 downed, not dead (downed.ts), in-process on the hand-built map of loot-screen-test.mts: a lost fight ends in
// capture (a camp of theirs near), robbery (none) or wounds (a beast, or own fighters near); ransom, rescue (a real
// march and fight) and escape each free the hero; falling again while wounded with nobody near bleeds out unless help
// comes; in a hardcore world a lost fight kills.
import assert from "node:assert/strict";
import { TILE_SIZE as TS, TICK_RATE, type BodyGearPiece } from "@colony/shared/protocol";
import { GAME_DAY_TICKS, LOOT_BODY_KEEP_TICKS, LOOT_QUIET_TICKS } from "./src/constants.js";
import { attackerSlots, battleRegiments, buildingHp, clans, colonists, commandedTargets, gravestones, hearths, mobs, orderGroupOfUnit, orderGroups, players, raidGroups, regiments, respawnQueue, sites, slotClaims, state } from "./src/state.js";
import { markTileRegistryStale } from "./src/chunks.js";
import { updateColonist } from "./src/colonists.js";
import { spawnSoldierAt } from "./src/creative.js";
import { createRaidMob, updateRaidGroups } from "./src/raids.js";
import { updateMob } from "./src/mobs.js";
import { separateBodies } from "./src/pathfinding.js";
import { pruneSlotClaims, withHostileMover } from "./src/combat.js";
import { handleTakeFromArmoury, heroProfileOf, resetEquipment, stockConditions } from "./src/heroes.js";
import { lifeOf } from "./src/herolife.js";
import { tryPickupNearest } from "./src/groundItems.js";
import { handLootNearest, handleLootAct, lootView, pruneBodiesAtDawn, resetSpoilsTimers, spoilsOf, updateSpoils } from "./src/spoils.js";
import { sanitizeSpoils } from "./src/spoilsData.js";
import * as F from "./src/followers.js";
import { soldierGearTierCap } from "./src/soldierLevels.js";
import type { Mob, Player } from "./src/types.js";

const W = 60, H = 40, px = (t: number) => (t + 0.5) * TS;
let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
function rng(a: number) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const sent: any[] = [];
let hero: Player;
function fresh(seed: number) {
  Math.random = rng(seed * 7919 + 13);
  Object.assign(state, { WORLD_TILES_X: W, WORLD_TILES_Y: H, worldWidth: W * TS, worldHeight: H * TS, tiles: new Uint8Array(W * H), biomes: new Uint8Array(W * H), cellHead: new Int32Array(W * H).fill(-1), cellNext: new Int32Array(256), siteGrounds: new Uint8Array(W * H), hostileMover: false, seasonsOff: true, routeCost: new Float64Array(W * H), testPlayersIgnored: false });
  for (const m of [colonists, mobs, players, hearths, buildingHp, raidGroups, regiments, sites, orderGroups, battleRegiments, commandedTargets, attackerSlots, slotClaims, orderGroupOfUnit] as Map<any, any>[]) m.clear();
  respawnQueue.length = 0; gravestones.length = 0; markTileRegistryStale();
  state.townCenters = [];
  state.buildingTargetsDirty = true; state.cycleTick = 10 * GAME_DAY_TICKS + 100; F.resetFollowers();
  resetEquipment(); delete clans[0].progress.spoils; resetSpoilsTimers();
  hero = { id: "hero1", profileKey: "lab", clan: 0, dead: false, hp: 100000, x: px(30), y: px(17), input: { dx: 0, dy: 0 }, poisonTicksRemaining: 0, attackCooldownTicks: 0, socket: { readyState: 1, OPEN: 1, send(d: string) { sent.push(JSON.parse(d)); } } } as unknown as Player;
  players.set(hero.id, hero); lifeOf(hero).pack = {};
}
const dt = 1 / TICK_RATE;
function tick(keep: () => void) {
  state.cycleTick++; state.spellTick++;
  for (const c of [...colonists.values()]) updateColonist(c, dt);
  withHostileMover(() => { updateRaidGroups(dt); for (const m of [...mobs.values()]) updateMob(m, dt); });
  separateBodies();
  if (state.cycleTick % TICK_RATE === 0) pruneSlotClaims();
  updateSpoils();
  keep();
}
const bandit = (kind: "banditClubman" | "banditElite", x: number, y: number): Mob => { const m = createRaidMob(kind, { x, y }, "", false); m.groupId = null; m.passive = false; return m; };
const stockSum = () => [...state.equipment.armour, ...state.equipment.weapon].reduce((a, b) => a + b, 0);
const key = (p: BodyGearPiece) => `${p.slot}:${p.tier}:${p.condition}`;
const lastView = () => [...sent].reverse().find((m) => m.type === "loot" && m.view)?.view;



import { BLEED_TICKS, DOWN_TICKS, ESCAPE_TICKS, downedSnapshot, handleDowned, heroRansom, stepDowned } from "./src/downed.js";
import { updateOrderGroups } from "./src/orders.js";
import { setTile } from "./src/chunks.js";
import { TileType } from "@colony/shared/protocol";
import { playerMaxHp } from "./src/heroes.js";

const CAMP = { x: 50, y: 30 };
// A hero with 10 stone, 200 gold in the clan, and a guarded bandit camp (or none), not yet beaten.
function scene(seed: number, camp: boolean) {
  fresh(seed);
  state.stock.gold = 200;
  state.hardcore = false;
  Object.assign(hero, { hp: 5, woundedUntil: 0, downed: undefined, heirPending: false, creativeGod: false });
  (lifeOf(hero).pack as any).stone = 10;
  if (!camp) return [];
  setTile(CAMP.y * W + CAMP.x, TileType.PropCampfire);
  hearths.set("camp1", { siteId: "camp1", siteKind: "encampment", x: CAMP.x, y: CAMP.y, hp: 150, maxHp: 150, destroyed: false, faction: "bandit", garrison: 2, prisoners: 0, campTier: 1, campChests: 0, campRadius: 0 } as any);
  return [-2, 2].map((dx) => Object.assign(bandit("banditClubman", CAMP.x + dx, CAMP.y - 2), { siteId: "camp1" }));
}
// A real lost fight: `kind` beats the hero, who stands still.
function lose(kind: string) {
  const m = bandit(kind as any, 31, 17);
  for (let i = 0; i < 60 * TICK_RATE && !hero.dead; i++) tick(() => {});
  assert(hero.dead, `the hero lost to the ${kind}`);
  return m;
}
const run = (ticks: number, until: () => boolean = () => false) => { for (let i = 0; i < ticks && !until(); i++) tick(() => { updateOrderGroups(); stepDowned(); }); };
const pack = () => (lifeOf(hero).pack as any).stone ?? 0;
const tilesTo = (o: { x: number; y: number }) => Math.hypot(o.x - hero.x, o.y - hero.y) / TS;
const told = (re: RegExp) => sent.some((m) => m.type === "event" && re.test(m.text));

{ // Robbed: a bandit, no camp.
  scene(21, false);
  const m = lose("banditClubman");
  ok(hero.downed?.kind === "robbed" && !hero.heirPending && pack() === 0, "beaten by a bandit with no camp near: robbed, the pack is empty, no heir asked for");
  mobs.delete(m.id);
  run(DOWN_TICKS + TICK_RATE);
  ok(!hero.dead && !hero.downed && hero.hp === Math.ceil(playerMaxHp(hero) * 0.5) && hero.woundedUntil! > state.cycleTick, `and rises after ${DOWN_TICKS / TICK_RATE} s, at half health and weak`);
}
{ // Wounded: a beast; and clear of it afterwards.
  scene(22, true);
  const wolf = lose("wolf");
  ok(hero.downed?.kind === "wounded" && !hero.downed.bleeding && pack() === 5, "beaten by a wolf: wounded, half the pack lost, even with a camp near");
  run(DOWN_TICKS + TICK_RATE);
  ok(!hero.dead && tilesTo(wolf) > 8, `with no town the hero wakes clear of the wolf (${tilesTo(wolf).toFixed(0)} tiles off)`);
}
{ // Own soldier near: dragged off, not taken.
  scene(23, true);
  spawnSoldierAt("militia", px(20), px(17), 0)!;
  lose("banditClubman");
  ok(hero.downed?.kind === "wounded" && told(/drags you off the field/), "with a soldier of theirs near, a bandit only wounds");
}
const capture = (seed: number) => {
  const guards = scene(seed, true);
  const m = lose("banditClubman");
  assert(hero.downed?.kind === "captured", `captured, not ${hero.downed?.kind}`);
  mobs.delete(m.id);
  return guards;
};
{ // Ransom.
  capture(24);
  ok(tilesTo({ x: px(CAMP.x), y: px(CAMP.y) }) < 2.5, "beaten by a bandit with a camp near: captured and held at the camp");
  const due = heroRansom(hero), snap = downedSnapshot(hero)!;
  ok(snap.kind === "captured" && snap.ransom === due && snap.canPay === true, `they ask ${due} gold`);
  state.stock.gold = due - 1;
  handleDowned(hero, "ransom");
  ok(hero.dead && state.stock.gold === due - 1, "too little gold: still held");
  state.stock.gold = 200;
  handleDowned(hero, "ransom");
  ok(!hero.dead && !hero.downed && state.stock.gold === 200 - due, "paid: free");
}
{ // Escape.
  const guards = capture(25);
  handleDowned(hero, "escape");
  ok(hero.dead, "no escape at once");
  run(ESCAPE_TICKS + TICK_RATE);
  ok(hero.dead && hero.downed?.kind === "captured", "held until something is done");
  handleDowned(hero, "escape");
  ok(!hero.dead && hero.hp === Math.ceil(playerMaxHp(hero) * 0.3) && guards.every((g) => tilesTo(g) > 8), `after ${ESCAPE_TICKS / TICK_RATE} s the hero gets away, hurt, ${Math.min(...guards.map(tilesTo)).toFixed(0)} tiles from the guards`);
}
{ // Rescue: the followers, left behind out of sight, march to the camp and beat the guards.
  const guards = capture(26);
  handleDowned(hero, "rescue");
  ok(hero.dead && told(/Nobody is left/), "nobody to send: told so");
  const men = Array.from({ length: 5 }, (_, i) => spawnSoldierAt("knight", px(28 + i), px(25), 0, { gear: 2 })!);
  men.forEach((c) => (c.follow = hero.profileKey));
  handleDowned(hero, "rescue");
  ok(downedSnapshot(hero)!.coming === 5, "five knights set out");
  let freedWhileGuarded = false;
  run(90 * TICK_RATE, () => { if (!hero.dead && guards.some((g) => mobs.has(g.id))) freedWhileGuarded = true; return !hero.dead; });
  ok(!hero.dead && !freedWhileGuarded && told(/cuts your bonds/), "they beat the guards and free the hero");
  ok(F.followersOf(hero).length === men.filter((c) => colonists.has(c.id)).length, "and follow the hero again");
}
{ // Bleeding out: fallen again while still wounded, nobody near.
  scene(27, false);
  hero.woundedUntil = state.cycleTick + 9999;
  lose("wolf");
  ok(hero.downed?.bleeding === true, "falling again while still wounded, alone: bleeding out");
  mobs.clear();
  run(BLEED_TICKS / 2);
  ok(!!hero.downed, "help has a while to come");
  spawnSoldierAt("militia", hero.x + 8, hero.y, 0);
  run(2 * TICK_RATE);
  ok(!hero.dead && told(/binds your wounds/), "someone reaches the hero in time: saved");
  scene(28, false);
  hero.woundedUntil = state.cycleTick + 9999;
  lose("wolf");
  mobs.clear();
  run(BLEED_TICKS + 2 * TICK_RATE);
  ok(hero.dead && !hero.downed && told(/game over/), "nobody comes: the hero dies (here with nobody to carry on)");
  ok(pack() === 5, "the pack's half is lost once, not twice");
}
{ // Hardcore.
  scene(29, true);
  state.hardcore = true;
  lose("banditClubman");
  ok(hero.dead && !hero.downed, "in a hardcore world the lost fight kills");
  state.hardcore = false;
}

console.log(`ALL PASS (${passed})`);
process.exit(0);
