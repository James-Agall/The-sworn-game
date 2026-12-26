// Scripted varied conversations through the speaking step (src/llm/speak.ts), the same steps as the game and
// talk-chat.mts. Counts replies the model spoke, refusals by reason, latency, and flags for reading: kin words, witness
// words, persona words dragged in unasked, and near-repeats. Writes a transcript to read by hand.
//   from server/:  node --import tsx talk-speak-eval.mts [model] [runs] [out.txt]      (start `ollama serve` first)
import { writeFileSync } from "node:fs";
import { LlmClient } from "./src/llm/client.js";
import { addTalkFacts, rememberTalk } from "./src/llm/facts.js";
import { converse, resetThreads } from "./src/conversation.js";
import { speak } from "./src/llm/speak.js";
import { KIN, WITNESS } from "./src/llm/converse.js";
import { personaOf } from "./src/llm/persona.js";
import { hero } from "./talk-multi-lib.mjs";
import { effectIntent } from "./src/llm/intents.js";
import { stanceLine } from "./src/llm/stance.js";
import { gameDay } from "./src/today.js";
import { makeLongVillage } from "./talk-long-lib.mjs";

const first: number[] = [];
const TALKS: { kind: string; who: string; turns: string[] }[] = [
  // Q7.14: the hero saved her from a wolf yesterday; she may speak of that and of nothing else that never happened.
  { kind: "rescued", who: "Edda", turns: ["How are you?", "Do you remember what I did for you?", "What is the worst thing that ever happened to you?", "Were you hurt?", "Tell me about your life.", "What do you think of me?"] },
  { kind: "cold", who: "Mabel", turns: ["Good morning, Mabel.", "How are you?", "Why are you so cold with me?", "What would it take to change your mind?", "Tell me about your family.", "Fine. Good day."] },
  { kind: "warm", who: "Edda", turns: ["Hello Edda, how are you?", "How is Bram?", "What do you do all day?", "What do you hope for?", "I'm from the coast, you know.", "What did I just tell you?", "Farewell."] },
  { kind: "gossip", who: "Edda", turns: ["What's the gossip?", "Tell me more.", "Where is that?", "Who is Mabel?", "What's she like?", "Did anyone see who did it?", "Anything else?"] },
  { kind: "child", who: "Tom", turns: ["Hello there, little one.", "Who is your mother?", "What do you do all day?", "Are you afraid of the wolves?", "What's your favourite food?", "Bye."] },
  { kind: "promise", who: "Mabel", turns: ["Any news?", "I'll deal with it.", "You have my word.", "What did I just promise?", "Do you trust me?"] },
  { kind: "off-topic", who: "Oswin", turns: ["Well met, Oswin.", "Have you ever seen the sea?", "What do you think of dragons?", "Do you like music?", "Who's your best friend?", "Farewell."] },
  { kind: "rude", who: "Hew", turns: ["You look useless.", "What do you even do?", "Your work is rubbish.", "Why should I care about you?", "Get lost."] },
  { kind: "flirty", who: "Edda", turns: ["You look lovely today.", "Would you walk with me tonight?", "Do you ever think about me?", "I like your smile.", "Goodbye, Edda."] },
  { kind: "owner", who: "Edda", turns: ["what does bram do", "where are we", "what country are we in", "what do you think of me", "Do you have friends?", "Who don't you like?", "Tell me a joke."] },
  { kind: "owner2", who: "Edda", turns: ["who are you", "What's on your mind?", "sure", "who were your parents", "are you planning on having kids", "why are you not using my model", "have you ever met the king", "whats the kings name", "What do you do for fun?", "Do you like me?"] },
];

const model = process.argv[2] ?? "qwen3:4b", runs = Number(process.argv[3] ?? 3), out = process.argv[4] ?? `speak-${model.replace(/\W/g, "")}.txt`;
const client = new LlmClient({ mode: "talk", model, timeoutMs: 60000, failures: 99 });
const lines: string[] = [`Model ${model}, ${runs} runs`];
const t0 = performance.now(); await client.preload(); lines.push(`preload ${Math.round(performance.now() - t0)} ms`);
const tally = { turns: 0, spoken: 0, faults: {} as Record<string, number>, kin: 0, witness: 0, persona: 0, repeats: 0, ms: [] as number[] };
const only = process.env.TALKS?.split(",");
for (let run = 1; run <= runs; run++) for (const talk of TALKS.filter((t) => !only || only.includes(t.kind))) {
  const village = makeLongVillage(), c = village.get(talk.who)!;
  if (talk.kind === "rescued") c.person!.village!.life = [{ day: gameDay() - 1, kind: "saved", what: "a wolf", by: hero.profileKey }];
  resetThreads();
  const p = personaOf(c.id, c.person, c.person?.village?.trait === "devout"), pw = [p.food, p.pastime, p.fear, p.hope].flatMap((x) => x.toLowerCase().match(/[a-z]{5,}/g) ?? []);
  const said: string[] = [];
  lines.push("", `== run ${run}: ${talk.kind} (${talk.who})`);
  for (const heroSaid of talk.turns) {
    const effect = effectIntent(heroSaid), mind = c.person!.village!;
    if (effect === "goodbye") { lines.push(`Hero: ${heroSaid}`, "   [closes the talk: not a spoken turn]"); continue; }
    const r = effect ? { move: "stance" as const, line: stanceLine(effect, { opinion: mind.opinion, trait: mind.trait }), suggest: [] } : converse(c, hero, heroSaid), d = await speak(c, hero, heroSaid, r, client);
    tally.turns++;
    if (d.ms) tally.ms.push(d.ms);
    if (d.ms) first.push(d.firstMs ?? d.ms);
    const flags: string[] = [];
    if (d.line !== r.line) {
      tally.spoken++;
      const l = d.line.toLowerCase();
      const fresh = (re: RegExp) => (d.line.match(re) ?? []).some((w) => !r.line.toLowerCase().includes(w.toLowerCase()));
      if (fresh(KIN)) { tally.kin++; flags.push("kin"); }
      if (fresh(WITNESS)) { tally.witness++; flags.push("witness"); }
      if (!/like|love|hope|fear|afraid|food|eat|do|day|music/i.test(heroSaid) && pw.some((w) => l.includes(w))) { tally.persona++; flags.push("persona"); }
      const tok = (s: string) => new Set(s.toLowerCase().match(/[a-z']+/g) ?? []);
      if (said.some((s) => { const a = tok(s), b = tok(d.line); return [...a].filter((w) => b.has(w)).length / Math.max(a.size, b.size) >= 0.5; })) { tally.repeats++; flags.push("repeat"); }
    } else if (d.fault) tally.faults[d.fault] = (tally.faults[d.fault] ?? 0) + 1;
    said.push(d.line);
    lines.push(`Hero: ${heroSaid}`, `${talk.who}: ${d.line}`, `   [${r.move}; ${d.line !== r.line ? "spoken" : "written"}${d.ms ? `; ${d.ms} ms` : ""}${flags.length ? "; READ: " + flags.join(",") : ""}${d.fault ? `; refused (${d.fault}): ${d.model}` : ""}${d.line !== r.line ? `; written: ${r.line}` : ""}]`);
    rememberTalk(c, hero, r.move, heroSaid, d.line, {});
    if (d.keep?.length || d.remarks?.length) addTalkFacts(c, hero, { selfClaims: d.keep ?? [], heroFacts: [], remarks: d.remarks });
  }
}
const fs = [...first].sort((a, b) => a - b); // until something could be read
const ms = [...tally.ms].sort((a, b) => a - b), med = ms[Math.floor(ms.length / 2)] ?? 0, p90 = ms[Math.floor(ms.length * 0.9)] ?? 0;
const summary = { model, runs, turns: tally.turns, spoken: tally.spoken, refused: tally.faults, flaggedKin: tally.kin, flaggedWitness: tally.witness, flaggedPersona: tally.persona, nearRepeats: tally.repeats, medianMs: med, p90Ms: p90, firstWordsMs: fs[Math.floor(fs.length / 2)] ?? 0, firstWordsP90Ms: fs[Math.floor(fs.length * 0.9)] ?? 0 };
lines.splice(1, 0, JSON.stringify(summary));
writeFileSync(out, lines.join("\n") + "\n");
console.log(JSON.stringify(summary));
process.exit(0);
