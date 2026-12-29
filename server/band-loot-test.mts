// Q3b.3 (QUEUE-2026-12-19.md): looting both ways, with recovery. In-process and seeded (no server), on a hand-built
// map as in loot-screen-test.mts.
// 1: three knights fall to a bandit band (a warband turned to fight) with the hero far off: the band holds the field
//    and strips their bodies; the hero, beaten by the band, loses the best half of the army's carry to it. The band
//    holds exactly those pieces, survives a save and wears them a little at dawn.
// 2: the hero and fresh knights beat that band: every piece it took comes back once in its bodies' loot (gathered onto
//    the loot screen, marked won back), nothing duplicated, and the band holds nothing.
import assert from "node:assert/strict";
import { TILE_SIZE as TS, TICK_RATE, type BodyGearPiece } from "@colony/shared/protocol";
import { BAND_LOOT_WEAR_PER_DAY, GAME_DAY_TICKS, MOB_GEAR_MIN_CONDITION } from "./src/constants.js";
import { attackerSlots, battleRegiments, buildingHp, clans, colonists, commandedTargets, gravestones, hearths, mobs, orderGroupOfUnit, orderGroups, players, raidGroups, regiments, respawnQueue, sites, slotClaims, state } from "./src/state.js";
import { markTileRegistryStale } from "./src/chunks.js";
import { updateColonist } from "./src/colonists.js";
import { spawnSoldierAt } from "./src/creative.js";
import { createRaidMob, updateRaidGroups } from "./src/raids.js";
import { updateMob } from "./src/mobs.js";
import { separateBodies } from "./src/pathfinding.js";
import { damagePlayer, pruneSlotClaims, withHostileMover } from "./src/combat.js";
import { mobGearOf, resetEquipment } from "./src/heroes.js";
import { lifeOf } from "./src/herolife.js";
import { pruneBodiesAtDawn, resetSpoilsTimers, spoilsOf, updateSpoils } from "./src/spoils.js";
import { bandLoot, bandLootForSave, restoreBandLoot } from "./src/bandLoot.js";
import { logisticsOf } from "./src/armyUpkeep.js";
import * as F from "./src/followers.js";
import type { Mob, Player } from "./src/types.js";

const W = 70, H = 40, px = (t: number) => (t + 0.5) * TS;
let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
function rng(a: number) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
Math.random = rng(3301);
Object.assign(state, { WORLD_TILES_X: W, WORLD_TILES_Y: H, worldWidth: W * TS, worldHeight: H * TS, tiles: new Uint8Array(W * H), biomes: new Uint8Array(W * H), cellHead: new Int32Array(W * H).fill(-1), cellNext: new Int32Array(256), siteGrounds: new Uint8Array(W * H), hostileMover: false, seasonsOff: true, routeCost: new Float64Array(W * H), testPlayersIgnored: false, legacyHeroRespawn: true });
for (const m of [colonists, mobs, players, hearths, buildingHp, raidGroups, regiments, sites, orderGroups, battleRegiments, commandedTargets, attackerSlots, slotClaims, orderGroupOfUnit] as Map<any, any>[]) m.clear();
respawnQueue.length = 0; gravestones.length = 0; markTileRegistryStale();
state.townCenters = [];
state.buildingTargetsDirty = true; state.cycleTick = 10 * GAME_DAY_TICKS + 100; F.resetFollowers();
resetEquipment(); delete clans[0].progress.spoils; resetSpoilsTimers(); bandLoot.clear();
const hero = { id: "hero1", profileKey: "lab", clan: 0, dead: false, hp: 100000, x: px(62), y: px(5), input: { dx: 0, dy: 0 }, poisonTicksRemaining: 0, attackCooldownTicks: 0, socket: { readyState: 1, OPEN: 1, send() {} } } as unknown as Player;
players.set(hero.id, hero); lifeOf(hero).pack = {};

const dt = 1 / TICK_RATE;
function tick(keep: () => void = () => {}) {
  state.cycleTick++; state.spellTick++;
  for (const c of [...colonists.values()]) updateColonist(c, dt);
  withHostileMover(() => { updateRaidGroups(dt); for (const m of [...mobs.values()]) updateMob(m, dt); });
  separateBodies();
  if (state.cycleTick % TICK_RATE === 0) pruneSlotClaims();
  updateSpoils();
  keep();
}
const key = (p: BodyGearPiece) => `${p.slot}:${p.tier}:${p.condition}`;
const sorted = (l: BodyGearPiece[]) => l.map(key).sort();
const BAND = "w:wb-test";
// A warband that turned to fight (warbands.ts engage: its members keep `band`).
const bandit = (kind: "banditClubman" | "banditElite", x: number, y: number): Mob => { const m = createRaidMob(kind, { x, y }, "", false); Object.assign(m, { groupId: null, passive: false, band: BAND }); return m; };

// ---- 1: the band wins ----
const band = Array.from({ length: 6 }, (_, i) => bandit(i < 4 ? "banditClubman" : "banditElite", 8 + i, 22));
const fallenKnights = Array.from({ length: 3 }, (_, i) => spawnSoldierAt("knight", px(9 + i * 2), px(19), 0, { gear: 2 })!);
// Each knight's kit is worn to its own condition, so every piece can be told apart; and they are weak, to fall fast.
fallenKnights.forEach((k, i) => Object.assign(k, { weaponCond: 81 - i * 9, armourCond: 77 - i * 9, hp: 4, maxHp: 4 }));
const knightKit: BodyGearPiece[] = fallenKnights.flatMap((k) => [{ slot: "weapon", tier: k.weaponTier!, condition: k.weaponCond! }, { slot: "armour", tier: k.armourTier!, condition: k.armourCond! }] as BodyGearPiece[]);
for (let i = 0; i < 120 * TICK_RATE && fallenKnights.some((k) => colonists.has(k.id)); i++) tick();
ok(fallenKnights.every((k) => !colonists.has(k.id)), "the three knights fall to the band");
const knightBodies = () => gravestones.filter((g) => fallenKnights.some((k) => k.id === g.id));
ok(knightBodies().length === 3 && knightBodies().every((g) => g.fallen === 0), "each leaves a body marked as the colony's fallen");
for (let i = 0; i < 5 * TICK_RATE; i++) tick();
ok(knightBodies().every((g) => !g.gear?.length), "with none of the colony's side near, the band strips the bodies");
// Q3b.4: a stripping member swaps in a piece better than its own (its old kit goes into the loot instead).
const worn = (m: Mob): BodyGearPiece[] => { const g = mobGearOf(m); return g ? [...(g.weaponTaken ? [{ slot: "weapon", tier: g.weaponTier, condition: g.weaponCond, taken: g.weaponTaken }] : []), ...(g.armourTaken ? [{ slot: "armour", tier: g.armourTier, condition: g.armourCond, taken: g.armourTaken }] : [])] as BodyGearPiece[] : []; };
const taken = () => [...(bandLoot.get(BAND) ?? []).filter((p) => p.taken), ...band.filter((m) => mobs.has(m.id)).flatMap(worn)];
const swapped = band.flatMap(worn).length;
ok(swapped > 0, `band members took up better pieces they stripped (${swapped})`);
ok(holds(taken(), knightKit), "the band (its loot and what its members took up) holds exactly the knights' six pieces, condition and all");
ok(taken().every((p) => p.taken === "your knight"), "each marked as taken from your knight");
ok((bandLoot.get(BAND) ?? []).filter((p) => !p.taken).length === swapped, "the members' old kit went into the loot in their place");
ok(spoilsOf(clans[0]).carry.length === 0, "nothing reached the colony's party pack");
function holds(held: BodyGearPiece[] | undefined, want: BodyGearPiece[]) { assert.deepEqual(sorted(held ?? []), sorted(want)); return true; }

// The hero, carrying four looted pieces, walks into the band and is beaten: the band takes the best half of the carry.
const sp = spoilsOf(clans[0]);
const carried: BodyGearPiece[] = [{ slot: "weapon", tier: 3, condition: 66 }, { slot: "armour", tier: 3, condition: 58 }, { slot: "weapon", tier: 1, condition: 40 }, { slot: "armour", tier: 1, condition: 35 }];
carried.forEach((c, i) => sp.carry.push({ id: `c${i}`, ...c, from: "bandit clubman" }));
const alive = band.filter((m) => mobs.has(m.id));
ok(alive.length >= 2, `the band still stands (${alive.length} of 6)`);
Object.assign(hero, { x: alive[0].x + TS, y: alive[0].y });
damagePlayer(hero, 1e9);
ok(hero.dead, "the hero is beaten");
ok(sp.carry.length === 2 && sorted(sp.carry).join() === sorted(carried.slice(2)).join(), "the army keeps the two worse pieces it carried");
const took = [...knightKit, ...carried.slice(0, 2)];
ok(holds(taken(), took), "the band now holds the knights' kit and the two best carried pieces (8)");

// The band's loot survives a save (its members keep their band on the mob, saved whole).
const saved = JSON.parse(JSON.stringify(bandLootForSave()));
const before = structuredClone(bandLoot.get(BAND));
restoreBandLoot(saved);
assert.deepEqual(bandLoot.get(BAND), before);
ok(true, "the band's loot round-trips through a save");
// A dawn: the held pieces wear a little (those the members wear wear in use instead); the band is still in the world,
// so it keeps them.
const inLoot = new Set((bandLoot.get(BAND) ?? []).filter((p) => p.taken).map(key));
const dawnWorn = taken().map((p) => (inLoot.has(key(p)) ? { ...p, condition: Math.max(MOB_GEAR_MIN_CONDITION, p.condition - BAND_LOOT_WEAR_PER_DAY) } : { ...p }));
pruneBodiesAtDawn();
ok(holds(taken(), dawnWorn), `at dawn each held piece wears ${BAND_LOOT_WEAR_PER_DAY}`);
// The pieces the members wear wear further in the next fight: compared by slot and tier from here on.
const kind = (l: BodyGearPiece[]) => l.map((p) => `${p.slot}:${p.tier}:${p.taken}`).sort();

// ---- 2: the hero beats that band ----
Object.assign(hero, { dead: false, hp: 100000, x: px(12), y: px(18) });
const knights = Array.from({ length: 6 }, (_, i) => spawnSoldierAt("knight", px(8 + i * 2), px(19), 0, { gear: 3 })!);
const khp = new Map(knights.map((k) => [k.id, k.hp]));
const bandIds = new Set(alive.map((m) => m.id));
for (let i = 0; i < 240 * TICK_RATE && alive.some((m) => mobs.has(m.id)); i++) tick(() => {
  for (const k of knights) { if (k.hp < khp.get(k.id)!) k.hp = k.maxHp; khp.set(k.id, k.hp); }
});
ok(alive.every((m) => !mobs.has(m.id)), "the band falls");
ok(!bandLoot.has(BAND), "the band holds nothing once it is beaten");
const bandBodies = gravestones.filter((g) => g.id && bandIds.has(g.id));
const onBodies = bandBodies.flatMap((g) => (g.gear ?? []).filter((p) => p.taken));
ok(kind(onBodies).join() === kind(dawnWorn).join(), "its bodies hold what it took, once");
logisticsOf(clans[0]).mules = 5; // room for all of it
for (let i = 0; i < 20 * TICK_RATE && gravestones.some((g) => g.gear?.length); i++) tick();
const wonBack = sp.carry.filter((s) => s.from.endsWith("won back"));
ok(kind(wonBack.map((s) => ({ ...s, taken: s.from.replace(", won back", "") }))).join() === kind(dawnWorn).join() && wonBack.every((s) => dawnWorn.some((p) => p.slot === s.slot && p.tier === s.tier && s.condition <= p.condition)), "every piece the band took is on the loot screen, no better than it went");
ok(wonBack.length === took.length, `once each (${wonBack.length}), nothing duplicated`);
ok(wonBack.filter((s) => s.from.startsWith("your knight")).length === 6 && wonBack.filter((s) => s.from.startsWith("your party pack")).length === 2, "marked won back from your knights and from the party pack");
ok(gravestones.every((g) => !g.gear?.length), "no body still holds a piece");
const ids = sp.carry.map((s) => s.id);
ok(new Set(ids).size === ids.length, "every piece has its own id");
// Bodies the band's own kit came off show up as usual beside the won-back pieces (not counted twice).
ok(sp.carry.some((s) => !s.from.includes("your")), "the band's own kit is gathered as usual beside them");

// ---- 3: a band gone from the world loses its loot at dawn ----
restoreBandLoot([["w:gone", [{ slot: "weapon", tier: 2, condition: 50 }]]]);
pruneBodiesAtDawn();
ok(!bandLoot.has("w:gone"), "a band no longer in the world loses its loot for good");
console.log(`PASS band-loot (${passed} checks)`);
process.exit(0);
