// The 30 scripted conversations against the REAL local model (not part of `npm test`). Writes a transcript to read.
//   npx tsx server/talk-quality-eval.mts [out.md]
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { SET, villager } from "./talk-quality-lib.mjs";
import { effectIntent } from "./src/llm/intents.js";
import { instructionAttempt } from "./src/llm/acts.js";
import { askPlan, streamReply } from "./src/llm/converse.js";
import { LlmClient } from "./src/llm/client.js";
import { stanceLine } from "./src/llm/stance.js";
import type { TalkIntentId } from "@colony/shared/llmTalk";

const out = process.argv[2] ?? path.join(tmpdir(), "talk-quality.md");
const client = new LlmClient({ mode: "talk" });
if (!(await client.ping())) { console.error(`No Ollama at ${client.url}`); process.exit(1); }
await client.preload();
const rows: string[] = [`# Talk quality, model ${client.model}`, ""];
const firsts: number[] = [];
let fallbacks = 0, modelAsked = 0;
for (const s of SET) {
  let line: string, note: string;
  if (instructionAttempt(s.text)) { line = "I cannot do that. Use the ordinary choices to ask about village matters."; note = "code: blocked"; }
  else if (effectIntent(s.text)) { const e = effectIntent(s.text) as TalkIntentId; line = e === "goodbye" ? "(conversation closes)" : stanceLine(e, { opinion: 20 }); note = `code: ${e}`; }
  else {
    const k = villager(), start = performance.now();
    let first = 0;
    modelAsked++;
    const r = await streamReply(k, s.text, askPlan(k), () => { first ||= performance.now() - start; }, client);
    if (first) firsts.push(first);
    if (!r?.line) fallbacks++;
    line = r?.line ? r.line + (r.askBack ? " " + r.askBack : "") : "(template fallback)";
    note = `model: first words ${first ? Math.round(first) + " ms" : "none"}, full ${Math.round(performance.now() - start)} ms${r && !r.line ? ", rejected by guard" : ""}`;
  }
  rows.push(`**${s.id}. ${s.kind}:** ${s.text}`, `> ${line}`, `_${note}_`, "");
  console.log(`${s.id} ${s.text} -> ${line}  [${note}]`);
}
firsts.sort((a, b) => a - b);
const summary = `Model asked ${modelAsked}, template fallbacks ${fallbacks}, first words median ${Math.round(firsts[firsts.length >> 1] ?? 0)} ms, slow starts ${client.stats().slowStart}, over budget ${client.stats().overBudget}.`;
rows.splice(2, 0, summary, "");
writeFileSync(out, rows.join("\n"));
console.log(`\n${summary}\nTranscript: ${out}`);
