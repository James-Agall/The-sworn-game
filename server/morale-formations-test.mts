// Q4.12 morale, fatigue and formations: seeded fights stepped in-process on a hand-built map, no server (the harness of
// combat-fixes-test.mts). Run from server/: `npx tsx morale-formations-test.mts`.
//   F: a regiment struck from the rear breaks sooner than the same regiment struck from the front; an enemy band is shaken
//      by blows on its rear / flank, not its front.
//   A: a shield wall takes less archer damage than loose order, and loose less than a line (soldiers under bandit
//      archers; an orc band under the colony's archers, its formation forced through state.testNpcFormation).
//   R: a broken regiment far from its Town Center runs away from the enemy, not into it; it does not fight while running.
//   S: archers cannot stand in a shield wall; a shield wall moves slower; fatigue rises while fighting and shows in the
//      army regiment snapshot (the banners); the clan's happiness sets the morale its soldiers stand at.
import assert from "node:assert/strict";
import { logisticsOf } from "./src/armyUpkeep.js";
import { spoilsOfClan } from "./src/spoilsData.js";
import { TILE_SIZE as TS, TICK_RATE } from "@colony/shared/protocol";
import { GAME_DAY_TICKS, SHIELD_WALL_SPEED_MULT } from "./src/constants.js";
import "./src/groupTactics/index.js";
import {
  buildingHp, colonists, hearths, mobs, players, raidGroups, regiments, respawnQueue, sites, state, orderGroups, battleRegiments, commandedTargets,
  attackerSlots, slotClaims, orderGroupOfUnit, playerMorale, moraleRegimentOfUnit,
} from "./src/state.js";
import { markTileRegistryStale, setTile } from "./src/chunks.js";
import { updateColonist } from "./src/colonists.js";
import { spawnSoldierAt } from "./src/creative.js";
import { handleRegimentSettings, startGroupOrder, updateOrderGroups } from "./src/orders.js";
import { armyRegimentsNow, updateSquadMarch } from "./src/units.js";
import { blowMultOnMob, formationSpeedMult, updateBattleBrains, updateFormationMarch } from "./src/battle.js";
import { isRoutedUnit, updatePlayerMorale, updateRegiments } from "./src/tactics.js";
import { createRaidMob, updateRaidGroups } from "./src/raids.js";
import { updateMob } from "./src/mobs.js";
import { separateBodies } from "./src/pathfinding.js";
import { pruneSlotClaims, withHostileMover } from "./src/combat.js";
import * as F from "./src/followers.js";
import { TileType as T } from "@colony/shared/protocol";
import type { Colonist, Mob, Player } from "./src/types.js";

const W = 110, H = 80, px = (t: number) => (t + 0.5) * TS;
let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
function rng(a: number) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function fresh(seed: number) {
  Math.random = rng(seed * 7919 + 13);
  Object.assign(state, { WORLD_TILES_X: W, WORLD_TILES_Y: H, worldWidth: W * TS, worldHeight: H * TS, tiles: new Uint8Array(W * H), biomes: new Uint8Array(W * H), cellHead: new Int32Array(W * H).fill(-1), cellNext: new Int32Array(256), siteGrounds: new Uint8Array(W * H), hostileMover: false, seasonsOff: true, routeCost: new Float64Array(W * H), testPlayersIgnored: true, testMoraleFrozen: false, colonyHappiness: 100 });
  state.testNpcFormation = undefined;
  for (const m of [colonists, mobs, players, hearths, buildingHp, raidGroups, regiments, sites, orderGroups, battleRegiments, commandedTargets, attackerSlots, slotClaims, orderGroupOfUnit, playerMorale, moraleRegimentOfUnit] as Map<any, any>[]) m.clear();
  respawnQueue.length = 0; markTileRegistryStale();
  state.townCenters = [{ x: 8, y: 8, level: 1, hp: 1000, maxHp: 1000, clan: 0 } as any];
  setTile(8 * W + 8, T.TownCenter);
  state.buildingTargetsDirty = true; state.cycleTick = 10 * GAME_DAY_TICKS + 100; F.resetFollowers();
}
const sol = (k: any, x: number, y: number) => { const c = spawnSoldierAt(k, px(x), px(y), 0, {})!; c.x += Math.random() * 8 - 4; c.y += Math.random() * 8 - 4; c.rallyX = c.x; c.rallyY = c.y; c.rallyTileX = x; c.rallyTileY = y; return c; };
const mob = (k: any, x: number, y: number, reg = "e1") => { const m = createRaidMob(k, { x, y }, "", false); m.x += Math.random() * 12 - 6; m.y += Math.random() * 12 - 6; m.groupId = null; m.passive = false; m.regimentId = reg; return m; };
const dt = 1 / TICK_RATE;
function tick() {
  state.cycleTick++; state.spellTick++;
  updatePlayerMorale(); updateOrderGroups(); updateSquadMarch(); updateFormationMarch(); updateBattleBrains();
  for (const c of [...colonists.values()]) updateColonist(c, dt);
  withHostileMover(() => { updateRegiments(); updateRaidGroups(dt); for (const m of [...mobs.values()]) updateMob(m, dt); });
  separateBodies();
  if (state.cycleTick % TICK_RATE === 0) pruneSlotClaims();
}
const secs = (s: number, f?: (i: number) => void) => { for (let i = 0; i < s * TICK_RATE; i++) { tick(); f?.(i); } };
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
const NORTH = -Math.PI / 2;
// A regiment of `n` of `kind` formed facing north round (x, y) (a finished move: it stands in its slots).
function regiment(kind: any, n: number, x: number, y: number, shape?: string) {
  const u: Colonist[] = [];
  for (let i = 0; i < n; i++) u.push(sol(kind, x - 3 + (i % 6), y + Math.floor(i / 6)));
  if (shape) for (const c of u) c.shape = shape as any;
  startGroupOrder(u, { kind: "move", x: px(x), y: px(y), facing: NORTH } as any);
  secs(6);
  return u;
}
const regOf = (c: Colonist) => playerMorale.get(moraleRegimentOfUnit.get(c.id) ?? "");
const RUNS = 4;

// F: front vs rear, player side. Ten militia face north, far from the Town Center; five orcs come from the north (in
// front) or from the south (behind). Pinned so only where the blows land differs: both sides tough (nobody falls), the
// orcs' blows light (the militia are not outnumbered) and the orcs' own morale held up (they never break first).
// Time to break (60 s if it never does) and the lowest morale seen.
{
  const res: Record<string, { breakS: number[]; low: number[] }> = { front: { breakS: [], low: [] }, rear: { breakS: [], low: [] } };
  for (const side of ["front", "rear"] as const) {
    for (let s = 0; s < RUNS; s++) {
      fresh(s);
      const u = regiment("militia", 10, 70, 40);
      for (const c of u) c.hp = c.maxHp = 3000;
      for (let i = 0; i < 5; i++) { const m = mob("orc", 68 + i, side === "front" ? 35 : 45); m.hp = m.maxHp = 3000; m.damage *= 0.25; }
      let broke = 60, low = 100;
      secs(60, (i) => {
        const e = regiments.get("e1");
        if (e) e.morale = 100;
        const r = regOf(u[0]);
        if (r) low = Math.min(low, r.morale);
        if (broke === 60 && r?.routed) broke = Math.round(i / TICK_RATE);
      });
      res[side].breakS.push(broke);
      res[side].low.push(low);
    }
  }
  const f = mean(res.front.breakS), r = mean(res.rear.breakS);
  console.log(`INFO F front: break ${res.front.breakS.join("/")} s, low ${res.front.low.map((v) => v.toFixed(0)).join("/")}; rear: break ${res.rear.breakS.join("/")} s, low ${res.rear.low.map((v) => v.toFixed(0)).join("/")}`);
  ok(r < f, `F: struck from behind the regiment breaks sooner (${r.toFixed(1)} s) than struck from the front (${f.toFixed(1)} s)`);
  ok(res.rear.breakS.every((b) => b < 60), "F: every regiment struck from behind breaks");
}
// F (enemy side): the same rule on an enemy band. A band of eight orcs faces a militia regiment to its north; a blow
// from behind it (south) or beside it costs the band morale, one from in front costs none.
{
  fresh(1);
  regiment("militia", 6, 70, 30);
  const band: Mob[] = [];
  for (let i = 0; i < 8; i++) band.push(mob("orc", 68 + (i % 4), 38 + Math.floor(i / 4)));
  for (const m of band) m.passive = true;
  secs(1);
  const reg = regiments.get("e1")!, br = battleRegiments.get("n:e1")!;
  const m0 = band[0];
  const shock = (x: number, y: number) => { reg.pendingLoss = 0; blowMultOnMob(x, y, m0, false); return reg.pendingLoss; };
  const front = shock(px(69), px(34)), rear = shock(px(69), px(44)), flank = shock(px(76), px(38.5));
  console.log(`INFO F enemy band facing ${br.facing.toFixed(2)}: morale cost of one blow from the front ${front}, flank ${flank}, rear ${rear}`);
  ok(front === 0 && flank > 0 && rear > flank, "F: a blow on an enemy band's rear shakes it more than one on its flank; a frontal one not at all");
}

// A: archer damage. Ten militia (hp raised so nobody falls) standing in a shield wall, a line or loose order; four bandit archers
// shoot from the north. Damage taken in 20 s.
{
  const taken: Record<string, number[]> = { shieldWall: [], loose: [], line: [] };
  for (const shape of ["shieldWall", "loose", "line"]) {
    for (let s = 0; s < RUNS; s++) {
      fresh(s);
      const u = regiment("militia", 10, 70, 40, shape);
      for (const c of u) c.hp = c.maxHp = 5000;
      for (let i = 0; i < 4; i++) { const m = mob("banditArcher", 68 + i, 35); m.hp = m.maxHp = 5000; }
      secs(20);
      taken[shape].push(u.reduce((t, c) => t + (5000 - c.hp), 0));
    }
  }
  const sw = mean(taken.shieldWall), lo = mean(taken.loose), li = mean(taken.line);
  console.log(`INFO A soldiers under archers, damage in 20 s: shield wall ${taken.shieldWall.map(Math.round).join("/")}, line ${taken.line.map(Math.round).join("/")}, loose ${taken.loose.map(Math.round).join("/")}`);
  ok(sw < lo, `A: a shield wall takes less archer damage (${sw.toFixed(0)}) than loose order (${lo.toFixed(0)})`);
  ok(lo < li, `A: loose order takes less archer damage (${lo.toFixed(0)}) than a line (${li.toFixed(0)})`);
}
{
  const taken: Record<string, number[]> = { shieldWall: [], loose: [] };
  for (const shape of ["shieldWall", "loose"]) {
    for (let s = 0; s < RUNS; s++) {
      fresh(s);
      state.testNpcFormation = new Map([["e1", shape]]);
      const u = regiment("archer", 6, 70, 34);
      void u;
      const band: Mob[] = [];
      for (let i = 0; i < 8; i++) band.push(mob("orc", 67 + (i % 4), 39 + Math.floor(i / 4)));
      for (const m of band) { m.hp = m.maxHp = 5000; m.passive = true; }
      secs(15);
      taken[shape].push(band.reduce((t, m) => t + (5000 - m.hp), 0));
    }
  }
  const sw = mean(taken.shieldWall), lo = mean(taken.loose);
  console.log(`INFO A orc band under the colony's archers, damage in 15 s: shield wall ${taken.shieldWall.map(Math.round).join("/")}, loose ${taken.loose.map(Math.round).join("/")}`);
  ok(sw > 0 && sw < lo, `A: an enemy shield wall takes less archer damage (${sw.toFixed(0)}) than loose order (${lo.toFixed(0)})`);
}

// R: a broken regiment runs away from the enemy (its Town Center is far off), and does not stand to fight.
{
  const away: number[] = [];
  for (let s = 0; s < RUNS; s++) {
    fresh(s);
    const u = regiment("militia", 10, 70, 40);
    for (const c of u) c.hp = c.maxHp = 3000;
    for (let i = 0; i < 5; i++) { const m = mob("orc", 68 + i, 45); m.hp = m.maxHp = 3000; m.damage *= 0.25; }
    let at: { x: number; y: number; ex: number; ey: number } | null = null;
    let later = 0;
    secs(60, () => {
      const e = regiments.get("e1");
      if (e) e.morale = 100;
      const alive = u.filter((c) => colonists.has(c.id));
      if (!alive.length) return;
      if (!at && alive.some((c) => isRoutedUnit(c.id))) {
        const ms = [...mobs.values()];
        at = { x: mean(alive.map((c) => c.x)), y: mean(alive.map((c) => c.y)), ex: mean(ms.map((m) => m.x)), ey: mean(ms.map((m) => m.y)) };
        later = state.cycleTick + 4 * TICK_RATE;
      }
      if (at && state.cycleTick === later) {
        const nx = mean(alive.map((c) => c.x)), ny = mean(alive.map((c) => c.y));
        // Distance gained from where the enemy stood when it broke.
        away.push((Math.hypot(nx - at.ex, ny - at.ey) - Math.hypot(at.x - at.ex, at.y - at.ey)) / TS);
      }
    });
  }
  console.log(`INFO R tiles gained from the enemy 4 s after breaking: ${away.map((v) => v.toFixed(1)).join("/")}`);
  ok(away.length === RUNS && away.every((d) => d > 1), "R: a broken regiment runs away from the enemy");
}

// S: settings, speed, fatigue on the snapshot, the army strip's morale.
{
  fresh(1);
  const fake = { orderWindowAt: 0, orderWindowCount: 0 } as unknown as Player;
  const arch = [0, 1, 2].map((i) => sol("archer", 40 + i, 40));
  const mil = [0, 1, 2].map((i) => sol("militia", 40 + i, 42));
  handleRegimentSettings(fake, { unitIds: [...arch, ...mil].map((c) => c.id), shape: "shieldWall" });
  ok(arch.every((c) => !c.shape) && mil.every((c) => c.shape === "shieldWall"), "S: archers keep a line, melee troops form the shield wall");
  ok(formationSpeedMult(mil[0]) === SHIELD_WALL_SPEED_MULT && formationSpeedMult(arch[0]) === 1, `S: a shield wall moves at x${SHIELD_WALL_SPEED_MULT}`);
}
{
  fresh(2);
  const u = regiment("militia", 10, 70, 40);
  for (const c of u) c.hp = c.maxHp = 5000;
  for (let i = 0; i < 6; i++) { const m = mob("orc", 67 + i, 36); m.hp = m.maxHp = 5000; }
  secs(40);
  const br = battleRegiments.get(orderGroupOfUnit.get(u[0].id)!.id)!;
  const snap = armyRegimentsNow().find((r) => r.unitIds.includes(u[0].id))!;
  ok((br.fatigue ?? 0) > 0.2 && (snap.fatigue ?? 0) > 0.2, `S: forty seconds of fighting tire the regiment (fatigue ${(br.fatigue ?? 0).toFixed(2)}, snapshot ${snap.fatigue})`);
  ok(snap.morale !== undefined && snap.morale < 100, `S: the regiment's morale shows on its banner data (${snap.morale})`);
}
{
  fresh(3);
  state.colonyHappiness = 50;
  const u = regiment("militia", 6, 70, 40);
  // Q4b.6: with their kit packed, so no shortage weighs on them.
  Object.assign(logisticsOf(), { ammo: 10, medicine: 10 });
  spoilsOfClan(state.clan).kits = 2;
  secs(30);
  const r = regOf(u[0])!;
  ok(Math.abs(r.morale - 80) < 0.5, `S: a clan at 50 happiness stands at morale 80 out of a fight (${r.morale.toFixed(1)})`);
}

console.log(`\n${passed} checks passed`);
process.exit(0);
