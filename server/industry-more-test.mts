// In-process test (Q7.8 industry extras): a mine cart and its rails, jewellery, crop rotation, lead roofs.
// `npm test -- industry-more`.
import assert from "node:assert/strict";
import { TileType as T, TILE_SIZE } from "@colony/shared/protocol";
import { CROPS, CropStage, ROTATION_YIELD } from "@colony/shared/zones";
import { MINE_CART_SPEED } from "@colony/shared/industry";
import { addItem, itemCount, takeItem } from "./src/items.js";
import { buildingHp, buildingLevel, clans, colonists, players, sites, state, tileClan } from "./src/state.js";
import { markTileRegistryStale, setTile } from "./src/chunks.js";
import { clanById, withClan } from "./src/clans.js";
import { buildingInfoFor, handleSetTile } from "./src/construction.js";
import { setTradeOrder, updateStationWork } from "./src/progression.js";
import { mineDebug, mineInfo, mineWorkMult } from "./src/mines.js";
import { debugSetCropAt, handleZoneEdit, heroFarmApply, restoreZones, updateZoneWorker, zonesForSave, zonesSnapshotFor } from "./src/zones.js";
import { EVENTS } from "./src/director.js";
import { structureHp } from "./src/combat.js";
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
state.townCenters = [{ x: TCX, y: TCY, level: 3, hp: 1000 } as any];
setTile(TCY * W + TCX, T.TownCenter);
for (const k of Object.keys(state.stock)) (state.stock as any)[k] = 0;
Object.assign(state.stock, { wood: 500, rock: 500, iron: 50, clothes: 10 });
const events: string[] = [];
const hero = {
  id: "hero", profileKey: `more-test-hero-${Math.floor(Math.random() * 1e9)}`, clan: 0, dead: false, hp: 100, x: (TCX + 0.5) * TILE_SIZE, y: (TCY + 3.5) * TILE_SIZE, input: { dx: 0, dy: 0 },
  socket: { readyState: 1, OPEN: 1, send: (m: string) => { const j = JSON.parse(m); if (j.type === "event") events.push(j.text ?? j.message ?? ""); } },
} as unknown as Player;
players.set(hero.id, hero);
const idx = (x: number, y: number) => y * W + x;
const in0 = <X,>(f: () => X): X => withClan(clanById(0), f);
const worker = (id: string, x: number, y: number) => {
  const c = { id, clan: 0, postX: x, postY: y, x: (x + 0.5) * TILE_SIZE, y: (y + 0.5) * TILE_SIZE, person: { xp: {}, name: id } } as unknown as Colonist;
  colonists.set(id, c);
  return c;
};

// 1. Jewellery: a gem is set without being asked; plain gold waits for an order; it goes into the stores as luxury items.
{
  setTile(idx(TCX - 5, TCY), T.LuxuryWorkshop);
  addItem("jewelerTools", 1); addItem("goldDust", 5); addItem("gems", 1);
  const c = worker("Jeweller", TCX - 5, TCY);
  for (let i = 0; i < 40; i++) in0(() => updateStationWork(c));
  assert.equal(itemCount("gems"), 0);
  assert.equal(itemCount("goldDust"), 4, "plain gold is left for the Mint");
  assert.equal(state.stock.luxuryItems, 4, `a gem ring: ${state.stock.luxuryItems}`);
  setTradeOrder(hero, { type: "setTradeOrder", tile: T.LuxuryWorkshop, recipeId: "goldRing", mode: "make", amount: 1 } as any);
  for (let i = 0; i < 40; i++) in0(() => updateStationWork(c));
  assert.equal(itemCount("goldDust"), 2, "one ring of two dust");
  assert.equal(state.stock.luxuryItems, 7);
  assert.equal(itemCount("jewellery"), 0, "kept as luxury items, not twice");
  colonists.delete(c.id);
  console.log("PASS jewellery: a gem set in gold gives 4 luxury items; a gold ring only to order");
}

// 2. The mine cart: made to order by the Carpenter; a shaft of level 2+ works faster, a surface adit does not.
{
  addItem("stoneAxe", 1); addItem("carpenterTools", 1); addItem("mineVent", 1);
  setTile(idx(TCX - 5, TCY - 5), T.CarpentersShop);
  const c = worker("Joiner", TCX - 5, TCY - 5), M = { x: TCX + 6, y: TCY - 5 };
  for (let i = 0; i < 40; i++) in0(() => updateStationWork(c));
  assert.equal(itemCount("mineCart"), 0, "never unasked");
  setTile(idx(M.x, M.y), T.IronMinePost);
  in0(() => mineDebug({ sync: true }));
  in0(() => mineDebug({ tx: M.x, ty: M.y, set: { status: "clear" } }));
  const speed = () => in0(() => mineWorkMult(M.x, M.y));
  assert.equal(speed(), 1);
  setTradeOrder(hero, { type: "setTradeOrder", tile: T.CarpentersShop, recipeId: "mineCart", mode: "make", amount: 1 } as any);
  for (let i = 0; i < 40; i++) in0(() => updateStationWork(c));
  assert.equal(itemCount("mineCart"), 1);
  assert.equal(speed(), 1, "a surface adit needs no rails");
  in0(() => mineDebug({ tx: M.x, ty: M.y, set: { level: 2 } }));
  assert.equal(speed(), MINE_CART_SPEED);
  assert.ok(in0(() => mineInfo(M.x, M.y))!.lines.some((l) => /Mine cart and rails/.test(l)), "the panel says so");
  takeItem("mineCart", 1);
  assert.equal(speed(), 1);
  assert.ok(in0(() => mineInfo(M.x, M.y))!.lines.some((l) => /order one from the Carpenter/.test(l)));
  colonists.delete(c.id);
  console.log("PASS a mine cart to order: a level-2 shaft works x" + MINE_CART_SPEED);
}

// 3. Crop rotation: the same crop again gives what it did, another gives a quarter more; a zone set to rotate changes over
// by itself, for the hero and for the farmers; it is saved.
{
  const F = { x: TCX + 2, y: TCY + 6 }, i = idx(F.x, F.y);
  handleZoneEdit(hero, { type: "zoneEdit", op: "paint", kind: "growing", crop: "wheat", tiles: [F.x, F.y] } as any);
  const zone = () => zonesSnapshotFor(0).zones.find((z) => z.kind === "growing")!;
  assert.ok(zone(), "painted");
  const own = () => { const cs = zonesSnapshotFor(0).crops, k = cs.findIndex((v, n) => n % 2 === 0 && v === i), code = k < 0 ? 0 : cs[k + 1]; return code >> 4 ? CROPS[(code >> 4) - 1] : zone().crop; };
  const round = () => {
    heroFarmApply("sow", i, 0, "wheat");
    const sown = own();
    debugSetCropAt(i, { stage: CropStage.Ripe });
    return { sown, ...heroFarmApply("harvest", i, 0, "wheat")! };
  };
  heroFarmApply("till", i, 0, "wheat");
  const a = round(), b = round();
  assert.equal(a.n, b.n, "wheat after wheat: the same");
  handleZoneEdit(hero, { type: "zoneEdit", op: "setCrop", zoneId: zone().id, crop: "hemp" } as any);
  const h = round();
  handleZoneEdit(hero, { type: "zoneEdit", op: "setCrop", zoneId: zone().id, crop: "wheat" } as any);
  const w = round();
  assert.ok(Math.abs(w.n - a.n * ROTATION_YIELD) < 1e-9, `wheat after hemp: ${w.n} of ${a.n}`);
  handleZoneEdit(hero, { type: "zoneEdit", op: "setRotate", zoneId: zone().id, rotate: true } as any);
  assert.equal(zone().rotate, true);
  const p = round(), w2 = round();
  assert.deepEqual([h.crop, p.sown, p.crop, w2.crop], ["hemp", "peas", "peas", "wheat"]);
  assert.ok(w2.n > a.n);
  console.log(`PASS crop rotation: wheat ${a.n.toFixed(2)}, after another crop ${w.n.toFixed(2)}; a rotating field: ${p.crop}, then ${w2.crop}`);

  // The farmers: harvest wheat, sow peas; a save keeps what was sown and what stood there before.
  heroFarmApply("sow", i, 0, "wheat"); // (peas: wheat stood here)
  assert.equal(own(), "peas");
  const saved = JSON.parse(JSON.stringify(zonesForSave()));
  restoreZones(saved);
  assert.equal(own(), "peas", "the sown crop is saved");
  assert.equal(zone().rotate, true, "the setting is saved");
  debugSetCropAt(i, { stage: CropStage.Ripe });
  const c = worker("Farmer", F.x, F.y), was = itemCount("peas");
  state.stock.grain = 0;
  const work = (done: () => boolean) => { for (let n = 0; n < 4000 && !done(); n++) in0(() => updateZoneWorker(c, 1, 1)); assert.ok(done(), "worked"); };
  work(() => itemCount("peas") > was);
  assert.ok(itemCount("peas") - was >= 2);
  work(() => (zonesSnapshotFor(0).crops[1] & 7) >= CropStage.Sown);
  assert.equal(own(), "wheat", "back to the zone's crop");
  debugSetCropAt(i, { stage: CropStage.Ripe });
  work(() => (zonesSnapshotFor(0).crops[1] & 7) === CropStage.Tilled);
  work(() => (zonesSnapshotFor(0).crops[1] & 7) >= CropStage.Sown);
  assert.equal(own(), "peas", "and on");
  colonists.delete(c.id);
  console.log("PASS the farmers rotate it too; saved and loaded");
}

// 4. Lead roofs: a house's top level takes roof tiles or lead (kept in store); sparks do not catch on it.
{
  const A = { x: TCX + 2, y: TCY + 2 };
  setTile(idx(A.x, A.y), T.BigHouse);
  buildingLevel.set(`${A.x},${A.y}`, 2);
  addItem("bed", 1); addItem("chest", 1); addItem("shelf", 1);
  const up = () => in0(() => handleSetTile(hero, A.x, A.y, T.House, true));
  addItem("lead", 5);
  up();
  assert.equal(state.tiles[idx(A.x, A.y)], T.BigHouse);
  assert.ok(events.some((e) => /4 Roof tiles or 6 Lead/.test(e)), JSON.stringify(events.slice(-3)));
  assert.match(JSON.stringify(in0(() => buildingInfoFor(A.x, A.y, hero))), /4 Roof tiles or 6 Lead/);
  addItem("lead", 1);
  up();
  assert.equal(state.tiles[idx(A.x, A.y)], T.HouseLevel2);
  assert.equal(itemCount("lead"), 6);
  const more = [[2, -3], [4, -3], [-2, -3], [-4, 3], [-4, 5]].map(([dx, dy]) => ({ x: TCX + dx, y: TCY + dy }));
  for (const q of more) setTile(idx(q.x, q.y), T.BigHouse);
  let fires = 0;
  for (let d = 0; d < 60; d++) {
    if (in0(() => EVENTS.fire(d))) fires++;
    for (const q of more) buildingHp.delete(`${q.x},${q.y}`);
  }
  const hp = structureHp(A.x, A.y)!;
  assert.ok(fires > 10, `fires: ${fires}`);
  assert.equal(hp.hp, hp.max, "the leaded house never burned");
  console.log(`PASS a lead roof opens the top level; ${fires} fires, none in it`);
}
console.log("ALL PASS");
process.exit(0);
