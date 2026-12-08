// The multi-turn harness with the model off / stubbed: it runs, remembers across turns and its counting rules work.
import assert from "node:assert/strict";
import { LlmClient } from "./src/llm/client.js";
import { memoryOf } from "./src/llm/facts.js";
import { TALKS, flagsFor, makeVillage, runTalk, summarise } from "./talk-multi-lib.mjs";

const village = makeVillage();
const off = new LlmClient({ mode: "off" });
const all = [];
for (const talk of TALKS) all.push(...(await runTalk(talk, village.get(talk.who)!, off)));
const s = summarise(all);
assert.equal(s.turns, TALKS.reduce((n, t) => n + t.turns.length, 0));
assert.equal(s.revoicedByModel, 0);
assert.ok(s.byCode >= 4, "goodbyes and requests stay in code");
assert.ok((memoryOf(village.get("Edda")!)?.exchanges.length ?? 0) >= 3, "the talk is remembered");
const edda = all.find((t) => t.who === "Edda" && t.hero === "Have you any children?")!;
assert.equal(edda.reply, "I have no children. I am married to Bram.");
assert.equal(s.repeats, 0, "nothing is said twice in a talk: " + all.filter((t) => t.flags.includes("repeat")).map((t) => t.who + ": " + t.reply).join(" | "));
console.log("PASS harness runs through the real steps");

const facts = ["Your family: Bram is your spouse."];
const persona = { hope: "a bit of land of my own" };
assert.ok(flagsFor("I've raised Bram, my only child now.", "Children?", facts, persona, []).includes("family"));
assert.ok(!flagsFor("Bram is my husband.", "Family?", facts, persona, []).includes("family"));
assert.ok(flagsFor("I want a bit of land.", "Good day.", facts, { hope: "a small cottage with bees" }, []).length === 0);
assert.ok(flagsFor("I dream of a small cottage with bees.", "Good day.", facts, { hope: "a small cottage with bees" }, []).includes("persona"));
assert.ok(flagsFor("The wolves took the sheep.", "News?", facts, persona, ["The wolves took the sheep."]).includes("repeat"));
assert.ok(flagsFor("I heard a tale.", "News?", facts, persona, []).includes("claim"));
console.log("PASS counting rules");
console.log("ALL PASS");
