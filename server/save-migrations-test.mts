// Q5.1: old saves are upgraded in memory step by step, not refused; too-old, newer and broken ones give a clear message.
import assert from "node:assert/strict";
import { MIGRATIONS, migrateSave, type MigrationStep } from "./src/saveMigrations.js";
import { SAVE_VERSION } from "./src/constants.js";

const mk = (version: number) => ({ version, state: { colonists: [{ name: "Edda" }] } }) as any;

// The real chain: a current-version file passes untouched, and every registered step starts at a version below the target.
const cur = mk(SAVE_VERSION);
assert.equal(migrateSave(cur, SAVE_VERSION), null);
assert.equal(cur.version, SAVE_VERSION);
for (const k of Object.keys(MIGRATIONS)) assert.ok(Number(k) < SAVE_VERSION, `step ${k} is beyond SAVE_VERSION`);
for (let v = 1; v < SAVE_VERSION; v++) assert.ok(MIGRATIONS[v], `missing migration step ${v} -> ${v + 1}`);

// A synthetic 1 -> 4 chain runs in order and edits the file.
const order: number[] = [];
const steps: Record<number, MigrationStep> = {
  1: (f) => { order.push(1); f.state.colonists.forEach((c: any) => (c.title = "villager")); },
  2: (f) => { order.push(2); f.state.colonists.forEach((c: any) => (c.title += "!")); },
  3: (f) => { order.push(3); (f.state as any).extra = true; },
};
const old = mk(1);
assert.equal(migrateSave(old, 4, steps), null);
assert.deepEqual(order, [1, 2, 3]);
assert.equal(old.version, 4);
assert.equal(old.state.colonists[0].title, "villager!");
assert.equal(old.state.extra, true);

// A mid-chain file only runs the later steps.
order.length = 0;
assert.equal(migrateSave(mk(3), 4, steps), null);
assert.deepEqual(order, [3]);

// Failure cases keep a message and never claim success.
assert.match(migrateSave(mk(5), 4, steps)!, /newer than this game/);
assert.match(migrateSave(mk(0), 4, steps)!, /not supported/);
assert.match(migrateSave(mk(undefined as any), 4, steps)!, /not supported/);
assert.match(migrateSave(mk(1), 3, { 2: () => {} })!, /no upgrade step from version 1/);
const boom = mk(1);
assert.match(migrateSave(boom, 2, { 1: () => { throw new Error("bad"); } })!, /could not be upgraded.*bad/);
assert.equal(boom.version, 1);
console.log("Save migration checks passed.");
