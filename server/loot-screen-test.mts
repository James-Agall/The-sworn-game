// Q3b.2 (QUEUE-2026-12-19.md): hand looting and the post-battle loot screen, in-process and seeded (no server), on a
// hand-built map as in corpse-loot-test.mts. A 20-unit battle (the hero, 9 knights, 10 bandits): the hero strips three
// bodies by hand while it goes on; once the field is quiet the troops gather the rest onto the loot screen. Every body
// the hero didn't loot is on it exactly once, the hand-looted ones are not; then keep / equip / carry / leave each
// piece once, and the totals reconcile with nothing counted twice.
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

// 1: the battle. 1 hero + 9 knights (kept alive) against 10 bandits (7 clubmen, 3 elites) until every bandit falls.
fresh(11);
const knights = Array.from({ length: 9 }, (_, i) => spawnSoldierAt("knight", px(26 + i), px(19), 0, { gear: 2 })!);
const foes = Array.from({ length: 10 }, (_, i) => bandit(i < 7 ? "banditClubman" : "banditElite", 25 + i, 22));
ok(knights.length + foes.length + 1 === 20, "a 20-unit battle: the hero, 9 knights and 10 bandits");
// What each body held the moment it fell (copied before anyone loots it), by body id.
const fell = new Map<string, BodyGearPiece[]>();
const handLooted = new Set<string>();
const stock0 = stockSum();
const khp = new Map(knights.map((k) => [k.id, k.hp]));
for (let i = 0; i < 240 * TICK_RATE && foes.some((m) => mobs.has(m.id)); i++) tick(() => {
  for (const k of knights) { if (k.hp < khp.get(k.id)!) k.hp = k.maxHp; khp.set(k.id, k.hp); }
  for (const g of gravestones) if (g.id && g.gear && !fell.has(g.id)) fell.set(g.id, structuredClone(g.gear));
  // While the fight goes on the hero strips the first three bodies by hand (E at the body).
  const fresh = gravestones.find((g) => g.id && g.gear?.length && !handLooted.has(g.id));
  if (fresh && handLooted.size < 3) {
    Object.assign(hero, { x: fresh.x + 4, y: fresh.y });
    ok(tryPickupNearest(hero), `E at body ${handLooted.size + 1} loots it by hand`);
    handLooted.add(fresh.id!);
  }
});
ok(foes.every((m) => !mobs.has(m.id)), "every bandit falls");
// Q3b.5: a body may also hold a spare or rare piece (loot-tables-test.mts).
ok(fell.size === 10 && [...fell.values()].every((g) => g.some((p) => p.slot === "weapon") && g.some((p) => p.slot === "armour")), `ten bodies, each with its weapon and armour (${fell.size})`);
ok(gravestones.every((g) => !g.id || g.clan === 0), "each body notes the colony's side killed it");
const total = [...fell.values()].reduce((n, g) => n + g.length, 0);
const sp = spoilsOf(clans[0]);
// Q3b.5: a hand-looted body may hold a third (spare) piece, so count what those bodies actually held.
const handPieces = [...handLooted].reduce((n, id) => n + (fell.get(id)?.length ?? 0), 0);
ok(handLooted.size === 3 && handPieces >= 6 && sp.carry.length === handPieces && sp.carry.every((s) => handLooted.has(s.body!)), `the three hand-looted bodies' pieces (${handPieces}) go with the army (${sp.carry.length})`);
ok(sp.pile.length === 0, "nothing gathered while the fight went on");
ok(stockSum() === stock0, "nothing went straight into the stock");

// 2: the field goes quiet; the troops gather the rest after LOOT_QUIET_TICKS.
Object.assign(hero, { x: px(30), y: px(21) });
let quietFor = 0;
while (sp.pile.length === 0 && quietFor < 20 * TICK_RATE) { tick(() => {}); quietFor++; }
console.log(`gathered after ${(quietFor / TICK_RATE).toFixed(1)} s of quiet`);
ok(quietFor >= LOOT_QUIET_TICKS - TICK_RATE && quietFor <= LOOT_QUIET_TICKS + 2 * TICK_RATE, `the troops gather once the field has been quiet about ${LOOT_QUIET_TICKS / TICK_RATE} s`);
const notHand = [...fell.keys()].filter((id) => !handLooted.has(id));
const pileBodies = new Set(sp.pile.map((s) => s.body!));
ok(notHand.length === 7 && notHand.every((id) => pileBodies.has(id)), "every body the hero didn't loot is on the loot screen");
ok(sp.pile.every((s) => !handLooted.has(s.body!)), "no hand-looted body is on it");
for (const id of notHand) {
  const want = fell.get(id)!.map(key).sort(), got = sp.pile.filter((s) => s.body === id).map(key).sort();
  assert.deepEqual(got, want, `body ${id}: exactly its own pieces, once`);
}
ok(true, "each of those bodies shows exactly its own pieces, once");
for (const id of handLooted) assert.deepEqual(sp.carry.filter((s) => s.body === id).map(key).sort(), fell.get(id)!.map(key).sort());
ok(sp.pile.length + sp.carry.length === total && gravestones.every((g) => !g.gear?.length), `all ${total} pieces accounted for (${sp.pile.length} on the screen + ${sp.carry.length} carried), none left on a body`);
const ids = [...sp.pile, ...sp.carry].map((s) => s.id);
ok(new Set(ids).size === ids.length, "every piece has its own id");
const v = lastView();
ok(v && v.pile.length === sp.pile.length && v.carried.length === sp.carry.length, "the loot screen opened with the pile and the carried pieces");
for (let i = 0; i < 10 * TICK_RATE; i++) tick(() => {});
ok(sp.pile.length + sp.carry.length === total, "nothing is gathered twice");
ok(!handLootNearest(hero), "a stripped body has nothing left to loot by hand");

// 3: sort every piece once: keep, equip (on a knight and on the hero), carry, leave.
const outcome = new Map<string, string>();
const act = (a: string, id?: string, to?: string) => handleLootAct(hero, { act: a, id, to });
const stockBefore = stockSum();
const kept: BodyGearPiece[] = [];
// Equip on a knight: a piece within the knight's level tier; the knight's old piece comes back onto the pile.
const knight = knights[0];
const capTier = soldierGearTierCap(knight);
const forKnight = sp.pile.filter((s) => s.slot === "weapon" && !s.rare && s.tier <= capTier).sort((a, b) => b.tier - a.tier || b.condition - a.condition)[0];
// Q3b.4: a piece wears in fractions in use and comes off whole.
const oldWeapon = { tier: knight.weaponTier!, cond: Math.round(knight.weaponCond ?? 100) };
act("equip", forKnight.id, knight.id);
outcome.set(forKnight.id, "equip");
ok(knight.weaponTier === forKnight.tier && (knight.weaponCond ?? 100) === forKnight.condition, `the knight wears the looted weapon (T${forKnight.tier}, ${forKnight.condition}%)`);
const oldKit = sp.pile.find((s) => s.from.endsWith("old kit"));
ok(oldKit && oldKit.tier === oldWeapon.tier && oldKit.condition === oldWeapon.cond, "the knight's old weapon comes back onto the pile");
// Equip on the hero: a tier-2+ armour becomes a plain body armour with its condition.
const forHero = sp.pile.find((s) => s.slot === "armour" && s.tier >= 2)!;
act("equip", forHero.id, "hero");
outcome.set(forHero.id, "equip");
const chest = heroProfileOf(hero).equipment.chest;
ok(chest && chest.tier === forHero.tier - 1 && chest.condition === forHero.condition, `the hero wears it (${chest?.name}, ${chest?.condition}%)`);
const wood = sp.pile.find((s) => s.tier === 1);
if (wood) { act("equip", wood.id, "hero"); ok(sp.pile.includes(wood), "wood / leather is refused for the hero and stays on the pile"); }
// Carry two, leave two, keep the rest one by one.
for (const s of sp.pile.filter((s) => s !== oldKit).slice(0, 2)) { act("carry", s.id); outcome.set(s.id, "carry"); }
for (const s of sp.pile.slice(0, 2)) { act("leave", s.id); outcome.set(s.id, "leave"); }
const keepIds = sp.pile.map((s) => s.id);
for (const s of [...sp.pile]) { kept.push({ slot: s.slot, tier: s.tier, condition: s.condition }); act("keep", s.id); outcome.set(s.id, "keep"); }
const stockAfter = stockSum();
act("keep", keepIds[0]);
ok(stockSum() === stockAfter, "keeping a piece already sorted does nothing (it is gone)");
ok(sp.pile.length === 0, "the pile is empty once every piece is sorted");
ok(stockAfter - stockBefore === kept.length, `the stock grew by exactly the ${kept.length} kept pieces`);
const tally = { keep: 0, equip: 0, carry: 0, leave: 0 } as Record<string, number>;
for (const o of outcome.values()) tally[o]++;
console.log("sorted:", JSON.stringify(tally), `carried ${sp.carry.length}`);
ok(outcome.size === total - handPieces + 1, `each of the ${total - handPieces} gathered pieces (and the knight's old weapon) was sorted exactly once`);
ok(sp.carry.length === handPieces + tally.carry, "carried: the hand-looted pieces and the two sent there");
ok(tally.keep + tally.equip + tally.leave + sp.carry.length === total + 1, `totals reconcile: ${tally.keep} kept + ${tally.equip} equipped + ${tally.leave} left + ${sp.carry.length} carried = ${total} looted + the old weapon`);
// Condition survives into the stock: the kept worn pieces' conditions are listed by tier.
for (const slot of ["armour", "weapon"] as const) for (let t = 1; t <= 4; t++) {
  const want = kept.filter((k) => k.slot === slot && k.tier === t && k.condition < 100).map((k) => k.condition).sort((a, b) => a - b);
  assert.deepEqual([...stockConditions(slot, t)].sort((a, b) => a - b), want, `${slot} T${t} conditions in the stock`);
}
ok(true, "the kept pieces' conditions are in the stock, by tier");
// ...and out again: the armoury hands the best one of the tier to the hero, condition and all.
const t2 = kept.filter((k) => k.slot === "weapon" && k.tier === 2);
if (t2.length) {
  const best = Math.max(...t2.map((k) => k.condition));
  handleTakeFromArmoury(hero, "weapon", 2);
  const took = heroProfileOf(hero).inventory.at(-1)!;
  ok((took.condition ?? 100) === best, `the armoury hands out the best T2 weapon in stock with its condition (${took.condition ?? 100}%)`);
}

// 4: carried pieces sort the same way; the view lists them.
const c0 = sp.carry[0];
act("keep", c0.id);
ok(!sp.carry.includes(c0) && lootView(hero).carried.length === sp.carry.length, "a carried piece can be kept from the screen");

// 5: bodies outlast the dawn while they hold gear (not past LOOT_BODY_KEEP_TICKS); other graves go.
gravestones.length = 0;
gravestones.push({ x: 1, y: 1, variant: 0 }, { x: 2, y: 2, variant: 1, id: "a", t: state.cycleTick, gear: [{ slot: "weapon", tier: 1, condition: 50 }] },
  { x: 3, y: 3, variant: 0, id: "b", t: state.cycleTick - LOOT_BODY_KEEP_TICKS, gear: [{ slot: "armour", tier: 1, condition: 50 }] });
pruneBodiesAtDawn();
ok(gravestones.length === 1 && gravestones[0].id === "a", "at dawn only the unlooted body young enough stays");

// 6: the spoils survive a save.
const saved = sanitizeSpoils(JSON.parse(JSON.stringify(sp)))!;
assert.deepEqual(saved.carry, sp.carry);
assert.deepEqual(saved.wear, sp.wear);
ok(saved.next === sp.next, "the spoils (carried pieces, stock conditions) round-trip through a save");
console.log(`PASS loot-screen (${passed} checks)`);
process.exit(0);
