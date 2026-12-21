// In-process test (queue Q1.7, three crafting bugs from the Dec 10 list):
// A: every crafter posted at a workshop is inside it (multi-worker buildings hold 4 / 6 / 8; the interiors had places for
//    1-2, and the rest, hidden at their post outside, were nowhere to be seen).
// B: a worker who dies (or leaves the colony) mid-batch: the materials the batch took go back into its clan's store.
// C: the crafting window's Make +N and order moves are added on the server, so clicks on a stale view (a second click
//    before the update, a batch finished meanwhile) neither lose nor repeat units. `npm test -- craft-q17`.
import assert from "node:assert/strict";
import { TileType as T, TILE_SIZE } from "@colony/shared/protocol";
import { PROGRESSION } from "@colony/shared/progression";
import { interiorSolidGrid } from "@colony/shared/interiors";
import { addItem, itemCount } from "./src/items.js";
import { buildingLevel, clans, colonists, players, sites, state, tileClan } from "./src/state.js";
import { markTileRegistryStale, setTile } from "./src/chunks.js";
import { clanById, withClan } from "./src/clans.js";
import { resourceKey } from "./src/tiles.js";
import { enterInterior, exitInterior, interiorDebug, setForcedInteriorVariant } from "./src/interiors.js";
import { dropLostStationJobs, hasStationJob, restoreProgress, setTradeOrder, tradeOrders, updateStationWork } from "./src/progression.js";
import { damageColonist } from "./src/combat.js";
import type { Colonist, Player } from "./src/types.js";

const W = 64, H = 64;
state.WORLD_TILES_X = W; state.WORLD_TILES_Y = H; state.worldWidth = W * TILE_SIZE; state.worldHeight = H * TILE_SIZE;
state.tiles = new Uint8Array(W * H) as any; state.biomes = new Uint8Array(W * H);
state.cellHead = new Int32Array(W * H).fill(-1); state.cellNext = new Int32Array(64);
state.siteGrounds = new Uint8Array(W * H); state.routeCost = new Float64Array(W * H);
state.explored = new Uint8Array(W * H); state.pendingExplored = [];
state.seasonsOff = true; state.instantBuild = false; state.testUnlockAll = false; state.creative = false;
colonists.clear(); players.clear(); sites.clear(); tileClan.clear(); clans.length = 1;
markTileRegistryStale();
state.townCenters = [{ x: 8, y: 8, level: 1, hp: 1000 } as any];
setTile(8 * W + 8, T.TownCenter);
const clan0 = clanById(0);
const hero = {
  id: "hero", profileKey: `craft-q17-${Math.floor(Math.random() * 1e9)}`, clan: 0, dead: false, hp: 100, x: 0, y: 0, input: { dx: 0, dy: 0 },
  socket: { readyState: 1, OPEN: 1, send: () => {} },
} as unknown as Player;
players.set(hero.id, hero);
const crafter = (id: string, x: number, y: number) => ({
  id, kind: "artisan", hp: 10, maxHp: 10, clan: 0, postX: x, postY: y, x: (x + 0.5) * TILE_SIZE, y: (y + 0.5) * TILE_SIZE,
  path: [], state: "idle", person: { name: `Crafter ${id}`, homeX: -1, homeY: -1, xp: {} },
}) as unknown as Colonist;

// ---- A: all the posted crafters are inside the workshop ----
const tx = 20, ty = 20;
for (const t of [T.CarpentersShop, T.Blacksmith, T.Bakery, T.TailorShop, T.Mill, T.Kiln]) {
  setTile(ty * W + tx, t);
  buildingLevel.set(resourceKey(tx, ty), 3);
  colonists.clear();
  for (let i = 0; i < 8; i++) { const c = crafter(`a${i}`, tx, ty); colonists.set(c.id, c); }
  for (const variant of [0, 1, 2]) withClan(clan0, () => {
    setForcedInteriorVariant(variant);
    hero.x = (tx + 0.5) * TILE_SIZE; hero.y = (ty + 1.5) * TILE_SIZE;
    assert.equal(enterInterior(hero, tx, ty), "", `${T[t]} v${variant}: enter`);
    const view = interiorDebug(hero).view!, solid = interiorSolidGrid(view.map);
    const inside = view.npcs.filter((n) => n.name.startsWith("Crafter "));
    assert.deepEqual(inside.map((n) => n.name).sort(), [...colonists.values()].map((c) => c.person!.name).sort(), `${T[t]} v${variant}: every posted crafter is inside`);
    assert.equal(new Set(inside.map((n) => `${n.x},${n.y}`)).size, inside.length, `${T[t]} v${variant}: each on a place of its own`);
    for (const n of inside) assert.ok(!solid[n.y * view.map.w + n.x], `${T[t]} v${variant}: ${n.name} stands on open floor`);
    exitInterior(hero);
  });
}
setForcedInteriorVariant(null);
colonists.clear();
console.log("PASS every crafter posted at a workshop is inside it (8 at a level-3 workshop)");

// ---- B: a worker who dies mid-batch gives the batch's materials back ----
setTile(ty * W + tx, T.CarpentersShop);
buildingLevel.set(resourceKey(tx, ty), 1);
const recipe = PROGRESSION.recipes.find((r) => r.id === "timberProps")!;
const inputs = Object.entries(recipe.stock ?? {}) as [keyof typeof state.stock, number][];
assert.ok(inputs.length > 0, "timber props take stock");
withClan(clan0, () => {
  restoreProgress(state.clan, { items: {}, unlocked: [], tradeOrders: { [T.CarpentersShop]: [{ recipeId: "timberProps", mode: "make", amount: 1 }] } });
  addItem("stoneAxe", 1);
  for (const k of Object.keys(state.stock)) (state.stock as any)[k] = 0;
  for (const [k, n] of inputs) state.stock[k] = n;
  const dead = crafter("b1", tx, ty);
  colonists.set(dead.id, dead);
  updateStationWork(dead);
  assert.ok(hasStationJob(dead.id), "the batch started");
  for (const [k] of inputs) assert.equal(state.stock[k], 0, `the batch took the ${k}`);
  damageColonist(dead, 1000);
  assert.ok(!colonists.has(dead.id), "the worker died");
  dropLostStationJobs();
  assert.ok(!hasStationJob(dead.id), "the dead worker's batch is dropped");
  for (const [k, n] of inputs) assert.equal(state.stock[k], n, `the ${k} is back in store`);
  assert.equal(itemCount("timberProps"), 0);
});
// Another clan's batch: its own clan is paid back, while clan 0 is the active one.
const clan1 = { ...clan0, id: 1, progress: { items: {}, unlocked: [] }, stock: { ...clan0.stock }, equipment: { armour: [0, 0, 0, 0], weapon: [0, 0, 0, 0] } } as any;
for (const k of Object.keys(clan1.stock)) clan1.stock[k] = 0;
clans.push(clan1);
withClan(clan1, () => {
  restoreProgress(clan1, { items: {}, unlocked: [], tradeOrders: { [T.CarpentersShop]: [{ recipeId: "timberProps", mode: "make", amount: 1 }] } });
  addItem("stoneAxe", 1);
  for (const [k, n] of inputs) state.stock[k] = n;
  const other = { ...crafter("b2", tx, ty), clan: 1 } as Colonist;
  colonists.set(other.id, other);
  updateStationWork(other);
  assert.ok(hasStationJob(other.id), "clan 1's batch started");
  for (const [k] of inputs) assert.equal(state.stock[k], 0);
  colonists.delete(other.id); // left the colony
});
const before0 = Object.fromEntries(inputs.map(([k]) => [k, clan0.stock[k]]));
withClan(clan0, () => dropLostStationJobs());
for (const [k, n] of inputs) {
  assert.equal(clan1.stock[k], n, `clan 1's ${k} is back in clan 1's store`);
  assert.equal(clan0.stock[k], before0[k], `clan 0's ${k} is unchanged`);
}
// A batch of a clan that is gone (a new world / load dropped it) is dropped without paying clan 0.
withClan(clan1, () => {
  for (const [k, n] of inputs) state.stock[k] = n;
  const gone = { ...crafter("b3", tx, ty), clan: 1 } as Colonist;
  colonists.set(gone.id, gone);
  updateStationWork(gone);
  assert.ok(hasStationJob(gone.id), "the gone clan's batch started");
  colonists.delete(gone.id);
});
clans.length = 1;
const keep0 = Object.fromEntries(inputs.map(([k]) => [k, clan0.stock[k]]));
withClan(clan0, () => dropLostStationJobs());
assert.ok(!hasStationJob("b3"), "the gone clan's batch is dropped");
for (const [k] of inputs) assert.equal(clan0.stock[k], keep0[k], `clan 0 is not paid the gone clan's ${k}`);
// A live worker at its post keeps its batch.
withClan(clan0, () => {
  for (const [k, n] of inputs) state.stock[k] = n;
  const alive = crafter("b3", tx, ty);
  colonists.set(alive.id, alive);
  updateStationWork(alive);
  dropLostStationJobs();
  assert.ok(hasStationJob(alive.id), "a live worker keeps its batch");
  colonists.delete(alive.id);
  dropLostStationJobs();
});
console.log("PASS a worker who dies or leaves mid-batch: the materials go back to its clan's store");

// ---- C: Make +N and moves from a stale view ----
withClan(clan0, () => {
  restoreProgress(state.clan, { items: {}, unlocked: [] });
  addItem("stoneAxe", 1);
  const make = (recipeId: string, amount: number, at?: number, add = true) =>
    setTradeOrder(hero, { type: "setTradeOrder", tile: T.CarpentersShop, recipeId, mode: "make", amount, at, add });
  const amount = (id: string) => tradeOrders(T.CarpentersShop).find((o) => o.recipeId === id)?.amount;
  // Two quick clicks on Make +1 before the window hears back: 2 on order, not 1.
  make("timberProps", 1);
  make("timberProps", 1);
  assert.equal(amount("timberProps"), 2, "two quick Make +1 clicks order 2");
  // Make +3 on top of a Make 2 of which one batch finished meanwhile (server: 1 left): 4 more, not 5.
  for (const [k, n] of inputs) state.stock[k] = n * 10;
  const w = crafter("c1", tx, ty);
  colonists.set(w.id, w);
  state.instantBuild = true;
  updateStationWork(w);
  assert.equal(amount("timberProps"), 1, "one made, one left");
  make("timberProps", 3);
  assert.equal(amount("timberProps"), 4, "Make +3 adds to what is left on the server");
  // A move from a view that still shows the old amount keeps the server's amount.
  make("pitchfork", 1);
  make("timberProps", 0, 1);
  assert.deepEqual(tradeOrders(T.CarpentersShop).map((o) => [o.recipeId, o.amount]), [["pitchfork", 1], ["timberProps", 4]], "a move keeps the amount");
  // A move of an order that finished meanwhile does not bring it back.
  setTradeOrder(hero, { type: "setTradeOrder", tile: T.CarpentersShop, recipeId: "pitchfork", mode: "auto", amount: 0 });
  make("pitchfork", 0, 0);
  assert.deepEqual(tradeOrders(T.CarpentersShop).map((o) => o.recipeId), ["timberProps"], "a finished order is not brought back by a move");
  // Without `add` (the house panel's Order button): the amount is set, as before.
  make("timberProps", 2, undefined, false);
  assert.equal(amount("timberProps"), 2, "a plain order sets the amount");
  colonists.delete(w.id);
});
console.log("PASS Make +N and moves from a stale view neither lose nor repeat units");
console.log("ALL PASSED");
process.exit(0);
