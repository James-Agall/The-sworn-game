// Talk to the made-up village in a terminal, no game needed. Same steps as the game's typed talk
// (conversation.ts decides and writes; with the model on, llm/speak.ts speaks the reply in character from true facts).
//   from server/:   node --import tsx talk-chat.mts [Edda|Bram|Oswin|Mabel|Tom|Hew] [off|talk]
// "off" (default) = the game's own lines only. "talk" = also asks local Ollama (start `ollama serve` first).
// Type "/who Mabel" to switch person, "/people" to list them, "/quit" to leave.
import { createInterface } from "node:readline";
import { LlmClient } from "./src/llm/client.js";
import { instructionAttempt } from "./src/llm/acts.js";
import { effectIntent } from "./src/llm/intents.js";
import { rememberTalk } from "./src/llm/facts.js";
import { stanceLine } from "./src/llm/stance.js";
import { awaitingWord, converse } from "./src/conversation.js";
import { speak } from "./src/llm/speak.js";
import type { TalkIntentId } from "@colony/shared/llmTalk";
import { hero, makeVillage } from "./talk-multi-lib.mjs";

const village = makeVillage();
const mode = process.argv[3] === "talk" ? "talk" : "off";
const client = new LlmClient({ mode });
let who = village.get(process.argv[2] ?? "Edda") ?? village.get("Edda")!;
const people = [...village.keys()].join(", ");
const prompt = () => process.stdout.write(`\nYou -> ${who.person!.name}: `);

async function turn(said: string): Promise<boolean> {
  if (said === "/quit") return false;
  if (said === "/people") { console.log(people); return true; }
  if (said.startsWith("/who ")) {
    const n = village.get(said.slice(5).trim());
    if (n) { who = n; console.log(`Now talking to ${n.person!.name}.`); } else console.log("No such person. " + people);
    return true;
  }
  if (instructionAttempt(said)) { console.log("I cannot do that. Use the ordinary choices to ask about village matters."); return true; }
  const effect = effectIntent(said) as TalkIntentId | null;
  if (effect) {
    const m = who.person!.village!;
    console.log(effect === "goodbye" ? "(conversation closes)" : `${who.person!.name}: ${stanceLine(effect, { opinion: m.opinion, trait: m.trait })}`);
    return true;
  }
  const r = converse(who, hero, said);
  const d = await speak(who, hero, said, r, client);
  console.log(`${who.person!.name}: ${d.line}`);
  console.log(`   [${r.move}${d.line !== r.line ? `, spoken by the model in ${d.ms} ms` : ""}${d.fault ? `, model not used (${d.fault}): ${d.model ?? ""}` : ""}]`);
  if (r.suggest.length && (mode === "off" || awaitingWord(who, hero))) console.log(`   You could say: ${r.suggest.map((s) => `"${s}"`).join("  ")}`);
  rememberTalk(who, hero, r.move, said, d.line, {});
  return true;
}

console.log(`Talking to ${who.person!.name}. Model: ${mode}. People: ${people}.\n"/who <name>" switches, "/people" lists, "/quit" leaves.`);
if (mode === "talk") { console.log("(Loading the model...)"); await client.preload(); }
prompt();
for await (const line of createInterface({ input: process.stdin })) {
  const said = line.trim();
  if (said && !(await turn(said))) break;
  prompt();
}
process.exit(0);
