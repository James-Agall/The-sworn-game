// Q4c.1 boats: on a seeded world the Dock and the Shipyard are refused away from a fit shore and stand on one, a staffed
// yard builds one of each boat to order (its wood, iron and rope used), each boat lies on deep water by its yard, and a
// save keeps them. `npm test -- boats`.
import assert from "node:assert/strict";
import { TileType as T, TICK_RATE, TILE_SIZE } from "@colony/shared/protocol";
import { BOAT_HIRE_DAYS, BOAT_KINDS, BOATS, isBoatWater, type BoatKind } from "@colony/shared/boats";
import { recipeById } from "@colony/shared/progression";
import { WaterDepth } from "@colony/shared/water";
import { clans, colonists, constructionSites, players, sites, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { generateWorld, setWorldSize } from "./src/worldgen.js";
import { WORLDGEN_VERSION } from "./src/worldbase.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadCampTemplates } from "./src/camps.js";
import { handleSetTile } from "./src/construction.js";
import { mooredLine, yardShoreProblem } from "./src/boats.js";
import { handleTownBoat, portOf, stepBoats } from "./src/ports.js";
import { standingTown } from "./src/diplomacy.js";
import { townProblem, townsSnapshot } from "./src/townRecruit.js";
import { addItem, itemCount } from "./src/items.js";
import { progressForSave, restoreProgress, setTradeOrder, updateStationWork } from "./src/progression.js";
import { ownerAt, waterDepth } from "./src/tiles.js";
import { isInSiteGrounds } from "./src/sites.js";
import type { Colonist, Player } from "./src/types.js";

loadBuildingTemplates(); loadSettlementTemplates(); loadCampTemplates();
const log = console.log;
console.log = () => {};
setWorldSize(512);
await generateWorld(4, (fn) => withClan(clans[0], fn), WORLDGEN_VERSION);
console.log = log;
const W = state.WORLD_TILES_X, H = state.WORLD_TILES_Y, at = (x: number, y: number) => state.tiles[y * W + x] as T;
const messages: string[] = [];
const hero = {
  id: "hero", profileKey: "boats-test", clan: 0, dead: false, hp: 100, x: 0, y: 0, input: { dx: 0, dy: 0 },
  socket: { readyState: 1, OPEN: 1, bufferedAmount: 0, send: (m: unknown) => { if (typeof m === "string") messages.push(m); } },
} as unknown as Player;
players.set(hero.id, hero);

withClan(clans[0], () => {
  state.creative = true; state.instantBuild = true; state.seasonsOff = true;
  const free = (x: number, y: number) => at(x, y) === T.Empty && !isInSiteGrounds(x, y) && ownerAt(y * W + x) === 0;
  const find = (ok: (x: number, y: number) => boolean): [number, number] => {
    for (let y = 8; y < H - 8; y++) for (let x = 8; x < W - 8; x++) if (free(x, y) && ok(x, y)) return [x, y];
    throw new Error("no such place on this seed");
  };
  const near = (x: number, y: number, r: number, t: (v: T) => boolean) => { for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (t(at(x + a, y + b))) return true; return false; };
  const wet = (v: T) => v === T.Water || isBoatWater(v);
  const place = (x: number, y: number, t: T) => {
    hero.x = (x + 0.5) * TILE_SIZE; hero.y = (y + 0.5) * TILE_SIZE - TILE_SIZE * 2;
    messages.length = 0;
    handleSetTile(hero, x, y, t);
    return at(x, y) === t;
  };

  // ---- the shore ----
  const inland = find((x, y) => !near(x, y, 6, wet));
  const brook = find((x, y) => near(x, y, 1, (v) => v === T.Water) && !near(x, y, 6, isBoatWater));
  const bigShore = find((x, y) => near(x, y, 1, (v) => v === T.DeepWater || v === T.LakeWater) && !near(x, y, 8, (v) => v === T.SeaWater) && yardShoreProblem(x, y, T.Dock) === "");
  const coast = find((x, y) => near(x, y, 1, (v) => v === T.SeaWater));
  for (const t of [T.Dock, T.Shipyard]) {
    assert.ok(!place(...inland, t), `${T[t]} refused inland`);
    assert.match(messages.join(), /right beside/, `${T[t]} says why`);
    assert.ok(!place(...brook, t), `${T[t]} refused by a brook`);
  }
  assert.ok(!place(...bigShore, T.Shipyard), "a Shipyard is refused on a river or lake shore");
  assert.match(messages.join(), /on the coast/);
  assert.ok(place(...bigShore, T.Dock), `the Dock stands on a big shore: ${messages.join().slice(0, 300)}`);
  assert.ok(place(...coast, T.Shipyard), `the Shipyard stands on the coast: ${messages.join().slice(0, 300)}`);
  assert.equal(constructionSites.size, 0);
  log("PASS the Dock and the Shipyard stand only on a fit shore");

  // ---- the boats ----
  state.creative = false; state.instantBuild = false;
  const tools = () => { addItem("stoneAxe", 1); addItem("carpenterTools", 1); };
  tools();
  const wright = (id: string, [x, y]: [number, number]) => {
    const c = { id, kind: "artisan", hp: 10, maxHp: 10, clan: 0, postX: x, postY: y, x: (x + 0.5) * TILE_SIZE, y: (y + 0.5) * TILE_SIZE, path: [], state: "idle", person: { name: id, homeX: -1, homeY: -1, xp: {} } } as unknown as Colonist;
    colonists.set(id, c);
    return c;
  };
  const yards = { [T.Dock]: { at: bigShore, worker: wright("Hale", bigShore) }, [T.Shipyard]: { at: coast, worker: wright("Wick", coast) } } as Record<number, { at: [number, number]; worker: Colonist }>;
  // Rope is twisted without an order.
  state.stock.cotton = 2; state.stock.wood = 0; state.stock.iron = 0;
  for (let i = 0; i < 3000 && itemCount("rope") < 1; i++) updateStationWork(yards[T.Dock].worker);
  assert.equal(itemCount("rope"), 1, "the Dock twists hemp into rope");
  assert.equal(state.stock.cotton, 0);

  for (const kind of BOAT_KINDS) {
    const r = recipeById(kind)!, yard = yards[r.station as number], [x, y] = yard.at;
    state.stock.wood = r.stock!.wood!; state.stock.iron = r.stock!.iron ?? 0; state.stock.cotton = 0;
    if (itemCount("rope") < r.items!.rope!) addItem("rope", r.items!.rope! - itemCount("rope"));
    const rope = itemCount("rope");
    for (let i = 0; i < 200; i++) updateStationWork(yard.worker);
    assert.equal(itemCount(kind), 0, `no ${kind} without an order`);
    hero.x = (x + 0.5) * TILE_SIZE; hero.y = (y - 1) * TILE_SIZE;
    setTradeOrder(hero, { type: "setTradeOrder", tile: r.station as T, recipeId: kind, mode: "make", amount: 1 });
    for (let i = 0; i < 20000 && itemCount(kind) < 1; i++) updateStationWork(yard.worker);
    assert.equal(itemCount(kind), 1, `one ${kind} is built`);
    assert.deepEqual([state.stock.wood, state.stock.iron, itemCount("rope")], [0, 0, rope - r.items!.rope!], `${kind}: its wood, iron and rope are used`);
    const boat = state.progress.boats!.find((b) => b.kind === kind)!;
    assert.ok(isBoatWater(at(Math.floor(boat.x), Math.floor(boat.y))) && waterDepth(Math.floor(boat.x), Math.floor(boat.y)) === WaterDepth.Deep, `${kind} lies on deep water`);
    assert.ok(Math.hypot(boat.x - x, boat.y - y) <= 9, `${kind} lies by its yard`);
    assert.equal(boat.hp, BOATS[kind].hp);
  }
  assert.equal(new Set(state.progress.boats!.map((b) => `${b.x},${b.y}`)).size, 4, "each boat has its own berth");
  assert.equal(mooredLine(...bigShore), "Moored here: 1 Rowboat, 1 Fishing boat");
  assert.equal(mooredLine(...coast), "Moored here: 1 River barge, 1 Sea ship");
  log("PASS a rowboat, a fishing boat, a river barge and a sea ship are built to order");

  const saved = JSON.parse(JSON.stringify(progressForSave(clans[0]))), had = structuredClone(state.progress.boats);
  restoreProgress(clans[0], saved);
  assert.deepEqual(state.progress.boats, had, "a save keeps the boats");
  restoreProgress(clans[0], { ...saved, boats: [{ id: "x", kind: "raft", x: 1, y: 1, hp: 5 }, 7] } as any);
  assert.equal(state.progress.boats, undefined, "a bad row is dropped");
  log("PASS boats are kept in a save");
});

// ---- Q4c.2 ports: buy and hire ----
withClan(clans[0], () => {
  state.creative = false;
  const towns = [...sites.values()].filter((s) => standingTown(s)), ports = towns.filter((s) => portOf(s));
  log(`${ports.length} of ${towns.length} towns are ports (${ports.filter((s) => portOf(s)!.sea).length} on the sea)`);
  assert.ok(ports.length > 0 && ports.length < towns.length, "some towns are ports, not all");
  const port = ports.find((s) => portOf(s)!.sea) ?? ports[0], dry = towns.find((s) => !portOf(s))!;
  port.sighted = dry.sighted = true;
  const goTo = (s: typeof port) => { hero.x = (s.x0 - 1) * TILE_SIZE; hero.y = (s.y0 - 1) * TILE_SIZE; };
  const deal = (num: number, kind: BoatKind, hire = false) => { messages.length = 0; handleTownBoat(hero, num, kind, hire, townProblem); };
  delete state.progress.boats;
  state.stock.gold = 5000;
  hero.x = hero.y = 0;
  deal(port.num, "rowboat");
  assert.equal(state.progress.boats, undefined, "nobody at its walls: no deal");
  goTo(dry); deal(dry.num, "rowboat");
  assert.equal(state.progress.boats, undefined, "a town inland sells none");

  goTo(port);
  const offers = townsSnapshot(hero).towns.find((t) => t.num === port.num)!.boats!;
  assert.deepEqual([...offers].sort((a, b) => a.price - b.price).map((o) => o.kind), offers.map((o) => o.kind), "the bigger the dearer");
  assert.ok(offers.every((o) => o.hire < o.price && !o.noBuy && !o.noHire), "hiring is cheaper than buying");
  deal(port.num, "rowboat");
  assert.equal(state.stock.gold, 5000 - BOATS.rowboat.price);
  const own = state.progress.boats![0];
  assert.ok(own.kind === "rowboat" && !own.hired && waterDepth(Math.floor(own.x), Math.floor(own.y)) === WaterDepth.Deep, "the bought boat lies in the harbour, for good");

  const big = offers[offers.length - 1], had = state.stock.gold;
  deal(port.num, big.kind, true);
  assert.equal(state.stock.gold, had - big.hire);
  const row = townsSnapshot(hero).boats.find((b) => b.hired)!;
  assert.deepEqual([row.kind, row.hired!.from, row.hired!.days], [big.kind, port.name, BOAT_HIRE_DAYS]);
  assert.equal(itemCount(big.kind), 0, "a hired ship does not count as built");
  restoreProgress(clans[0], JSON.parse(JSON.stringify(progressForSave(clans[0]))));
  const end = state.progress.boats!.find((b) => b.hired)!.hired!.until;
  const at0 = state.cycleTick;
  const until = (t: number) => { state.cycleTick = Math.ceil(t / TICK_RATE) * TICK_RATE; stepBoats(); };
  until(end - 2 * TICK_RATE);
  assert.equal(state.progress.boats!.length, 2, "it stays while its time runs");
  until(end);
  assert.deepEqual(state.progress.boats!.map((b) => b.kind), ["rowboat"], "the hired ship goes back, the bought boat stays");
  state.cycleTick = at0;
  state.stock.gold = 1;
  deal(port.num, "rowboat");
  assert.equal(state.progress.boats!.length, 1);
  assert.match(messages.join(), /Needs 40 gold/);
  log("PASS a port sells boats and hires out ships that go back when their time is up");
});
process.exit(0);
