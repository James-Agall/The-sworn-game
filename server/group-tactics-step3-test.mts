// Battle tactics step 3 (PLAN-local-llm-npcs.md Phase 4b): feigned retreat, ambush, harass / skirmish, night raid.
// In-process on a hand-built map (no server, no language model): the picker's choices, then each tactic's roles,
// spots and moves stepped tick by tick.
import assert from "node:assert/strict";
import { TileType as T, TILE_SIZE, TICK_RATE } from "@colony/shared/protocol";
import { isWithdrawingMob } from "./src/regimentState.js";
import { colonists, mobs, players, raidGroups, regiments, state } from "./src/state.js";
import { markTileRegistryStale, setTile } from "./src/chunks.js";
import { DAY_TICKS, GAME_DAY_TICKS, MORALE_MAX } from "./src/constants.js";
import { createRaidMob, sideRaids } from "./src/raids.js";

import { TACTIC_LIBRARY, planGroupTactic, stepGroupTactic } from "./src/groupTactics/index.js";
import { pickTactic } from "./src/groupTactics/picker.js";
import { feignedRetreat, FEIGN_BACK_TILES } from "./src/groupTactics/feignedRetreat.js";
import { ambush, findAmbushSpot } from "./src/groupTactics/ambush.js";
import { harass } from "./src/groupTactics/harass.js";
import { nightRaid } from "./src/groupTactics/nightRaid.js";
import type { BattleSense, TacticView } from "./src/groupTactics/types.js";
import type { Colonist, GroupPlan, Mob, RegimentState } from "./src/types.js";

const W = 80, H = 60;
let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
const px = (t: number) => (t + 0.5) * TILE_SIZE;
const DT = 1 / TICK_RATE;

function freshWorld() {
  state.WORLD_TILES_X = W; state.WORLD_TILES_Y = H; state.worldWidth = W * TILE_SIZE; state.worldHeight = H * TILE_SIZE;
  state.tiles = new Uint8Array(W * H); state.biomes = new Uint8Array(W * H);
  state.cellHead = new Int32Array(W * H).fill(-1); state.cellNext = new Int32Array(64);
  state.siteGrounds = new Uint8Array(W * H); state.hostileMover = false; state.seasonsOff = true;
  state.routeCost = new Float64Array(W * H);
  colonists.clear(); mobs.clear(); players.clear(); raidGroups.clear(); sideRaids.clear(); regiments.clear();
  markTileRegistryStale();
  state.townCenters = [];
  state.cycleTick = 1000; // day
  state.testPlayersIgnored = true;
}
function regOf(id: string, raid = true): RegimentState {
  const reg: RegimentState = {
    id, morale: MORALE_MAX, peak: 0, routed: false, raid, homeX: px(5), homeY: px(5), lastContactTick: -Infinity, firstContactTick: -Infinity,
    hadAnchor: false, pendingLoss: 0, hadFront: false, sheltering: false, posts: new Map(), flankIds: [], ratio: 1,
  };
  regiments.set(id, reg);
  return reg;
}
const mob = (kind: Mob["kind"], tx: number, ty: number, reg: string) => {
  const m = createRaidMob(kind, { x: tx, y: ty }, "none", false);
  m.groupId = null;
  m.regimentId = reg;
  return m;
};
const knight = (id: string, tx: number, ty: number) => {
  const c = { id, kind: "knight", x: px(tx), y: px(ty), hp: 100, maxHp: 100 } as unknown as Colonist;
  colonists.set(id, c);
  return { type: "colonist" as const, id, x: c.x, y: c.y, rear: false };
};
const view = (o: Partial<TacticView>): TacticView => ({
  size: 6, peak: 6, losses: 0, ratio: 1, contact: true, morale: 80, raid: true, night: false, rallied: false, homeTiles: 20, difficulty: "normal",
  fast: 0, enemySoldiers: 4, enemyRear: 0, heldChoke: false, ranged: 0, gapTiles: 3, closing: 0, toDawn: Infinity, toDusk: Infinity, used: [], ...o,
});
const pick = (o: Partial<TacticView>) => pickTactic(view(o), TACTIC_LIBRARY);
const step = (reg: RegimentState, ms: Mob[], n: number) => {
  for (let i = 0; i < n; i++) {
    state.cycleTick++;
    for (const m of ms) if (mobs.has(m.id)) stepGroupTactic(reg, m, DT);
  }
};

// ---- picker ----
ok(pick({ size: 4, ranged: 3 }).id === "harass", "picker: a mostly-ranged group against melee: harass");
ok(pick({ size: 4, ranged: 3, enemyRear: 2 }).id !== "harass", "picker: not against an enemy of archers");
ok(pick({ size: 8, ranged: 2, ratio: 1 }).id === "feigned_retreat", "picker: an even fight with archers to wait at the trap: feigned retreat");
ok(pick({ size: 8, ranged: 2, used: ["feigned_retreat"] }).id !== "feigned_retreat", "picker: a feigned retreat once per group");
ok(pick({ size: 8, ranged: 2, ratio: 0.3 }).id !== "feigned_retreat", "picker: losing badly: no feint");
ok(pick({ gapTiles: 8, closing: 1 }).id === "ambush", "picker: the enemy coming on, still 8 tiles off: ambush");
ok(pick({ gapTiles: 8, closing: 0 }).id !== "ambush", "picker: an enemy standing still is not ambushed");
ok(pick({ night: true, toDawn: 10 }).id === "night_raid", "picker: a raid at night, dawn 10 s off: night raid (leave)");
ok(pick({ night: true, toDawn: 10, ratio: 3 }).id !== "night_raid", "picker: ...unless clearly winning");
ok(pick({ night: true, toDawn: 10, raid: false }).id !== "night_raid", "picker: a garrison does not leave at dawn");
ok(pick({ toDusk: 20, ratio: 0.8 }).id === "night_raid", "picker: a raid by day, dusk 20 s off, not winning: night raid (wait for dark)");
ok(pick({ toDusk: 20, ratio: 0.8, used: ["night_raid"] }).id !== "night_raid", "picker: waits for dark once");
ok(pick({ difficulty: "easy" }).id === "pitched", "picker: an ordinary fight is still pitched");

// ---- feigned retreat ----
freshWorld();
{
  const reg = regOf("feint");
  const ms = [0, 1, 2, 3].map((i) => mob("orc", 30, 20 + i, reg.id)).concat([0, 1].map((i) => mob("goblinCrossbow", 27, 21 + i, reg.id)));
  reg.peak = ms.length;
  const units = [knight("k1", 34, 20), knight("k2", 34, 23)];
  const at: BattleSense = { cx: px(29), cy: px(21.5), ex: px(34), ey: px(21.5), units };
  const params = feignedRetreat.resolve!(reg, ms, at);
  ok(Array.isArray(params), "feint: resolvable (melee to lure, others to wait)");
  const plan: GroupPlan = { id: "feigned_retreat", since: state.cycleTick, startCount: ms.length, leaderLost: false, reason: "t", ids: new Set() };
  feignedRetreat.start(plan, reg, ms, at, params);
  reg.plan = plan;
  ok(plan.lure?.size === 2 && [...plan.lure].every((id) => ms.find((m) => m.id === id)!.melee), `feint: half the melee lure (${plan.lure?.size})`);
  ok(Math.abs(plan.point!.x / TILE_SIZE - (29 - FEIGN_BACK_TILES)) < 2, `feint: the trap is ${FEIGN_BACK_TILES} tiles behind (x ${(plan.point!.x / TILE_SIZE).toFixed(1)})`);
  ok(plan.posts?.size === 4 && reg.usedOnce?.includes("feigned_retreat"), "feint: the other 4 wait at the trap; used once");
  const lure = ms.filter((m) => plan.lure!.has(m.id));
  const x0 = lure.map((m) => m.x);
  step(reg, ms, 3 * TICK_RATE);
  ok(lure.every((m, i) => m.x < x0[i] - 2 * TILE_SIZE), `feint: the lure falls back (${lure.map((m, i) => ((x0[i] - m.x) / TILE_SIZE).toFixed(1)).join(", ")} tiles)`);
  step(reg, ms, 6 * TICK_RATE);
  ok(feignedRetreat.check(plan, reg, ms, at) === "done", "feint: the lure reached the trap: the group picks again");
}

// ---- ambush ----
freshWorld();
{
  // A wood north of the way between the group (x 20) and the enemy coming from the east (x 34).
  for (let x = 23; x <= 28; x++) for (let y = 14; y <= 16; y++) if (!(y === 15 && (x === 25 || x === 26))) setTile(y * W + x, T.Tree);
  const reg = regOf("amb", false);
  const ms = [0, 1, 2, 3].map((i) => mob("orc", 20, 18 + i, reg.id));
  reg.peak = 4;
  const spot = findAmbushSpot(px(20), px(19.5), px(34), px(19.5));
  ok(!!spot && spot.y >= 15 && spot.y <= 17 && spot.x >= 22 && spot.x <= 29, `ambush: cover found at the wood beside the way in (${JSON.stringify(spot)})`);
  ok(findAmbushSpot(px(20), px(19.5), px(5), px(19.5)) === null, "ambush: no cover on the enemy's way: none");
  // Picked once the enemy is seen coming on: first contact (pitched), then the knights advance.
  let units = [knight("k1", 34, 19), knight("k2", 34, 20)];
  planGroupTactic(reg, ms, { cx: px(20), cy: px(19.5), ex: px(34), ey: px(19.5), units }, true);
  ok(reg.plan?.id === "pitched", `ambush: first contact: ${reg.plan?.id}`);
  state.cycleTick += TICK_RATE;
  units = [knight("k1", 32, 19), knight("k2", 32, 20)];
  planGroupTactic(reg, ms, { cx: px(20), cy: px(19.5), ex: px(32), ey: px(19.5), units }, true);
  ok(reg.plan?.id === "ambush" && reg.plan.point !== undefined, `ambush: the enemy comes on: ambush (${reg.plan?.id})`);
  step(reg, ms, 8 * TICK_RATE);
  const p = reg.plan!.point!;
  ok(ms.every((m) => Math.hypot(m.x - p.x, m.y - p.y) <= 3 * TILE_SIZE), "ambush: the group waits at the spot");
  ok(ambush.check(reg.plan!, reg, ms, { cx: p.x, cy: p.y, ex: px(32), ey: px(19.5), units }) === "running", "ambush: enemy still far: waiting");
  units = [knight("k1", 26, 17)];
  ok(ambush.check(reg.plan!, reg, ms, { cx: p.x, cy: p.y, ex: units[0].x, ey: units[0].y, units }) === "done", "ambush: the enemy walks by: strike (the group picks again)");
}

// ---- harass ----
freshWorld();
{
  const reg = regOf("har");
  const xb = [0, 1, 2].map((i) => mob("goblinCrossbow", 30, 20 + i, reg.id));
  const scr = mob("orc", 31, 21, reg.id);
  const ms = [...xb, scr];
  const plan: GroupPlan = { id: "harass", since: state.cycleTick, startCount: 4, leaderLost: false, reason: "t", ids: new Set() };
  harass.start(plan, reg, ms, { cx: px(30), cy: px(21), ex: px(33), ey: px(21), units: [] }, undefined);
  reg.plan = plan;
  ok(plan.ids.size === 3 && !plan.ids.has(scr.id), "harass: the ranged skirmish, the melee screen fights as usual");
  knight("k1", 32.5, 21);
  const x0 = xb[1].x;
  step(reg, ms, TICK_RATE);
  ok(xb[1].x < x0 - TILE_SIZE * 0.5, `harass: a crossbow with a knight 2.5 tiles off steps back (${((x0 - xb[1].x) / TILE_SIZE).toFixed(1)} tiles)`);
  colonists.clear();
  state.cycleTick++;
  ok(stepGroupTactic(reg, xb[0], DT) === null, "harass: no melee near: it shoots as usual");
}

// ---- night raid ----
freshWorld();
{
  state.cycleTick = GAME_DAY_TICKS * 2 - 10 * TICK_RATE; // night, dawn 10 s off
  const reg = regOf("nr");
  const ms = [0, 1, 2, 3].map((i) => mob("orc", 40, 20 + i, reg.id));
  reg.peak = 4;
  const at: BattleSense = { cx: px(40), cy: px(21.5), ex: px(44), ey: px(21.5), units: [knight("k1", 44, 21)] };
  planGroupTactic(reg, ms, at, true);
  ok(reg.plan?.id === "night_raid" && reg.plan.mode === "leave", `night raid: dawn near: it leaves (${reg.plan?.id} ${reg.plan?.mode})`);
  const goer = ms.find((m) => !reg.plan!.rearGuard?.has(m.id))!;
  ok(isWithdrawingMob(goer, true), "night raid: the leaving raiders count as leaving (not chased, not still fighting at dawn)");
  ok(reg.plan!.dests!.get(goer.id)!.x < px(3), "night raid: away from the enemy (east), off the west edge");

  freshWorld();
  state.cycleTick = DAY_TICKS - 20 * TICK_RATE; // day, dusk 20 s off
  const reg2 = regOf("nw");
  const ms2 = [0, 1, 2, 3].map((i) => mob("orc", 40, 20 + i, reg2.id));
  reg2.peak = 4;
  reg2.ratio = 0.8;
  planGroupTactic(reg2, ms2, { cx: px(40), cy: px(21.5), ex: px(44), ey: px(21.5), units: [knight("k1", 44, 21)] }, true);
  ok(reg2.plan?.id === "night_raid" && reg2.plan.mode === "wait" && reg2.plan.point!.x < px(34), `night raid: dusk near: pull back and wait for dark (${reg2.plan?.mode})`);
  state.cycleTick = DAY_TICKS + 5;
  ok(nightRaid.check(reg2.plan!, reg2, ms2, { cx: px(40), cy: px(21.5), ex: px(44), ey: px(21.5), units: [] }) === "done", "night raid: dark: it picks again");
}

console.log(`\nALL PASS (${passed})`);
process.exit(0);
