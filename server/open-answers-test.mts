// Open questions get an answer, not a dead end (src/openAnswers.ts), and what the hero says about themselves is kept,
// brought up in a later talk, given to the model and saved. A refused reply keeps its good sentences (llm/speak.ts).
import assert from "node:assert/strict";
import { cleanTalkMemory } from "@colony/shared/llmTalk";
import { converse, resetThreads } from "./src/conversation.js";
import { memoryOf } from "./src/llm/facts.js";
import { makePersona } from "./src/llm/persona.js";
import { speakFault, speakInput, withoutFault } from "./src/llm/speak.js";
import { stanceLine } from "./src/llm/stance.js";
import { heroFact, openAnswer, toldAs } from "./src/openAnswers.js";
import { hero } from "./talk-multi-lib.mjs";
import { makeLongVillage } from "./talk-long-lib.mjs";

const ASKS = ["Have you ever seen the sea?", "Do you like living here?", "Tell me a joke.", "Can you read?", "What's for supper tonight?", "Do you ever get lonely?", "How old are you?",
  "What should I build next?", "Would you walk with me tonight?", "What do you think of dragons?", "Do you want anything?", "Is it hard to bake bread?", "What would it take to change your mind?", "Why should I care about you?"];
for (let n = 0; n < 60; n++) for (const trait of ["brave", "greedy", "devout", "gossip", undefined]) for (const opinion of [-30, 0, 40]) for (const [turn, q] of ASKS.entries()) {
  const line = openAnswer(q, { persona: makePersona("v" + n), trait, opinion, kind: ["farmer", "artisan", "builder"][n % 3], child: n % 10 === 0, turn });
  assert.ok(line.length > 2 && line.length < 200, line);
  assert.doesNotMatch(line, /ask me about the village|ordinary choices|undefined|\bto to\b/, line);
}
for (const intent of ["ask_help", "ask_item", "flirt", "insult"] as const) for (const opinion of [-30, 0, 40]) assert.doesNotMatch(stanceLine(intent, { opinion }), /ordinary choices/);
assert.match(openAnswer("Why should I care about you?", { persona: makePersona("v1"), opinion: 0, kind: "farmer", turn: 0 }), /stop to talk/);
console.log("PASS every open question and stance has an answer, none of them a dead end");

for (const [said, want] of [["I'm from the coast, you know.", "you are from the coast"], ["Hello! My mother was a weaver.", "your mother was a weaver"], ["I grew up on a farm.", "you grew up on a farm"],
  ["I used to be a soldier.", "you used to be a soldier"], ["I've never seen snow.", "you have never seen snow"], ["My name is Aldric.", "your name is Aldric"]] as const)
  assert.equal(toldAs(`The hero said: ${heroFact(said)}`), want, said);
for (const said of ["I'm going to the mill.", "I'll deal with it.", "I like your smile.", "I'm fine.", "How are you?", "I love you.", "Am I from the coast?", "I have a question for you.", "I am sorry."]) assert.equal(heroFact(said), undefined, said);
console.log("PASS lasting facts about the hero are told from passing remarks");

let village = makeLongVillage();
const edda = village.get("Edda")!;
resetThreads();
converse(edda, hero, "Hello! I'm from the coast.");
assert.ok(memoryOf(edda)!.heroFacts!.some((x) => x.text.includes("from the coast")), "kept though the line was a greeting");
edda.person!.llmTalk = cleanTalkMemory(JSON.parse(JSON.stringify(edda.person!.llmTalk)));   // saved and loaded
resetThreads();
const again = converse(edda, hero, "Good morning, Edda.");
assert.match(again.line, /you told me you are from the coast/);
assert.ok(speakInput(edda, hero, "Good morning, Edda.", again).told?.includes("I am from the coast"));
resetThreads();
assert.doesNotMatch(converse(edda, hero, "Good morning, Edda.").line, /from the coast/, "brought up once");
assert.match(converse(edda, hero, "What do you know about me?").line, /from the coast/);
const q = "Have you been to the coast?", asked = converse(edda, hero, q);
assert.ok(speakInput(edda, hero, q, asked).told, "given when the talk touches it");
assert.ok(!speakInput(edda, hero, "Do you like cheese?", converse(edda, hero, "Do you like cheese?")).told, "not given when it does not");
// It is recalled, but proves nothing: no wolves in the north because the hero fears them.
const wolfish = { ...speakInput(edda, hero, "Do you like it here?", converse(edda, hero, "Do you like it here?")), substance: undefined, facts: ["You work the fields."], told: 'The hero told you about themselves: "I am afraid of the wolves in the north" "My mother was a weaver"' };
assert.ok(speakFault("Aye, the wolves in the north are bad.", wolfish));
assert.equal(speakFault("Your mother was a weaver, I remember.", wolfish), null);
console.log("PASS what the hero says about themselves is kept, saved, and comes back in a later talk");

const free = { ...speakInput(edda, hero, "Do you like it here?", converse(edda, hero, "Do you like it here?")), substance: undefined };
const mixed = "It is quiet, and I like the quiet. My son Gareth works the mill.";
assert.ok(speakFault(mixed, free));
assert.equal(withoutFault(mixed, free), "It is quiet, and I like the quiet.");
assert.equal(withoutFault("My son Gareth works the mill.", free), null, "nothing left to say");
assert.equal(withoutFault("My son Gareth works the mill. He is strong as an ox.", free), null, "what is left would lean on what was dropped");
assert.equal(withoutFault("My son Gareth saw the sea. I'll never see it again, though.", free), null, "nor later in the sentence");
console.log("PASS a refused reply keeps its good sentences");
