// Q3.7 (QUEUE-2026-12-19.md): stat growth by practice, each point harder than the last. Simulated seconds, in-process,
// no dice: the practice seconds each of +1, +2 and +3 takes rise with each point, the first comes sooner than the old
// flat 3000 s, and old-shape saves (progress up to the old 3000) load without crashing.
import assert from "node:assert/strict";
import { NPC_STATS, flatStats, sanitizeStats } from "@colony/shared/npcStats";
import { practise } from "./src/personStats.js";

const st = flatStats();
const times: number[] = [];
let secs = 0;
for (let gained = 1; gained <= NPC_STATS.GROW_MAX; gained++) {
  const from = secs;
  while ((st.g?.[1] ?? 0) < gained) { practise(st, 1, 1); secs++; assert.ok(secs < 100000, "growth never stops"); }
  times.push(secs - from);
}
console.log("seconds for +1, +2, +3:", times.join(", "));
assert.ok(times[0] < 3000, `first point sooner than the old 3000 s (${times[0]})`);
assert.ok(times[0] < times[1] && times[1] < times[2], `each point takes longer than the last (${times})`);
assert.equal(st.str, 5 + NPC_STATS.GROW_MAX);
practise(st, 1, 1e6);
assert.equal(st.g![1], NPC_STATS.GROW_MAX, "capped at GROW_MAX");

// An old save: 2900 s of progress towards the first point, and one with +1 and 2900 s towards the second.
const old = sanitizeStats({ b: [5, 5, 5], x: [0, 2900, 0] })!;
assert.ok(old.x![1] <= NPC_STATS.GROW_SECONDS, "progress capped to this point's price");
const old2 = sanitizeStats({ b: [5, 5, 5], g: [0, 1, 0], x: [0, 2900, 0] })!;
assert.equal(old2.str, 6);
assert.equal(old2.x![1], 2900);
console.log("PASS stat-growth");
