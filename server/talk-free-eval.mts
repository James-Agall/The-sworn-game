// Free chat against the REAL local model (not part of `npm test`). Writes a transcript to read.
//   node --import tsx talk-free-eval.mts [out.md] [runs]      (SWORN_LLM_MODEL picks the model)
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { LlmClient } from "./src/llm/client.js";
import { askRevoice } from "./src/llm/revoice.js";
import { makeVillage } from "./talk-multi-lib.mjs";
import { FREE_TALKS, runFree, summariseFree, type FreeTurn } from "./talk-free-lib.mjs";

const out = process.argv[2] ?? path.join(tmpdir(), "talk-free.md");
const runs = Number(process.argv[3]) || 1;
const client = new LlmClient({ mode: "talk" });
if (!(await client.ping())) { console.error(`No Ollama at ${client.url}`); process.exit(1); }
await client.preload();
// Warm up untimed (see talk-multi-eval.mts).
for (let i = 0; i < 3; i++) await askRevoice(client, "dry and wry", "Good day to you. Wolves took two sheep from the north pasture last night.", 60000);
const all: FreeTurn[] = [], rows: string[] = [];
for (let run = 1; run <= runs; run++) {
  const village = makeVillage();
  for (const talk of FREE_TALKS) {
    rows.push(`## Run ${run}: ${talk.who}${talk.companion ? " (companion)" : ""}`, "");
    const turns = await runFree(talk, village.get(talk.who)!, client);
    all.push(...turns);
    for (const t of turns) {
      const note = [t.path, t.ms ? `${t.ms} ms` : "", t.fallback ? "guard rejected: template" : "", t.flags.join(", ")].filter(Boolean).join("; ");
      rows.push(`**Hero:** ${t.hero}`, `> ${t.reply}`, ...(t.rejected ? [`> model said (${t.rejected.replace(/\s*\n\s*/g, " ")})`] : []), `_${note}_`, "");
      console.log(`${t.who}: ${t.hero} -> ${t.reply}  [${note}]${t.rejected ? "  REJECTED " + t.rejected : ""}`);
    }
  }
}
const summary = summariseFree(all);
const head = [`# Free chat, model ${client.model}, ${runs} run(s)`, "", ...Object.entries(summary).map(([k, v]) => `- ${k}: ${v}`), "",
  "Counted on free-chat replies only. `event` marks a reply with an event word (stole, saw, died...) found in neither its facts nor the hero's words: read those by hand.", ""];
writeFileSync(out, [...head, ...rows].join("\n"));
console.log(summary, `\nTranscript: ${out}`);
