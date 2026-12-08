// Rounds: one worker covering several stations of a field (server/src/rounds.ts), on a small made-up map.
import assert from "node:assert/strict";
import { TileType } from "@colony/shared/protocol";
import { colonists, respawnQueue, state } from "./src/state.js";
import { queueRespawn, releaseToVillage, removeColonistForPost, spawnColonistForPost, staffPost } from "./src/colonists.js";
import { MIN_STAY_TICKS, MAX_STAY_TICKS, STREAK_DAYS, pickStop, roundsDawn, roundOf, roundRoleLabel, tryJoinRound, coveredBy, switchStation, giveUpStation, addStop, dropStop, addableStops } from "./src/rounds.js";
import { newPerson } from "./src/colonists.js";

delete process.env.SWORN_ROUNDS;
state.WORLD_TILES_X = 200;
state.WORLD_TILES_Y = 200;
state.tiles = new Uint8Array(200 * 200);
const put = (x: number, y: number, t: TileType) => { state.tiles[y * 200 + x] = t; };
put(10, 10, TileType.CharcoalBurner); put(14, 10, TileType.Bloomery); put(18, 10, TileType.Blacksmith);
put(22, 10, TileType.StampMill); put(90, 90, TileType.Bloomery); put(30, 30, TileType.Bakery);

const smith = spawnColonistForPost(10, 10, "artisan");
smith.person = newPerson("start");
const id = smith.id;
const people = () => [...colonists.values()].filter((c) => c.person).length;

assert.equal(staffPost(14, 10, "artisan")?.id, id, "the burner takes the bloomery on");
assert.equal(staffPost(18, 10, "artisan")?.id, id);
assert.equal(people(), 1);
assert.equal(coveredBy(18, 10)?.id, id);
assert.match(roundRoleLabel(colonists.get(id)!)!, /^Metalworker \(/);
assert.equal(tryJoinRound(22, 10, "artisan"), undefined, "three stations is the most");
assert.equal(tryJoinRound(90, 90, "artisan"), undefined, "too far");
assert.equal(tryJoinRound(30, 30, "artisan"), undefined, "another field");
console.log("PASS joining a round");

// Moving keeps the person, their round and part-done work.
let c = colonists.get(id)!;
const person = c.person;
c.chopTicksRemaining = 7;
c = switchStation(c, c.person!.round![1]);
assert.deepEqual([c.id, c.postX, c.person === person, roundOf(c).length], [id, 14, true, 3]);
c = switchStation(c, c.person!.round![0]);
assert.equal(c.chopTicksRemaining, 7);
console.log("PASS switching stations");

// Choosing where to be.
const stops = [{ seen: 0 }, { seen: 5 }, { seen: 1 }];
assert.equal(pickStop(stops, 0, [1, 4, 1], 0), 0, "not the moment they arrive");
assert.equal(pickStop(stops, 0, [1, 4, 1], MIN_STAY_TICKS), 1, "an order pulls them over");
assert.equal(pickStop(stops, 0, [0, 1, 1], 0), 2, "nothing here: longest-neglected first");
assert.equal(pickStop(stops, 0, [1, 1, 1], MIN_STAY_TICKS), 0);
assert.equal(pickStop(stops, 0, [1, 1, 1], MAX_STAY_TICKS), 2, "everyone gets a turn");
assert.equal(pickStop(stops, 0, [0, 0, 0], MAX_STAY_TICKS), 0);
console.log("PASS choosing");

// Demolishing the station they stand at moves them on instead of sending them home.
removeColonistForPost(10, 10);
c = colonists.get(id)!;
assert.deepEqual([c.kind, c.postX, roundOf(c).length], ["artisan", 14, 2]);
console.log("PASS demolition");

// Death or leaving opens every station again.
respawnQueue.length = 0;
queueRespawn(c);
releaseToVillage(c);
assert.deepEqual(respawnQueue.map((q) => q.tx).sort((a, b) => a - b), [14, 18]);
console.log("PASS leaving");

// Two swamped days are counted.
const worker = spawnColonistForPost(14, 10, "artisan");
worker.person = { ...newPerson("start"), round: [{ x: 14, y: 10, k: "artisan", seen: 0 }, { x: 18, y: 10, k: "artisan", seen: 0 }] };
for (let d = 0; d < STREAK_DAYS; d++) { Object.assign(worker.person, { samples: 10, pressed: 9 }); roundsDawn(); }
assert.equal(worker.person.swamped, STREAK_DAYS);
console.log("PASS workload");
// A station given up by hand: they move on, and keep working the rest.
worker.person.round!.push({ x: 22, y: 10, k: "artisan", seen: 0 });
put(18, 10, TileType.Blacksmith);
assert.equal(giveUpStation(worker, 14, 10), true);
const moved = colonists.get(worker.id)!;
assert.deepEqual([moved.postX, roundOf(moved).length], [18, 2]);
console.log("PASS giving up a station");

// Demolishing a levied worker's home station sends them home to another one.
moved.callUp = { kind: "artisan", postX: moved.postX, postY: moved.postY } as typeof moved.callUp;
removeColonistForPost(18, 10);
assert.deepEqual([moved.callUp!.postX, moved.person!.round], [22, undefined]);
console.log("PASS levied home");
// Hand-picking stations.
respawnQueue.length = 0;
colonists.clear();
put(10, 10, TileType.CharcoalBurner); put(14, 10, TileType.Bloomery); put(18, 10, TileType.Blacksmith);
const hand = spawnColonistForPost(10, 10, "artisan");
hand.person = newPerson("start");
respawnQueue.push({ tx: 14, ty: 10, kind: "artisan", ticksRemaining: 0 });
assert.deepEqual(addableStops(hand).map((s) => s.x), [14]);
assert.equal(addStop(hand, 14, 10), "");
assert.deepEqual([roundOf(hand).length, respawnQueue.length], [2, 0]);
assert.equal(dropStop(hand, 14, 10), "");
const after = colonists.get(hand.id)!;
assert.deepEqual([roundOf(after).length, respawnQueue.map((q) => q.tx)], [1, [14]]);
assert.match(dropStop(after, 10, 10), /only station/);
console.log("PASS hand-picking stations");
console.log("ALL PASS");
