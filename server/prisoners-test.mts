// Q4.8 prisoners (prisoners.ts, spoils.ts), in-process: a real fight won by the hero's knights on the hand-built map of
// loot-screen-test.mts, once per choice. One in three of the beaten bandits is taken alive; ransom pays gold, a prison
// with a free cell takes them in (F12), letting them go gives renown; undecided they slip away at the second dawn; monsters are never taken.
import assert from "node:assert/strict";
import { TILE_SIZE as TS, TICK_RATE, TileType, type BodyGearPiece } from "@colony/shared/protocol";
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


import { captivesAtDawn } from "./src/spoils.js";
import { prisonersFrom, ransomOf, RENOWN_PER_FREED } from "./src/prisoners.js";
import { renownOf } from "./src/renown.js";
import { PRISON } from "@colony/shared/prison";

// A won fight: 6 knights (kept alive) against `kinds`. Returns the prisoners' group, if any.
function win(seed: number, kinds: string[]) {
  fresh(seed);
  delete clans[0].progress.renown;
  sent.length = 0;
  const knights = Array.from({ length: 6 }, (_, i) => spawnSoldierAt("knight", px(27 + i), px(19), 0, { gear: 2 })!);
  const foes = kinds.map((k, i) => bandit(k as any, 27 + i, 22));
  const done = () => sent.some((m) => m.type === "event" && /The battle is over/.test(m.text));
  for (let i = 0; i < 120 * TICK_RATE && !done(); i++) tick(() => { for (const k of knights) k.hp = k.maxHp; });
  assert(foes.every((m) => !mobs.has(m.id)) && done(), "the fight was won and the field gathered");
  return spoilsOf(clans[0]).captives?.[0];
}
const BANDS = ["banditClubman", "banditClubman", "banditArcher", "banditClubman", "banditElite"];
const say = () => lastView()?.result as string;

{ // Ransom.
  const g = win(3, BANDS)!, view = lastView();
  ok(g.n === prisonersFrom(5) && g.enemy!.length === 2, `5 bandits beaten: ${g.n} taken prisoner (${g.enemy!.join(", ")})`);
  ok(gravestones.length === 3, "their bodies leave the field, the dead stay");
  ok(view.captives[0].enemy.ransom === ransomOf(g.enemy!) && view.pile.length > 0, `the Spoils screen opens on them: "${view.captives[0].enemy.who}", ransom ${view.captives[0].enemy.ransom} gold`);
  const saved = sanitizeSpoils(JSON.parse(JSON.stringify(spoilsOf(clans[0]))))!;
  ok(JSON.stringify(saved.captives![0].enemy) === JSON.stringify(g.enemy), "they are kept in the save");
  const gold = state.stock.gold, due = ransomOf(g.enemy!);
  handleLootAct(hero, { act: "captive", id: g.id, to: "ransom" });
  ok(state.stock.gold === gold + due && !spoilsOf(clans[0]).captives!.length, `ransom: "${say()}"`);
  handleLootAct(hero, { act: "captive", id: g.id, to: "ransom" });
  ok(state.stock.gold === gold + due, "only once");
}
{ // F12: to the prison: none, then one with a single cell free, then a full one.
  const g = win(4, BANDS)!, had = colonists.size;
  handleLootAct(hero, { act: "captive", id: g.id, to: "prison" });
  ok(g.n === 2 && /no Prison/.test(say()) && lastView().freeCells === 0, `without a prison: "${say()}"`);
  handleLootAct(hero, { act: "captive", id: g.id, to: "recruit" });
  ok(g.n === 2 && colonists.size === had, "they can no longer be recruited on the spot");
  for (let y = 4; y < 6; y++) for (let x = 4; x < 6; x++) state.tiles[y * W + x] = TileType.Prison;
  state.tiles[4 * W + 5] = state.tiles[5 * W + 4] = state.tiles[5 * W + 5] = TileType.Empty;
  state.townCenters = [{ id: "tc:0", x: 8, y: 8, level: 1, hp: 500, owner: { clan: 0 } } as any];
  markTileRegistryStale();
  clans[0].progress.prison = Array.from({ length: PRISON.CELLS - 1 }, (_, i) => ({ id: `x${i}`, kind: "banditClubman" as const, done: 0 }));
  handleLootAct(hero, { act: "captive", id: g.id, to: "prison" });
  ok(g.n === 1 && clans[0].progress.prison!.length === PRISON.CELLS, `one cell free: "${say()}"`);
  handleLootAct(hero, { act: "captive", id: g.id, to: "prison" });
  ok(g.n === 1 && /Every cell is taken/.test(say()) && lastView().freeCells === 0, `full: "${say()}"`);
  handleLootAct(hero, { act: "captive", id: g.id, to: "ransom" });
  ok(!spoilsOf(clans[0]).captives!.length, "the one left over can still be ransomed");
  delete clans[0].progress.prison;
}
{ // Let go; and undecided.
  const g = win(6, BANDS)!, fame = renownOf(clans[0]), gold = state.stock.gold, n = g.n;
  handleLootAct(hero, { act: "captive", id: g.id, to: "settle" });
  ok(spoilsOf(clans[0]).captives!.length === 1, "prisoners can't be settled like freed captives");
  handleLootAct(hero, { act: "captive", id: g.id, to: "free" });
  ok(renownOf(clans[0]) === fame + RENOWN_PER_FREED * n && state.stock.gold === gold && !spoilsOf(clans[0]).captives!.length, `let go: "${say()}"`);
  win(7, BANDS);
  const people = colonists.size;
  captivesAtDawn();
  ok(spoilsOf(clans[0]).captives!.length === 1, "undecided, they are still held after one dawn");
  captivesAtDawn();
  ok(!spoilsOf(clans[0]).captives!.length && colonists.size === people, "and slip away at the second, joining nobody");
}
ok(!win(8, ["orc", "orc", "armoredOrc"]), "orcs are never taken prisoner");
console.log(`ALL PASS (${passed})`);
process.exit(0);
