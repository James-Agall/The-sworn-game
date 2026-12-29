// Q3b.1 (QUEUE-2026-12-19.md): corpse looting, in-process and seeded (no server), on a hand-built map as in
// combat-skills-test.mts. A killed bandit's body (its gravestone) holds its own weapon and armour; blows taken wear the
// armour and blows struck the weapon, so a piece hit more often has lower condition; nothing goes straight to the stock.
import assert from "node:assert/strict";
import { TILE_SIZE as TS, TICK_RATE } from "@colony/shared/protocol";
import { GAME_DAY_TICKS, MOB_ARMOUR_WEAR_PER_HIT, MOB_WEAPON_WEAR_PER_STRIKE, LOOT_QUIET_TICKS } from "./src/constants.js";
import { mobKitTiers } from "./src/mobLoot.js";
import { attackerSlots, battleRegiments, buildingHp, colonists, commandedTargets, gravestones, hearths, mobs, orderGroupOfUnit, orderGroups, players, raidGroups, regiments, respawnQueue, sites, slotClaims, state } from "./src/state.js";
import { markTileRegistryStale } from "./src/chunks.js";
import { updateColonist } from "./src/colonists.js";
import { spawnSoldierAt } from "./src/creative.js";
import { createRaidMob, updateRaidGroups } from "./src/raids.js";
import { updateMob } from "./src/mobs.js";
import { separateBodies } from "./src/pathfinding.js";
import { damageMob, pruneSlotClaims, withHostileMover } from "./src/combat.js";
import { mobGearOf } from "./src/heroes.js";
import * as F from "./src/followers.js";
import { handLootNearest, pruneBodiesAtDawn, spoilsOf, updateSpoils } from "./src/spoils.js";
import { WOLF_CARCASS, WOLF_LEADER_CARCASS } from "@colony/shared/animals";
import type { Mob } from "./src/types.js";

const W = 60, H = 40, px = (t: number) => (t + 0.5) * TS;
let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
function rng(a: number) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function fresh(seed: number) {
  Math.random = rng(seed * 7919 + 13);
  Object.assign(state, { WORLD_TILES_X: W, WORLD_TILES_Y: H, worldWidth: W * TS, worldHeight: H * TS, tiles: new Uint8Array(W * H), biomes: new Uint8Array(W * H), cellHead: new Int32Array(W * H).fill(-1), cellNext: new Int32Array(256), siteGrounds: new Uint8Array(W * H), hostileMover: false, seasonsOff: true, routeCost: new Float64Array(W * H), testPlayersIgnored: false });
  for (const m of [colonists, mobs, players, hearths, buildingHp, raidGroups, regiments, sites, orderGroups, battleRegiments, commandedTargets, attackerSlots, slotClaims, orderGroupOfUnit] as Map<any, any>[]) m.clear();
  respawnQueue.length = 0; gravestones.length = 0; markTileRegistryStale();
  state.townCenters = [];
  state.buildingTargetsDirty = true; state.cycleTick = 10 * GAME_DAY_TICKS + 100; F.resetFollowers();
}
const dt = 1 / TICK_RATE;
function tick(keep: () => void) {
  state.cycleTick++; state.spellTick++;
  for (const c of [...colonists.values()]) updateColonist(c, dt);
  withHostileMover(() => { updateRaidGroups(dt); for (const m of [...mobs.values()]) updateMob(m, dt); });
  separateBodies();
  if (state.cycleTick % TICK_RATE === 0) pruneSlotClaims();
  keep();
}
const bandit = (x: number, y: number): Mob => { const m = createRaidMob("banditClubman", { x, y }, "", false); m.groupId = null; m.passive = false; return m; };
const stockSum = () => [...state.equipment.armour, ...state.equipment.weapon].reduce((a, b) => a + b, 0);
const piece = (g: (typeof gravestones)[number] | undefined, slot: "weapon" | "armour") => g?.gear?.find((p) => p.slot === slot);

// 1: a real seeded fight: a knight (kept alive) against two bandits until both fall.
{
  fresh(3);
  const k = spawnSoldierAt("knight", px(30), px(20), 0, { gear: 2 })!;
  const foes = [bandit(31, 22), bandit(29, 22)];
  const start = new Map(foes.map((m) => [m.id, { ...mobGearOf(m)! }]));
  const hits = new Map(foes.map((m) => [m.id, 0]));
  const lastHp = new Map(foes.map((m) => [m.id, m.hp]));
  const stock0 = stockSum();
  let khp = k.hp;
  for (let i = 0; i < 180 * TICK_RATE && foes.some((m) => mobs.has(m.id)); i++) tick(() => {
    for (const m of foes) {
      if (m.hp < lastHp.get(m.id)!) hits.set(m.id, hits.get(m.id)! + 1);
      lastHp.set(m.id, m.hp);
    }
    if (k.hp < khp) k.hp = k.maxHp;
    khp = k.hp;
  });
  ok(foes.every((m) => !mobs.has(m.id)), "the knight kills both bandits");
  ok(gravestones.length === 2, `two bodies (${gravestones.length})`);
  foes.forEach((m, i) => {
    const g = gravestones[i], s0 = start.get(m.id)!, w = piece(g, "weapon"), a = piece(g, "armour");
    console.log(`bandit ${i}: ${hits.get(m.id)} blows taken; weapon T${w?.tier} ${s0.weaponCond} -> ${w?.condition}, armour T${a?.tier} ${s0.armourCond} -> ${a?.condition}`);
    // Q3b.5: worn tiers are rolled on the loot tables (loot-tables-test.mts); the body holds what this bandit wore.
    ok(w?.tier === s0.weaponTier && a?.tier === s0.armourTier && g.gear!.length === 2 + (s0.extra?.length ?? 0), `bandit ${i}'s body holds its own weapon (T${s0.weaponTier}) and armour (T${s0.armourTier})`);
    ok(a!.condition === Math.max(5, s0.armourCond - MOB_ARMOUR_WEAR_PER_HIT * hits.get(m.id)!), `bandit ${i}: its armour wore ${MOB_ARMOUR_WEAR_PER_HIT} per blow taken`);
    ok(w!.condition < s0.weaponCond && (s0.weaponCond - w!.condition) % MOB_WEAPON_WEAR_PER_STRIKE === 0, `bandit ${i}: its weapon wore with the blows it struck`);
  });
  ok(stockSum() === stock0, "nothing went straight into the colony's stock (the body holds it)");
}

// 2: the same seed, two bandits: one beaten with twelve blows before the kill, one felled at once. The piece hit more
// often is in worse condition.
{
  fresh(5);
  const a = bandit(20, 20), b = bandit(40, 20);
  const a0 = mobGearOf(a)!.armourCond, b0 = mobGearOf(b)!.armourCond;
  for (let i = 0; i < 12; i++) damageMob(a, 1, "c:x");
  damageMob(a, 1e6, "c:x");
  damageMob(b, 1e6, "c:x");
  const [ga, gb] = gravestones;
  console.log(`start armour ${a0} / ${b0}; on the bodies ${piece(ga, "armour")?.condition} / ${piece(gb, "armour")?.condition}`);
  ok(piece(ga, "armour")!.condition < piece(gb, "armour")!.condition, "the armour hit thirteen times is in worse condition than the one hit once");
  ok(piece(ga, "armour")!.condition === a0 - 13 * MOB_ARMOUR_WEAR_PER_HIT, "condition drops by the wear per blow");
}

// 3: gear never breaks, beasts wear nothing, a Hunger-marked bandit's kit is a tier better.
{
  fresh(9);
  const a = bandit(20, 20);
  for (let i = 0; i < 200; i++) damageMob(a, 0.001, "c:x");
  ok(mobGearOf(a)!.armourCond === 5, "worn armour stops at condition 5, it never breaks");
  const wolf = createRaidMob("wolf", { x: 30, y: 30 }, "", false);
  damageMob(wolf, 1e6, "c:x");
  ok(!gravestones.at(-1)!.gear, "a wolf's body holds no gear");
  const marked = bandit(25, 25);
  marked.mark = 1 as any;
  delete marked.gear;
  const [wT, aT] = mobKitTiers(a);
  ok(mobKitTiers(marked)[0] === wT + 1 && mobKitTiers(marked)[1] === aT + 1, "a Hunger-marked bandit's kit is a tier better");
}
// 4: a dead wolf is skinned: by hand with E, or by the troops once the fight is over; the goods go to the clan's stores.
{
  fresh(11);
  const hides = () => state.progress.items.hide!.reduce((a, b) => a + b, 0), wolf = (x: number, y: number) => { const m = createRaidMob("wolf", { x, y }, "", false); m.passive = false; return m; };
  state.progress.items.hide = [0, 0, 0]; state.stock.meat = 0;
  const p = { id: "h1", x: px(20), y: px(20), clan: 0, dead: false, interior: null, socket: { readyState: 3, send() {} } } as any;
  players.set(p.id, p);
  damageMob(wolf(20, 20), 1e6, "c:x");
  ok(gravestones.length === 1 && gravestones[0].carcass?.meat === WOLF_CARCASS.meat, "a killed wolf leaves a carcass");
  ok(handLootNearest(p) && state.stock.meat === WOLF_CARCASS.meat && hides() === WOLF_CARCASS.hide, `E skins it: ${state.stock.meat} meat, ${hides()} hide`);
  ok(!handLootNearest(p) && state.stock.meat === WOLF_CARCASS.meat, "a skinned wolf gives nothing more");
  const alpha = wolf(20, 21); alpha.boss = true;
  damageMob(alpha, 1e6, "c:x");
  handLootNearest(p);
  ok(hides() === WOLF_CARCASS.hide + WOLF_LEADER_CARCASS.hide, "a pack leader gives more hides");
  // Two wolves out of the hero's own reach, a knight near: the troops skin them when it is quiet, with no loot screen or renown.
  gravestones.length = 0; state.stock.meat = 0; state.progress.items.hide = [0, 0, 0];
  spawnSoldierAt("knight", px(21), px(20), 0, { gear: 1 });
  for (const x of [25, 26]) damageMob(wolf(x, 20), 1e6, "c:x");
  for (let i = 0; i <= LOOT_QUIET_TICKS + 3 * TICK_RATE; i++) { state.cycleTick++; updateSpoils(); }
  ok(state.stock.meat === 2 * WOLF_CARCASS.meat && hides() === 2 * WOLF_CARCASS.hide && spoilsOf().carry.length === 0, `the troops skin both: ${state.stock.meat} meat, ${hides()} hides`);
  // Kept over the dawn like a body with gear, and saved with it (saves.ts writes the graves whole).
  damageMob(wolf(20, 25), 1e6, "c:x");
  pruneBodiesAtDawn();
  ok(gravestones.length === 1 && !!gravestones[0].carcass, "an unskinned wolf outlasts the dawn, the skinned ones do not");
}
console.log(`PASS corpse-loot (${passed} checks)`);
process.exit(0);
