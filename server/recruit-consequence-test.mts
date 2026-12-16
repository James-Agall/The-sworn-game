import assert from "node:assert/strict";
import { siteGateWelcomes } from "./src/siteLookup.js";
import type { SiteState, Mob } from "./src/types.js";
import { clans, mobs, sites, state } from "./src/state.js";
import { favourDue, reinforcementCall, TRADER_EVERY_DAYS, SETTLER_EVERY_DAYS } from "./src/consequences.js";


// Favours are occasional and staggered between towns.
const days = Array.from({ length: 70 }, (_, d) => favourDue(3, d));
assert.equal(days.filter((x) => x.trader).length, 70 / TRADER_EVERY_DAYS);
assert.equal(days.filter((x) => x.settler).length, 70 / SETTLER_EVERY_DAYS);
console.log("PASS favour schedule");

// A thinned fort calls on the nearest strong fort of its own side only.
const fort = (id: string, faction: string, x: number, living: number, max = 8): SiteState => {
  const garrison = Array.from({ length: living }, (_, i) => `${id}-${i}`);
  for (const g of garrison) mobs.set(g, { id: g } as Mob);
  return { id, name: id, faction, keepX: x, keepY: 0, garrison, garrisonMax: max } as unknown as SiteState;
};
const weak = fort("weak", "bandit", 0, 2), orc = fort("orc", "orc", 5, 8), far = fort("far", "bandit", 500, 8), near = fort("near", "bandit", 60, 7), thin = fort("thin", "bandit", 10, 4);
const call = reinforcementCall([weak, orc, far, near, thin]);
assert.deepEqual([call?.weak.id, call?.donor.id], ["weak", "near"]);
assert.equal(reinforcementCall([weak, orc, far, thin]), null, "nobody able to help");
assert.equal(reinforcementCall([near, far]), null, "nobody in need");
console.log("PASS reinforcement choice");

// A neutral town's gate opens by day, and stays shut once it is hostile to you.
sites.set("town", { id: "town", num: 999, faction: "human" } as unknown as SiteState);
state.cycleTick = 1;
assert.equal(siteGateWelcomes(999), true, "welcome by day");
clans[0].relations[999] = -80;
assert.equal(siteGateWelcomes(999), false, "shut when hostile");
clans[0].relations[999] = -20;
assert.equal(siteGateWelcomes(999), true, "merely wary: still open, so you can mend things");
console.log("PASS gate");
console.log("ALL PASS");
