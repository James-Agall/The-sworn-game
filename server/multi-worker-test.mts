// Several workers per work building (2026-12-11): 4 / 6 / 8 places by level, one filled by the village and the rest by
// the player; upgrades speed every worker up; rounds take a free villager first. In-process, on a small made-up map.
import assert from "node:assert/strict";
import { TileType } from "@colony/shared/protocol";
import { BUILDING_LEVEL_WORK_BONUS } from "@colony/shared/progression";
import { addItem } from "./src/items.js";
import { buildingLevel, colonists, respawnQueue, state } from "./src/state.js";
import { newPerson, processRespawnQueue, queueRespawn, releaseToVillage, removeColonistForPost, spawnColonistForPost, staffPost } from "./src/colonists.js";
import { resolveFoodHutPlacement } from "./src/construction.js";
import { assignWorkerTo, buildingPostsInfo, unassignWorker, workPlacesAt } from "./src/work.js";
import { dropStop, roundOf } from "./src/rounds.js";
import { workSpeed } from "./src/progression.js";
import { resourceKey } from "./src/tiles.js";

delete process.env.SWORN_ROUNDS; // rounds on (the runner switches them off by default)
state.WORLD_TILES_X = 200;
state.WORLD_TILES_Y = 200;
state.tiles = new Uint8Array(200 * 200);
const put = (x: number, y: number, t: TileType) => { state.tiles[y * 200 + x] = t; };
put(50, 50, TileType.TownCenter);
state.townCenters.length = 0;
state.townCenters.push({ x: 50, y: 50, level: 1, hp: 100 });
const villagers: string[] = [];
const freeVillager = () => {
  const v = spawnColonistForPost(50, 50, "villager");
  v.person = newPerson("start");
  villagers.push(v.id);
  return v;
};
const at = (x: number, y: number) => [...colonists.values()].filter((c) => c.person && c.kind !== "villager" && roundOf(c).some((s) => s.x === x && s.y === y));
const vacancies = (x: number, y: number) => respawnQueue.filter((q) => q.tx === x && q.ty === y).length;

// A new building takes a free villager first, even when a worker of the same field could add it to their round.
put(10, 10, TileType.LumberjackPost);
put(14, 10, TileType.LumberjackPost);
freeVillager(); freeVillager();
const first = staffPost(10, 10, "lumberjack")!;
assert.ok(first?.person, "the first hut takes a free villager");
const second = staffPost(14, 10, "lumberjack");
assert.ok(second && second.id !== first.id, "the second hut takes the free villager, not a round");
assert.equal(roundOf(first).length, 1);
// Nobody free: now a worker adds the third hut to their round.
put(18, 10, TileType.LumberjackPost);
const third = staffPost(18, 10, "lumberjack");
assert.ok(third && (third.id === first.id || third.id === second!.id), "with nobody free a worker takes it on");
assert.equal(roundOf(colonists.get(third.id)!).length, 2);
assert.equal(at(18, 10).length, 1);
assert.equal(vacancies(18, 10), 0);
console.log("PASS free villager first, then a round");

// Places: 4 / 6 / 8 by level; extra places are filled only by hand.
assert.equal(workPlacesAt(10, 10), 4);
let info = buildingPostsInfo(0, 10, 10)!;
assert.deepEqual([info.workers.length, info.cap, info.open, info.canAssign], [1, 4, 0, true]);
const extras: string[] = [];
for (let i = 0; i < 3; i++) {
  const v = freeVillager();
  assert.equal(assignWorkerTo(0, v.id, 10, 10), "");
  extras.push(v.id);
}
assert.equal(at(10, 10).length, 4);
assert.equal(vacancies(10, 10), 0);
// Full: the worker the village placed gives way to a hand-picked one (as before); then nothing more fits.
const fifth = freeVillager();
assert.equal(assignWorkerTo(0, fifth.id, 10, 10), "");
assert.equal(at(10, 10).length, 4);
assert.ok(at(10, 10).every((c) => c.person!.pinned), "only hand-assigned workers left");
const sixth = freeVillager();
assert.match(assignWorkerTo(0, sixth.id, 10, 10), /4\/4 workers/);
buildingLevel.set(resourceKey(10, 10), 2);
assert.equal(workPlacesAt(10, 10), 6);
assert.equal(assignWorkerTo(0, sixth.id, 10, 10), "");
buildingLevel.set(resourceKey(10, 10), 3);
assert.equal(workPlacesAt(10, 10), 8);
info = buildingPostsInfo(0, 10, 10)!;
assert.deepEqual([info.workers.length, info.cap, info.open], [5, 8, 0]);
console.log("PASS places by level, added by hand");

// A hand-added worker who dies or is removed leaves no vacancy; the last one does.
const extra = colonists.get(extras[0])!;
queueRespawn(extra);
colonists.delete(extra.id);
assert.equal(vacancies(10, 10), 0, "a dead extra worker is not replaced by itself");
assert.equal(unassignWorker(0, extras[1]), "");
assert.equal(vacancies(10, 10), 0, "a removed extra worker is not replaced by itself");
assert.equal(colonists.get(extras[1])?.kind, "villager", "back to the village");
console.log("PASS extra places are not refilled");

// Upgrades: +15% per level for every worker, outside the 1.6 tier + tool clamp.
const w = colonists.get(extras[2])!;
addItem("stoneAxe", 1, 3); // a fine axe: +0.2 tool speed
buildingLevel.set(resourceKey(10, 10), 1);
const base = workSpeed(w);
buildingLevel.set(resourceKey(10, 10), 2);
assert.ok(Math.abs(workSpeed(w) / base - (1 + BUILDING_LEVEL_WORK_BONUS)) < 1e-9, "level 2: +15%");
buildingLevel.set(resourceKey(10, 10), 3);
assert.ok(Math.abs(workSpeed(w) / base - (1 + 2 * BUILDING_LEVEL_WORK_BONUS)) < 1e-9, "level 3: +30%");
// A master woodcutter at level 3: tier 1.5 + tool 0.2 clamps to 1.6, and the +30% still applies on top.
w.person!.xp = { woodcutter: 10000 };
const tier1 = (1 + 0.2);
assert.ok(Math.abs(workSpeed(w) / base - (1.6 / tier1) * 1.3) < 1e-9, "the clamp does not swallow the building bonus");
console.log("PASS upgrades speed every worker");

// An upgrade takes nobody on by itself (a Hunter's Hut used to add a hunter per level).
put(30, 30, TileType.HunterHut);
freeVillager();
staffPost(30, 30, "hunter");
assert.equal(at(30, 30).length, 1);
freeVillager();
resolveFoodHutPlacement(30, 30, TileType.HunterHut, "hunter");
assert.deepEqual([at(30, 30).length, vacancies(30, 30), workPlacesAt(30, 30)], [1, 0, 6]);
console.log("PASS an upgrade adds places, not people");

// Rounds and several workers: taking a station off a round leaves no vacancy while someone else works there.
put(100, 100, TileType.CharcoalBurner); put(104, 100, TileType.Bloomery);
const roundWorker = spawnColonistForPost(100, 100, "artisan");
roundWorker.person = { ...newPerson("start"), round: [{ x: 100, y: 100, k: "artisan", seen: 0 }, { x: 104, y: 100, k: "artisan", seen: 0 }] };
const helper = freeVillager();
assert.equal(assignWorkerTo(0, helper.id, 104, 100), "");
assert.equal(dropStop(roundWorker, 104, 100), "");
assert.deepEqual([vacancies(104, 100), at(104, 100).length], [0, 1]);
// Off their round with nobody else there: the station opens again.
const r2 = spawnColonistForPost(100, 100, "artisan");
r2.person = { ...newPerson("start"), round: [{ x: 100, y: 100, k: "artisan", seen: 0 }, { x: 108, y: 100, k: "artisan", seen: 0 }] };
put(108, 100, TileType.CharcoalBurner);
assert.equal(dropStop(r2, 108, 100), "");
assert.equal(vacancies(108, 100), 1);
console.log("PASS rounds with several workers");
// A queued vacancy is also filled by a free villager before a round worker takes it on.
freeVillager();
state.cycleTick = 0;
processRespawnQueue();
assert.equal(vacancies(108, 100), 0);
assert.ok(at(108, 100).some((c) => c.id !== r2.id && c.postX === 108), "a free villager took the station");
assert.equal(roundOf(colonists.get(r2.id)!).length, 1, "not added to a round");
console.log("PASS vacancies: free villager first");

// Barn: one full-time farmer by itself; the player may add more up to the cap.
put(60, 60, TileType.BarnPost);
freeVillager();
staffPost(60, 60, "farmer");
const f2 = freeVillager();
assert.equal(assignWorkerTo(0, f2.id, 60, 60), "");
assert.deepEqual([at(60, 60).length, buildingPostsInfo(0, 60, 60)!.cap], [2, 4]);
console.log("PASS barn farmers");

// Demolition: every worker goes back to the village.
const ids = at(10, 10).map((c) => c.id);
assert.ok(ids.length >= 3);
removeColonistForPost(10, 10);
for (const id of ids) {
  const c = colonists.get(id);
  assert.ok(c, "still in the colony");
  if (c.postX === 50) assert.equal(c.kind, "villager");
}
assert.equal(vacancies(10, 10), 0);
console.log("PASS demolition releases every worker");

// The last worker of a building leaves its one automatic vacancy.
const lone = at(60, 60);
queueRespawn(lone[0]); releaseToVillage(lone[0]);
assert.equal(vacancies(60, 60), 0, "the other farmer is still there");
queueRespawn(lone[1]); releaseToVillage(lone[1]);
assert.equal(vacancies(60, 60), 1, "the barn waits for a farmer again");
console.log("ALL PASS");
