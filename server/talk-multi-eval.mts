// The multi-turn conversations against the REAL local model (not part of `npm test`). Writes a transcript to read.
//   npx tsx server/talk-multi-eval.mts [out.md] [runs]
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { LlmClient } from "./src/llm/client.js";
import { TALKS, makeVillage, runTalk, summarise, type Turn } from "./talk-multi-lib.mjs";
import { askRevoice, revoiceAsText } from "./src/llm/revoice.js";

const out = process.argv[2] ?? path.join(tmpdir(), "talk-multi.md");
const runs = Number(process.argv[3]) || 1;
const client = new LlmClient({ mode: "talk" });
if (!(await client.ping())) { console.error(`No Ollama at ${client.url}`); process.exit(1); }
await client.preload();
// Warm up untimed, with a long timeout: the first chat calls after a load are slow (20 s and more for gemma3:4b), and
// against the 4000 ms re-voice timeout three of them trip the client's breaker, so every timed call is refused (the
// invalid gemma3:4b run). Same steps for every model.
for (let i = 0; i < 3; i++) {
  const t = performance.now();
  const r = await askRevoice(client, "dry and wry", "Good day to you. Wolves took two sheep from the north pasture last night.", 60000);
  console.log(`warm-up ${i + 1}: ${Math.round(performance.now() - t)} ms: ${r ?? "(no answer)"}`);
}
const warmStats = client.stats();
if (warmStats.succeeded < 5) { console.error("The model did not answer the warm-up calls.", warmStats); process.exit(1); }
const all: Turn[] = [], rows: string[] = [];
for (let run = 1; run <= runs; run++) {
  const village = makeVillage();
  for (const talk of TALKS) {
    rows.push(`## Run ${run}: ${talk.who}`, "");
    const turns = await runTalk(talk, village.get(talk.who)!, client);
    all.push(...turns);
    for (const t of turns) {
      const note = [t.source, t.firstMs ? `${t.firstMs} ms` : "", t.fault ? `not used: ${t.fault}` : "", t.flags.join(", ")].filter(Boolean).join("; ");
      rows.push(`**Hero:** ${t.hero}`, `> ${t.reply}`, ...(t.model && t.model !== t.reply ? [`> model said: ${t.model.replace(/\s*\n\s*/g, " / ")}`] : []), `_${note}_`, "");
      console.log(`${t.who}: ${t.hero} -> ${t.reply}  [${note}]`);
    }
  }
}
const st = client.stats();
const summary = { ...summarise(all), rejectedByCheck: st.guardRejected - warmStats.guardRejected, timedOut: st.timedOut - warmStats.timedOut };
const head = [`# Multi-turn talk, model ${client.model} (re-voice answers in ${revoiceAsText(client.model) ? "plain text" : "JSON"}), ${runs} run(s)`, "", ...Object.entries(summary).map(([k, v]) => `- ${k}: ${v}`), "",
  "`family`, `persona`, `repeat` are counted by rule and can miss or over-count. `claim` marks lines to read for invented events.", ""];
writeFileSync(out, [...head, ...rows].join("\n"));
console.log(summary, `\nTranscript: ${out}`);
