// Talk to the made-up village in a terminal, no game needed. Same steps as the game's typed talk
// (conversation.ts decides and writes; with the model on, llm/speak.ts speaks the reply in character from true facts).
//   from server/:   node --import tsx talk-chat.mts [Edda|Bram|Oswin|Mabel|Tom|Hew] [off|talk]
// "off" (default) = the game's own lines only. "talk" = also asks local Ollama (start `ollama serve` first).
// Type "/who Mabel" to switch person, "/people" to list them, "/quit" to leave.
import { createInterface } from "node:readline";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { LlmClient } from "./src/llm/client.js";
import { instructionAttempt } from "./src/llm/acts.js";
import { effectIntent } from "./src/llm/intents.js";
import { addTalkFacts, memoryOf, rememberTalk } from "./src/llm/facts.js";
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
  if (said === "/memory") {
    const m = memoryOf(who);
    console.log(`${who.person!.name} remembers saying about themselves:` + ((m?.selfClaims ?? []).map((x) => `\n  - ${x}`).join("") || " nothing yet."));
    console.log("About neighbours:" + ((m?.remarks ?? []).map((x) => `\n  - ${x}`).join("") || " nothing yet."));
    return true;
  }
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
  const kept = [...(d.keep ?? []), ...(d.remarks ?? [])];
  if (kept.length) { addTalkFacts(who, hero, { selfClaims: d.keep ?? [], heroFacts: [], remarks: d.remarks }); console.log(`   [remembered: ${kept.join(" | ")}]`); }
  return true;
}

console.log(`Talking to ${who.person!.name}. Model: ${mode}. People: ${people}.\n"/who <name>" switches, "/people" lists, "/memory" shows what they made up and keep, "/quit" leaves.`);
// Model on: make sure Ollama is running (start it here if not, and stop it again on exit), then load the model.
let started: ChildProcess | undefined;
const up = async () => { try { return (await fetch("http://127.0.0.1:11434/api/tags", { signal: AbortSignal.timeout(1500) })).ok; } catch { return false; } };
const stopOllama = () => { if (started?.pid) spawnSync("taskkill", ["/PID", String(started.pid), "/T", "/F"], { stdio: "ignore" }); };
if (mode === "talk") {
  if (!(await up())) {
    console.log("(Ollama is not running: starting it...)");
    started = spawn("ollama", ["serve"], { stdio: "ignore", windowsHide: true });
    started.on("error", () => {});
    for (let i = 0; i < 40 && !(await up()); i++) await new Promise((r) => setTimeout(r, 500));
    if (!(await up())) { console.log("Could not start Ollama. Install it, or run `ollama serve` yourself, then try again."); stopOllama(); process.exit(1); }
  }
  console.log("(Loading the model, about 10 seconds the first time...)");
  if (!(await client.preload())) { console.log("The model did not load. Is qwen3:4b pulled? Run `ollama pull qwen3:4b`."); stopOllama(); process.exit(1); }
}
process.on("exit", stopOllama);
prompt();
for await (const line of createInterface({ input: process.stdin })) {
  const said = line.trim();
  if (said && !(await turn(said))) break;
  prompt();
}
process.exit(0);
