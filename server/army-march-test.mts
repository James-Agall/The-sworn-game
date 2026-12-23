// Q4.2: the whole army travels with the hero. In-process, seeded, on a hand-built open map (no server), stepped like
// battle-size-test.mts. 40 soldiers are hired at the hero: 20 follow it in person (FOLLOW_MAX), 20 march behind as a
// regiment (followers.ts stepArmyMarch). The hero walks ~70 tiles: the followers keep their slots and the regiment
// keeps up as one formation march (no unit left behind, none jumped). Army orders reach both: Hold stops the followers
// and the regiment while the hero walks on, Follow me brings both back; a Charge at a wolf sends both at it and the
// regiment returns to the march once it is dead. A move order takes a regiment out of the march. Prints the step time.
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
import { armySnapshot } from "./src/townRecruit.js";
import { clanById, withClan } from "./src/clans.js";
import * as F from "./src/followers.js";
import type { Colonist, Player } from "./src/types.js";

const W = 140, H = 50, px = (t: number) => (t + 0.5) * TS;
let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
function rng(a: number) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

Math.random = rng(4022);
Object.assign(state, { WORLD_TILES_X: W, WORLD_TILES_Y: H, worldWidth: W * TS, worldHeight: H * TS, tiles: new Uint8Array(W * H), biomes: new Uint8Array(W * H), cellHead: new Int32Array(W * H).fill(-1), cellNext: new Int32Array(256), siteGrounds: new Uint8Array(W * H), hostileMover: false, seasonsOff: true, routeCost: new Float64Array(W * H), testPlayersIgnored: false });
for (const m of [colonists, mobs, players, hearths, buildingHp, raidGroups, regiments, sites, orderGroups, battleRegiments, commandedTargets, attackerSlots, slotClaims, orderGroupOfUnit] as Map<any, any>[]) m.clear();
respawnQueue.length = 0; markTileRegistryStale();
state.townCenters = [{ x: 6, y: 25, level: 1, hp: 100000, maxHp: 100000, clan: 0 } as any];
setTile(25 * W + 6, T.TownCenter);
state.buildingTargetsDirty = true; state.cycleTick = 10 * GAME_DAY_TICKS + 100; F.resetFollowers();

const sent: any[] = [];
const hero = {
  id: "hero1", profileKey: "march-test-hero", clan: 0, dead: false, hp: 100, x: px(20), y: px(25), input: { dx: 0, dy: 0 },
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
  updatePlayerMorale(); updateOrderGroups(); F.stepArmyMarch(); updateSquadMarch(); updateFormationMarch(); updateBattleBrains();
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

// ---- Hire 40 at the hero: 20 follow, 20 march ----
const kinds = ["militia", "spearman", "archer", "knight"] as const;
const all: Colonist[] = [];
withClan(clanById(0)!, () => {
  for (let i = 0; i < 40; i++) {
    const c = spawnSoldierAt(kinds[i % 4] as any, px(14 + (i % 8)), px(21 + Math.floor(i / 8)), 0)!;
    hired.set(c.id, { clan: 0, kind: kinds[i % 4], unpaid: 0 });
    F.joinHeroArmy(c, hero);
    all.push(c);
  }
});
const followers = all.filter((c) => c.follow === hero.profileKey);
const regiment = all.filter((c) => c.marchWith === hero.profileKey);
ok(followers.length === 20 && F.FOLLOW_MAX === 20, `40 hired: ${followers.length} follow the hero (FOLLOW_MAX ${F.FOLLOW_MAX})`);
ok(regiment.length === 20 && regiment.every((c) => !c.follow) && followers.every((c) => !c.marchWith), `the other ${regiment.length} march with the army, none in both`);
ok(F.marchersOf(hero).length === 20, "marchersOf lists them");
run(6);
const groups = new Set(regiment.map((c) => orderGroupOfUnit.get(c.id)));
const g0 = [...groups][0];
ok(groups.size === 1 && g0?.current?.kind === "follow" && g0.current.targetId === `p:${hero.id}`, "the 20 marchers are one regiment on a follow order at the hero");
ok(followers.every((c) => !orderGroupOfUnit.has(c.id) && c.follow), "the followers stay in the party (no order group)");
{
  const snap = armySnapshot(hero);
  const places = (p: string) => snap.members.filter((m) => m.place === p).length;
  ok(snap.followers === 20 && snap.marching === 20 && places("follow") === 20 && places("march") === 20, `party screen: ${snap.followers} following, ${snap.marching} marching`);
}

// ---- The hero travels ~70 tiles east: both keep up ----
const start = { x: hero.x, y: hero.y };
const regStart = regiment.map((c) => c.x);
const HERO_V = 150;
jumps = 0;
steps.length = 0;
let maxLag = 0;
for (let i = 0; i < 15 * TICK_RATE; i++) {
  tick(HERO_V);
  if (i > 3 * TICK_RATE) maxLag = Math.max(maxLag, tiles(centroid(regiment), hero));
}
const marchSteps = steps.slice().sort((a, b) => a - b);
const avg = marchSteps.reduce((n, s) => n + s, 0) / marchSteps.length, p95 = marchSteps[Math.floor(marchSteps.length * 0.95)];
const travelled = (hero.x - start.x) / TS;
ok(travelled >= 60, `the hero walked ${travelled.toFixed(0)} tiles`);
ok(jumps === 0, "nobody was jumped forward on the way (they marched)");
ok(maxLag <= ARMY_MARCH_BEHIND_TILES + 14, `the regiment kept up on the march: its centre at most ${maxLag.toFixed(1)} tiles from the hero`);
run(6);
const reg = centroid(regiment);
ok(regiment.every((c, i) => (c.x - regStart[i]) / TS >= 55), `every marcher covered the road (least ${Math.min(...regiment.map((c, i) => (c.x - regStart[i]) / TS)).toFixed(0)} tiles)`);
ok(reg.x < hero.x && tiles(reg, hero) <= ARMY_MARCH_BEHIND_TILES + 5, `the hero stops: the regiment forms up behind it (${tiles(reg, hero).toFixed(1)} tiles back)`);
const slotOff = followers.map((c) => tiles(c, F.slotOf(hero, F.followersOf(hero).indexOf(c))));
ok(Math.max(...slotOff) <= 1.5, `the followers are in their slots behind the hero (worst ${Math.max(...slotOff).toFixed(2)} tiles)`);
ok(Math.min(...regiment.map((c) => tiles(c, hero))) > 2, "the regiment stands clear of the hero and its followers' front rows");
console.log(`march step (40 soldiers marching, in-process): avg ${avg.toFixed(3)} ms, p95 ${p95.toFixed(3)} ms, max ${marchSteps.at(-1)!.toFixed(3)} ms over ${marchSteps.length} ticks`);

// ---- Hold reaches both: the hero walks on alone ----
handleArmyOrder(hero, "hold");
ok(followers.every((c) => c.follow === hero.profileKey && c.partyOrder === "hold"), "Hold: every follower holds, still in the party");
ok(regiment.every((c) => orderGroupOfUnit.get(c.id)?.current?.kind === "hold" && c.marchWith === hero.profileKey), "Hold: the regiment holds, still in the army");
const held = all.map((c) => ({ x: c.x, y: c.y }));
run(4, HERO_V);
const drift = Math.max(...all.map((c, i) => tiles(c, held[i])));
ok(drift < 1.5, `while holding nobody follows the hero away (most moved ${drift.toFixed(2)} tiles)`);
// Follow me: both come back.
handleArmyOrder(hero, "follow");
ok(followers.every((c) => c.partyOrder === "follow" && c.follow === hero.profileKey), "Follow me: the followers regroup");
run(10);
ok(regiment.every((c) => orderGroupOfUnit.get(c.id)?.current?.kind === "follow"), "Follow me: the regiment is back on the march");
ok(Math.max(...followers.map((c) => tiles(c, F.slotOf(hero, F.followersOf(hero).indexOf(c))))) <= 1.5 && tiles(centroid(regiment), hero) <= ARMY_MARCH_BEHIND_TILES + 5, "and both are back behind the hero");

// ---- Charge reaches both ----
const wolf = createRaidMob("wolf", { x: Math.floor(hero.x / TS) + 3, y: 25 }, "w", false);
wolf.passive = false;
wolf.maxHp = wolf.hp = 1e6;
handleRegimentOrder(hero, { unitIds: all.map((c) => c.id), order: { kind: "charge", targetId: wolf.id } });
ok(followers.every((c) => c.follow === hero.profileKey && c.targetMobId === wolf.id), "Charge: every follower goes for the wolf, still in the party");
const chargeGroup = orderGroupOfUnit.get(regiment[0].id);
ok(chargeGroup?.current?.kind === "charge" && regiment.every((c) => orderGroupOfUnit.get(c.id) === chargeGroup), "Charge: the regiment takes the charge order");
const riders = regiment.filter((c) => c.kind === "knight");
ok(riders.length > 0 && riders.every((c) => c.targetMobId === wolf.id), `Charge: the regiment's knights (${riders.length}) run at it`);
run(5);
console.log(`to the wolf: followers ${Math.min(...followers.map((c) => tiles(c, wolf))).toFixed(1)}, knights ${Math.min(...riders.map((c) => tiles(c, wolf))).toFixed(1)} tiles`);
ok(followers.some((c) => Math.hypot(c.x - wolf.x, c.y - wolf.y) < 2 * TS) && riders.some((c) => Math.hypot(c.x - wolf.x, c.y - wolf.y) < 2 * TS), "both reach the wolf");
wolf.hp = 0; mobs.delete(wolf.id);
run(4);
ok(regiment.every((c) => orderGroupOfUnit.get(c.id)?.current?.kind === "follow" && c.marchWith === hero.profileKey), "the wolf dead: the regiment is back on the march");

// ---- A move order takes a regiment out of the march ----
const detached = regiment.slice(0, 5);
handleRegimentOrder(hero, { unitIds: detached.map((c) => c.id), order: { kind: "move", x: px(30), y: px(10) } });
run(1);
ok(detached.every((c) => !c.marchWith && orderGroupOfUnit.get(c.id)?.current?.kind === "move"), "a move order sends 5 off on their own (out of the march)");
ok(regiment.slice(5).every((c) => c.marchWith === hero.profileKey), "the other 15 still march");
ok(JSON.parse(JSON.stringify(regiment[6])).marchWith === hero.profileKey, "marchWith is a plain saved field of the unit");

console.log(`army-march: ${passed} passed`);
process.exit(0);
