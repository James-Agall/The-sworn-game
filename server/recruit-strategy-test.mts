import assert from "node:assert/strict";
import http from "node:http";
import { LlmClient } from "./src/llm/client.js";
import { chooseOption } from "./src/llm/strategy.js";

// A fake Ollama: answers /api/chat with whatever `reply` currently holds.
let reply: unknown = { choice: "north_gate", reason: "weakest wall" };
let calls = 0;
const srv = http.createServer((req, res) => {
  calls++; req.resume(); req.on("end", () => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ message: { content: JSON.stringify(reply) }, done: true })); });
});
await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
const options = [{ id: "north_gate", label: "North gate" }, { id: "farms", label: "Farms" }, { id: "wait_night", label: "Wait for night" }];
const sit = { summary: "raid forming", facts: ["north wall is low"] };

const off = new LlmClient({ url, mode: "off" });
let d = await chooseOption(sit, options, "farms", off);
assert.deepEqual([d.id, d.by, calls], ["farms", "code", 0], "model off: code choice and no calls");

const on = new LlmClient({ url, mode: "talk" });
d = await chooseOption(sit, options, "farms", on);
assert.deepEqual([d.id, d.by], ["north_gate", "model"]);

reply = { choice: "invade_moon", reason: "why not" };
d = await chooseOption(sit, options, "farms", on); assert.deepEqual([d.id, d.by], ["farms", "code"], "an id not on the list is ignored");
reply = { choice: "farms", reason: "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty twentyone" };
d = await chooseOption(sit, options, "wait_night", on); assert.equal(d.by, "code", "overlong reason rejected");
reply = { choice: "farms", reason: "x", extra: 1 };
d = await chooseOption(sit, options, "wait_night", on); assert.equal(d.by, "code", "extra fields rejected");
reply = { choice: "farms", reason: "closest loot" };
const seq = [0.1, 0.9]; let i = 0;
d = await chooseOption(sit, options, "wait_night", on, () => seq[i++ % 2], 0.3); assert.equal(d.reason, "chance", "easy difficulty random pick");
d = await chooseOption(sit, [], "x", on); assert.equal(d.by, "code");
srv.closeAllConnections(); srv.close();
console.log("PASS strategy engine"); console.log("ALL PASS");
