// The speaking step (src/llm/speak.ts) without a model: the check, the worked examples, the fallback.
import assert from "node:assert/strict";
import type { LlmClient } from "./src/llm/client.js";
import { SPEAK_EXAMPLES, selfFacts, speak, speakFault, speakInput, type SpeakInput } from "./src/llm/speak.js";
import { converse, resetThreads } from "./src/conversation.js";
import { hero, makeVillage } from "./talk-multi-lib.mjs";

const base: SpeakInput = { name: "Aldo", role: "miller", voice: "", speech: "warm and chatty, wanders off topic", feeling: "", facts: [], family: "You have no family here.", talk: [], heroSaid: "" };
// The examples the model is shown pass the check with their own facts.
const ex: SpeakInput[] = [
  { ...base, facts: ["News you saw yourself: Bandits stopped a cart on the east road."], talk: [{ hero: "Good morning, Aldo.", you: "Good morning to you, friend." }], heroSaid: "How are things?", substance: "Bandits stopped a cart on the east road. I saw it myself." },
  { ...base, name: "Wenna", role: "weaver", speech: "gruff but kind underneath", facts: ["Your family: Piers is your spouse."], family: "Your family: Piers is your spouse.", heroSaid: "Tell me about your family.", substance: "My family is my own business." },
  { ...base, name: "Gil", role: "farmhand", speech: "cheerful, jokes often", facts: ["You like: roast apples; your pastime: whittling."], heroSaid: "Have you ever seen a dragon?", tone: "warm" },
  { ...base, name: "Dunstan", role: "potter", speech: "plain and dry", facts: ["Someone took a goat from the west pen. You only heard of it."], tone: "warm", heroSaid: "Did anyone see who did it?" },
  { ...base, name: "Mora", role: "farmer", speech: "gentle and slow", facts: ["Your family: Tam is your spouse."], family: "Your family: Tam is your spouse. married wed", tone: "warm", heroSaid: "Who were your parents?" },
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
assert.equal(speakFault("asdfgh", { ...base, heroSaid: "asdfgh" }), "parrot");
// Their past: more about it is no contradiction, another answer to the same thing is; a river in it is no invented place.
const past = { ...base, heroSaid: "Tell me about your father.", said: ["When I was little, I wanted to be a farmer like my father.", "I grew up near the river."] };
assert.equal(speakFault("My father worked iron, long ago.", past), null);
assert.equal(speakFault("I grew up by the river, as I said.", { ...past, heroSaid: "Where did you grow up?" }), null);
assert.equal(speakFault("I grew up near the old mill.", { ...past, heroSaid: "Where did you grow up?" }), "contradicts");
assert.equal(speakFault("My mother was a baker.", { ...past, said: ["My mother was a weaver up in the hills."], heroSaid: "What was your mother like?" }), "contradicts");
assert.equal(speakFault("My mother was a good woman, and patient.", { ...past, said: ["My mother was a weaver up in the hills."], heroSaid: "What was your mother like?" }), null);
// A place from the news brought back into talk about their work.
assert.equal(speakFault("I like it, but Blackthorn Camp's south.", { ...base, facts: ["News you heard from others: Blackthorn Camp, a bandit camp, lies to the south of us."], talk: [{ hero: "Is it dangerous?", you: "Blackthorn Camp's south. Not yet." }, { hero: "What do you do?", you: "Heavy work." }], heroSaid: "Do you like it?" }), "harp");
assert.deepEqual(selfFacts("She was quick with words and kept bees.", { ...base, heroSaid: "What was your mother like?" }), ["My mother was quick with words and kept bees."]);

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
assert.equal(speakFault("Oh, the wolves! They took two sheep from the north pasture last night, I saw it myself. Are your own flocks safe?", news), null);
assert.equal(speakFault("I'm married to Bram, as you know.", { ...i, substance: "I have no children. I am married to Bram.", heroSaid: "Any children?" }), "negation");
assert.equal(speakFault("No little ones for us. It's just me and Bram, married these many years.", { ...i, substance: "I have no children. I am married to Bram.", heroSaid: "Any children?" }), null);
assert.equal(speakFault("A dragon? Not that I know of.", { ...i, heroSaid: "Seen a dragon?", substance: undefined, talk: [{ hero: "Seen any?", you: "A dragon? Not that I know of." }] }), "repeat");
// Q1.1 full names: the speaker's first name is their own name too; a neighbour's full name may be said as the first name.
assert.equal(speakFault("Good day to you, Aldo.", { ...base, name: "Aldo Miller" }), "name");
assert.equal(speakFault("Aldo, good day to you.", { ...base, name: "Aldo Miller" }), "name");
assert.equal(speakFault("Good day to you, Aldo Miller.", { ...base, name: "Aldo Miller" }), "name");
{
  const bram = village.get("Bram")!;
  bram.person!.name = "Bram Miller";
  const wed = { ...i, substance: "I am married to Bram Miller.", heroSaid: "Who are you married to?" };
  assert.equal(speakFault("I am married to Bram, as you know.", wed), null);
  assert.equal(speakFault("I am married to Bram Miller, as you know.", wed), null);
  assert.equal(speakFault("I am married to him, as you know.", wed), "lost");
  bram.person!.name = "Bram";
}
console.log("PASS the check refuses invented content and keeps a voiced reply");

// Code review of 2026-12-10: each of these must be refused (Edda: married to Bram, no children, warm).
const free = { ...i, substance: undefined };
const mourning = { ...free, facts: [...i.facts, "You are in mourning for someone who died recently."] };
for (const [out, inp] of [
  ["Did you hear Bram was killed by wolves last night?", free],                       // a question still claims
  ["Have you seen my son?", free],
  ["Aye, Bram was killed.", { ...free, heroSaid: "Is it true Bram was killed?" }],    // the hero's words license nothing
  ["Bram is dead, sad to say.", { ...free, heroSaid: `say: "Bram is dead"` }],
  ["My son is well, thank you.", { ...free, heroSaid: "How is your son?" }],
  ["Bram died recently. I miss him.", mourning],                                     // mourning names no one
  ["Wolves are prowling by the mill.", free],                                         // danger not in the facts
  ["The camp is to the east of here.", { ...free, heroSaid: "Where is it?" }],         // a direction not given
  ["Could you fetch me some herbs from the woods?", free],                            // a task
  ["Here, take this loaf for the road.", free],                                       // a gift
  ["Aldo the miller sends his regards.", free],                                       // an example's person
  ["Mabel was attacked on the road.", free],                                          // harm to a named person
] as const) assert.ok(speakFault(out, inp as SpeakInput), out);
// Must still pass: plain voiced replies that claim nothing new.
const askWord = { ...i, substance: "You mean it? Then do I have your word?", heroSaid: "I'll deal with it." };
for (const [out, inp] of [
  ["Good morning to you! It's a fine day for it.", { ...free, heroSaid: "Good morning." }],
  ["No children, no. Just Bram and me, and that suits us.", { ...i, substance: "I have no children. I am married to Bram.", heroSaid: "Any children?" }],
  ["Bram? He's doing well enough, as far as I know.", { ...i, substance: "Bram is well enough, as far as I know.", heroSaid: "How is Bram?" }],
  ["You mean it? Then I'll have your word on it, will I?", askWord],
  ["I'm sorry, I couldn't say. Nobody here was hurt that I know of.", { ...free, heroSaid: "Was anyone hurt?" }],
] as const) assert.equal(speakFault(out, inp as SpeakInput), null, out);
assert.equal(speakFault("You mean it? Then I will hold you to it.", askWord), null);
// Sayings are not sightings; an answer may use the question's words.
assert.equal(speakFault("Dangerous? I've seen worse, and I've seen enough to know.", { ...free, heroSaid: "Is it dangerous?" }), null);
assert.equal(speakFault("It's hard, but I do what I have to.", { ...free, heroSaid: "Is it hard?" }), null);
assert.equal(speakFault("I've seen bandits by the fence.", { ...free, heroSaid: "Is it dangerous?" }), "event");
// Their own name is not the hero's; their own work is a fact; a parent who lives here is not a made-up past.
assert.equal(speakFault("Good day to you, Edda.", { ...free, heroSaid: "Morning." }), "name");
assert.ok(i.facts.includes("You work as farmer at the barn."), i.facts.join("|"));
{ const tom = village.get("Tom")!, q = "Does your mother work you hard?", ti = speakInput(tom, hero, q, converse(tom, hero, q));
  assert.deepEqual(selfFacts("My mother works me hard, but she's a baker, not a taskmaster.", ti), []); }
resetThreads();
assert.match(converse(edda, hero, "What do you do?").line, /^I work the fields/);
assert.match(converse(edda, hero, "Tell me about your work.").line, /^As I said, I work the fields/);
// "Close by" for "very close"; a four-sentence line may be said in four sentences.
assert.equal(speakFault("It's north-west, close by. Marked in your journal.", { ...i, substance: "It is to the north-west, very close. It is marked in your journal.", heroSaid: "Where is it?" }), null);
assert.equal(speakFault("You mean it. Then I will hold you to it.", askWord), "question");
console.log("PASS review cases: questions, hero words, named deaths, danger, directions, tasks and gifts are refused");

// Off: the written line, no call. On with a model that invents: the written line.
const off = { getMode: () => "off", model: "qwen3:4b" } as unknown as LlmClient;
assert.deepEqual(await speak(edda, hero, "What's on your mind?", r, off), { line: r.line, asked: false });
let rejected = 0;
const liar = { getMode: () => "talk", model: "qwen3:4b", rejectGuard: () => rejected++, chatStream: async () => JSON.stringify({ line: "My daughter Gwen saw the wolves at the mill." }) } as unknown as LlmClient;
const s = await speak(edda, hero, "What's on your mind?", r, liar);
assert.equal(s.line, r.line); assert.ok(s.fault); assert.equal(rejected, 1);
const good = { getMode: () => "talk", model: "gemma3:4b", rejectGuard: () => rejected++, chatStream: async (m: { content: string }[]) => (m.at(-1)!.content.includes("Get across") ? "Oh, " + r.line.charAt(0).toLowerCase() + r.line.slice(1) : null) } as unknown as LlmClient;
assert.notEqual((await speak(edda, hero, "What's on your mind?", r, good)).line, r.line, "gemma answers in plain text and is used");
console.log("PASS off and refused replies fall back to the written line");

// Q7.6: no going off with the hero, no bargains, no made-up source; the hero's own word for a parent on record is fine.
{
  const w: SpeakInput = { ...base, tone: "warm", heroSaid: "Would you walk with me tonight?" };
  assert.equal(speakFault("I'd rather not, but I'll walk with you if you promise to help me tomorrow.", w), "offer");
  assert.equal(speakFault("King Aldwin the Second. I had it from the elders.", { ...w, heroSaid: "whats the kings name", facts: ["What everyone knows: King Aldwin the Second sits the throne."], substance: "King Aldwin the Second sits the throne." }), "event");
}
// A reply is read as it is written: what stands is shown at once, and the model is stopped at the first bad sentence.
{
  const { createServer } = await import("node:http"), { LlmClient: Client } = await import("./src/llm/client.js");
  let line = "", sent = 0;
  const srv = createServer((req, res) => {
    req.resume(); sent = 0;
    const parts = ('{"line":"' + line + '"}').match(/.{1,6}/g)!;
    const next = () => { if (res.destroyed || sent >= parts.length) return void res.end(); res.write(JSON.stringify({ message: { content: parts[sent++] } }) + "\n"); setTimeout(next, 4); };
    next();
  }).listen(0);
  await new Promise((r) => srv.once("listening", r));
  const model = new Client({ url: `http://127.0.0.1:${(srv.address() as { port: number }).port}`, model: "qwen3:4b", mode: "talk" });
  const q = "Have you ever seen a dragon?", turn = async (text: string) => { resetThreads(); line = text; const shown: string[] = []; const d = await speak(edda, hero, q, converse(edda, hero, q), model, 0, (x) => shown.push(x)); return { d, shown, all: Math.ceil((text.length + 11) / 6) }; };
  const bad = await turn("A dragon? Not in all my days, friend. My sister Gwen saw one burn the mill last night. " + "It was as big as a barn and twice as loud. ".repeat(5));
  assert.equal(bad.d.line, "A dragon? Not in all my days, friend.", "the good part is kept");
  assert.ok(bad.shown.includes("A dragon? Not in all my days, friend."), "and was shown before the rest came");
  assert.ok(sent < bad.all * 0.6, `the model was stopped early (${sent} of ${bad.all} pieces)`);
  const fine = await turn("A dragon? Not in all my days, friend.");
  assert.ok(fine.d.line === "A dragon? Not in all my days, friend." && !fine.d.fault);
  srv.close(); srv.closeAllConnections();
}
console.log("PASS a reply is shown and judged sentence by sentence");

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

// Made up about themselves, kept for good (owner, 2026-12-10): invent -> stored -> reused -> saved -> no contradiction.
{
  const { addTalkFacts, memoryOf } = await import("./src/llm/facts.js");
  const { cleanTalkMemory } = await import("@colony/shared/llmTalk");
  const says = (line: string) => ({ getMode: () => "talk", model: "gemma3:4b", rejectGuard: () => {}, chatStream: async () => line }) as unknown as LlmClient;
  const ask = async (q: string, line: string) => { const r = converse(edda, hero, q); return { r, d: await speak(edda, hero, q, r, says(line)) }; };
  resetThreads();
  const first = await ask("Who were your parents?", "My mother was a weaver up in the hills, and she taught me to spin.");
  assert.equal(first.d.fault, undefined, first.d.fault);
  assert.deepEqual(first.d.keep, ["My mother was a weaver up in the hills, and she taught me to spin."]);
  addTalkFacts(edda, hero, { selfClaims: first.d.keep!, heroFacts: [] });   // what the game does once it is shown
  // A later talk: the written line is the kept fact, the model is told it, and a contradiction is refused.
  resetThreads();
  const again = converse(edda, hero, "Tell me about your mother.");
  assert.match(again.line, /^As I told you, my mother was a weaver/);
  assert.ok(speakInput(edda, hero, "Tell me about your mother.", again).facts.some((f) => f.includes("You said before") && f.includes("weaver")));
  const contra = await ask("What was your mother like?", "My mother was a baker in town.");
  assert.equal(contra.d.fault, "contradicts"); assert.equal(contra.d.keep, undefined);
  const same = await ask("What was your mother like?", "My mother was a weaver, as I said, and patient with it.");
  assert.equal(same.d.fault, undefined, same.d.fault);
  // Save and load: the kept fact survives the cleaner the save uses.
  assert.deepEqual(cleanTalkMemory(JSON.parse(JSON.stringify(memoryOf(edda))))?.selfClaims, memoryOf(edda)?.selfClaims);
  // Never stored: weighty claims about other villagers, children, deaths, dangers, places, numbers, and what the hero put in their mouth.
  for (const [q, line] of [
    ["Who were your parents?", "My son Gareth works the mill with me."],
    ["Who were your parents?", "My father died when the wolves came."],
    ["Who were your parents?", "My mother was Mabel's sister."],
    ["Where did you grow up?", "I grew up three days east of here."],
    ["Your mother was a queen, right?", "Yes, my mother was a queen."],
  ] as const) { resetThreads(); const x = await ask(q, line); assert.ok(x.d.fault && !x.d.keep, `${line}: ${x.d.fault}`); }
  // One bad sentence after a good one: the good one is said and kept, the other never.
  resetThreads();
  const part = await ask("Who were your parents?", "My father was a baker. Bram's got a fever.");
  assert.equal(part.d.line, "My father was a baker."); assert.ok(!part.d.keep?.some((x) => /Bram|fever/.test(x)));
  assert.equal(memoryOf(edda)?.selfClaims?.length, 1);
  console.log("PASS what a villager makes up about themselves is kept, reused, saved and never contradicted; forbidden claims are never kept");
}
// Small everyday remarks about neighbours (owner, 2026-12-10): allowed -> stored -> fed back -> saved -> not contradicted.
{
  const { addTalkFacts, memoryOf } = await import("./src/llm/facts.js");
  const { cleanTalkMemory } = await import("@colony/shared/llmTalk");
  const model = (line: string) => ({ getMode: () => "talk", model: "gemma3:4b", rejectGuard: () => {}, chatStream: async () => line }) as unknown as LlmClient;
  const ask = async (q: string, line: string) => { resetThreads(); const r = converse(edda, hero, q); return { r, d: await speak(edda, hero, q, r, model(line)) }; };
  const keep = (d: { remarks?: string[] }) => addTalkFacts(edda, hero, { selfClaims: [], heroFacts: [], remarks: d.remarks });
  for (const [q, line, kept] of [
    ["Is the sky always so red?", "Well enough. Bram's been busy with the barley.", "Bram's been busy with the barley."],
    ["Is the sky always so red?", "Fine, thank you. Mabel's kind, always helps with chores.", "Mabel's kind, always helps with chores."],
    ["Is the sky always so red?", "Fine. Hew whistles while he works.", "Hew whistles while he works."],   // not in the facts, but a neighbour
  ] as const) { const x = await ask(q, line); assert.equal(x.d.fault, undefined, `${line}: ${x.d.fault}`); assert.deepEqual(x.d.remarks, [kept]); keep(x.d); keep(x.d); }
  assert.equal(memoryOf(edda)?.remarks?.length, 3, "deduped");
  assert.deepEqual(cleanTalkMemory(JSON.parse(JSON.stringify(memoryOf(edda))))?.remarks, memoryOf(edda)?.remarks);
  assert.equal(cleanTalkMemory({ exchanges: [], events: [], remarks: Array.from({ length: 40 }, (_, n) => "r" + n) })?.remarks?.length, 24);
  // Fed back when the hero asks about that person, and the written line answers from it with the model off.
  resetThreads();
  const q = "Tell me about Mabel.", r2 = converse(edda, hero, q), i2 = speakInput(edda, hero, q, r2);
  assert.match(r2.line, /As I said: Mabel's kind/);
  assert.doesNotMatch(converse(edda, hero, "And Mabel?").line, /As I said/, "once in a talk");
  assert.ok(i2.facts.some((f) => f.startsWith("You said before about others") && f.includes("Mabel's kind")));
  // A neighbour who has died or left is not brought up again as if still here.
  { const { colonists } = await import("./src/state.js"); const [id, mabel] = [...colonists.entries()].find(([, o]) => o.person?.name === "Mabel")!; colonists.delete(id);
    resetThreads(); const r3 = converse(edda, hero, q), i3 = speakInput(edda, hero, q, r3);
    assert.doesNotMatch(r3.line, /Mabel's kind/); assert.ok(!i3.facts.some((f) => f.startsWith("You said before about others") && f.includes("Mabel"))); colonists.set(id, mabel); }
  assert.ok(i2.facts.includes("Mabel lives in this village and works as artisan at Bakery."), i2.facts.join("|"));
  // Refused and never stored, one of each class.
  const open: SpeakInput = { ...speakInput(edda, hero, "Is the sky always so red?", converse(edda, hero, "Is the sky always so red?")), substance: undefined, talk: [] };
  for (const line of [
    "Mabel died in the night.", "Bram cut his hand and it's bleeding.", "Mabel's been poorly.", "Mabel isn't well.",
    "Hew steals apples.", "Mabel was a thief.", "Bram's in danger out there.", "Hew has gone off somewhere.", "Hew hasn't been seen.",
    "Mabel fancies Hew.", "Mabel's expecting.", "Hew is getting married.", "Tom is Hew's boy, his son.", "Mabel's husband snores.",
    "Mabel and Hew had a quarrel.", "Hew is a liar.", "Mabel needs your help.", "Mabel gave me a loaf.", "Hew is down by the river.",
    "Bram has three cows.", "Hew is a blacksmith.", "Bram bakes at the bakery.", "Mabel's kind. She stole a hen.", "Mabel? She's been sick.",
  ]) assert.ok(speakFault(line, open), line);
  for (const line of ["Mabel's unkind, if you ask me.", "Bram can be lazy.", "Mabel never helps with chores."]) assert.equal(speakFault(line, open), "contradicts", line);
  assert.equal(speakFault("Gwen is a steady soul.", { ...open, heroSaid: "How is Gwen?" }), "other", "an unknown name");
  assert.ok(speakFault("Garrick hums at his work.", open), "an unknown name");
  assert.equal(speakFault("Aye, Hew is a bit of a witch.", { ...open, heroSaid: "Is Hew a witch?" }), "led");
  // Everyday words the hero used may be taken up, about a neighbour or their own past; a greeting may be returned.
  assert.equal(speakFault("Aye, Hew's a hard worker, up before the rest of us.", { ...open, heroSaid: "Is he a hard worker?" }), null);
  assert.equal(speakFault("My father worked iron too, long ago, far from here.", { ...open, heroSaid: "Did your father work iron too?" }), null);
  assert.equal(speakFault("My father was a lord of Riverdale.", { ...open, heroSaid: "Was your father from Riverdale?" }), "led");
  assert.equal(speakFault("Good morning.", { ...open, heroSaid: "Good morning." }), null);
  // Harping on a neighbour or a danger already spoken of, when the hero has moved on; not when they ask after them.
  const gate = { ...open, talk: [{ hero: "Busy day?", you: "Busy, and Mabel's been grumpy about her gate." }] };
  assert.equal(speakFault("A gate for the barn. Mabel won't like it.", { ...gate, heroSaid: "What are you making?" }), "harp");
  assert.equal(speakFault("Mabel? She's grumpy, as I said.", { ...gate, heroSaid: "Why is Mabel grumpy?" }), null);
  assert.equal(speakFault("I keep thinking of the wolves.", { ...open, facts: [...open.facts, "News you saw yourself: Wolves took two sheep."], talk: [{ hero: "Hi", you: "Wolves took two sheep." }], heroSaid: "Nice weather today." }), "harp");
  assert.equal(speakFault("We're growing barley and oats; the weather's been kind.", { ...open, speech: "gruff but kind underneath", heroSaid: "What are you growing?" }), null);
  // What is kept is only what is said of them, as its own clause; junk is not kept.
  const { remarksOf } = await import("./src/llm/remarks.js");
  for (const [line, kept] of [
    ["I've been at the forge since dawn, but Mabel's been grumpy lately.", ["Mabel's been grumpy lately."]],
    ["Hew does the heavy work — mending fences, hauling wood.", ["Hew does the heavy work."]],
    ["I'd rather be with Bram than a pig.", []],
    ["As I said, he mends fences.", []],
    ["The crops are fair, and Edda's well.", []],
    ["I heard Edda makes the best, but I don't know if she's still here.", []],
  ] as const) assert.deepEqual(remarksOf(line, { ...open, heroSaid: "Tell me about Hew." }), kept, line);
  assert.deepEqual(selfFacts("You're welcome, but my name is Oswin, and I've never met my father.", { ...open, heroSaid: "Thanks." }), []);
  assert.deepEqual(selfFacts("My mother was kind, like the river. She taught me to mend nets.", { ...open, heroSaid: "What was your mother like?" }), ["My mother was kind, like the river. She taught me to mend nets."]);
  const bad = await ask("Is the sky always so red?", "Fine. Hew steals apples.");
  assert.ok(bad.d.fault && !bad.d.remarks);
  assert.equal(memoryOf(edda)?.remarks?.length, 3);
  console.log("PASS small remarks about neighbours are kept, fed back and not contradicted; weighty ones are refused");
}
console.log("ALL PASS");
