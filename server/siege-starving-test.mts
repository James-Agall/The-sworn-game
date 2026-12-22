// Siege and starving (QUEUE-2026-12-19 Q2.2): a walled town under siege loses only the food it can no longer reach.
// In-process on a hand-built map (no server): a Barn inside the walls tends fields inside and outside them; raiders on
// an outside field, then at the gate, then a field burnt. The inside fields keep growing and harvesting throughout.
import assert from "node:assert/strict";
import { TileType as T, TILE_SIZE, TICK_RATE } from "@colony/shared/protocol";
import { colonists, farmPlots, gates, mobs, players, raidGroups, state } from "./src/state.js";
import { markTileRegistryStale, setTile } from "./src/chunks.js";
import { fieldStatus, heldByRaiders, isFieldCutOff, markFarmFieldsDirty, newFarmPlot, updateFarmPlots } from "./src/economy.js";
import { FARM_YIELD_PER_HARVEST } from "./src/constants.js";
import type { Colonist, Mob } from "./src/types.js";

const W = 60, H = 50, TCX = 30, TCY = 25, R = 7, BX = 30, BY = 27, GATE = { x: TCX - R, y: TCY };
let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
const key = (x: number, y: number) => `${x},${y}`;

state.WORLD_TILES_X = W; state.WORLD_TILES_Y = H; state.worldWidth = W * TILE_SIZE; state.worldHeight = H * TILE_SIZE;
state.tiles = new Uint8Array(W * H); state.biomes = new Uint8Array(W * H);
state.cellHead = new Int32Array(W * H).fill(-1); state.cellNext = new Int32Array(64);
state.siteGrounds = new Uint8Array(W * H); state.hostileMover = false; state.seasonsOff = true;
state.routeCost = new Float64Array(W * H);
colonists.clear(); mobs.clear(); players.clear(); raidGroups.clear(); farmPlots.clear(); gates.clear();
markTileRegistryStale();
state.townCenters = [{ x: TCX, y: TCY, level: 1, hp: 1000 } as any];
setTile(TCY * W + TCX, T.TownCenter);
// A ring of walls R tiles round the Town Center, one gate on the west side (open to the colony, shut to raiders).
for (let d = -R; d <= R; d++) for (const [x, y] of [[TCX + d, TCY - R], [TCX + d, TCY + R], [TCX - R, TCY + d], [TCX + R, TCY + d]]) setTile(y * W + x, T.Wall);
setTile(GATE.y * W + GATE.x, T.Gate);
setTile(BY * W + BX, T.BarnPost);
colonists.set("f1", { id: "f1", kind: "farmer", postX: BX, postY: BY, x: (BX + 0.5) * TILE_SIZE, y: (BY + 0.5) * TILE_SIZE, hp: 50 } as unknown as Colonist);
const INSIDE = [[28, 29], [29, 29], [31, 29], [32, 29]];
const OUT_A = [31, TCY + R + 2], OUT_B = [36, TCY + R + 3], OUT_C = [25, TCY + R + 2];
const OUTSIDE = [OUT_A, OUT_B, OUT_C];
for (const [x, y] of [...INSIDE, ...OUTSIDE]) { setTile(y * W + x, T.FarmPlot); farmPlots.set(key(x, y), newFarmPlot()); }
setTile(40 * W + 44, T.Pasture);
state.buildingTargetsDirty = true;
markFarmFieldsDirty();

const raider = (id: string, x: number, y: number) => mobs.set(id, { id, kind: "goblin", x: (x + 0.5) * TILE_SIZE, y: (y + 0.5) * TILE_SIZE, hp: 30, maxHp: 30, groupId: null, regimentId: "raid1", raidClan: 0 } as unknown as Mob);
// Steps the fields `ticks` ticks (from a second's start, so the cut-off pass runs) and returns how far each grew.
function grow(ticks = TICK_RATE * 3) {
  while (state.cycleTick % TICK_RATE !== 0) state.cycleTick++;
  const before = new Map([...farmPlots].map(([k, p]) => [k, p.growTicksRemaining]));
  for (let i = 0; i < ticks; i++) { updateFarmPlots(); state.cycleTick++; }
  return (x: number, y: number) => (before.get(key(x, y)) ?? 0) - (farmPlots.get(key(x, y))?.growTicksRemaining ?? 0);
}
// Every field still on the map ripe for harvest at once: the grain that lands is the fields that were harvested.
function harvest(): number {
  for (const p of farmPlots.values()) { p.state = "harvesting"; p.harvestTicksRemaining = 2; p.harvestsSinceFallow = 0; }
  const g0 = state.stock.grain;
  grow(TICK_RATE);
  return (state.stock.grain - g0) / FARM_YIELD_PER_HARVEST;
}
const insideGrow = (g: (x: number, y: number) => number) => INSIDE.every(([x, y]) => g(x, y) > 0);

// 0: no raiders, every field the Barn tends grows.
{
  const g = grow();
  ok(insideGrow(g) && OUTSIDE.every(([x, y]) => g(x, y) > 0), "peace: every field grows, inside the walls and out");
  ok([...farmPlots.values()].every((p) => p.barnX === BX && p.barnY === BY), "peace: the Barn inside the walls tends all seven fields");
}
// 1: raiders camp on one outside field: that field stops, the other outside fields (a way round them) and the
// inside fields go on.
raider("m1", OUT_A[0], OUT_A[1]);
{
  const g = grow();
  ok(g(OUT_A[0], OUT_A[1]) === 0 && isFieldCutOff(OUT_A[0], OUT_A[1]), "raiders on an outside field: it stops");
  ok(fieldStatus(OUT_A[0], OUT_A[1]).startsWith("Cut off"), `the field says why (${fieldStatus(OUT_A[0], OUT_A[1])})`);
  ok(g(OUT_B[0], OUT_B[1]) > 0 && g(OUT_C[0], OUT_C[1]) > 0, "the other outside fields, reached round the raiders, keep growing");
  ok(insideGrow(g), "the inside fields keep growing");
  ok(harvest() === INSIDE.length + 2, "harvest: every field but the held one brings in its grain");
}
// 2: raiders at the gate, the only way out: every outside field is cut off, the inside ones still feed the town.
mobs.clear();
raider("m2", GATE.x - 1, GATE.y);
{
  const g = grow();
  ok(OUTSIDE.every(([x, y]) => g(x, y) === 0 && isFieldCutOff(x, y)), "raiders at the gate: every outside field is cut off");
  ok(insideGrow(g) && INSIDE.every(([x, y]) => !isFieldCutOff(x, y)), "raiders at the gate: the inside fields keep growing (the wall shields them)");
  ok(harvest() === INSIDE.length, "harvest under siege: the inside fields' grain still comes in");
}
// 3: the raiders gone, the way clear: the outside fields grow again (nothing blanket, nothing lasting).
mobs.clear();
{
  const g = grow();
  ok(OUTSIDE.every(([x, y]) => g(x, y) > 0 && !isFieldCutOff(x, y)), "the siege lifted: the outside fields grow again");
}
// 4: an outside field burnt: it is gone for good; the rest go on.
setTile(OUT_B[1] * W + OUT_B[0], T.Empty);
{
  const g = grow();
  ok(!farmPlots.has(key(OUT_B[0], OUT_B[1])), "a destroyed outside field drops out");
  ok(insideGrow(g) && g(OUT_A[0], OUT_A[1]) > 0 && g(OUT_C[0], OUT_C[1]) > 0, "the fields left keep growing");
  ok(harvest() === INSIDE.length + 2, "harvest: only the destroyed field's grain is lost");
}
// 5: a farmhand's farm (a pasture): stopped while a raider stands on it, not by raiders elsewhere.
raider("m3", 44, 40);
grow(1);
ok(heldByRaiders(44, 40), "a pasture with a raider on it is held (its farmhand stops)");
mobs.clear();
raider("m4", GATE.x - 1, GATE.y);
grow(1);
ok(!heldByRaiders(44, 40), "a pasture with no raider on it is not held");
// 6: a camp's guard or a visitor is no raider.
mobs.clear();
mobs.set("g1", { id: "g1", kind: "goblin", x: (OUT_A[0] + 0.5) * TILE_SIZE, y: (OUT_A[1] + 0.5) * TILE_SIZE, hp: 30, groupId: null, siteId: "camp1" } as unknown as Mob);
{
  const g = grow();
  ok(g(OUT_A[0], OUT_A[1]) > 0, "a camp guard (no raid) on a field does not stop it");
}

console.log(`\nALL PASS (${passed})`);
process.exit(0);
