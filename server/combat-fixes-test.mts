// The combat fixes of 2026-12-17 (COMBAT-FIXES-2026-12-17.md): whole fights stepped in-process on a hand-built map, no server.
// Each check failed on the code before them.
import assert from "node:assert/strict";
import { TileType as T, TILE_SIZE as TS, TICK_RATE } from "@colony/shared/protocol";
import { GAME_DAY_TICKS } from "./src/constants.js";
import "./src/groupTactics/index.js";
import { pincer } from "./src/groupTactics/pincer.js";
import { buildingHp, colonists, hearths, mobs, players, raidGroups, regiments, respawnQueue, sites, state, tacticsEvents, orderGroups, battleRegiments, commandedTargets, attackerSlots, slotClaims, orderGroupOfUnit } from "./src/state.js";
import { markTileRegistryStale, setTile } from "./src/chunks.js";
import { spawnColonistForPost, updateColonist } from "./src/colonists.js";
import { spawnSoldierAt } from "./src/creative.js";
import { startGroupOrder, updateOrderGroups } from "./src/orders.js";
import { updateSquadMarch } from "./src/units.js";
import { directionMultOnMob, updateBattleBrains, updateFormationMarch } from "./src/battle.js";
import { updatePlayerMorale, updateRegiments } from "./src/tactics.js";
import { createRaidMob, updateRaidGroups } from "./src/raids.js";
import { pickBuildingTarget, updateMob } from "./src/mobs.js";
import { separateBodies } from "./src/pathfinding.js";
import { damageMob, pruneSlotClaims, withHostileMover } from "./src/combat.js";
import * as F from "./src/followers.js";
import { lifeOf } from "./src/herolife.js";
import type { Colonist, Mob, Player } from "./src/types.js";
const W = 90, H = 70, px = (t: number) => (t + 0.5) * TS;
let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
function rng(a: number) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let hero: Player;
function fresh(seed: number, withHero = false, tc = true) {
  Math.random = rng(seed * 7919 + 13);
  Object.assign(state, { WORLD_TILES_X: W, WORLD_TILES_Y: H, worldWidth: W * TS, worldHeight: H * TS, tiles: new Uint8Array(W * H), biomes: new Uint8Array(W * H), cellHead: new Int32Array(W * H).fill(-1), cellNext: new Int32Array(256), siteGrounds: new Uint8Array(W * H), hostileMover: false, seasonsOff: true, routeCost: new Float64Array(W * H), testPlayersIgnored: false });
  for (const m of [colonists, mobs, players, hearths, buildingHp, raidGroups, regiments, sites, orderGroups, battleRegiments, commandedTargets, attackerSlots, slotClaims, orderGroupOfUnit] as Map<any, any>[]) m.clear();
  respawnQueue.length = 0; markTileRegistryStale();
  state.townCenters = tc ? [{ x: 8, y: 8, level: 1, hp: 1000, maxHp: 1000, clan: 0 } as any] : [];
  if (tc) setTile(8 * W + 8, T.TownCenter);
  state.buildingTargetsDirty = true; state.cycleTick = 10 * GAME_DAY_TICKS + 100; F.resetFollowers();
  if (withHero) {
    hero = { id: "hero1", profileKey: "lab", clan: 0, dead: false, hp: 100000, x: px(45), y: px(35), input: { dx: 0, dy: 0 }, poisonTicksRemaining: 0, attackCooldownTicks: 0, socket: { readyState: 1, OPEN: 1, send() {} } } as unknown as Player;
    players.set(hero.id, hero); lifeOf(hero).pack = {};
  }
}
const sol = (k: any, x: number, y: number, o: any = {}) => { const c = spawnSoldierAt(k, px(x), px(y), 0, o)!; c.x += Math.random() * 12 - 6; c.y += Math.random() * 12 - 6; c.rallyX = c.x; c.rallyY = c.y; c.rallyTileX = x; c.rallyTileY = y; return c; };
const mob = (k: any, x: number, y: number, reg = "e1") => { const m = createRaidMob(k, { x, y }, "", false); m.x += Math.random() * 16 - 8; m.y += Math.random() * 16 - 8; m.groupId = null; m.passive = false; m.regimentId = reg; return m; };
const dt = 1 / TICK_RATE;
function tick(vx = 0, vy = 0) {
  state.cycleTick++; state.spellTick++;
  if (hero && players.size) { hero.x += vx * dt; hero.y += vy * dt; }
  updatePlayerMorale(); updateOrderGroups(); updateSquadMarch(); updateFormationMarch(); updateBattleBrains();
  F.stepFollowersInside();
  for (const c of [...colonists.values()]) updateColonist(c, dt);
  withHostileMover(() => { updateRegiments(); updateRaidGroups(dt); for (const m of [...mobs.values()]) updateMob(m, dt); });
  separateBodies();
  if (state.cycleTick % TICK_RATE === 0) pruneSlotClaims();
}
const secs = (s: number, f?: (i: number) => void, vx = 0, vy = 0) => { for (let i = 0; i < s * TICK_RATE; i++) { tick(vx, vy); f?.(i); } };
const dist = (a: any, b: any) => Math.hypot(a.x - b.x, a.y - b.y) / TS;
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
const party = (kinds: any[]) => { const u = kinds.map((k, i) => sol(k, 43 + i, 37)); F.handleFollow(hero, u.map((c) => c.id), true); secs(2); return u; };
const RUNS = 3;

// 1: men on their posts / in a line go for the archers shooting them, and go home after.
for (const line of [false, true]) {
  for (let s = 0; s < RUNS; s++) {
    fresh(s);
    const u = [0, 1, 2, 3].map((i) => sol("militia", 40 + i, 35));
    if (line) { startGroupOrder(u, { kind: "move", x: px(41), y: px(35), facing: -Math.PI / 2 } as any); secs(4); }
    const home = u.map((c) => ({ x: c.rallyX, y: c.rallyY }));
    for (let i = 0; i < 2; i++) mob("banditArcher", 41 + i, 27);
    secs(90);
    const left = u.filter((c) => colonists.has(c.id));
    ok(!mobs.size && left.length >= 2 && left.every((c) => dist(c, home[u.indexOf(c)]) < 1), `1: ${line ? "a line" : "men on posts"} beat two archers and go home (${left.length} of 4 left)`);
  }
}
{
  fresh(1);
  const u = [0, 1, 2, 3].map((i) => sol("militia", 40 + i, 35));
  startGroupOrder(u, { kind: "hold" } as any);
  mob("banditArcher", 41, 27);
  let far = 0;
  secs(10, () => { for (const c of u) far = Math.max(far, dist(c, { x: c.rallyX, y: c.rallyY })); });
  ok(far < 3.5, `1: on Hold they stay (${far.toFixed(1)} tiles at most)`);
}
// 2: Hold fights.
{
  const left: number[] = [];
  for (let s = 0; s < 6; s++) {
    fresh(s);
    const u: Colonist[] = [];
    for (let i = 0; i < 12; i++) u.push(sol("spearman", 40 + (i % 6), 35 + Math.floor(i / 6), { level: 2 }));
    startGroupOrder(u, { kind: "move", x: px(42), y: px(35), facing: -Math.PI / 2 } as any);
    secs(5);
    startGroupOrder(u, { kind: "hold" } as any);
    for (let i = 0; i < 18; i++) mob("orc", 38 + (i % 9), 27 + Math.floor(i / 9));
    secs(120);
    left.push(mobs.size ? 0 : colonists.size);
  }
  ok(mean(left) >= 1, `2: twelve spearmen on Hold beat 18 orcs (${mean(left).toFixed(1)} left)`);
}
// 3, 4: followers fight, and not all one enemy.
{
  fresh(2, true);
  const u = party(["knight", "knight", "knight", "knight", "knight", "knight"]);
  for (let i = 0; i < 4; i++) mob("orc", 41 + i * 3, 29);
  const seen: number[] = [];
  let idle = 0, all = 0;
  const last = new Map(u.map((c) => [c.id, { x: c.x, y: c.y }]));
  secs(12, () => {
    if (![...mobs.values()].some((m) => m.tactic !== "leave" && m.tactic !== "rout")) return;
    if (mobs.size >= 2) seen.push(new Set(u.map((c) => c.targetMobId).filter(Boolean)).size);
    for (const c of u) { if (!colonists.has(c.id)) continue; const l = last.get(c.id)!; all++; if (c.state !== "attacking" && Math.hypot(c.x - l.x, c.y - l.y) < 0.05) idle++; last.set(c.id, { x: c.x, y: c.y }); }
  });
  ok(Math.max(...seen) >= 3, `4: six followers spread over four orcs (up to ${Math.max(...seen)} fought at once)`);
  ok(idle / all < 0.25, `3: and do not stand about (${Math.round((100 * idle) / all)}% of the time)`);
}
{
  fresh(3, true);
  party(["militia", "spearman", "militia", "spearman", "militia", "spearman"]);
  for (let i = 0; i < 3; i++) mob("banditArcher", 43 + i * 2, 28);
  secs(30);
  ok(!mobs.size, "3: followers under arrows go and clear the archers");
}
// 5: a healer follows and heals, and never takes an enemy.
{
  fresh(4, true);
  setTile(8 * W + 12, T.ChurchPost);
  const k = sol("knight", 44, 37), p = spawnColonistForPost(12, 8, "bishop");
  p.x = px(45); p.y = px(37);
  F.handleFollow(hero, [k.id, p.id], true);
  secs(2);
  k.hp = 20;
  const m = mob("orc", 45, 31); m.damage = 0; m.hp = m.maxHp = 1e6;
  let took = false;
  secs(15, () => { took ||= !!p.targetMobId; });
  ok(!took && k.hp >= 30, `5: the healer takes no enemy and heals (20 -> ${k.hp})`);
  secs(6, undefined, 130, 0);
  ok(dist(p, hero) < 6, `5: and keeps up with the hero in a fight (${dist(p, hero).toFixed(1)} tiles behind)`);
}
// 6: the guards of a town that is hostile to you; not those of one that is not.
for (const provoked of [true, false]) {
  fresh(5, true);
  sites.set("town", { id: "town", faction: "human", cleared: false, captured: false, provoked } as any);
  const u = party(["knight", "knight"]);
  const m = mob("banditClubman", 45, 31); m.siteId = "town"; m.guardianActive = true; m.hp = m.maxHp = 1e6;
  let took = false;
  secs(3, () => { if (!mobs.has(m.id)) return; m.x = px(45); m.y = px(31); took ||= u.some((c) => c.targetMobId === m.id); });
  ok(took === provoked, `6: followers ${provoked ? "fight" : "leave alone"} the guards of a ${provoked ? "hostile" : "peaceful"} town`);
}
// 8: break off when the hero leaves.
{
  fresh(6, true);
  const u = party(["militia", "militia", "militia", "militia"]);
  for (const c of u) c.hp = c.maxHp = 1e6;
  for (let i = 0; i < 3; i++) { const m = mob("orc", 43 + i * 2, 31); m.hp = m.maxHp = 1e6; }
  secs(4);
  secs(8, undefined, 130, 0);
  ok(u.every((c) => dist(c, hero) < 12), `8: the hero rides off and they come along (${Math.max(...u.map((c) => dist(c, hero))).toFixed(1)} tiles behind)`);
}
// Badly hurt: out of the fight.
{
  let down = 0;
  for (let s = 0; s < 5; s++) {
    fresh(s, true);
    const u = party(["knight", "knight", "knight"]);
    u[0].hp = u[0].maxHp * 0.2;
    for (let i = 0; i < 2; i++) mob("orc", 44 + i * 2, 30);
    secs(25);
    if (!colonists.has(u[0].id)) down++;
  }
  ok(down <= 1, `a badly hurt follower falls back (knocked out ${down} of 5)`);
}
// An enemy turns on the hero who is hitting it.
{
  fresh(7, true);
  const k = sol("militia", 45, 37); k.hp = k.maxHp = 1e6;
  const m = mob("orc", 45, 35); m.hp = m.maxHp = 1e6;
  hero.x = px(60);
  secs(3);
  assert(m.targetType === "colonist", "the orc is on the soldier first");
  secs(3, (i) => { hero.x = m.x + TS; hero.y = m.y - 8; if (i % 15 === 0) damageMob(m, 1, "p:hero1"); });
  ok(m.targetType === "player", "an enemy turns on the hero hitting it");
}
// A band that has nobody to face has no flank; with men on their posts before it, it faces them.
{
  fresh(8);
  const ms = Array.from({ length: 8 }, (_, i) => mob("orc", 45, 31 + i));
  for (const m of ms) m.speed = 0;
  secs(1);
  ok([-1, 1].every((d) => directionMultOnMob(ms[3].x + d * 40, ms[3].y, ms[3]) === 1), "flanks: none while it faces nobody");
  for (let i = 0; i < 8; i++) { const c = sol("militia", 40, 31 + i); c.hp = c.maxHp = 1e6; }
  secs(3);
  ok(directionMultOnMob(ms[3].x - 40, ms[3].y, ms[3]) === 1 && directionMultOnMob(ms[3].x + 40, ms[3].y, ms[3]) > 1, "flanks: it faces the men to its west, not the east");
}
// A sealed town: the whole horde's search is one small look from inside.
{
  fresh(9);
  for (let x = 3; x <= 13; x++) for (const y of [3, 13]) { setTile(y * W + x, T.Wall); buildingHp.set(y * W + x, 1e6); }
  for (let y = 3; y <= 13; y++) for (const x of [3, 13]) { setTile(y * W + x, T.Wall); buildingHp.set(y * W + x, 1e6); }
  state.buildingTargetsDirty = true;
  const m = mob("orc", 80, 60), picked = withHostileMover(() => pickBuildingTarget(m, []));
  const [x, y] = (picked?.id ?? "0,0").split(",").map(Number);
  ok(picked?.type === "building" && state.tiles[y * W + x] === T.Wall, "a sealed town: the enemy goes for its wall");
  setTile(8 * W + 13, T.Empty); buildingHp.delete(8 * W + 13);
  state.cycleTick += TICK_RATE;
  const again = withHostileMover(() => pickBuildingTarget(m, []));
  ok(again?.type === "townCenter", "and for the Town Center once there is a gap");
}
// 7: no pincer against archers.
{
  const v = { size: 12, contact: true, enemySoldiers: 10, ratio: 1.2, enemyRear: 0 } as any;
  ok(pincer.legal(v) && !pincer.legal({ ...v, enemyRear: 10 }) && !pincer.legal({ ...v, enemyRear: 3 }), "7: a pincer against a line of swords, none against archers");
}
// An army of two bands, one of them cut down to the last man: the other knows the battle is lost.
{
  fresh(10);
  const a = Array.from({ length: 6 }, (_, i) => mob("orc", 42 + i, 28, "a")), b = Array.from({ length: 3 }, (_, i) => mob("orc", 50 + i, 28, "b"));
  for (let i = 0; i < 4; i++) { const c = sol("knight", 49 + i, 31); c.hp = c.maxHp = 1e6; }
  for (const m of [...a, ...b]) m.hp = m.maxHp = 1e6;
  secs(3);
  const events = () => tacticsEvents.filter((e) => e.type === "armyRetreat").length;
  const before = events();
  for (const m of a) mobs.delete(m.id);
  for (const m of b) m.hp = m.maxHp * 0.6;
  secs(3);
  ok(before === 0 && events() > 0, "the last band of a beaten army retreats");
}
console.log(`ALL PASS (${passed})`);
process.exit(0);
