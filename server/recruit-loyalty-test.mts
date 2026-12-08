import assert from "node:assert/strict";
import { parseOffer, offerValue } from "@colony/shared/recruit";
import { state } from "./src/state.js";
import * as L from "./src/recruit/loyalty.js";
import { proposeOffer, confirmDeal, completeJoin, dealFor, dealsForSave, restoreDeals } from "./src/recruit/promises.js";
import { noteHired, recruitDawn, recruitForSave, recruitGone, restoreRecruit } from "./src/recruit/talk.js";

// Pledges are read only from clear promises; talk of home in passing is not one.
const house = parseOffer("I will give you a house");
assert.ok(house.ok && house.offer.house && !house.offer.rank && house.offer.upfront === 0);
const both = parseOffer("20 gold now, a house of your own, and I'll make you my sergeant");
assert.ok(both.ok && both.offer.house && both.offer.rank && both.offer.upfront === 20);
assert.equal(offerValue(both.offer), 20 + 40 + 30);
assert.equal(parseOffer("this village could be your home").ok, false);
console.log("PASS pledge parsing");

// Pledges survive the deal round trip.
restoreRecruit(undefined);
const d = proposeOffer("p1", "c1", { upfront: 0, wage: 0, house: true });
assert.ok(d.ok);
restoreDeals(JSON.parse(JSON.stringify(dealsForSave())));
assert.equal(dealFor("p1", "c1")?.offer.house, true);
console.log("PASS pledge saved");

const join = (id: string, o: Partial<Parameters<typeof L.addRecruit>[0]> = {}) => L.addRecruit({ colonistId: id, candidateId: "cand-" + id, name: id, owner: "p1", clan: 0, source: "tavern", traitLoyalty: 50, day: 1, pledges: [], ...o });

// A broken house promise costs loyalty and is remembered by others; a kept one raises it.
restoreRecruit(undefined);
const a = join("a", { pledges: ["house"] }), b = join("b", { pledges: ["rank"] });
assert.equal(a.loyalty, 60);
assert.ok(L.keepPledge(b, "rank"));
assert.equal(b.loyalty, 70);
assert.deepEqual(L.loyaltyDawn(0, 8).quit, [], "still within the week");
const late = L.loyaltyDawn(0, 9);
assert.equal(a.loyalty, 30);
assert.ok(late.notices.some((n) => n.includes("promised a house")));
assert.equal(L.brokenPenalty(0, 10), 40);
assert.equal(L.brokenPenalty(0, 30), 0, "forgotten in time");
console.log("PASS pledges kept and broken");

// Low loyalty: one warning dawn, then they leave.
restoreRecruit(undefined);
const w = join("w", { source: "bandit", traitLoyalty: 0 });
L.changeLoyalty(w, -20);
const warn = L.loyaltyDawn(0, 5);
assert.deepEqual(warn.quit, []);
assert.ok(warn.notices[0].includes("unless things change"));
assert.deepEqual(L.loyaltyDawn(0, 6).quit, ["w"]);
assert.equal(L.recruitByColonist("w"), undefined);
console.log("PASS warning then desertion");

// Victories count once a day; a comrade's death hurts the rest.
restoreRecruit(undefined);
const v = join("v"); join("x");
L.noteVictory("v", 3); L.noteVictory("v", 3);
assert.equal(v.loyalty, 62);
L.noteDeath("x");
assert.equal(v.loyalty, 57);
console.log("PASS victory and loss");

// A dead recruit's wage stops; wages move loyalty; the record is saved.
restoreRecruit(undefined);
state.stock.gold = 100;
const offer = proposeOffer("p1", "cand-z", { upfront: 0, wage: 5 });
assert.ok(offer.ok);
confirmDeal("p1", offer.deal.id); completeJoin(offer.deal.id, 0);
noteHired("cand-z", "z");
const z = join("z");
recruitDawn(0, 7);
assert.equal(state.stock.gold, 95);
assert.equal(z.loyalty, 64);
restoreRecruit(JSON.parse(JSON.stringify(recruitForSave())));
assert.equal(L.recruitByColonist("z")?.loyalty, 64);
assert.equal(recruitGone("z", true), true);
recruitDawn(0, 14);
assert.equal(state.stock.gold, 95, "no wage for the dead");
assert.equal(recruitGone("nobody", true), false);
console.log("PASS wages, death and save");
// A knocked-out recruit draws no wage and does not stew.
restoreRecruit(undefined);
state.stock.gold = 100;
const o2 = proposeOffer("p1", "cand-k", { upfront: 0, wage: 5 });
assert.ok(o2.ok);
confirmDeal("p1", o2.deal.id); completeJoin(o2.deal.id, 0);
noteHired("cand-k", "k");
const k = join("k", { pledges: ["house"] });
assert.deepEqual(recruitDawn(0, 30, () => {}, (id) => id === "k"), []);
assert.equal(state.stock.gold, 100);
assert.equal(k.loyalty, 60);
console.log("PASS laid up costs nothing");

// A recruit from before loyalty records: death still ends the wage.
restoreRecruit(undefined);
const o3 = proposeOffer("p1", "cand-old", { upfront: 0, wage: 5 });
assert.ok(o3.ok);
confirmDeal("p1", o3.deal.id); completeJoin(o3.deal.id, 0);
noteHired("cand-old", "old");
assert.equal(recruitGone("old", true), true);
assert.equal(dealFor("p1", "cand-old"), undefined);
console.log("PASS old-save recruit");
console.log("ALL PASS");
