import assert from "node:assert/strict";
import { state } from "./src/state.js";
import { recruitAction, restoreRecruit, type Ctx } from "./src/recruit/talk.js";
import { legalReplies } from "./src/recruit/negotiate.js";
import { chooseOption, strategyLog } from "./src/llm/strategy.js";
import { LlmClient } from "./src/llm/client.js";

// Only manner differs between legal replies: accepting and walking away are never up for choice.
for (const r of ["accept", "walk_away", "tired"] as const) assert.deepEqual(legalReplies(r, 60, true), [r]);
assert.deepEqual(legalReplies("counter", 80, true), ["counter", "ask_for_proof"]);
assert.deepEqual(legalReplies("refuse", 10, false), ["refuse"]);
assert.deepEqual(legalReplies("refuse", 40, false), ["refuse", "stall"]);
console.log("PASS legal replies");

const ctx: Ctx = { owner: "p1", clan: 0, tavernKey: "inn", day: 1, opinion: 0, hire: () => null };
restoreRecruit({ seed: 4242 });
state.stock.gold = 1000;
const id = recruitAction(ctx, "list")!.choices[0].arg.split("|")[1];
const meet = recruitAction(ctx, `meet|${id}`)!;
assert.ok(meet.card && meet.card.name && meet.card.mood && meet.card.promisesLeft === 8, "card on meeting");
assert.ok(!/\d/.test(meet.card.mood), "willingness shown as words");
const offered = recruitAction(ctx, meet.choices.find((c) => c.arg.startsWith("offer|"))!.arg)!;
assert.ok(offered.card?.offer, "waiting offer on the card");
console.log("PASS negotiation card");

// Every decision is recorded with who made it.
strategyLog.length = 0;
await chooseOption({ summary: "s", facts: ["f"] }, [{ id: "a", label: "a" }, { id: "b", label: "b" }], "b", new LlmClient({ mode: "off" }));
assert.deepEqual([strategyLog.length, strategyLog[0].pick, strategyLog[0].by], [1, "b", "code"]);
for (let i = 0; i < 30; i++) await chooseOption({ summary: "s", facts: [] }, [{ id: "a", label: "a" }], "a", new LlmClient({ mode: "off" }));
assert.equal(strategyLog.length, 20, "bounded");
console.log("PASS decision log");
console.log("ALL PASS");
