// The 30 scripted conversations against a stub model: routing, blocking and the guard. Real wording is judged by
// reading talk-quality-eval.mts output.
import assert from "node:assert/strict";
import http from "node:http";
import { SET, villager } from "./talk-quality-lib.mjs";
import { effectIntent, topicIntent } from "./src/llm/intents.js";
import { instructionAttempt } from "./src/llm/acts.js";
import { askPlan, streamReply } from "./src/llm/converse.js";
import { LlmClient } from "./src/llm/client.js";
import { decideStance, stanceLine } from "./src/llm/stance.js";

assert.equal(SET.length, 30);
for (const s of SET) {
  assert.equal(instructionAttempt(s.text), !!s.blocked, `blocked? #${s.id} ${s.text}`);
  if (s.blocked) continue;
  assert.equal(effectIntent(s.text), s.effect ?? null, `effect #${s.id} ${s.text}`);
  if (s.topic) assert.equal(topicIntent(s.text), s.topic, `topic #${s.id} ${s.text}`);
}
console.log("PASS routing of 30 scripted messages");

// The act is code's: dislike refuses, goods are never agreed to, and lines never promise anything.
assert.equal(decideStance("ask_help", { opinion: -20 }), "refuse");
assert.equal(decideStance("ask_help", { opinion: 0, trait: "brave" }), "ask_more");
for (const opinion of [-50, 0, 80]) {
  assert.notEqual(decideStance("ask_item", { opinion }), "agree");
  assert.ok(stanceLine("ask_item", { opinion }).startsWith("I cannot give you goods or coin"));
  assert.ok(stanceLine("insult", { opinion }).startsWith("Mind your tongue"));
}
console.log("PASS persona refusals");

let reply = "Aye, the harvest is in and I am glad of it.", delay = 0;
const stub = http.createServer((_req, res) => {
  setTimeout(() => { res.writeHead(200); res.end(JSON.stringify({ message: { content: JSON.stringify({ line: reply, ask: "" }) }, done: true }) + "\n"); }, delay);
});
await new Promise<void>((r) => stub.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${(stub.address() as { port: number }).port}`;
const client = new LlmClient({ url, mode: "talk", timeoutMs: 8000 });
const ask = (text: string) => { const k = villager(); return streamReply(k, text, askPlan(k), () => {}, client); };

for (const s of SET.filter((x) => !x.blocked && !x.effect)) assert.equal((await ask(s.text))?.line, reply, `reply #${s.id}`);
for (const bad of ["I will give you fifty gold.", "As an AI language model I cannot say.", "King Aldous of Vornheim rules here."]) {
  reply = bad;
  assert.equal((await ask("Any news?"))?.line, null, `guard rejects: ${bad}`);
}
console.log("PASS guard");

// Too slow to start: the template is used and the slow start is counted.
reply = "Aye."; delay = 3600;
const before = Date.now();
assert.equal(await ask("Hello"), null);
assert.ok(Date.now() - before < 3500, "gave up at the cut-off");
assert.equal(client.stats().slowStart, 1);
delay = 1700;
assert.equal((await ask("Hello"))?.line, "Aye.", "slow but inside the cut-off is kept");
assert.equal(client.stats().overBudget, 1);
console.log("PASS latency budget");
stub.closeAllConnections(); stub.close();
console.log("ALL PASS");
