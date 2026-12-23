// Q3b.4 (QUEUE-2026-12-19.md): damaged gear is weaker and cheaper until repaired; gear never breaks. In-process and
// seeded (no server), on a hand-built map as in corpse-loot-test.mts. A worn sword hits for less and sells for less than
// the same sword repaired (a soldier's and the hero's); the Blacksmith's repair job restores the stock, soldiers and
// the hero for less than forging new; a repair kit (pack or army) mends what the hero wears; condition never drops
// below 5; a band mob swaps in a better looted piece.
import assert from "node:assert/strict";
import { TILE_SIZE as TS, TICK_RATE, TileType } from "@colony/shared/protocol";
import { FORGE_TICKS, GAME_DAY_TICKS, MOB_GEAR_MIN_CONDITION, REPAIR_KIT_RESTORE, REPAIR_TICKS, WEAPON_DAMAGE_MULT } from "./src/constants.js";
import { buildingHp, colonists, gravestones, mobs, players, respawnQueue, state } from "./src/state.js";
import { markTileRegistryStale } from "./src/chunks.js";
import { spawnSoldierAt } from "./src/creative.js";
import { createRaidMob } from "./src/raids.js";
import { guardStrike } from "./src/units.js";
import { damageColonist, damageMob, damagePlayer } from "./src/combat.js";
import {
  armourDamageTakenMult, blacksmithForgeInfo, gearSellPrice, gearValue, recomputeHeroProfile, handleQueueForge, handleUseRepairKit, heroProfileOf, mobGearOf,
  mobTakeBetterPiece, packItemSale, playerDamage, repairKitItem, resetEquipment, stockAddPiece, stockConditions, updateForges, wearHeroWeapon,
  wearUnitWeapon, weaponDamageMult,
} from "./src/heroes.js";
import { lifeOf } from "./src/herolife.js";
import { tileIndex } from "./src/tiles.js";
import * as F from "./src/followers.js";
import type { Colonist, Mob, Player } from "./src/types.js";

const W = 40, H = 30, px = (t: number) => (t + 0.5) * TS;
let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
function rng(a: number) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let hero: Player;
function fresh(seed: number) {
  Math.random = rng(seed * 7919 + 13);
  Object.assign(state, { WORLD_TILES_X: W, WORLD_TILES_Y: H, worldWidth: W * TS, worldHeight: H * TS, tiles: new Uint8Array(W * H), biomes: new Uint8Array(W * H), cellHead: new Int32Array(W * H).fill(-1), cellNext: new Int32Array(256), hostileMover: false, seasonsOff: true, creative: false, instantBuild: false });
  for (const m of [colonists, mobs, players, buildingHp] as Map<any, any>[]) m.clear();
  respawnQueue.length = 0; gravestones.length = 0; markTileRegistryStale();
  state.townCenters = [];
  state.cycleTick = 10 * GAME_DAY_TICKS + 100; F.resetFollowers();
  resetEquipment();
  delete state.clan.progress.spoils;
  hero = { id: "hero1", profileKey: `worn${seed}`, clan: 0, dead: false, hp: 1e6, x: px(10), y: px(10), input: { dx: 0, dy: 0 }, poisonTicksRemaining: 0, attackCooldownTicks: 0, socket: { readyState: 1, OPEN: 1, send() {} } } as unknown as Player;
  players.set(hero.id, hero); lifeOf(hero).pack = {};
}
// A target bandit with its kit as new, so only the striker's weapon differs.
const target = (): Mob => { const m = createRaidMob("banditClubman", { x: px(21), y: px(20) }, "", false); m.groupId = null; m.hp = m.maxHp = 1e6; const g = mobGearOf(m)!; g.armourCond = g.weaponCond = 100; g.armourTier = g.weaponTier = 1; return m; };
const stats = { damage: 10, cooldown: 1, melee: true };
const strike = (c: Colonist) => { const m = target(); c.attackCooldownTicks = 0; guardStrike(c, m, stats); return 1e6 - m.hp; };

// 1: the Done-when. A soldier's tier-3 sword at condition 10 hits for less and sells for less than the same sword
// repaired; the hero's sword likewise.
{
  fresh(1);
  const k = spawnSoldierAt("knight", px(20), px(20), 0, { gear: 3 })!;
  k.weaponTier = 3; k.weaponCond = 10;
  const worn = strike(k), wornPrice = gearSellPrice("weapon", 3, k.weaponCond);
  delete k.weaponCond;
  const repaired = strike(k), newPrice = gearSellPrice("weapon", 3, 100);
  console.log(`soldier T3 sword: worn 10% hits ${worn.toFixed(2)}, sells ${wornPrice}; repaired hits ${repaired.toFixed(2)}, sells ${newPrice}`);
  ok(worn < repaired * 0.8, `a worn soldier's sword hits measurably softer (${worn.toFixed(2)} < ${repaired.toFixed(2)})`);
  ok(wornPrice < newPrice * 0.5, `and sells for much less (${wornPrice} < ${newPrice} gold)`);
  ok(Math.abs(repaired / worn - WEAPON_DAMAGE_MULT[3] / weaponDamageMult({ ...k, weaponCond: 10 } as Colonist)) < 1e-9, "the blow scales by the worn weapon multiplier");

  const prof = heroProfileOf(hero);
  const sword = prof.equipment.weapon!;
  ok(sword.kind === "sword", "the hero wears the starter sword");
  sword.condition = 10;
  const heroWorn = playerDamage(hero);
  const spare = { ...sword, id: "spare", condition: 10 };
  const spareWorn = packItemSale(spare)!;
  delete sword.condition; delete spare.condition;
  const heroNew = playerDamage(hero), spareNew = packItemSale(spare)!;
  console.log(`hero sword: worn hits ${heroWorn.toFixed(2)}, sells ${spareWorn}; repaired hits ${heroNew.toFixed(2)}, sells ${spareNew}`);
  ok(heroWorn < heroNew * 0.9 && spareWorn < spareNew, `the hero's worn sword hits softer (${heroWorn.toFixed(2)} < ${heroNew.toFixed(2)}) and sells for less (${spareWorn} < ${spareNew})`);
  ok(heroWorn >= heroNew / (1 + (sword.stats.damagePct ?? 0) / 100) - 1e-9, "never below bare hands");
}

// 2: worn armour lets more through (soldier and hero).
{
  fresh(2);
  const k = spawnSoldierAt("knight", px(20), px(20), 0, { gear: 3 })!;
  k.armourTier = 3;
  const full = armourDamageTakenMult(k);
  k.armourCond = 5;
  ok(armourDamageTakenMult(k) > full && armourDamageTakenMult(k) < 1, `worn armour takes more of a blow (${armourDamageTakenMult(k).toFixed(3)} vs ${full})`);
  const prof = heroProfileOf(hero);
  prof.equipment.chest = { id: "c1", slot: "chest", name: "Steel body armour", tier: 2, stats: { damageTakenPct: -30 }, kind: "cuirass" };
  recomputeHeroProfile(prof);
  hero.hp = 1000; damagePlayer(hero, 10); const newLoss = 1000 - hero.hp;
  prof.equipment.chest.condition = 5;
  hero.hp = 1000; damagePlayer(hero, 10); const wornLoss = 1000 - hero.hp;
  ok(wornLoss > newLoss, `the hero's worn body armour lets more through (${wornLoss.toFixed(2)} > ${newLoss.toFixed(2)})`);
}

// 3: condition never drops below 5: a soldier, the hero and a mob worn far past it.
{
  fresh(3);
  const k = spawnSoldierAt("knight", px(20), px(20), 0, { gear: 3 })!;
  k.armourTier = 3; k.weaponTier = 3; k.hp = k.maxHp = 1e9;
  for (let i = 0; i < 2000; i++) { damageColonist(k, 1); wearUnitWeapon(k); }
  ok(k.armourCond === MOB_GEAR_MIN_CONDITION && k.weaponCond === MOB_GEAR_MIN_CONDITION, `a soldier's kit stops at ${MOB_GEAR_MIN_CONDITION} (armour ${k.armourCond}, weapon ${k.weaponCond})`);
  const prof = heroProfileOf(hero);
  for (let i = 0; i < 2000; i++) wearHeroWeapon(prof);
  ok(prof.equipment.weapon!.condition === MOB_GEAR_MIN_CONDITION, `the hero's sword stops at ${MOB_GEAR_MIN_CONDITION}`);
  const m = target();
  for (let i = 0; i < 500; i++) damageMob(m, 1);
  ok(mobGearOf(m)!.armourCond === MOB_GEAR_MIN_CONDITION, "a mob's armour stops there too");
  ok(colonists.has(k.id) && !!prof.equipment.weapon, "and nothing broke");
}

// 4: the Blacksmith repairs the clan's most worn pieces (stock, a soldier, the hero) in its queue, for less than forging.
{
  fresh(4);
  const bx = 5, by = 5;
  state.tiles[tileIndex(bx, by)] = TileType.Blacksmith;
  colonists.set("smith", { id: "smith", kind: "artisan", postX: bx, postY: by, x: px(bx), y: px(by), hp: 10, clan: 0 } as unknown as Colonist);
  const k = spawnSoldierAt("knight", px(20), px(20), 0, { gear: 3 })!;
  k.weaponTier = 3; k.weaponCond = 12;
  stockAddPiece("weapon", 3, 30); stockAddPiece("armour", 2, 50);
  const prof = heroProfileOf(hero);
  prof.equipment.weapon!.condition = 20;
  Object.assign(state.stock, { gold: 500, wood: 50, iron: 50, tools: 10 });
  const info = blacksmithForgeInfo(bx, by);
  const opt = info.options.find((o) => o.job === "repair")!;
  console.log(`repair option: ${opt.label} (${opt.cost}) ${opt.reason}`);
  ok(opt.enabled && opt.label.includes("4"), "the smith offers to repair the 4 worn pieces");
  const gold0 = state.stock.gold, wood0 = state.stock.wood, iron0 = state.stock.iron;
  handleQueueForge(bx, by, "weapon", "repair");
  const paid = gold0 - state.stock.gold;
  ok(paid > 0 && state.stock.iron === iron0 && wood0 - state.stock.wood === 1, `paid ${paid} gold and 1 wood, no metal`);
  const worth = 2 * gearValue("weapon", 3) + gearValue("armour", 2) + gearValue("weapon", 2);
  ok(paid < worth / 4 && REPAIR_TICKS < FORGE_TICKS.weapon, `far cheaper than new (${paid} gold vs ${worth} gold of new pieces; ${REPAIR_TICKS / TICK_RATE}s for all four vs ${FORGE_TICKS.weapon / TICK_RATE}s to forge one)`);
  for (let i = 0; i < REPAIR_TICKS + 2; i++) { state.cycleTick++; updateForges(); }
  ok(k.weaponCond === undefined, "the soldier's sword is as new");
  ok(stockConditions("weapon", 3).length === 0 && stockConditions("armour", 2).length === 0, "the stock's worn pieces are as new");
  ok(prof.equipment.weapon!.condition === undefined, "the hero's sword is as new");
  ok(blacksmithForgeInfo(bx, by).options.find((o) => o.job === "repair")!.reason === "Nothing worn to repair", "nothing left to repair");

  // 5: a repair kit: made at the smith (army carry) and bought (pack); each mends what the hero wears.
  handleQueueForge(bx, by, "weapon", "kit");
  for (let i = 0; i < 10 * TICK_RATE; i++) { state.cycleTick++; updateForges(); }
  ok(state.clan.progress.spoils?.kits === 1, "the smith made a repair kit for the army");
  prof.equipment.weapon!.condition = 20;
  handleUseRepairKit(hero);
  ok(prof.equipment.weapon!.condition === 20 + REPAIR_KIT_RESTORE && state.clan.progress.spoils?.kits === 0, `the army's kit mends the hero's sword 20 -> ${20 + REPAIR_KIT_RESTORE}`);
  prof.inventory.push(repairKitItem());
  handleUseRepairKit(hero);
  ok(prof.equipment.weapon!.condition === 20 + 2 * REPAIR_KIT_RESTORE && !prof.inventory.some((i) => i.slot === "kit"), "a kit from the pack mends it again and is used up");
  handleUseRepairKit(hero);
  ok(prof.equipment.weapon!.condition === 20 + 2 * REPAIR_KIT_RESTORE, "with no kit left nothing happens");
}

// 6: a band mob swaps in a better looted piece (its old one goes with the loot).
{
  fresh(6);
  const m = target();
  const before = { ...mobGearOf(m)! };
  const out = mobTakeBetterPiece(m, [{ slot: "weapon", tier: 3, condition: 90 }, { slot: "armour", tier: 1, condition: 20 }]);
  const g = mobGearOf(m)!;
  ok(g.weaponTier === 3 && g.weaponCond === 90, "the bandit takes up the better tier-3 weapon");
  ok(out.some((p) => p.slot === "weapon" && p.tier === before.weaponTier) && g.armourTier === before.armourTier, "its old weapon goes into the loot; a worse armour piece is left");
}

console.log(`\nworn-gear-test: ${passed} checks passed`);
process.exit(0);
