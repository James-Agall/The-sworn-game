// A villager with news runs up to the hero and tells them (server/src/runners.ts).
import assert from "node:assert/strict";
import { TILE_SIZE } from "@colony/shared/protocol";
import { players, state } from "./src/state.js";
import type { Player } from "./src/types.js";
import { RUN_PAUSE_TICKS, newsStep, resetRunners, updateRunners } from "./src/runners.js";
import { addTiding, restoreTidings, tidingJournalEntries } from "./src/tidings.js";
import { makeVillage } from "./talk-multi-lib.mjs";

const village = makeVillage();
restoreTidings(); resetRunners();
state.cycleTick = 20;
const edda = village.get("Edda")!;
const p = { id: "p", profileKey: "hero", x: edda.x + 8 * TILE_SIZE, y: edda.y + 4 * TILE_SIZE, ws: { readyState: 0, send() {} }, socket: { readyState: 0, send() {} } } as unknown as Player;
players.set(p.id, p);
addTiding(0, "death", "death:z", "Wat was killed.", { x: edda.x / TILE_SIZE, y: edda.y / TILE_SIZE });

updateRunners();
const runner = [...village.values()].find((c) => newsStep(c, 0));
assert.ok(runner, "someone sets off");
for (let i = 0; i < 2000 && newsStep(runner!, 0.05); i++);
assert.ok(Math.hypot(runner!.x - p.x, runner!.y - p.y) <= 2.5 * TILE_SIZE, "they reach the hero");
assert.equal(tidingJournalEntries(p).length, 1);
console.log("PASS runs up and tells");

updateRunners();
assert.equal([...village.values()].some((c) => newsStep(c, 0)), false, "the same news is not brought twice");
addTiding(0, "death", "death:y", "Ann was killed.", { x: edda.x / TILE_SIZE, y: edda.y / TILE_SIZE });
updateRunners();
assert.equal([...village.values()].some((c) => newsStep(c, 0)), false, "a pause between runners");
state.cycleTick += RUN_PAUSE_TICKS;
updateRunners();
assert.equal([...village.values()].some((c) => newsStep(c, 0)), true);
console.log("PASS pacing");
console.log("ALL PASS");
