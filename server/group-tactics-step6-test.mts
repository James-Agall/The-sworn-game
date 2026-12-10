// Battle tactics step 6 (PLAN-local-llm-npcs.md Phase 4b): the model picker on top of the code picker (against a STUB
// client: no Ollama), difficulty, and the players' toasts. In-process, hand-built map.
import assert from "node:assert/strict";
import { TILE_SIZE, TICK_RATE } from "@colony/shared/protocol";
import { colonists, mobs, players, raidGroups, regiments, state, tacticsEvents } from "./src/state.js";
import { markTileRegistryStale } from "./src/chunks.js";
import { MORALE_MAX } from "./src/constants.js";
import { createRaidMob, sideRaids } from "./src/raids.js";
import { planGroupTactic } from "./src/groupTactics/index.js";
import { askModel, resetTells, setTacticModel } from "./src/groupTactics/modelPick.js";
import type { LlmClient } from "./src/llm/client.js";
import type { BattleSense } from "./src/groupTactics/types.js";
import type { Mob, RegimentState } from "./src/types.js";

const W = 60, H = 40;
let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
const px = (t: number) => (t + 0.5) * TILE_SIZE;

state.WORLD_TILES_X = W; state.WORLD_TILES_Y = H; state.worldWidth = W * TILE_SIZE; state.worldHeight = H * TILE_SIZE;
state.tiles = new Uint8Array(W * H); state.biomes = new Uint8Array(W * H);
state.cellHead = new Int32Array(W * H).fill(-1); state.cellNext = new Int32Array(64);
state.siteGrounds = new Uint8Array(W * H); state.seasonsOff = true; state.routeCost = new Float64Array(W * H);
markTileRegistryStale();
state.townCenters = [];

// Stub model: answers `answer` (or junk), counts its calls.
let calls = 0;
let answer: unknown = { choice: "pitched", reason: "hold the line together" };
let mode: "talk" | "off" = "talk";
const stub = {
  getMode: () => mode,
  json: async () => {
    calls++;
    return (answer as { choice?: unknown })?.choice === "nonsense" ? null : answer;
  },
} as unknown as LlmClient;
setTacticModel(stub);

// A toast catcher: one player with an open socket.
const toasts: string[] = [];
players.set("p", { id: "p", clan: 0, x: 0, y: 0, dead: true, socket: { readyState: 1, OPEN: 1, send: (s: string) => toasts.push(JSON.parse(s).text) } } as any);

function scene(id: string, captain: boolean): { reg: RegimentState; ms: Mob[]; at: BattleSense } {
  colonists.clear(); mobs.clear(); raidGroups.clear(); sideRaids.clear();
  const reg: RegimentState = {
    id, morale: MORALE_MAX, peak: 6, routed: false, raid: true, homeX: 0, homeY: 0, lastContactTick: -Infinity, firstContactTick: -Infinity,
    hadAnchor: false, pendingLoss: 0, hadFront: false, sheltering: false, posts: new Map(), flankIds: [], ratio: 1,
  };
  regiments.set(id, reg);
  // 4 crossbows + 2 orcs (mostly ranged) against 3 knights: the code picks "harass".
  const ms = [0, 1, 2, 3].map((i) => createRaidMob("goblinCrossbow", { x: 20, y: 18 + i }, "none", false))
    .concat([0, 1].map((i) => createRaidMob("orc", { x: 22, y: 19 + i }, "none", false)));
  for (const m of ms) {
    m.groupId = null;
    m.regimentId = id;
    m.raidClan = 0;
  }
  if (captain) ms[4].boss = true;
  const units = [0, 1, 2].map((i) => ({ type: "colonist" as const, id: `k${i}`, x: px(30), y: px(18 + i), rear: false }));
  return { reg, ms, at: { cx: px(21), cy: px(19.5), ex: px(30), ey: px(19), units } };
}
const tick = (n = TICK_RATE) => { state.cycleTick += n; };

// ---- hard + model on: the model's different choice is applied at the next evaluation ----
state.difficulty = "hard";
state.cycleTick = 1000;
resetTells();
{
  const { reg, ms, at } = scene("m1", true);
  planGroupTactic(reg, ms, at, true);
  ok(reg.plan?.id === "harass", `code pick first: ${reg.plan?.id}`);
  await new Promise((r) => setTimeout(r, 20));
  ok(calls === 1, "hard, model on: the model was asked once");
  tick();
  planGroupTactic(reg, ms, at, true);
  ok(reg.plan?.id === "pitched", `the model's choice is applied at the next evaluation (${reg.plan?.id})`);
  ok(tacticsEvents.some((e) => e.regiment === "m1" && e.type === "tactic" && /model: hold the line/.test(e.detail ?? "")), "the event says the model chose it, and why");
  ok(toasts.includes("Raider archers shoot and fall back."), `a captain's raid that picks a manoeuvre is told to the players (${toasts.join(" | ")})`);
}
// ---- invalid / off / not hard: the code pick stands ----
{
  calls = 0;
  answer = { choice: "nonsense", reason: "x" };
  const { reg, ms, at } = scene("m2", false);
  planGroupTactic(reg, ms, at, true);
  await new Promise((r) => setTimeout(r, 20));
  tick();
  planGroupTactic(reg, ms, at, true);
  ok(calls === 1 && reg.plan?.id === "harass", "an invalid answer: the code's pick stands");
}
{
  calls = 0;
  mode = "off";
  const { reg, ms, at } = scene("m3", false);
  planGroupTactic(reg, ms, at, true);
  ok(calls === 0 && reg.plan?.id === "harass", "model off: not asked, the code picks");
  mode = "talk";
  state.difficulty = "normal";
  const s = scene("m4", false);
  planGroupTactic(s.reg, s.ms, s.at, true);
  ok(calls === 0 && s.reg.plan?.id === "harass", "normal difficulty: the code picks, the model is not asked");
}
{
  // A model answer that is no longer possible when applied: ignored (only legal, possible tactics are ever taken).
  state.difficulty = "hard";
  answer = { choice: "night_raid", reason: "dark" };
  const { reg, ms, at } = scene("m5", false);
  const v = { size: 6, peak: 6, losses: 0, ratio: 1, contact: true, morale: 80, raid: true, night: false, rallied: false, homeTiles: 20, difficulty: "hard", fast: 0,
    enemySoldiers: 3, enemyRear: 0, heldChoke: false, ranged: 4, gapTiles: 9, closing: 0, toDawn: Infinity, toDusk: Infinity, used: [] } as const;
  await askModel(reg, { ...v, used: [] }, ["harass", "night_raid", "pitched"], "harass");
  planGroupTactic(reg, ms, at, true);
  ok(reg.plan?.id === "harass", `an answer not legal now (night raid by day): the code's pick (${reg.plan?.id})`);
}
// ---- tells: no captain, normal: quiet; easy: told; at most one per 15 s ----
{
  mode = "off";
  state.difficulty = "normal";
  resetTells();
  toasts.length = 0;
  const a = scene("t1", false);
  planGroupTactic(a.reg, a.ms, a.at, true);
  ok(toasts.length === 0, "no captain (normal): no toast");
  state.difficulty = "easy";
  const b = scene("t2", false);
  planGroupTactic(b.reg, b.ms, b.at, true);
  const c = scene("t3", false);
  planGroupTactic(c.reg, c.ms, c.at, true);
  ok(toasts.length === 1, `easy: an obvious tell, at most one per 15 s (${toasts.length})`);
}

// ---- an expired answer: no re-pick, no new question (L2); at most 2 questions in flight (M6) ----
{
  mode = "talk";
  state.difficulty = "hard";
  resetTells();
  calls = 0;
  answer = { choice: "pitched", reason: "late" };
  const { reg, ms, at } = scene("e1", false);
  planGroupTactic(reg, ms, at, true);
  await new Promise((r) => setTimeout(r, 20));
  ok(calls === 1 && reg.plan?.id === "harass", "asked once after the code pick");
  tick(6 * TICK_RATE);
  const since = reg.plan!.since;
  planGroupTactic(reg, ms, at, true);
  ok(reg.plan?.id === "harass" && reg.plan.since === since && calls === 1, "an expired answer: no re-pick and no new question");

  resetTells();
  calls = 0;
  let release = () => {};
  const hold = new Promise<void>((r) => (release = r));
  (stub as unknown as { json: () => Promise<unknown> }).json = async () => {
    calls++;
    await hold;
    return null;
  };
  for (const id of ["c1", "c2", "c3"]) {
    const sc = scene(id, false);
    planGroupTactic(sc.reg, sc.ms, sc.at, true);
  }
  await new Promise((r) => setTimeout(r, 20));
  ok(calls === 2, `at most 2 model questions in flight (${calls} asked for 3 groups)`);
  release();
}

console.log(`\nALL PASS (${passed})`);
process.exit(0);
