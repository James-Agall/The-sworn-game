// Battle tactics step 1 (PLAN-local-llm-npcs.md Phase 4b): the code utility picker over pitched / withdraw / rally,
// in-process (no server, no language model: tactics are code and work with the model off).
import assert from "node:assert/strict";
import { TACTIC_LIBRARY } from "./src/groupTactics/index.js";
import { pickTactic } from "./src/groupTactics/picker.js";
import type { TacticView } from "./src/groupTactics/types.js";

const view = (o: Partial<TacticView>): TacticView => ({
  size: 5, peak: 5, losses: 0, ratio: 1, contact: true, morale: 80, raid: true, night: false, rallied: false, homeTiles: 20, difficulty: "normal",
  fast: 0, enemySoldiers: 4, enemyRear: 0, heldChoke: false, ranged: 0, gapTiles: 3, closing: 0, toDawn: Infinity, toDusk: Infinity, used: [], ...o,
});
const pick = (o: Partial<TacticView>) => pickTactic(view(o), TACTIC_LIBRARY);

assert.deepEqual(TACTIC_LIBRARY.map((t) => t.id), ["pitched", "withdraw", "rally", "flank", "pincer", "target_archers", "hold_choke", "feigned_retreat", "ambush", "harass", "night_raid", "hold_breach", "sally", "lure_in", "last_stand"]);
assert.equal(pick({}).id, "pitched", "even fight, no losses: pitched");
assert.deepEqual(pick({}).legal, ["pitched"]);
assert.equal(pick({ ratio: 3, losses: 0.45 }).id, "pitched", "winning clearly: no rally despite losses");
console.log("PASS even or winning: pitched (today's behaviour)");

assert.equal(pick({ ratio: 1.2, losses: 0.5, size: 4 }).id, "rally", "heavy losses, not losing badly: rally");
assert.equal(pick({ ratio: 0.3, losses: 0.4, size: 5, heldChoke: true }).id, "rally", "40% down and outmatched, not yet half: rally first (no choke)");
assert.equal(pick({ ratio: 1.2, losses: 0.5, rallied: true }).id, "pitched", "rallies only once");
assert.equal(pick({ ratio: 1.2, losses: 0.3 }).id, "pitched", "light losses: no rally");
console.log("PASS heavy losses: rally once");

assert.equal(pick({ ratio: 0.2, losses: 0.5, size: 4 }).id, "withdraw", "losing badly: withdraw");
assert.deepEqual(pick({ ratio: 0.2, losses: 0.5, heldChoke: true }).legal, ["withdraw", "rally", "pitched"], "legal list, best first");
assert.equal(pick({ ratio: 0.2, losses: 0.6, rallied: true }).id, "withdraw", "after a rally, still losing: withdraw");
assert.equal(pick({ ratio: 0.6, losses: 0.6, rallied: true, heldChoke: true }).id, "pitched", "odds not bad enough: keep fighting");
assert.equal(pick({ ratio: 0.2, losses: 0.6, raid: false, homeTiles: 2, heldChoke: true }).id, "pitched", "a garrison at home has nowhere to fall back to");
assert.equal(pick({ ratio: 0.2, losses: 0.6, raid: false, homeTiles: 12 }).id, "withdraw", "a garrison drawn out falls back home");
console.log("PASS losing badly: withdraw (raiders off the map, garrisons home)");

assert.equal(pick({ ratio: 0.2, losses: 0.6, contact: false }).id, "pitched", "out of contact nothing but pitched is legal");
assert.equal(pick({ ratio: 1.2, losses: 0.45, difficulty: "easy" }).id, "pitched", "easy leans to pitched");
assert.equal(pick({ ratio: 1.2, losses: 0.45, difficulty: "hard" }).id, "rally", "hard: no bias");
assert.equal(pick({ ratio: 1.2, losses: 0.45, difficulty: "normal" }).id, "rally", "normal: no bias");
console.log("PASS contact and difficulty");

// Step 2: manoeuvres (scores only here; the route / choke checks are in group-tactics-step2-test.mjs).
assert.equal(pick({ size: 8 }).id, "flank", "6+ against a line of 2+: flank");
assert.equal(pick({ size: 5 }).id, "pitched", "too few to split: no flank");
assert.equal(pick({ size: 8, enemySoldiers: 1 }).id, "pitched", "no line to go round");
assert.equal(pick({ size: 12 }).id, "pincer", "a larger force: pincer over flank");
assert.equal(pick({ size: 12, ratio: 0.7, heldChoke: true }).id, "flank", "pincer needs the odds (0.8+); flank does not");
assert.equal(pick({ size: 12, ratio: 0.7, raid: false }).id, "hold_choke", "a garrison outnumbered with a choke at hand: hold it rather than flank");
assert.equal(pick({ size: 12, ratio: 0.7 }).id, "flank", "a raid (the attacker) holds a choke only when clearly outmatched");
assert.equal(pick({ size: 12, fast: 2, enemyRear: 3, enemySoldiers: 6 }).id, "target_archers", "an enemy relying on archers, fast units at hand");
assert.equal(pick({ size: 12, fast: 0, enemyRear: 3, enemySoldiers: 6 }).id, "flank", "no fast units: no run at the archers, and no pincer under their arrows");
assert.equal(pick({ size: 12, fast: 2, enemyRear: 1, enemySoldiers: 6 }).id, "pincer", "too few archers to bother");
assert.equal(pick({ ratio: 0.5 }).id, "hold_choke", "outnumbered (a choke found by the world check): hold it");
assert.equal(pick({ ratio: 0.5, heldChoke: true }).id, "pitched", "a choke is held once");
assert.equal(pick({ ratio: 1.2 }).id, "pitched", "not outnumbered: no choke");
assert.equal(pick({ ratio: 0.2, losses: 0.5, size: 4 }).id, "withdraw", "losing badly: withdraw beats the choke");
// A tactic whose world check fails is passed over for the next best.
const noRoute = pickTactic(view({ size: 12 }), TACTIC_LIBRARY, (t) => (t.id === "pincer" || t.id === "flank" ? null : {}));
// Step 3: an even fight with no way round: the feigned retreat (once), then pitched.
assert.equal(noRoute.id, "feigned_retreat", "no route for the wings or a flank: a feigned retreat");
assert.equal(pickTactic(view({ size: 12, used: ["feigned_retreat"] }), TACTIC_LIBRARY, (t) => (t.id === "pincer" || t.id === "flank" ? null : {})).id, "pitched", "...and after it: pitched");
const flankOnly = pickTactic(view({ size: 12 }), TACTIC_LIBRARY, (t) => (t.id === "pincer" ? null : { ok: true }));
assert.deepEqual([flankOnly.id, flankOnly.params], ["flank", { ok: true }], "pincer blocked: flank, with its parameters");
console.log("PASS step 2: flank, pincer, target the archers, hold the choke");

// Deterministic: the same view always gives the same pick.
for (let i = 0; i < 3; i++) assert.equal(pick({ ratio: 0.45, losses: 0.55, morale: 30 }).id, "withdraw");
console.log("ALL PASS");
