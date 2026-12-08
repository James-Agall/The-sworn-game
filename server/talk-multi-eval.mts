// The multi-turn conversations against the REAL local model (not part of `npm test`). Writes a transcript to read.
//   npx tsx server/talk-multi-eval.mts [out.md] [runs]
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { LlmClient } from "./src/llm/client.js";
import { TALKS, makeVillage, runTalk, summarise, type Turn } from "./talk-multi-lib.mjs";

const out = process.argv[2] ?? path.join(tmpdir(), "talk-multi.md");
const runs = Number(process.argv[3]) || 1;
const client = new LlmClient({ mode: "talk" });
if (!(await client.ping())) { console.error(`No Ollama at ${client.url}`); process.exit(1); }
await client.preload();
const all: Turn[] = [], rows: string[] = [];
for (let run = 1; run <= runs; run++) {
  const village = makeVillage();
  for (const talk of TALKS) {
    rows.push(`## Run ${run}: ${talk.who}`, "");
    const turns = await runTalk(talk, village.get(talk.who)!, client);
    all.push(...turns);
    for (const t of turns) {
      const note = [t.source, t.firstMs ? `${t.firstMs} ms` : "", t.flags.join(", ")].filter(Boolean).join("; ");
      rows.push(`**Hero:** ${t.hero}`, `> ${t.reply}`, `_${note}_`, "");
      console.log(`${t.who}: ${t.hero} -> ${t.reply}  [${note}]`);
    }
  }
}
const summary = { ...summarise(all), rejectedByCheck: client.stats().guardRejected, timedOut: client.stats().timedOut };
const head = [`# Multi-turn talk, model ${client.model}, ${runs} run(s)`, "", ...Object.entries(summary).map(([k, v]) => `- ${k}: ${v}`), "",
  "`family`, `persona`, `repeat` are counted by rule and can miss or over-count. `claim` marks lines to read for invented events.", ""];
writeFileSync(out, [...head, ...rows].join("\n"));
console.log(summary, `\nTranscript: ${out}`);
