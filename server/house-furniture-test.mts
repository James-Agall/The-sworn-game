// In-process test (PLAN-CRAFTING-2026-12-10 step 4): house upgrades use up furniture the Carpenter makes to order; the
// building panel lists what is missing (with the Carpenter's state), the pieces stand inside the upgraded house and are
// saved; houses upgraded before this keep their interior; unlock-all / creative need none. `npm test -- house-furniture`.
import assert from "node:assert/strict";
import { TileType as T, TILE_SIZE } from "@colony/shared/protocol";
import { HOUSE_UPGRADE_FURNITURE } from "@colony/shared/progression";
import { addItem, itemCount } from "./src/items.js";
import { clans, colonists, houseFurniture, players, sites, state, tileClan } from "./src/state.js";
import { markTileRegistryStale, setTile } from "./src/chunks.js";
import { clanById, withClan } from "./src/clans.js";
import { buildingInfoFor, handleSetTile } from "./src/construction.js";
import { setTradeOrder, tradeOrders, updateStationWork, hasStationJob } from "./src/progression.js";
import { upgradeFurnitureProps } from "./src/interiors.js";
import { applyWorld, snapshotWorld } from "./src/saves.js";
import type { Colonist, Player } from "./src/types.js";

const W = 64, H = 64, TCX = 30, TCY = 30;
state.WORLD_TILES_X = W; state.WORLD_TILES_Y = H; state.worldWidth = W * TILE_SIZE; state.worldHeight = H * TILE_SIZE;
state.tiles = new Uint8Array(W * H) as any; state.biomes = new Uint8Array(W * H);
state.cellHead = new Int32Array(W * H).fill(-1); state.cellNext = new Int32Array(64);
state.siteGrounds = new Uint8Array(W * H); state.routeCost = new Float64Array(W * H);
state.explored = new Uint8Array(W * H); state.pendingExplored = [];
state.seasonsOff = true; state.instantBuild = true; state.testUnlockAll = false; state.creative = false;
colonists.clear(); players.clear(); sites.clear(); tileClan.clear(); clans.length = 1;
markTileRegistryStale();
state.townCenters = [{ x: TCX, y: TCY, level: 1, hp: 1000 } as any];
setTile(TCY * W + TCX, T.TownCenter);
for (const k of Object.keys(state.stock)) (state.stock as any)[k] = 0;
Object.assign(state.stock, { wood: 500, rock: 500, clothes: 10 });
addItem("stoneAxe", 1);
const events: string[] = [];
const hero = {
  id: "hero", profileKey: `furn-test-hero-${Math.floor(Math.random() * 1e9)}`, clan: 0, dead: false, hp: 100, x: (TCX + 0.5) * TILE_SIZE, y: (TCY + 3.5) * TILE_SIZE, input: { dx: 0, dy: 0 },
  socket: { readyState: 1, OPEN: 1, send: (m: string) => { const j = JSON.parse(m); if (j.type === "event") events.push(j.text ?? j.message ?? ""); } },
} as unknown as Player;
players.set(hero.id, hero);
const at = (x: number, y: number) => state.tiles[y * W + x];
const info = (x: number, y: number) => withClan(clanById(0), () => buildingInfoFor(x, y, hero))!;
const upgrade = (x: number, y: number) => withClan(clanById(0), () => handleSetTile(hero, x, y, T.House, true));

const A = { x: TCX + 2, y: TCY + 2 };
setTile(A.y * W + A.x, T.House);

// 1. No furniture: the upgrade is refused with a clear message; the panel lists the pieces and says there is no Carpenter.
upgrade(A.x, A.y);
assert.equal(at(A.x, A.y), T.House);
assert.ok(events.some((e) => /Level 2 house needs furniture: 2 Bed, 1 Table, 2 Chair/.test(e)), `refusal message: ${JSON.stringify(events)}`);
let up = info(A.x, A.y).upgrade!;
assert.equal(up.enabled, false);
assert.match(up.reason, /Missing furniture/);
assert.match(up.cost, /Lv2: .*10 wood.*\+ 2 Bed, 1 Table, 2 Chair/);
assert.deepEqual(up.furniture!.map((r) => [r.item, r.need, r.have, r.ordered]), [["bed", 2, 0, 0], ["table", 1, 0, 0], ["chair", 2, 0, 0]]);
assert.match(up.furnitureNote!, /No Carpenter's Shop yet/);
console.log("PASS no furniture: refused, the panel lists 2 beds, a table, 2 chairs and says there is no Carpenter");

// 2. A Carpenter's Shop with nobody posted, then the panel's Order button (a Make order on the Carpenter's list).
const C = { x: TCX - 4, y: TCY - 4 };
setTile(C.y * W + C.x, T.CarpentersShop);
assert.match(info(A.x, A.y).upgrade!.furnitureNote!, /No Carpenter posted/);
setTradeOrder(hero, { type: "setTradeOrder", tile: T.CarpentersShop, recipeId: "bed", mode: "make", amount: 2 });
assert.deepEqual(tradeOrders(T.CarpentersShop).map((o) => [o.recipeId, o.mode, o.amount]), [["bed", "make", 2]]);
assert.equal(info(A.x, A.y).upgrade!.furniture![0].ordered, 2);
console.log("PASS ordering from the panel puts a Make order on the Carpenter's list");

// 3. A carpenter makes the ordered beds; furniture without an order is never auto-crafted.
const carpenter = { id: "carp", clan: 0, postX: C.x, postY: C.y, person: { xp: {}, name: "Joiner" } } as unknown as Colonist;
colonists.set(carpenter.id, carpenter);
assert.equal(info(A.x, A.y).upgrade!.furnitureNote, "");
for (let i = 0; i < 400; i++) withClan(clanById(0), () => updateStationWork(carpenter));
while (hasStationJob(carpenter.id)) withClan(clanById(0), () => updateStationWork(carpenter));
assert.equal(itemCount("bed"), 2);
assert.equal(itemCount("table") + itemCount("chair") + itemCount("chest") + itemCount("shelf"), 0, "no furniture made without an order");
assert.equal(tradeOrders(T.CarpentersShop).length, 0, "the finished Make order leaves the list");
console.log("PASS the carpenter makes the 2 ordered beds and no other furniture");
colonists.delete(carpenter.id);

// 4. With the furniture in store the upgrade goes through and uses it up (10 wood + 10 rock); it stands in the house.
addItem("table", 1); addItem("chair", 2);
let wood = state.stock.wood, rock = state.stock.rock;
upgrade(A.x, A.y);
assert.equal(at(A.x, A.y), T.BigHouse);
assert.deepEqual([itemCount("bed"), itemCount("table"), itemCount("chair")], [0, 0, 0]);
assert.deepEqual([wood - state.stock.wood, rock - state.stock.rock], [10, 10]);
assert.deepEqual(houseFurniture.get(`${A.x},${A.y}`), ["bed", "bed", "table", "chair", "chair"]);
assert.deepEqual(upgradeFurnitureProps(A.x, A.y).sort(), ["bed", "bed", "chair", "chair", "table"]);
console.log("PASS level 2: furniture and 10 wood + 10 rock used up; 2 beds, a table and 2 chairs stand in the house");

// 5. Level 3: a bed, a chest and a shelf (plus 40 wood, 20 rock, 2 clothes and the 4 roof tiles kept in store).
addItem("roofTiles", 4);
assert.deepEqual(info(A.x, A.y).upgrade!.furniture!.map((r) => r.item), Object.keys(HOUSE_UPGRADE_FURNITURE[1]));
upgrade(A.x, A.y);
assert.equal(at(A.x, A.y), T.BigHouse);
addItem("bed", 1); addItem("chest", 1); addItem("shelf", 1);
wood = state.stock.wood; rock = state.stock.rock; const clothes = state.stock.clothes;
upgrade(A.x, A.y);
assert.equal(at(A.x, A.y), T.HouseLevel2);
assert.deepEqual([itemCount("bed"), itemCount("chest"), itemCount("shelf"), itemCount("roofTiles")], [0, 0, 0, 4]);
assert.deepEqual([wood - state.stock.wood, rock - state.stock.rock, clothes - state.stock.clothes], [40, 20, 2]);
assert.equal(upgradeFurnitureProps(A.x, A.y).length, 8);
console.log("PASS level 3: a bed, a chest and a shelf used up; 8 pieces stand in the house");

// 6. Saved and loaded.
const saved = JSON.parse(JSON.stringify(snapshotWorld()));
assert.deepEqual(saved.houseFurniture, [[`${A.x},${A.y}`, ["bed", "bed", "table", "chair", "chair", "bed", "chest", "shelf"]]]);
houseFurniture.clear();
applyWorld(saved);
assert.equal(houseFurniture.get(`${A.x},${A.y}`)?.length, 8);
console.log("PASS the house's furniture is saved and loaded");

// 7. A house upgraded before this (an old save: no entry) keeps its interior; a new house starts bare.
const B = { x: TCX + 4, y: TCY + 2 };
setTile(B.y * W + B.x, T.BigHouse);
assert.deepEqual(upgradeFurnitureProps(B.x, B.y), []);
assert.equal(houseFurniture.has(`${B.x},${B.y}`), false);
console.log("PASS an already-upgraded house keeps its interior");

// 8. Unlock-all (older suites) and creative need no furniture.
const D = { x: TCX + 6, y: TCY + 2 };
setTile(D.y * W + D.x, T.House);
state.testUnlockAll = true;
upgrade(D.x, D.y);
assert.equal(at(D.x, D.y), T.BigHouse);
assert.equal(info(D.x, D.y).upgrade!.furniture, undefined);
state.testUnlockAll = false;
console.log("PASS unlock-all upgrades without furniture");
console.log("ALL PASS house-furniture");
