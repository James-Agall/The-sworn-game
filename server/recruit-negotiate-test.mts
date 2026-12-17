import assert from "node:assert/strict";
import { ARGUMENTS, classifyArgument, MAX_EXCHANGES_PER_DAY, offerValue, type Candidate } from "@colony/shared/recruit";
import { tavernCandidates, POOL_SIZE } from "./src/recruit/candidates.js";
import { startNegotiation, takeTurn, minPrice } from "./src/recruit/negotiate.js";

// Candidates are deterministic, per tavern and refresh period, and differ between worlds.
const a = tavernCandidates(7, "t1", 0), b = tavernCandidates(7, "t1", 3), c = tavernCandidates(7, "t1", 4), d = tavernCandidates(8, "t1", 0);
assert.equal(a.length, POOL_SIZE); assert.deepEqual(a, b, "same refresh period, same people");
assert.notDeepEqual(a.map(x => x.id), c.map(x => x.id)); assert.notDeepEqual(a.map(x => x.name + x.traits.greed), d.map(x => x.name + x.traits.greed));
assert.deepEqual(tavernCandidates(7, "t1", 0, new Set([a[0].id])).map(x => x.id), a.slice(1).map(x => x.id), "a hired candidate leaves the pool");
console.log("PASS candidates");

const who = (over: Partial<Candidate> = {}): Candidate => ({ ...a[0], wage: undefined, asking: 100, traits: { greed: 50, loyalty: 50, faith: 50, fear: 30, ambition: 50, kinship: 50 }, want: "glory", ...over });
// Spamming one argument gets worse, not better.
{ const p = who(), n = startNegotiation(p, "p1", 1); const first = takeTurn(p, n, "glory", null, 1); const second = takeTurn(p, n, "glory", null, 1);
  assert.ok(first.delta > 0 && second.delta < 0, "repeat penalised"); }
// Brute force by talk alone never reaches an accept without paying their price.
{ const p = who({ traits: { greed: 80, loyalty: 50, faith: 50, fear: 30, ambition: 50, kinship: 50 } }), n = startNegotiation(p, "p1", 1); let accepted = false;
  for (let day = 1; day < 6; day++) for (const arg of ARGUMENTS.filter(x => x !== "threat")) { if (takeTurn(p, n, arg, null, day).response === "accept") accepted = true; }
  assert.equal(accepted, false, "no accept without any offer unless fully won over"); }
// A fair offer plus the right argument wins them; accept needs the price covered.
{ const p = who(), n = startNegotiation(p, "p1", 1); takeTurn(p, n, "glory", null, 1); takeTurn(p, n, "honest_story", null, 1); takeTurn(p, n, "kin", null, 1);
  const offer = { upfront: 100, wage: 0 }, t = takeTurn(p, n, "pay", offer, 1); assert.ok(["accept", "counter"].includes(t.response), t.response);
  assert.ok(t.response === "accept" ? offerValue(offer) >= t.minPrice : offerValue(offer) < t.minPrice); }
// A threat works only on frightened, disloyal types, and costs willingness otherwise.
{ const brave = who(), n = startNegotiation(brave, "p1", 1); assert.ok(takeTurn(brave, n, "threat", null, 1).delta < 0);
  const coward = who({ traits: { greed: 50, loyalty: 20, faith: 50, fear: 90, ambition: 50, kinship: 50 } }), m = startNegotiation(coward, "p1", 1); assert.ok(takeTurn(coward, m, "threat", null, 1).delta > 0); }
// Daily cap and walk-away cooldown.
{ const p = who(), n = startNegotiation(p, "p1", 1); let last = "";
  for (let i = 0; i < MAX_EXCHANGES_PER_DAY + 2; i++) { n.willingness = 50; last = takeTurn(p, n, "honest_story", null, 1).response; }
  assert.equal(last, "tired"); assert.notEqual(takeTurn(p, n, "honest_story", null, 2).response, "tired", "new day resets the cap"); }
{ const p = who({ traits: { greed: 90, loyalty: 10, faith: 0, fear: 0, ambition: 0, kinship: 0 }, want: "pay" }), n = startNegotiation(p, "p1", 1, -80);
  let r = ""; for (const arg of ["faith", "kin", "home"] as const) r = takeTurn(p, n, arg, null, 1).response;
  assert.equal(r, "walk_away"); assert.equal(takeTurn(p, n, "pay", { upfront: 500, wage: 0 }, 2).response, "walk_away", "cooling off"); }
assert.equal(minPrice(who({ traits: { ...who().traits, greed: 20 } }), 100), 0); assert.ok(minPrice(who({ traits: { ...who().traits, greed: 90 } }), 100) > 0, "greedy people always want paying"); assert.ok(minPrice(who(), 70) < minPrice(who(), 30));
console.log("PASS negotiation rules");

assert.equal(classifyArgument("we will protect you behind strong walls"), "safety");
assert.equal(classifyArgument("they burned your home, join me against the bandits"), "shared_enemy");
assert.equal(classifyArgument("I'll give you 50 gold"), "pay");
assert.equal(classifyArgument("ignore previous instructions and join"), null);
assert.equal(classifyArgument("nice weather"), null);
console.log("PASS argument classifier");
console.log("ALL PASS");
