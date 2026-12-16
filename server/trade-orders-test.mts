// Crafting window (PLAN-CRAFTING-2026-12-10 step 2): one order list per trade, shared by every workshop of that type.
import assert from "node:assert/strict";
import { addItem, itemCount } from "./src/items.js";
import { colonists, state } from "./src/state.js";
import { TileType as T } from "@colony/shared/protocol";
import {
  hasStationJob, updateStationWork, setTradeOrder, tradeOrders, progressForSave, restoreProgress,
  progressionSnapshot,
} from "./src/progression.js";
import type { Colonist, Player } from "./src/types.js";

const w = 32;
Object.assign(state, { WORLD_TILES_X: w, WORLD_TILES_Y: w, tiles: new Uint16Array(w * w), townCenters: [{ x: 3, y: 3, level: 1 }] });
state.tiles[4 * w + 4] = T.CarpentersShop;
state.tiles[5 * w + 5] = T.CarpentersShop;
state.seasonsOff = true;
Object.assign(state.stock, { wood: 400, rock: 300, iron: 0 });
addItem("stoneAxe", 1);
const me = { clan: 0 } as Player;
const order = (recipeId: string, mode: "make" | "keep" | "auto", amount: number, at?: number) =>
  setTradeOrder(me, { type: "setTradeOrder", tile: T.CarpentersShop, recipeId, mode, amount, at });
const worker = (id: string, x: number, y: number) => ({ id, clan: 0, postX: x, postY: y, person: { xp: {}, name: id } }) as unknown as Colonist;
const a = worker("a", 4, 4), b = worker("b", 5, 5);
colonists.set(a.id, a);
colonists.set(b.id, b);
const making = () => {
  state.cycleTick += 1000; // past the snapshot cache
  return progressionSnapshot().trades!.find((t) => t.tile === T.CarpentersShop)!;
};
const finish = (...cs: Colonist[]) => {
  for (let i = 0; i < 100000 && cs.some((c) => hasStationJob(c.id)); i++) for (const c of cs) if (hasStationJob(c.id)) updateStationWork(c);
};

// Validation: unknown recipe, another trade's recipe, bad amounts and dead players change nothing.
order("bread", "make", 2);
order("nope", "make", 2);
order("timberProps", "make", -1);
setTradeOrder({ clan: 0, dead: true } as Player, { type: "setTradeOrder", tile: T.CarpentersShop, recipeId: "timberProps", mode: "make", amount: 1 });
assert.equal(tradeOrders(T.CarpentersShop).length, 0);
console.log("PASS bad orders are refused");

// Priority: the list is worked top to bottom; `at` reorders; Keep is clamped to the output cap.
order("pitchfork", "make", 1);
order("timberProps", "make", 1);
order("woodenMallet", "keep", 50);
order("timberProps", "make", 1, 0);
assert.deepEqual(tradeOrders(T.CarpentersShop).map((o) => o.recipeId), ["timberProps", "pitchfork", "woodenMallet"]);
assert.equal(tradeOrders(T.CarpentersShop)[2].amount, 1);
console.log("PASS orders keep their place, move with `at` and Keep is capped");

// No over-production: two workshops of the trade share the Make 1 order; the second one does the next thing.
state.instantBuild = false;
updateStationWork(a);
updateStationWork(b);
let info = making();
assert.equal(info.built, 2);
assert.equal(info.crafters, 2);
assert.equal(info.making.length, 2);
assert.equal(tradeOrders(T.CarpentersShop)[0].recipeId, "timberProps");
assert.match(info.orders[0].status, /^Making 1/);
assert.match(info.orders[1].status, /^Making 1/);
finish(a, b);
assert.equal(itemCount("timberProps"), 1);
assert.equal(itemCount("pitchfork"), 1);
assert.deepEqual(tradeOrders(T.CarpentersShop).map((o) => o.recipeId), ["woodenMallet"]);
console.log("PASS two workshops of one trade never make more than a Make order asks");

// A blocked order (no iron for the pump) does not stall the orders below it or auto-crafting.
order("minePump", "make", 1, 0);
order("timberProps", "make", 2);
state.instantBuild = true;
updateStationWork(a);
assert.equal(itemCount("minePump"), 0);
assert.equal(itemCount("woodenMallet"), 1); // the Keep 1 mallet, next in line
updateStationWork(a);
updateStationWork(b);
assert.equal(itemCount("timberProps"), 3);
info = making();
assert.deepEqual(info.orders.map((o) => o.recipeId), ["minePump", "woodenMallet"]);
assert.match(info.orders[0].status, /^Short of iron/);
assert.match(info.orders[1].status, /^Stocked/);
updateStationWork(a);
assert.equal(itemCount("smelterTools"), 1); // auto-crafting: the first ready recipe of the table
assert.equal(itemCount("minePump"), 0);
console.log("PASS a blocked order is skipped; the rest and auto-crafting carry on");

// Save and load keep the list, its order and a Make order's progress.
order("timberProps", "make", 4);
state.instantBuild = true;
updateStationWork(a);
const tp = tradeOrders(T.CarpentersShop).find((o) => o.recipeId === "timberProps");
assert.equal(tp?.done, 1);
const saved = JSON.parse(JSON.stringify(progressForSave(state.clan)));
assert.equal(saved.orders, undefined);
restoreProgress(state.clan, saved);
assert.deepEqual(tradeOrders(T.CarpentersShop).map((o) => [o.recipeId, o.mode, o.amount, o.done]), [
  ["minePump", "make", 1, undefined],
  ["woodenMallet", "keep", 1, undefined],
  ["timberProps", "make", 3, 1],
]);
console.log("PASS trade orders survive save and load");

// Old saves: per-building lists join their trade's list (Make adds up, Keep takes the largest, auto is dropped).
restoreProgress(state.clan, {
  items: {},
  unlocked: [],
  orders: {
    "4,4": [{ recipeId: "timberProps", mode: "make", amount: 2 }, { recipeId: "hoe", mode: "auto", amount: 0 }, { recipeId: "woodenMallet", mode: "keep", amount: 1 }],
    "5,5": [{ recipeId: "timberProps", mode: "make", amount: 3 }, { recipeId: "woodenPlow", mode: "make", amount: 0 }],
    "9,9": [{ recipeId: "timberProps", mode: "make", amount: 7 }],
  },
});
assert.deepEqual(tradeOrders(T.CarpentersShop).map((o) => [o.recipeId, o.mode, o.amount]), [
  ["timberProps", "make", 5],
  ["woodenMallet", "keep", 1],
]);
assert.equal(state.clan.progress.orders, undefined);
assert.equal(progressForSave(state.clan).orders, undefined);
console.log("PASS old per-building orders are carried over into the trade's list");

// A batch left unfinished by a worker who died (or left the trade's post) does not hold the order back for good.
restoreProgress(state.clan, { items: {}, unlocked: [], tradeOrders: { [T.CarpentersShop]: [{ recipeId: "timberProps", mode: "make", amount: 1 }] } });
addItem("stoneAxe", 1);
state.stock.wood = 400;
state.instantBuild = false;
updateStationWork(a);
assert.ok(hasStationJob(a.id));
colonists.delete(a.id);
assert.match(making().orders[0].status, /^Ready/);
updateStationWork(b);
finish(b);
assert.equal(itemCount("timberProps"), 1);
assert.deepEqual(tradeOrders(T.CarpentersShop), []);
console.log("PASS a dead worker's unfinished batch does not stall the order");

// Automatic crafting stops at the lower autoCap; a player order still goes past it.
{
  const props = (await import("@colony/shared/progression")).PROGRESSION.recipes.find((r) => r.id === "timberProps")!;
  assert.ok(props.autoCap! < props.cap!);
  for (const o of [...tradeOrders(T.CarpentersShop)]) order(o.recipeId, "auto", 0);
  addItem("timberProps", props.autoCap! - itemCount("timberProps"));
  const { stationOrdersAt } = await import("./src/progression.js");
  const status = () => stationOrdersAt(4, 4, T.CarpentersShop)!.find((r) => r.recipeId === "timberProps")?.status ?? "";
  assert.match(status(), /^Enough/);
  order("timberProps", "keep", props.autoCap! + 3);
  assert.equal(tradeOrders(T.CarpentersShop)[0].amount, props.autoCap! + 3);
  console.log("PASS automatic crafting stops early; orders go higher");
}
