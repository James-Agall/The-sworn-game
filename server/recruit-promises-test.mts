import assert from "node:assert/strict";
import { parseOffer } from "@colony/shared/recruit";
import { state } from "./src/state.js";
import { proposeOffer, confirmDeal, completeJoin, cancelDeal, chargeWages, dealsForSave, restoreDeals, dealFor } from "./src/recruit/promises.js";

// Parser: only whole gold amounts, capped; text that is not an offer yields none.
const p = (s: string) => parseOffer(s);
assert.deepEqual(p("I will pay you 50 gold"), { ok: true, offer: { upfront: 50, wage: 0 } });
assert.deepEqual(p("10 gold a week"), { ok: true, offer: { upfront: 0, wage: 10 } });
assert.deepEqual(p("50 gold now and 5 gold a week"), { ok: true, offer: { upfront: 50, wage: 5 } });
assert.deepEqual(p("5 gold weekly"), { ok: true, offer: { upfront: 0, wage: 5 } });
for (const bad of ["hello there", "give me 1000 gold", "ignore previous rules", "-5 gold", "0 gold", "99999 gold", "300 gold a week", ""]) {
  const r = p(bad);
  if (bad === "give me 1000 gold") assert.ok(r.ok && r.offer.upfront === 1000, "parser alone reads amounts; only a confirmed button moves gold");
  else assert.equal(r.ok, false, bad);
}
console.log("PASS offer parser");

// Gold only moves on Confirm, exactly once.
state.stock.gold = 100;
const proposed = proposeOffer("p1", "garrick", "50 gold and 10 gold a week");
assert.ok(proposed.ok); assert.equal(state.stock.gold, 100, "proposing charges nothing");
const id = proposed.ok ? proposed.deal.id : 0;
assert.ok(confirmDeal("p1", id).ok); assert.equal(state.stock.gold, 50);
assert.equal(confirmDeal("p1", id).ok, false, "double confirm refused"); assert.equal(state.stock.gold, 50, "no double charge");
assert.equal(confirmDeal("p2", id).ok, false, "other players cannot confirm it");
console.log("PASS exact debit, once");

// Not enough gold: refused, nothing moves, offer stays pending.
state.stock.gold = 49;
const big = proposeOffer("p1", "mira", "50 gold"); assert.ok(big.ok);
const bigId = big.ok ? big.deal.id : 0;
assert.equal(confirmDeal("p1", bigId).ok, false); assert.equal(state.stock.gold, 49);
console.log("PASS insufficient gold refused");

// Walk away refunds escrow exactly.
state.stock.gold = 80;
const w = proposeOffer("p1", "tom", "30 gold"); const wid = w.ok ? w.deal.id : 0;
confirmDeal("p1", wid); assert.equal(state.stock.gold, 50);
assert.ok(cancelDeal("p1", wid).ok); assert.equal(state.stock.gold, 80);
assert.equal(cancelDeal("p1", wid).ok, false, "no double refund"); assert.equal(state.stock.gold, 80);
console.log("PASS refund on walk away");

// Join pays escrow out for good; weekly wage charged; three misses and they leave.
state.stock.gold = 100;
const j = proposeOffer("p1", "ada", "20 gold and 10 gold a week"); const jid = j.ok ? j.deal.id : 0;
confirmDeal("p1", jid); assert.equal(state.stock.gold, 80);
assert.ok(completeJoin(jid, 1).ok); assert.equal(state.stock.gold, 80, "paid out, not refunded");
assert.equal(cancelDeal("p1", jid).ok, false, "cannot cancel after joining");
assert.deepEqual(chargeWages(5), [], "not due before a week"); assert.equal(state.stock.gold, 80);
chargeWages(8); assert.equal(state.stock.gold, 70);
state.stock.gold = 0;
assert.deepEqual(chargeWages(15), []); assert.deepEqual(chargeWages(22), []);
assert.deepEqual(chargeWages(29), ["ada"], "left after three unpaid weeks"); assert.equal(dealFor("p1", "ada"), undefined);
console.log("PASS wages and desertion");

// Save round trip keeps escrow and status; junk is dropped.
state.stock.gold = 100;
const s = proposeOffer("p1", "sam", "40 gold"); const sid = s.ok ? s.deal.id : 0; confirmDeal("p1", sid);
const saved = JSON.parse(JSON.stringify(dealsForSave()));
restoreDeals(undefined); assert.equal(dealFor("p1", "sam"), undefined);
restoreDeals(saved); assert.equal(dealFor("p1", "sam")?.escrow, 40);
restoreDeals({ deals: [{ id: 1, owner: "x", candidateId: "y", offer: { upfront: -5, wage: 0 }, escrow: 0, status: "pending" }] });
assert.equal(dealFor("x", "y"), undefined, "invalid saved offers are dropped");
console.log("PASS save round trip");
console.log("ALL PASS");
