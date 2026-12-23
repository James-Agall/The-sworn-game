// Q3.17: job groups. A 60-villager town, 6 lumberjacks and 4 farmers set as targets: the counts hold after a game day,
// gaps are filled from idle villagers first, lowering a target sends back only group-placed workers. In-process.
import assert from "node:assert/strict";
import { TileType } from "@colony/shared/protocol";
import { colonists, respawnQueue, state } from "./src/state.js";
import { newPerson, processRespawnQueue, spawnColonistForPost } from "./src/colonists.js";
import { handleJobTarget, jobGroupRows, updateWorkAssignments, jobTargetsForSave, restoreWork } from "./src/work.js";

delete process.env.SWORN_ROUNDS;
state.WORLD_TILES_X = 200;
state.WORLD_TILES_Y = 200;
state.tiles = new Uint8Array(200 * 200);
const put = (x: number, y: number, t: TileType) => { state.tiles[y * 200 + x] = t; };
put(50, 50, TileType.TownCenter);
state.townCenters.length = 0;
state.townCenters.push({ x: 50, y: 50, level: 1, hp: 100 });
const villagers: string[] = [];
for (let i = 0; i < 60; i++) {
  const v = spawnColonistForPost(50, 50, "villager");
  v.person = newPerson("start");
  villagers.push(v.id);
}
// Two lumber camps (4 places each) and two barns; the village staffs one place in each.
for (const [x, y, t] of [[10, 10, TileType.LumberjackPost], [20, 10, TileType.LumberjackPost], [10, 30, TileType.BarnPost], [20, 30, TileType.BarnPost]] as const) {
  put(x, y, t);
  respawnQueue.push({ tx: x, ty: y, kind: t === TileType.BarnPost ? "farmer" : "lumberjack", ticksRemaining: 0 });
}
state.cycleTick = 0;
processRespawnQueue();
const player = { clan: 0 } as never;
const row = (w: string) => jobGroupRows(0).find((r) => r.work === w)!;
const second = () => { state.cycleTick += 20; updateWorkAssignments(); processRespawnQueue(); };

assert.deepEqual([row("woodcutting").have, row("farming").have], [2, 2], "the village staffs one place per building");
handleJobTarget(player, { work: "woodcutting", count: 6 });
handleJobTarget(player, { work: "farming", count: 4 });
assert.equal(row("woodcutting").target, 6);
const freeBefore = [...colonists.values()].filter((c) => c.kind === "villager").length;
for (let i = 0; i < 3; i++) second();
assert.deepEqual([row("woodcutting").have, row("farming").have], [6, 4], "gaps are filled within seconds");
const taken = freeBefore - [...colonists.values()].filter((c) => c.kind === "villager").length;
assert.equal(taken, 6, "the 6 new workers came out of the free villagers");
// After a game day nothing drifts.
for (let i = 0; i < 300; i++) second();
assert.deepEqual([row("woodcutting").have, row("farming").have], [6, 4], "counts hold after a day");
console.log("PASS 6 lumberjacks and 4 farmers hold on a 60-villager town");

// Fewer places than the target: the row shows it.
handleJobTarget(player, { work: "woodcutting", count: 12 });
for (let i = 0; i < 6; i++) second();
assert.equal(row("woodcutting").have, 8);
assert.equal(row("woodcutting").places, 8);
assert.ok(row("woodcutting").target! > row("woodcutting").places);
console.log("PASS target above the posts: only 8 posts");

// Lowering it sends back only the people the groups placed.
handleJobTarget(player, { work: "woodcutting", count: 4 });
for (let i = 0; i < 10; i++) second();
assert.equal(row("woodcutting").have, 4);
assert.equal(row("farming").have, 4);
handleJobTarget(player, { work: "woodcutting", count: 0 });
for (let i = 0; i < 10; i++) second();
assert.equal(row("woodcutting").have, 0, "a target of 0 empties the job");
console.log("PASS lowering sends back group-placed workers");

// Saved and restored.
const saved = jobTargetsForSave()!;
assert.deepEqual(saved[0], { woodcutting: 0, farming: 4 });
restoreWork(undefined, JSON.parse(JSON.stringify(saved)));
assert.equal(row("farming").target, 4);
handleJobTarget(player, { work: "farming", count: null });
handleJobTarget(player, { work: "woodcutting", count: null });
assert.equal(jobTargetsForSave(), undefined);
console.log("PASS targets save and clear");
process.exit(0);
