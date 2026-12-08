// Battle tactics step 1 (PLAN-local-llm-npcs.md Phase 4b): the code utility picker over pitched / withdraw / rally,
// in-process (no server, no language model: tactics are code and work with the model off).
import assert from "node:assert/strict";
import { TACTIC_LIBRARY } from "./src/groupTactics/index.js";
import { pickTactic } from "./src/groupTactics/picker.js";
import type { TacticView } from "./src/groupTactics/types.js";

const view = (o: Partial<TacticView>): TacticView => ({
  size: 8, peak: 8, losses: 0, ratio: 1, contact: true, morale: 80, raid: true, night: false, rallied: false, homeTiles: 20, difficulty: "normal", ...o,
});
const pick = (o: Partial<TacticView>) => pickTactic(view(o), TACTIC_LIBRARY);

assert.deepEqual(TACTIC_LIBRARY.map((t) => t.id), ["pitched", "withdraw", "rally"]);
assert.equal(pick({}).id, "pitched", "even fight, no losses: pitched");
assert.deepEqual(pick({}).legal, ["pitched"]);
assert.equal(pick({ ratio: 3, losses: 0.45 }).id, "pitched", "winning clearly: no rally despite losses");
console.log("PASS even or winning: pitched (today's behaviour)");

assert.equal(pick({ ratio: 1.2, losses: 0.5, size: 4 }).id, "rally", "heavy losses, not losing badly: rally");
assert.equal(pick({ ratio: 0.3, losses: 0.4, size: 5 }).id, "rally", "40% down and outmatched, not yet half: rally first");
assert.equal(pick({ ratio: 1.2, losses: 0.5, rallied: true }).id, "pitched", "rallies only once");
assert.equal(pick({ ratio: 1.2, losses: 0.3 }).id, "pitched", "light losses: no rally");
console.log("PASS heavy losses: rally once");

assert.equal(pick({ ratio: 0.2, losses: 0.5, size: 4 }).id, "withdraw", "losing badly: withdraw");
assert.deepEqual(pick({ ratio: 0.2, losses: 0.5 }).legal, ["pitched", "withdraw", "rally"]);
assert.equal(pick({ ratio: 0.2, losses: 0.6, rallied: true }).id, "withdraw", "after a rally, still losing: withdraw");
assert.equal(pick({ ratio: 0.6, losses: 0.6, rallied: true }).id, "pitched", "odds not bad enough: keep fighting");
assert.equal(pick({ ratio: 0.2, losses: 0.6, raid: false, homeTiles: 2 }).id, "pitched", "a garrison at home has nowhere to fall back to");
assert.equal(pick({ ratio: 0.2, losses: 0.6, raid: false, homeTiles: 12 }).id, "withdraw", "a garrison drawn out falls back home");
console.log("PASS losing badly: withdraw (raiders off the map, garrisons home)");

assert.equal(pick({ ratio: 0.2, losses: 0.6, contact: false }).id, "pitched", "out of contact nothing but pitched is legal");
assert.equal(pick({ ratio: 1.2, losses: 0.45, difficulty: "easy" }).id, "pitched", "easy leans to pitched");
assert.equal(pick({ ratio: 1.2, losses: 0.45, difficulty: "hard" }).id, "rally", "hard: no bias");
assert.equal(pick({ ratio: 1.2, losses: 0.45, difficulty: "normal" }).id, "rally", "normal: no bias");
console.log("PASS contact and difficulty");

// Deterministic: the same view always gives the same pick.
for (let i = 0; i < 3; i++) assert.equal(pick({ ratio: 0.45, losses: 0.55, morale: 30 }).id, "withdraw");
console.log("ALL PASS");
