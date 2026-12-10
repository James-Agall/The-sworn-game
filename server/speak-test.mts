// The speaking step (src/llm/speak.ts) without a model: the check, the worked examples, the fallback.
import assert from "node:assert/strict";
import type { LlmClient } from "./src/llm/client.js";
import { SPEAK_EXAMPLES, speak, speakFault, speakInput, type SpeakInput } from "./src/llm/speak.js";
import { converse, resetThreads } from "./src/conversation.js";
import { hero, makeVillage } from "./talk-multi-lib.mjs";

const base: SpeakInput = { name: "Aldo", role: "miller", voice: "", speech: "warm and chatty, wanders off topic", feeling: "", facts: [], family: "You have no family here.", talk: [], heroSaid: "" };
// The examples the model is shown pass the check with their own facts.
const ex: SpeakInput[] = [
  { ...base, facts: ["News you saw yourself: Bandits stopped a cart on the east road."], talk: [{ hero: "Good morning, Aldo.", you: "Good morning to you, friend." }], heroSaid: "How are things?", substance: "Bandits stopped a cart on the east road. I saw it myself." },
  { ...base, name: "Wenna", role: "weaver", speech: "gruff but kind underneath", facts: ["Your family: Piers is your spouse."], family: "Your family: Piers is your spouse.", heroSaid: "Tell me about your family.", substance: "My family is my own business." },
  { ...base, name: "Gil", role: "farmhand", speech: "cheerful, jokes often", facts: ["You like: roast apples; your pastime: whittling."], heroSaid: "Have you ever seen a dragon?", tone: "warm" },
  { ...base, name: "Mora", role: "farmer", speech: "gentle and slow", facts: ["Your family: Tam is your spouse."], family: "Your family: Tam is your spouse. married wed", tone: "warm", heroSaid: "Who were your parents?", substance: "My parents are not here; I do not talk of them much. I am married to Tam." },
];
// A warm villager does not turn the hero away, offer "more" or drag in her stew; a cold one may be curt.
const warm: SpeakInput = { ...base, tone: "warm", tastes: ["stew", "whittling"], heroSaid: "Any children?" };
assert.equal(speakFault("I don't need to talk about that with you right now.", warm), "tone");
assert.equal(speakFault("Not yet. I'll tell you more if you want to hear.", warm), "filler");
assert.equal(speakFault("Not yet, friend. I've got a new stew on the fire.", warm), "persona");
assert.equal(speakFault("Not yet, friend. I haven't thought that far ahead.", warm), null);
assert.equal(speakFault("That's none of your business.", { ...warm, tone: "cold" }), null);
SPEAK_EXAMPLES.forEach((x, i) => assert.equal(speakFault(x.reply, ex[i]), null, x.reply));
console.log("PASS the worked examples pass the check");

const village = makeVillage(), edda = village.get("Edda")!;
resetThreads();
const r = converse(edda, hero, "What's on your mind?");
const i = speakInput(edda, hero, "What's on your mind?", r);
assert.ok(i.facts.some((f) => /Bram is your spouse/.test(f)) && i.substance === r.line);
assert.match(r.line, /Wolves took two sheep|Blackthorn Camp/);
// Refused: invented people / relatives / sightings, a lost place or "not", a repeat. Kept: the same news in a voice.
const news = { ...i, substance: "Wolves took two sheep from the north pasture last night. I saw it myself.", heroSaid: "What's on your mind?" };
for (const [out, why] of [
  ["Wolves took two sheep from the north pasture, and Garrick says he saw them.", "guard"],
  ["Wolves took two sheep from the north pasture last night. My son saw it too.", "family"],
  ["Wolves took two sheep last night. I saw it myself, the poor things.", "lost"],
  ["The wolves, love. Two sheep gone from the north pasture last night, and I saw it with my own eyes. Bram stole one back.", "event"],
] as const) assert.equal(speakFault(out, news), why, out);
assert.equal(speakFault("A few villagers saw it, but I don't know who.", { ...news, substance: undefined, heroSaid: "Did anyone see who did it?" }), "event");
assert.equal(speakFault("The north pasture, last night: wolves took two sheep. I saw it myself, and I was the one who found them.", news), null);
assert.equal(speakFault("Oh, the wolves! They took two sheep from the north pasture last night, I saw it myself. Have you seen them about?", news), null);
assert.equal(speakFault("I'm married to Bram, as you know.", { ...i, substance: "I have no children. I am married to Bram.", heroSaid: "Any children?" }), "negation");
assert.equal(speakFault("No little ones for us. It's just me and Bram, married these many years.", { ...i, substance: "I have no children. I am married to Bram.", heroSaid: "Any children?" }), null);
assert.equal(speakFault("A dragon? Not that I know of.", { ...i, heroSaid: "Seen a dragon?", substance: undefined, talk: [{ hero: "Seen any?", you: "A dragon? Not that I know of." }] }), "repeat");
console.log("PASS the check refuses invented content and keeps a voiced reply");

// Off: the written line, no call. On with a model that invents: the written line.
const off = { getMode: () => "off", model: "qwen3:4b" } as unknown as LlmClient;
assert.deepEqual(await speak(edda, hero, "What's on your mind?", r, off), { line: r.line, asked: false });
let rejected = 0;
const liar = { getMode: () => "talk", model: "qwen3:4b", rejectGuard: () => rejected++, chat: async () => JSON.stringify({ line: "My daughter Gwen saw the wolves at the mill." }) } as unknown as LlmClient;
const s = await speak(edda, hero, "What's on your mind?", r, liar);
assert.equal(s.line, r.line); assert.ok(s.fault); assert.equal(rejected, 1);
const good = { getMode: () => "talk", model: "gemma3:4b", rejectGuard: () => rejected++, chat: async (m: { content: string }[]) => (m.at(-1)!.content.includes("Get across") ? "Oh, " + r.line.charAt(0).toLowerCase() + r.line.slice(1) : null) } as unknown as LlmClient;
assert.notEqual((await speak(edda, hero, "What's on your mind?", r, good)).line, r.line, "gemma answers in plain text and is used");
console.log("PASS off and refused replies fall back to the written line");

// The owner's talk-chat failures, written lines (model off): each gets a real answer.
resetThreads();
const says = (q: string) => converse(edda, hero, q);
assert.equal(says("what does bram do").line, "Bram works the fields.");
assert.match(says("where are we").line, /Kingdom of Ashwick/);
assert.match(says("what country are we in").line, /Kingdom of Ashwick/);
assert.equal(says("what do you think of me").move, "opinion");
says("Do you have friends?");
assert.match(says("Who don't you like?").line, /As I said/);
assert.ok(!says("Tell me about your family.").suggest.includes("Tell me about your family."));
console.log("PASS the owner's questions get real written answers");
console.log("ALL PASS");
