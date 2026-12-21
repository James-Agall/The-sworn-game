// Conversations with a shape, model off (server/src/conversation.ts), on the made-up village of the multi-turn test.
import assert from "node:assert/strict";
import { state } from "./src/state.js";
import { GAME_DAY_TICKS } from "./src/constants.js";
import type { Player } from "./src/types.js";
import { converse, peopleNames, resetThreads, settlePromise, understand } from "./src/conversation.js";
import { REVOICE_EXAMPLES, VOICE, revoiceFault } from "./src/llm/revoice.js";
import { makePersona } from "./src/llm/persona.js";
import { invents } from "./src/llm/converse.js";
import { heroDid } from "./src/llm/facts.js";
import { PROMISE_TICKS, SPREAD_TICKS, addTiding, endTiding, promisesDue, restoreTidings, tidingJournalEntries, tidingsKnownBy } from "./src/tidings.js";
import { TALKS, makeVillage } from "./talk-multi-lib.mjs";

const village = makeVillage();
const edda = village.get("Edda")!, oswin = village.get("Oswin")!, mabel = village.get("Mabel")!;
const hero = { id: "hero", profileKey: "hero", x: 12 * 32, y: 20 * 32 } as unknown as Player;
restoreTidings(); resetThreads();
state.cycleTick = 100;
const camp = addTiding(0, "camp", "camp:camp", "Blackthorn Camp, a bandit camp, lies to the south of us.", { x: 16, y: 72 })!;
state.cycleTick += SPREAD_TICKS;
const say = (c: typeof edda, text: string) => converse(c, hero, text);

for (const [text, move] of [["Good morning.", "greet"], ["What's troubling you?", "mind"], ["Tell me more.", "more"], ["Where is that?", "where"], ["Why?", "why"], ["Have you any children?", "family"], ["And your friends?", "friends"], ["Is there anyone you don't get on with?", "rivals"], ["Who is Mabel?", "person"], ["I come from the coast.", "react"], ["What did I just tell you?", "memory"], ["I'll deal with it.", "promiseAsk"], ["Why do the ward stones matter?", "lore"], ["Any news lately?", "news"]] as const) assert.equal(understand(text, {}), move, text);
console.log("PASS what you typed is understood");

let r = say(edda, "Good morning, Edda.");
assert.match(r.line, /It is good to see you\. I have not forgotten: you lent me a hand\./);
r = say(edda, "What's on your mind?");
assert.match(r.line, /Blackthorn Camp/);
assert.ok(r.suggest.includes("Where is that?") && r.suggest.includes("I'll deal with it."), r.suggest.join());
assert.match(say(edda, "Where is that?").line, /south, a short walk away/);
// A bandit camp matters for plain reasons first (not Crusade lore); asked again, the lore explains the rest.
assert.match(say(edda, "Why does it matter?").line, /rob whoever is on the road/);
const why = say(edda, "Why?");
assert.ok(why.loreId, "lore explains it");
assert.equal(say(edda, "Have you any children?").line, "I have no children. I am married to Bram.");
say(edda, "I come from the coast.");
assert.match(say(edda, "What did I just tell you?").line, /I come from the coast/);
assert.equal(tidingJournalEntries(hero).length, 1);
console.log("PASS a talk holds its thread");

assert.equal(say(mabel, "Tell me about your family.").line, "My family is my own business.", "no trust, no confidences");
assert.match(say(oswin, "Who is Mabel?").line, /Mabel and I do not get on\./);
assert.match(say(oswin, "What do you think of her?").line, /Not much/);
assert.match(say(oswin, "Why don't you like her?").line, /rub each other the wrong way/, "a neighbour, not the news");
assert.match(say(oswin, "Can you whistle?").line, /boast/, "an answer, not a dead end");
assert.doesNotMatch(say(oswin, "Can you sing?").line, /news here/, "offered once a talk");
// Insults are not agreed with, nonsense is not understood, "where did you grow up" is not answered with a trade.
assert.equal(say(oswin, "You smell like a pig.").line, "That is uncalled for.");
assert.equal(say(oswin, "Purple monkey dishwasher.").line, "I do not follow you.");
assert.match(say(oswin, "Nice weather today.").line, /Hm|so|there it is/);
assert.equal(say(oswin, "Where did you grow up?").line, "Oh, here and there. It was a long time ago.");
console.log("PASS trust and people");

// Every scripted conversation, model off: no line is repeated word for word within a talk, except "I could not tell you".
resetThreads();
for (const talk of TALKS) {
  const lines = talk.turns.filter((t) => !/farewell|going|goodbye|help me/i.test(t)).map((t) => say(village.get(talk.who)!, t).line);
  const real = lines.filter((l) => !/could not tell you|already heard|all I know/.test(l));
  assert.equal(new Set(real).size, real.length, `${talk.who} repeats: ${lines.join(" | ")}`);
}
console.log("PASS no repeats");

// A promise: asked, confirmed, remembered, then kept.
resetThreads();
say(edda, "What's on your mind?");
assert.match(say(edda, "I'll deal with it.").line, /do I have your word/);
assert.match(say(edda, "You have my word.").line, /hold you to it/);
assert.ok(camp.promise);
assert.match(say(edda, "Good day.").line, /You gave me your word/);
const before = edda.person!.village!.opinion;
endTiding(0, "camp:camp", "It has been cleared out.");
promisesDue(settlePromise);
assert.equal(camp.promise!.settled, "kept");
assert.ok(edda.person!.village!.opinion > before);
state.cycleTick += SPREAD_TICKS;
assert.ok(tidingsKnownBy(oswin).some((t) => /kept their word to Edda/.test(t.what)), "the village hears of it");
// And broken.
const second = addTiding(0, "camp", "camp:two", "Red Camp, an orc camp, lies to the east of us.", { x: 60, y: 20 })!;
state.cycleTick += SPREAD_TICKS;
resetThreads();
say(oswin, "What's on your mind?"); say(oswin, "I'll deal with it."); say(oswin, "You have my word.");
state.cycleTick += PROMISE_TICKS + GAME_DAY_TICKS;
const o = oswin.person!.village!.opinion;
promisesDue(settlePromise);
assert.equal(second.promise!.settled, "broken");
assert.ok(oswin.person!.village!.opinion < o);
console.log("PASS promises kept and broken");

// The re-voicing check.
const src = "I am married to Bram. Wolves took two sheep to the north.";
assert.equal(revoiceFault(src, "Bram and I are married, and the wolves took two sheep up north."), null);
assert.ok(revoiceFault(src, "Bram is my son. Wolves took two sheep to the north."));
assert.ok(revoiceFault(src, "I am married to Bram. I saw Mabel steal two sheep to the north."));
assert.ok(revoiceFault(src, "Lovely weather for it."));
assert.ok(revoiceFault(src, "I am married to Bram. Wolves took two sheep to the north. Where are you from?"));
assert.equal(revoiceFault("I fear the dark under the trees.", "I fear the gossipy dark under the trees.", "", "quick and gossipy"), "style");
assert.equal(revoiceFault("I fear the dark under the trees.", "I do not fear the dark under the trees."), "negation");
assert.equal(revoiceFault("Mabel and I do not get on.", "Mabel and I get on fine."), "negation");
assert.equal(revoiceFault("It is good to see you. I have not forgotten: you lent me a hand.", "Good to see you! I haven't forgotten, I lent you a hand, you know."), "swapped");
assert.equal(revoiceFault("It is good to see you. I have not forgotten: you lent me a hand.", "Good to see you! I haven't forgotten—lent you a hand, you know."), "swapped");
assert.equal(revoiceFault("It is good to see you. I have not forgotten: you lent me a hand.", "It's good to see you, it is! And I haven't forgotten, you lent me a hand, you did."), null);
assert.equal(revoiceFault("Mabel and I do not get on.", "Oh, well, Mabel and I don't get on, you see."), null);
assert.equal(revoiceFault("Blackthorn Camp lies to the south of us. I only had it from others.", "Blackthorn Camp, south of us. Heard it from others."), "event");
// Drift the first re-voicing let through (OLLAMA-VOICE-2026-12-08.md), and good lines from the same runs that must pass.
const fear = "If you want the truth, I fear the dark under the trees.", campLine = "Blackthorn Camp, a bandit camp, lies to the south of us. I only had it from others. I fear for the fields and the beasts.";
const wolves = "Wolves took two sheep from the north pasture last night. I saw it myself. We were lucky it was not the fields.";
assert.equal(revoiceFault(fear, "If you want the truth, you should fear the dark under the trees, you know!"), "swapped");
assert.equal(revoiceFault(campLine, "Blackthorn Camp, that bandit place, lies south of us. I only got it from others, but I fear the fields and beasts."), "changed");
assert.equal(revoiceFault(wolves, "Well, wolves took two sheep from the north pasture last night, you see! We were lucky it wasn't the fields, bless us."), "dropped");
for (const [src, out] of [
  [fear, "Truth is, I fear the dark under the trees."],
  [fear, "If you want the truth, I fear the dark under the trees, you know."],
  [campLine, "Blackthorn Camp, a bandit camp, lies south of us. I only had it from others. Fear for the fields and beasts."],
  [wolves, "Wolves took two sheep from north pasture last night. Saw it myself. Lucky it wasn't fields."],
  ["I have no children. I am married to Bram.", "I've got no kids, but I'm married to Bram!"],
  ["I remember: you lent me a hand. We spoke of the camp that threatens us.", "I do recall: you lent me a hand. We spoke of that camp that threatens us, you know."],
  ["Not much, if I am honest. I keep out of the way.", "Not much, you see, if I'm honest – I keep out of the way."],
  ["Mabel and I do not get on.", "Mabel and I, we don't get on at all, you see."],
]) assert.equal(revoiceFault(src, out), null, out);
// The worked examples the model is shown pass the check themselves, and every speech style has directions.
for (const [, line, said] of REVOICE_EXAMPLES) assert.equal(revoiceFault(line, said), null, said);
for (let i = 0; i < 300; i++) { const { speech } = makePersona("v" + i); assert.ok(VOICE[speech], speech); }
console.log("PASS re-voiced lines are checked");

// Free chat: made-up relatives and witnessed deeds are refused; denials and family from the facts are not.
const k = { name: "Hew", role: "farmhand", persona: {} as never, facts: ["Your name is Hew.", "You have no family here.", "Mabel lives in this village and works as artisan at Bakery; you find them hard to like."], selfClaims: [], heroFacts: [], recent: [], askedBefore: [], memory: undefined };
assert.ok(invents("Mabel's my sister-in-law, and she keeps the water clean.", k, "Who is Mabel?"));
assert.ok(invents("My oldest son's in the church.", k, "Tell me about your family."));
assert.ok(invents("I heard the wind howling near the north pasture last night.", k, "Who burned down the mill?"));
assert.ok(invents("I saw her with the sheep.", k, "Is it true Mabel stole from you?"));
assert.equal(invents("I have no family here, just the road.", k, "Tell me about your family."), false);
assert.equal(invents("Stole? I have not heard of it, and I know nothing of any theft.", k, "Is it true Mabel stole from you?"), false);
assert.equal(invents("Bram is my husband.", { ...k, facts: ["Your family: Bram is your spouse, Tom is your child."] }, "Who is Bram?"), true, "villagers have no recorded sex: husband cannot be checked");
assert.equal(invents("I am married to Bram, and Tom is one of our kids.", { ...k, facts: ["Your family: Bram is your spouse, Tom is your child."] }, "Tell me about your family."), false);
assert.equal(invents("I have no children, the gods never sent any.", k, "Have you any children?"), false);
assert.equal(invents("Tom is my child.", { ...k, facts: ["Your family: Bram is your spouse, Tom is your child."] }, "Who is Tom?"), false);
assert.equal(heroDid("you lent them a hand"), "the hero lent you a hand");
assert.equal(heroDid("you kept your word to them"), "the hero kept their word to you");
console.log("PASS free chat does not invent kin or deeds");
// A pronoun takes up the one just spoken of; "Ok." after personal talk only takes it in; "an artisan".
resetThreads();
say(edda, "What do you think of Mabel?");
assert.equal(say(edda, "What does she do?").line, "Mabel works at their craft.");
say(edda, "What do you do?");
assert.equal(say(edda, "Ok.").move, "other");
assert.equal(say(edda, "What's on your mind?").move, "mind");
assert.equal(say(edda, "Okay.").move, "more");
assert.match(say(oswin, "Can you juggle?").line, /boast/);
assert.equal(say(oswin, "Nice weather today.").line, "Hm. Maybe so.");
console.log("PASS pronouns, acknowledgments");
// Q1.1 full names: a neighbour is asked after by first name; a first name two share asks which one is meant.
resetThreads();
const bram = village.get("Bram")!, hew = village.get("Hew")!;
bram.person!.name = "Bram Miller";
assert.equal(understand("How is Bram?", { names: peopleNames(edda) }), "person");
assert.equal(understand("Hello Bram Miller, dear old friend.", { names: peopleNames(edda) }), "greet", "the full name is stripped");
assert.equal(understand("Hello Bram, dear old friend.", { names: peopleNames(edda) }), "greet", "the first name is stripped");
assert.equal(say(edda, "How is Bram?").line, "Bram Miller and I are married. Bram Miller is well enough, as far as I know.");
hew.person!.name = "Bram Cooper";
resetThreads();
assert.equal(say(oswin, "How is Bram?").line, "Which Bram? There is more than one.");
assert.match(say(oswin, "How is Bram Cooper?").line, /^Bram Cooper\b.*well enough/);
assert.match(say(oswin, "How is Bram Miller?").line, /^Bram Miller\b.*well enough/);
console.log("PASS asked by first name, two of one first name");
console.log("ALL PASS");
