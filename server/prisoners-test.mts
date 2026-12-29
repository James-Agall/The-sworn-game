// Q4.8 prisoners (prisoners.ts, spoils.ts, captives.ts), in-process: a real fight won by the hero's knights on the
// hand-built map of loot-screen-test.mts. One in three of the beaten bandits is taken alive and walks bound behind the
// hero; ransom pays gold, letting go gives renown; near home a guard leads them to a Prison with a cell free, else to the
// Town Hall, and on to a cell when one is free; with no guard the hero hands them over. Monsters are never taken.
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
import { handleLootAct, resetSpoilsTimers, updateSpoils } from "./src/spoils.js";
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


import { updateCaptives, withHero } from "./src/captives.js";
import { prisonFood, sanitizePrison, type Held } from "./src/prisonStore.js";
import { prisonInfo } from "./src/prison.js";
import { prisonersFrom, ransomOf, RENOWN_PER_FREED } from "./src/prisoners.js";
import { renownOf } from "./src/renown.js";
import { MARCH, PRISON } from "@colony/shared/prison";

// A won fight: 6 knights (kept alive) against `kinds`. Returns those who follow the hero after it.
function win(seed: number, kinds: string[]): Held[] {
  fresh(seed);
  delete clans[0].progress.renown;
  delete clans[0].progress.prison;
  sent.length = 0;
  const knights = Array.from({ length: 6 }, (_, i) => spawnSoldierAt("knight", px(27 + i), px(19), 0, { gear: 2 })!);
  const foes = kinds.map((k, i) => bandit(k as any, 27 + i, 22));
  const done = () => sent.some((m) => m.type === "event" && /The battle is over/.test(m.text));
  for (let i = 0; i < 120 * TICK_RATE && !done(); i++) tick(() => { for (const k of knights) k.hp = k.maxHp; });
  assert(foes.every((m) => !mobs.has(m.id)) && done(), "the fight was won and the field gathered");
  return withHero(clans[0]);
}
const march = (seconds: number, each: () => void = () => {}, until: () => boolean = () => false) => { for (let i = 0; i < seconds * TICK_RATE && !until(); i++) tick(() => { updateCaptives(dt); each(); }); };
const apart = (h: Held, q: { x: number; y: number }) => Math.hypot(h.x! - q.x, h.y! - q.y) / TS;
const town = (x: number, y: number) => { state.townCenters = [{ id: "tc:0", x, y, level: 1, hp: 500, owner: { clan: 0 } } as any]; state.tiles[y * W + x] = TileType.TownCenter; markTileRegistryStale(); };
const jail = (x: number, y: number) => { state.tiles[y * W + x] = TileType.Prison; markTileRegistryStale(); };
const BANDS = ["banditClubman", "banditClubman", "banditArcher", "banditClubman", "banditElite"];
const say = () => lastView()?.result as string;
const held = () => clans[0].progress.prison ?? [];

{ // They follow; ransom.
  const g = win(3, BANDS), kinds = g.map((h) => h.kind);
  ok(g.length === prisonersFrom(5) && g.length === 2, `5 bandits beaten: ${g.length} taken prisoner (${kinds.join(", ")})`);
  ok(gravestones.length === 3, "their bodies leave the field, the dead stay");
  ok(!lastView() && sent.some((m) => /2 prisoners follow you bound/.test(m.text)), "a word about it, and no window that opens by itself");
  march(3);
  for (let i = 0; i < 20 * TICK_RATE && hero.x < px(48); i++) { hero.x += 150 * dt; march(dt); }
  march(2);
  ok(g.every((h) => apart(h, hero) < 3.5) && apart(g[1], g[0] as any) > 0.4, `they walk behind the hero, in line (${g.map((h) => apart(h, hero).toFixed(1)).join(" and ")} tiles off)`);
  const saved = sanitizePrison(JSON.parse(JSON.stringify(held())))!;
  ok(JSON.stringify(saved.map((h) => [h.kind, h.at, h.by])) === JSON.stringify(g.map((h) => [h.kind, "hero", hero.id])), "they are kept in the save, with whom they follow");
  ok(prisonFood() === 0, "on the march they take nothing from the town stores");
  handleLootAct(hero, { act: "open" });
  ok(lastView().captives.n === 2 && lastView().captives.ransom === ransomOf(kinds), `the party pack lists them: "${lastView().captives.who}", ransom ${lastView().captives.ransom} gold`);
  const gold = state.stock.gold;
  handleLootAct(hero, { act: "ransom" });
  ok(state.stock.gold === gold + ransomOf(kinds) && !held().length, `ransom: "${say()}"`);
  handleLootAct(hero, { act: "ransom" });
  ok(state.stock.gold === gold + ransomOf(kinds), "only once");
}
{ // Let go.
  const g = win(6, BANDS), fame = renownOf(clans[0]), gold = state.stock.gold;
  handleLootAct(hero, { act: "free" });
  ok(renownOf(clans[0]) === fame + RENOWN_PER_FREED * g.length && state.stock.gold === gold && !held().length, `let go: "${say()}"`);
}
{ // Near home, no prison: a guard fetches them to the Town Hall; then a prison with one cell free, then another.
  const g = win(4, BANDS), knights = [...colonists.values()];
  town(30, 8);
  sent.length = 0;
  let led = false;
  march(60, undefined, () => g.every((h) => h.at === "hall" && apart(h, { x: px(30), y: px(8) }) < 6));
  march(10, () => { led ||= knights.some((k) => Math.hypot(k.x - px(30), k.y - px(8)) < 5 * TS); });
  ok(g.every((h) => h.at === "hall") && led, "a guard comes for them and leads them to the Town Hall");
  ok(prisonInfo(0, true).held.length === 2 && prisonInfo(0).held.length === 0 && prisonFood() > 0, "the Town Hall lists them, and the town feeds them");
  const spots = g.map((h) => ({ x: h.x!, y: h.y! }));
  march(5);
  ok(g.every((h, i) => apart(h, spots[i]) < 0.5) && Math.hypot(spots[0].x - spots[1].x, spots[0].y - spots[1].y) > TS / 2, "there they stand, each in their own place");
  // Clean ground, away from the hall: one cell free.
  held().push(...Array.from({ length: PRISON.CELLS - 1 }, (_, i) => ({ id: `x${i}`, kind: "banditClubman" as const, done: 0 })));
  jail(44, 12);
  march(MARCH.GIVE_UP_S + 60, undefined, () => g.filter((h) => !h.at && h.x === undefined).length === 1);
  ok(g.filter((h) => !h.at && h.x === undefined).length === 1 && g.filter((h) => h.at === "hall").length === 1, "one cell free: a guard takes one of them there, the other stays");
  clans[0].progress.prison = held().filter((h) => h.id !== "x0");
  march(MARCH.GIVE_UP_S + 60, undefined, () => g.every((h) => !h.at && h.x === undefined));
  ok(g.every((h) => !h.at && h.x === undefined), "a cell comes free: so does the other");
}
{ // No soldier to send: the hero brings them in.
  const g = win(7, BANDS);
  for (const c of [...colonists.keys()]) colonists.delete(c);
  town(30, 5);
  march(5);
  ok(g.every((h) => h.at === "hero"), "with no soldier to send they stay with the hero");
  Object.assign(hero, { x: px(30), y: px(8) });
  march(20, undefined, () => g.every((h) => h.at === "hall"));
  ok(g.every((h) => h.at === "hall"), "until the hero comes to the Town Hall");
}
ok(!win(8, ["orc", "orc", "armoredOrc"]).length, "orcs are never taken prisoner");
{ // Older saves.
  const old = sanitizePrison([{ id: "1", kind: "banditClubman", done: 0.5 }], [{ id: "c1", n: 2, enemy: ["banditElite", "townGuard"] }])!;
  ok(old.length === 3 && !old[0].at && old[1].at === "hall" && old[2].kind === "townGuard", "prisoners an older save kept on the Spoils screen are at the Town Hall");
}
console.log(`ALL PASS (${passed})`);
process.exit(0);
