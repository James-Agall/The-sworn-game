// A camp that has lost much of its garrison lies low and stops swelling the night raid.
import assert from "node:assert/strict";
import { campLiesLow } from "./src/sites.js";
import { mobs } from "./src/state.js";

const ids = Array.from({ length: 10 }, (_, i) => `g${i}`);
for (const id of ids) mobs.set(id, { id } as never);
const camp = { garrison: ids, garrisonMax: 10 } as never;
assert.equal(campLiesLow(camp), false, "a full camp raids");
for (const id of ids.slice(0, 4)) mobs.delete(id);
assert.equal(campLiesLow(camp), false, "six of ten is still enough");
mobs.delete(ids[4]);
assert.equal(campLiesLow(camp), true, "five of ten: it lies low");
console.log("PASS a bloodied camp lies low");
process.exit(0);
