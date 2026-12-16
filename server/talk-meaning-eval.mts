// How many typed lines are understood (server/talk-meaning-set.json): by the patterns alone, and with the model reading
// the rest (src/llm/meaning.ts). From server/: node ../node_modules/tsx/dist/cli.mjs talk-meaning-eval.mts [model] [--fresh]
// "fresh" holds lines written after the prompt and patterns were settled: never tune on those.
import { readFileSync } from "node:fs";
import { LlmClient } from "./src/llm/client.js";
import { readMeaning } from "./src/llm/meaning.js";
import { unclear, understand } from "./src/conversation.js";
import { effectIntent } from "./src/llm/intents.js";

const set = (JSON.parse(readFileSync(new URL("./talk-meaning-set.json", import.meta.url), "utf8")) as { tuned: [string, string][]; fresh: [string, string][] })[process.argv.includes("--fresh") ? "fresh" : "tuned"];
const client = new LlmClient({ mode: "talk", ...(process.argv[2] && process.argv[2] !== "--fresh" ? { model: process.argv[2] } : {}), failures: 1e9 });
await client.preload();
// A pattern's answer in the set's words. Open questions and the hero's own life are chat.
const same: Record<string, string> = { promiseAsk: "promise", other: "chat", react: "chat", taste: "chat", lore: "chat" };
// Two readings that lead to the same answer, or where either is fair.
const fair: Record<string, string[]> = { "Is it safe around here?": ["mind"], "Tell me what's going on.": ["mind"], "Had any arguments lately?": ["news"], "Who do you spend your evenings with?": ["family"], "Who do you share your house with?": ["friends"], "That means a lot to me, friend.": ["chat"], "You are not alone in this.": ["offer"], "Are you cross with me?": ["rivals"] };
let right = 0, alone = 0, risky = 0;
const ms: number[] = [];
for (const [line, want] of set) {
  const effect = effectIntent(line), move = understand(line, { names: ["Bram", "Mabel"] });
  let got = effect === "insult" ? "threat" : effect ?? same[move] ?? move, by = "pattern";
  const ok = (g: string) => g === want || !!fair[line]?.includes(g);
  if (ok(got)) alone++;
  if (!effect && unclear(line, move)) {
    const t = performance.now(), m = await readMeaning(line, "", client);
    ms.push(performance.now() - t); by = "model"; got = m && m !== "chat" ? m : same[move] ?? move;
  }
  if (ok(got)) right++; else console.log(`WRONG ${by.padEnd(7)} ${got.padEnd(9)} (${want}) ${line}`);
  if (by === "pattern" && !ok(got) && ["comfort", "apologise", "threat"].includes(got)) risky++;
}
ms.sort((a, b) => a - b);
console.log(`${right}/${set.length} right (${Math.round(right / set.length * 100)} %), patterns alone ${alone}; model asked ${ms.length} times, median ${Math.round(ms[ms.length >> 1])} ms, longest ${Math.round(ms.at(-1)!)} ms; wrong lines that would act without a button: ${risky}`);
process.exit(0);
