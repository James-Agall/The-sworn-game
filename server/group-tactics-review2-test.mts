// Battle tactics: regressions for the whole-branch review (2026-12-09), in-process on a hand-built map (no server,
// no language model). The friendly gate case (H1) is in group-tactics-friendly-test.mjs (FG).
//   H2  a unit in ANOTHER clan's task force is the player's (not the active clan's task forces only)
//   H3  night raid (leave / wait), feigned retreat and ambush plans survive losing contact
//   M2  a raid's withdrawal is never re-picked away (ratio rising, 20 s ceiling, 30% losses)
import assert from "node:assert/strict";
import { TILE_SIZE, TICK_RATE } from "@colony/shared/protocol";
import { clans, colonists, makeClan, mobs, players, raidGroups, regiments, state } from "./src/state.js";
import { markTileRegistryStale } from "./src/chunks.js";
import { DAY_TICKS, GAME_DAY_TICKS, MORALE_MAX } from "./src/constants.js";
import { createRaidMob, sideRaids } from "./src/raids.js";
import { planGroupTactic } from "./src/groupTactics/index.js";
import { isPlayerDirected } from "./src/groupTactics/friendly.js";
import type { BattleSense } from "./src/groupTactics/types.js";
import type { Colonist, GroupPlan, Mob, RegimentState } from "./src/types.js";

const W = 80, H = 50;
let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
const px = (t: number) => (t + 0.5) * TILE_SIZE;

function freshWorld() {
  state.WORLD_TILES_X = W; state.WORLD_TILES_Y = H; state.worldWidth = W * TILE_SIZE; state.worldHeight = H * TILE_SIZE;
  state.tiles = new Uint8Array(W * H); state.biomes = new Uint8Array(W * H);
  state.cellHead = new Int32Array(W * H).fill(-1); state.cellNext = new Int32Array(64);
  state.siteGrounds = new Uint8Array(W * H); state.seasonsOff = true; state.routeCost = new Float64Array(W * H);
  colonists.clear(); mobs.clear(); players.clear(); raidGroups.clear(); sideRaids.clear(); regiments.clear();
  markTileRegistryStale();
  state.townCenters = [];
  state.difficulty = "normal";
}
function band(id: string, n = 6): { reg: RegimentState; ms: Mob[] } {
  const reg: RegimentState = {
    id, morale: MORALE_MAX, peak: n, routed: false, raid: true, homeX: 0, homeY: 0, lastContactTick: -Infinity, firstContactTick: -Infinity,
    hadAnchor: false, pendingLoss: 0, hadFront: false, sheltering: false, posts: new Map(), flankIds: [], ratio: 1,
  };
  regiments.set(id, reg);
  const ms = Array.from({ length: n }, (_, i) => {
    const m = createRaidMob("orc", { x: 40, y: 20 + i }, "none", false);
    m.groupId = null;
    m.regimentId = id;
    return m;
  });
  return { reg, ms };
}
const knights = (x: number) => [0, 1, 2].map((i) => ({ type: "colonist" as const, id: `k${i}`, x: px(x), y: px(20 + i), rear: false }));
const at = (x: number): BattleSense => ({ cx: px(40), cy: px(22), ex: px(x), ey: px(21), units: knights(x) });
const away: BattleSense = { cx: px(40), cy: px(22), ex: px(40), ey: px(22), units: [] };
const plan = (id: GroupPlan["id"], ms: Mob[], extra: Partial<GroupPlan> = {}): GroupPlan =>
  ({ id, since: state.cycleTick, startCount: ms.length, leaderLost: false, reason: "t", ids: new Set(ms.map((m) => m.id)), ...extra });

// ---- H2 ----
freshWorld();
{
  const second = makeClan(1, "Second", 0x3366cc);
  clans.push(second);
  try {
    second.taskForces.set(2, ["c1"]);
    const c = { id: "c1", clan: 1, kind: "militia", rallyX: 0, rallyY: 0, hp: 10 } as unknown as Colonist;
    state.clan = clans[0];
    ok(isPlayerDirected(c), "H2: clan 1's task force unit is the player's while clan 0 is active");
    const d = { id: "c2", clan: 0, kind: "militia", rallyX: 0, rallyY: 0, hp: 10 } as unknown as Colonist;
    ok(!isPlayerDirected(d), "H2: a clan 0 unit not in any task force is not");
  } finally {
    clans.pop();
    state.clan = clans[0];
  }
}

// ---- H3 ----
freshWorld();
{
  state.cycleTick = GAME_DAY_TICKS * 2 - 10 * TICK_RATE; // night, dawn 10 s off
  const { reg, ms } = band("nl");
  planGroupTactic(reg, ms, at(44), true);
  ok(reg.plan?.id === "night_raid" && reg.plan.mode === "leave", `H3: night raid leaving (${reg.plan?.id} ${reg.plan?.mode})`);
  state.cycleTick += TICK_RATE;
  planGroupTactic(reg, ms, away, false);
  ok(reg.plan?.id === "night_raid", "H3: out of contact the leaving raid keeps leaving (does not turn round)");

  freshWorld();
  state.cycleTick = DAY_TICKS - 20 * TICK_RATE; // day, dusk 20 s off
  const w = band("nw");
  w.reg.ratio = 0.8;
  planGroupTactic(w.reg, w.ms, at(44), true);
  ok(w.reg.plan?.id === "night_raid" && w.reg.plan.mode === "wait", `H3: waiting for dark (${w.reg.plan?.mode})`);
  state.cycleTick += TICK_RATE;
  planGroupTactic(w.reg, w.ms, away, false);
  ok(w.reg.plan?.mode === "wait", "H3: out of contact it still waits for dark");

  for (const id of ["feigned_retreat", "ambush"] as const) {
    freshWorld();
    state.cycleTick = 1000;
    const b = band(id);
    b.reg.plan = plan(id, b.ms, { point: { x: px(30), y: px(22) }, posts: new Map(), lure: new Set(), untilTick: state.cycleTick + 10 * TICK_RATE });
    b.reg.plan.lure!.add(b.ms[0].id);
    planGroupTactic(b.reg, b.ms, away, false);
    ok(b.reg.plan?.id === id, `H3: ${id} survives losing contact (its own check ends it)`);
  }
  // A pitched fight still ends out of contact.
  freshWorld();
  const p = band("pt");
  p.reg.plan = plan("pitched", p.ms);
  planGroupTactic(p.reg, p.ms, away, false);
  ok(p.reg.plan === undefined, "H3: a pitched plan still ends out of contact");
}

// ---- M2 ----
freshWorld();
{
  state.cycleTick = 1000;
  const { reg, ms } = band("wd", 8);
  reg.ratio = 0.2;
  const dead = ms.splice(0, 4);
  for (const m of dead) mobs.delete(m.id);
  planGroupTactic(reg, ms, at(44), true);
  ok(reg.plan?.id === "withdraw", `M2: losing badly: withdraw (${reg.plan?.id})`);
  reg.ratio = 3;
  state.cycleTick += 25 * TICK_RATE;
  const killed = ms.splice(0, 2);
  for (const m of killed) mobs.delete(m.id);
  planGroupTactic(reg, ms, at(44), true);
  ok(reg.plan?.id === "withdraw", "M2: ratio up, 20 s on, 30% more lost: still withdrawing (never re-picked away)");
}

console.log(`\nALL PASS (${passed})`);
process.exit(0);
