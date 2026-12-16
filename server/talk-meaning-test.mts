// Words that count in talk (conversation.ts, village.ts, llm/meaning.ts), no model needed: plain words act once per cause,
// a guess only asks, and its button says words the patterns know.
import assert from "node:assert/strict";
import type { Player } from "./src/types.js";
import { state } from "./src/state.js";
import { gameDay } from "./src/diplomacy.js";
import { SORRY_DEED, SORRY_LOSS, converse, resetThreads, unclear, understand } from "./src/conversation.js";
import { addOpinion, grievance } from "./src/village.js";
import { LlmClient } from "./src/llm/client.js";
import { readMeaning } from "./src/llm/meaning.js";
import { effectIntent } from "./src/llm/intents.js";
import { SPREAD_TICKS, addTiding, restoreTidings } from "./src/tidings.js";
import { makeVillage } from "./talk-multi-lib.mjs";

const village = makeVillage(), edda = village.get("Edda")!, oswin = village.get("Oswin")!;
const hero = { id: "hero", profileKey: "hero", x: 12 * 32, y: 20 * 32 } as unknown as Player, other = { ...hero, id: "two", profileKey: "two" } as Player;
restoreTidings(); resetThreads(); state.cycleTick = 100;
const mind = () => edda.person!.village!;

// Grief: comforted once per hero, a day shorter.
mind().mourningUntil = gameDay() + 3; delete mind().comfortedBy;
let was = mind().opinion;
let r = converse(edda, hero, "She would have been proud of you.", "comfort");
assert.ok(r.ask && r.line.endsWith("?")); assert.deepEqual(r.suggest, [SORRY_LOSS]);
assert.equal(mind().opinion, was, "a guess changes nothing"); assert.equal(mind().mourningUntil, gameDay() + 3);
assert.equal(converse(edda, hero, SORRY_LOSS).move, "comfort");
assert.equal(mind().opinion, was + 4); assert.equal(mind().mourningUntil, gameDay() + 2);
converse(edda, hero, "My condolences.");
assert.equal(mind().opinion, was + 4, "once per loss"); assert.equal(mind().mourningUntil, gameDay() + 2);
assert.equal(converse(edda, other, "I'm so sorry about your husband.").move, "comfort");
assert.equal(mind().mourningUntil, gameDay() + 1, "another hero may too");
delete mind().mourningUntil; was = mind().opinion;
assert.match(converse(edda, hero, SORRY_LOSS).line, /not grieving/); assert.equal(mind().opinion, was);
console.log("PASS comfort eases grief once, and a guess only asks");

// A grudge: part of it back, once per cause, never for something the hero did not do.
mind().reasons = []; assert.match(converse(edda, hero, "I'm sorry.").line, /nothing to forgive/);
addOpinion(edda, -10, "lost their friend Bram"); assert.equal(grievance(edda), undefined, "not the hero's doing");
addOpinion(edda, -9, "you broke your word to them"); was = mind().opinion;
r = converse(edda, hero, "I let you down, I know.", "apologise");
assert.ok(r.ask); assert.deepEqual(r.suggest, [SORRY_DEED]); assert.equal(mind().opinion, was);
assert.match(converse(edda, hero, SORRY_DEED).line, /broke your word to me/); assert.equal(mind().opinion, was + 3);
assert.match(converse(edda, hero, "I apologise.").line, /You have said so/); assert.equal(mind().opinion, was + 3);
addOpinion(edda, -2, "an unkind word"); was = mind().opinion; converse(edda, hero, "Forgive me.");
assert.ok(mind().opinion - was === 1, "insult and apology never add up to a gain");
console.log("PASS an apology mends part of a grudge, once per cause");

// Not apologies, comfort or threats.
for (const t of ["Sorry, what did you say?", "I'm sorry but no.", "I'm sorry to bother you.", "I'm sorry you're so stubborn.", "Are you sorry?"]) assert.ok(!["apologise", "comfort"].includes(understand(t, {})), t);
for (const t of ["I'll kill the wolves for you.", "I will hang the painting.", "Will you pay for this?"]) assert.notEqual(effectIntent(t), "insult", t);
assert.equal(effectIntent("I'll kill you."), "insult");
for (const [t, m] of [["Thank you.", "thanks"], ["Can I help you with anything?", "offer"], ["I'll deal with it.", "promiseAsk"], ["How do you do?", "mind"], ["I'm from the coast.", "react"]]) assert.equal(understand(t, {}), m, t);

// A guessed promise still has to be given; an offer to help gets the camp.
resetThreads(); addTiding(0, "camp", "camp:a", "Red Camp, a bandit camp, lies to the east of us.", { x: 60, y: 20 }); state.cycleTick += SPREAD_TICKS;
r = converse(oswin, hero, "Can I help you with anything?"); assert.match(r.line, /Red Camp/); assert.deepEqual(r.suggest, ["I'll deal with it."]);
r = converse(oswin, hero, "Give me a day and it is gone.", "promise"); assert.match(r.line, /do I have your word/); assert.deepEqual(r.suggest[0], "You have my word.");
// A guess never overrules what the patterns are sure of, and "chat" leaves the reply as it was.
assert.equal(converse(oswin, hero, "Where is that?", "threat").move, "where");
assert.equal(converse(oswin, hero, "I walked from the river.", "chat").move, "react");
assert.ok(unclear("That means a lot to me, friend.", "friends")); assert.ok(!unclear("Who are your friends?", "friends"));
assert.equal(await readMeaning("hello", "", new LlmClient({ mode: "off" })), null);
console.log("PASS plain lines are read right, guesses give way");
process.exit(0);
