// Battle tactics (PLAN-local-llm-npcs.md Phase 4b): regressions for the step 1-2 review, in-process on a hand-built
// map (no server, no sockets, no language model).
//   A  a garrison member that withdrew home fights back there (it does not stand taking hits)
//   B  a raid group off on a side target that withdraws is never re-formed into a march; a plan whose member is
//      back in formation ends
//   C  a raid still in formation at its first pick picks again once its members are free; hold the choke needs
//      someone free to post
//   D  a Blood Night captain despawned leaves no banner behind; withdrawing (not rallying) raiders count as leaving
import assert from "node:assert/strict";
import { TileType as T, TILE_SIZE, TICK_RATE } from "@colony/shared/protocol";
import { isWithdrawingMob } from "./src/regimentState.js";
import { clans, colonists, mobs, players, raidGroups, regiments, state } from "./src/state.js";
import { markTileRegistryStale, setTile } from "./src/chunks.js";
import { DAY_TICKS, MORALE_MAX } from "./src/constants.js";
import { createRaidMob, sideRaids, startRaidGroupMarch, updateRaidGroups } from "./src/raids.js";
import { despawnMob, } from "./src/tactics.js";
import { planGroupTactic } from "./src/groupTactics/index.js";
import { withdraw } from "./src/groupTactics/withdraw.js";
import { holdChoke } from "./src/groupTactics/holdChoke.js";
import type { GroupPlan, Mob, RaidGroup, RegimentState } from "./src/types.js";

const W = 90, H = 50, TCX = 70, TCY = 25;
let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
const px = (t: number) => (t + 0.5) * TILE_SIZE;

function freshWorld() {
  state.WORLD_TILES_X = W; state.WORLD_TILES_Y = H; state.worldWidth = W * TILE_SIZE; state.worldHeight = H * TILE_SIZE;
  state.tiles = new Uint8Array(W * H); state.biomes = new Uint8Array(W * H);
  state.cellHead = new Int32Array(W * H).fill(-1); state.cellNext = new Int32Array(64);
  state.siteGrounds = new Uint8Array(W * H); state.hostileMover = false; state.seasonsOff = true;
  state.routeCost = new Float64Array(W * H);
  colonists.clear(); mobs.clear(); players.clear(); raidGroups.clear(); sideRaids.clear(); regiments.clear();
  markTileRegistryStale();
  state.townCenters = [{ x: TCX, y: TCY, level: 1, hp: 1000 } as any];
  setTile(TCY * W + TCX, T.TownCenter);
  state.buildingTargetsDirty = true;
  state.cycleTick = DAY_TICKS + 500; // night
}
function regOf(id: string, raid: boolean, home: { x: number; y: number }): RegimentState {
  const reg: RegimentState = {
    id, morale: MORALE_MAX, peak: 0, routed: false, raid, homeX: home.x, homeY: home.y, lastContactTick: -Infinity, firstContactTick: -Infinity,
    hadAnchor: false, pendingLoss: 0, hadFront: false, sheltering: false, posts: new Map(), flankIds: [], ratio: Infinity,
  };
  regiments.set(id, reg);
  return reg;
}
const newPlan = (id: GroupPlan["id"], n: number): GroupPlan => ({ id, since: state.cycleTick, startCount: n, leaderLost: false, reason: "test", ids: new Set() });
const free = (kind: Mob["kind"], tx: number, ty: number, regimentId: string) => {
  const m = createRaidMob(kind, { x: tx, y: ty }, "none", false);
  m.groupId = null;
  m.regimentId = regimentId;
  return m;
};

// ---- A: garrison member home ----
freshWorld();
{
  const home = { x: px(20), y: px(20) };
  const reg = regOf("site:A", false, home);
  const ms = [0, 1, 2, 3].map((i) => free("orc", 20 + i * 3, 30, reg.id));
  for (const m of ms) m.siteId = reg.id;
  const plan = newPlan("withdraw", ms.length);
  reg.plan = plan;
  withdraw.start(plan, reg, ms, { cx: px(23), cy: px(30), ex: px(23), ey: px(40), units: [] }, true);
  ok(ms.every((m) => plan.dests?.get(m.id)?.x === home.x), "A: a garrison withdraws home");
  const m = ms.find((x) => !plan.rearGuard?.has(x.id))!;
  m.x = home.x; m.y = home.y;
  ok(withdraw.step(plan, reg, m, 1 / TICK_RATE) === "handled", "A: at home with no foe near, it holds its post");
  players.set("p1", { id: "p1", x: home.x + TILE_SIZE * 0.6, y: home.y, dead: false } as any);
  state.testPlayersIgnored = false;
  const r = withdraw.step(plan, reg, m, 1 / TICK_RATE);
  ok(r === "hold" && m.targetType === "player" && m.targetId === "p1", `A: a foe on it at home: it fights back (step ${r}, target ${m.targetType})`);
  ok(!isWithdrawingMob(m, true), "A: a garrison's withdrawal is never a raid leaving (not despawned when out of sight)");
}

// ---- B: side-raid withdraw, re-formed plan ----
freshWorld();
setTile(TCY * W + 30, T.House);
state.buildingTargetsDirty = true;
{
  const g: RaidGroup = {
    id: "g-side", faction: "banditBand", isHorde: true, edge: "west", memberIds: [], homes: new Map(), aggroTick: 0,
    state: "passive", leaderId: null, offsets: new Map(), repathCooldown: 0, raidId: "raid-side", clan: 0,
  };
  for (let i = 0; i < 4; i++) {
    const m = createRaidMob("banditClubman", { x: 6, y: TCY - 1 + i }, g.id, false);
    g.memberIds.push(m.id);
    g.homes.set(m.id, { x: 6, y: TCY - 1 + i });
  }
  raidGroups.set(g.id, g);
  startRaidGroupMarch(g);
  const tick = () => { state.cycleTick++; updateRaidGroups(1 / TICK_RATE); };
  for (let n = 0; n < 20000 && !sideRaids.has(g.id); n++) tick();
  for (let n = 0; n < 2000 && raidGroups.has(g.id); n++) tick();
  ok(sideRaids.has(g.id) && !raidGroups.has(g.id), "B: the raid broke off for a house on its route (released, parked as a side raid)");
  const ms = Array.from(mobs.values()).filter((m) => m.regimentId === g.id);
  const reg = regOf(g.id, true, { x: ms[0].x, y: ms[0].y });
  const plan = newPlan("withdraw", ms.length);
  withdraw.start(plan, reg, ms, { cx: ms[0].x, cy: ms[0].y, ex: px(40), ey: px(TCY), units: [] }, true);
  reg.plan = plan;
  ok(!sideRaids.has(g.id), "B: withdrawing drops the side-raid record");
  setTile(TCY * W + 30, T.Empty ?? 0);
  state.buildingTargetsDirty = true;
  for (let i = 0; i < 3 * TICK_RATE; i++) tick();
  ok(!raidGroups.has(g.id) && ms.every((m) => m.groupId === null), "B: the house fell, the withdrawing raid is not re-formed into a march");

  // A rally plan (it carries on out of contact) whose member is back in formation ends.
  const reg2 = regOf("g-ref", true, { x: px(10), y: px(10) });
  const ms2 = [0, 1, 2].map((i) => free("orc", 10 + i, 10, reg2.id));
  reg2.peak = 3;
  const plan2 = newPlan("rally", 3);
  plan2.point = { x: px(5), y: px(10) };
  plan2.untilTick = state.cycleTick + 1000;
  for (const m of ms2) plan2.ids.add(m.id);
  reg2.plan = plan2;
  ms2[0].groupId = reg2.id;
  planGroupTactic(reg2, ms2, { cx: px(11), cy: px(10), ex: px(20), ey: px(10), units: [] }, false);
  ok(reg2.plan === undefined, "B: a plan whose member is back in raid formation ends");
}

// ---- C: first pick in formation ----
freshWorld();
{
  const reg = regOf("g-form", true, { x: px(10), y: px(10) });
  const ms = [0, 1, 2, 3, 4, 5].map((i) => free("orc", 10 + (i % 3), 10 + Math.floor(i / 3), reg.id));
  for (const m of ms) m.groupId = reg.id;
  reg.peak = 6;
  reg.ratio = 0.4;
  const at = { cx: px(11), cy: px(10), ex: px(20), ey: px(10), units: [] };
  ok(holdChoke.resolve!(reg, ms, at) === null, "C: hold the choke with everyone still in formation: nobody to post, not picked");
  reg.ratio = 1;
  planGroupTactic(reg, ms, at, true);
  const first = reg.plan!;
  ok(first?.id === "pitched" && first.formed === true, `C: first pick at contact while in formation (${first?.id}, formed ${first?.formed})`);
  state.cycleTick += 2 * TICK_RATE;
  planGroupTactic(reg, ms, at, true);
  ok(reg.plan === first && first.since < state.cycleTick, "C: still in formation: no re-pick");
  for (const m of ms) m.groupId = null;
  planGroupTactic(reg, ms, at, true);
  ok(!!reg.plan && reg.plan.since === state.cycleTick && reg.plan.formed === false, "C: members free: it picks again at once (not 20 s later)");
}

// ---- D: banner, falling back ----
freshWorld();
{
  const cap = free("orc", 30, 30, "g-blood");
  cap.raidClan = 0;
  clans[0].progress.bloodRaid = { id: "br", day: 1, banner: cap.id } as any;
  despawnMob(cap);
  ok(clans[0].progress.bloodRaid?.banner === undefined, "D: a despawned Blood Night captain takes its banner with it");
  delete clans[0].progress.bloodRaid;
  const reg = regOf("g-fb", true, { x: px(30), y: px(30) });
  const a = free("orc", 30, 31, reg.id), b = free("orc", 31, 31, reg.id), r = free("orc", 32, 31, reg.id);
  const plan = newPlan("withdraw", 3);
  plan.ids.add(a.id); plan.ids.add(r.id);
  plan.rearGuard = new Set([r.id]);
  reg.plan = plan;
  ok(isWithdrawingMob(a) && isWithdrawingMob(a, true) && !isWithdrawingMob(b) && !isWithdrawingMob(r), "D: a withdrawing raider counts as leaving (not its rear guard, not a member left out)");
  plan.id = "rally";
  ok(!isWithdrawingMob(a), "D: a rallying member is still in the fight");
}

console.log(`\nALL PASS (${passed})`);
process.exit(0);
