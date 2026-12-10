// Battle tactics step 4 (PLAN-local-llm-npcs.md Phase 4b): colony-assault tactics (diversion, siege / starve), picked in
// code when a nightly raid spawns; in-process on a hand-built map (no server, no language model).
import assert from "node:assert/strict";
import { TileType as T, TILE_SIZE } from "@colony/shared/protocol";
import { colonists, mobs, players, raidGroups, state } from "./src/state.js";
import { markTileRegistryStale, setTile } from "./src/chunks.js";
import { pickRaidAssault } from "./src/groupTactics/assault.js";
import type { Colonist, RaidGroup } from "./src/types.js";

const W = 90, H = 70, TCX = 60, TCY = 30, BX = 60, BY = 55;
let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };

function freshWorld(walls: boolean) {
  state.WORLD_TILES_X = W; state.WORLD_TILES_Y = H; state.worldWidth = W * TILE_SIZE; state.worldHeight = H * TILE_SIZE;
  state.tiles = new Uint8Array(W * H); state.biomes = new Uint8Array(W * H);
  state.cellHead = new Int32Array(W * H).fill(-1); state.cellNext = new Int32Array(64);
  state.siteGrounds = new Uint8Array(W * H); state.hostileMover = false; state.seasonsOff = true;
  state.routeCost = new Float64Array(W * H);
  colonists.clear(); mobs.clear(); players.clear(); raidGroups.clear();
  markTileRegistryStale();
  state.townCenters = [{ x: TCX, y: TCY, level: 1, hp: 1000 } as any];
  setTile(TCY * W + TCX, T.TownCenter);
  setTile(BY * W + BX, T.BarnPost);
  if (walls) {
    // A ring of walls 6 tiles round the Town Center, a gate on the west side.
    for (let d = -6; d <= 6; d++) for (const [x, y] of [[TCX + d, TCY - 6], [TCX + d, TCY + 6], [TCX - 6, TCY + d], [TCX + 6, TCY + d]]) setTile(y * W + x, T.Wall);
    setTile(TCY * W + TCX - 6, T.Gate);
  }
  state.buildingTargetsDirty = true;
  // Two knights at the Town Center: it is guarded, the barn is not.
  for (const id of ["k1", "k2"]) colonists.set(id, { id, kind: "knight", x: (TCX + 1.5) * TILE_SIZE, y: (TCY + 1.5) * TILE_SIZE, hp: 100 } as unknown as Colonist);
  state.difficulty = "normal";
}
function group(id: string, n: number, horde: boolean): RaidGroup {
  const g = { id, faction: "banditBand", isHorde: horde, edge: "west", memberIds: Array.from({ length: n }, (_, i) => `${id}${i}`), homes: new Map([[`${id}0`, { x: 3, y: 30 }]]),
    aggroTick: 0, state: "passive", leaderId: null, offsets: new Map(), repathCooldown: 0, raidId: "r", clan: 0 } as unknown as RaidGroup;
  raidGroups.set(id, g);
  return g;
}

freshWorld(false);
{
  const horde = group("h", 8, true), small = group("s", 3, false);
  const pick = pickRaidAssault([horde, small], 0, "r");
  ok(pick.id === "diversion", `diversion: a guarded Town Center and an unguarded barn (${pick.id} ${pick.reason})`);
  ok(small.objective?.x === BX && small.objective.y === BY && !horde.objective, "diversion: the small group goes for the barn, the horde for the Town Center");
}
freshWorld(false);
{
  const horde = group("h", 8, true);
  ok(pickRaidAssault([horde], 0, "r").id === "pitched" && !horde.objective, "one group: no diversion (Town Center as before)");
}
freshWorld(false);
{
  state.difficulty = "easy";
  const horde = group("h", 8, true), small = group("s", 3, false);
  ok(pickRaidAssault([horde, small], 0, "r").id === "pitched" && !small.objective, "easy: no colony-assault tactics");
}
freshWorld(true);
{
  const horde = group("h", 8, true), small = group("s", 3, false);
  const pick = pickRaidAssault([horde, small], 0, "r", () => 0);
  ok(pick.id === "siege", `siege: a walled Town Center, the barn outside the walls (${pick.id} ${pick.reason})`);
  ok(horde.assaultPlanned && small.assaultPlanned, "siege: every group is marked, so the model's target is not applied to the horde");
  ok(small.objective?.x === BX && small.objective.y === BY && !horde.objective, "siege: only the smaller group bypasses the walls; the horde keeps the Town Center");
}
freshWorld(true);
{
  const horde = group("h", 8, true), small = group("s", 3, false);
  let siege = 0;
  for (let i = 0; i < 300; i++) { for (const g of [horde, small]) g.objective = undefined; if (pickRaidAssault([horde, small], 0, "r", () => i / 300).id === "siege") siege++; }
  ok(siege === 100, `siege: one night in three (${siege} of 300 evenly spread rolls)`);
}
freshWorld(true);
{
  const horde = group("h", 8, true);
  ok(pickRaidAssault([horde], 0, "r", () => 0).id !== "siege", "siege: not for a lone group (nothing left to test the walls)");
}
freshWorld(true);
{
  // A well guarded barn is not worth a siege.
  for (const id of ["g1", "g2", "g3"]) colonists.set(id, { id, kind: "knight", x: (BX + 1) * TILE_SIZE, y: (BY + 1) * TILE_SIZE, hp: 100 } as unknown as Colonist);
  const horde = group("h", 8, true), small = group("s", 3, false);
  ok(pickRaidAssault([horde, small], 0, "r", () => 0).id !== "siege", "siege: not against a building guarded as well as the Town Center");
}
freshWorld(true);
{
  const a = group("a", 8, true), b = group("b", 4, false), c = group("c", 3, false), d = group("d", 2, false);
  pickRaidAssault([a, b, c, d], 0, "r", () => 0);
  ok([a, b, c, d].filter((g) => g.objective).length === 2 && !a.objective, "siege: with four groups, half go round the walls and the horde does not");
}
freshWorld(true);
{
  // The barn inside the walls: nothing outside to starve.
  setTile(BY * W + BX, T.Empty ?? 0);
  setTile((TCY + 3) * W + TCX + 3, T.BarnPost);
  state.buildingTargetsDirty = true;
  const horde = group("h", 8, true), small = group("s", 3, false);
  const pick = pickRaidAssault([horde, small], 0, "r");
  ok(pick.id !== "siege", `siege: not when every building is inside the walls (${pick.id})`);
}

console.log(`\nALL PASS (${passed})`);
process.exit(0);
