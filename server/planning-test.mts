// F1: strategy mode stops the day for a player alone, Play lets it run, leaving it starts it again; co-op never stops.
import assert from "node:assert/strict";
import { checkPlanning, planPaused, planning, setPlanning } from "./src/planning.js";
import { players, state } from "./src/state.js";
import type { Player } from "./src/types.js";

const who = (id: string) => ({ id }) as unknown as Player;
const a = who("a"), b = who("b");
players.clear();
players.set("a", a);
state.isPaused = false;
assert(planning.on);

setPlanning(a, true);
assert(state.isPaused && planPaused() && state.pausedBy === "a", "strategy mode opened alone: the day waits");
setPlanning(a, false);
assert(!state.isPaused && !planPaused(), "closed: it runs again");

// Play while planning (index.ts "pause" clears planPause), then leaving changes nothing.
setPlanning(a, true);
state.planPause = false;
state.isPaused = false;
setPlanning(a, false);
assert(!state.isPaused, "Play keeps it running");

// A pause the player chose stays when strategy mode closes.
state.isPaused = true;
setPlanning(a, true);
setPlanning(a, false);
assert(state.isPaused, "the player's own pause stands");
state.isPaused = false;

// Co-op: no stop, and a stop ends when somebody joins.
players.set("b", b);
setPlanning(a, true);
assert(!state.isPaused, "two players: the day runs on");
players.delete("b");
setPlanning(a, true);
assert(state.isPaused);
players.set("b", b);
checkPlanning();
assert(!state.isPaused, "a second player joining ends the planning pause");
console.log("planning-test: all passed");
process.exit(0);
