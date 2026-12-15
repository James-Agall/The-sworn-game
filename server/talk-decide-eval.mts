// The short JSON jobs (strategy.ts chooseOption, converse.ts extractFacts) with a real model: how many answers are
// valid and in time, how long they take, and how often a pick with one plainly best option finds it.
//   from server/:  node --import tsx talk-decide-eval.mts [model] [runs]      (start `ollama serve` first)
import { LlmClient } from "./src/llm/client.js";
import { chooseOption, type Situation, type StrategyOption } from "./src/llm/strategy.js";
import { extractFacts } from "./src/llm/converse.js";
import { villager } from "./talk-quality-lib.mjs";

const model = process.argv[2] ?? "qwen3.5:4b", runs = Number(process.argv[3] ?? 5);
const client = new LlmClient({ mode: "talk", model, timeoutMs: 60000, failures: 1e9 });
await client.preload();
const EDGES = ["north", "south", "west", "east"];
const cases: { kind: string; best?: string; s: Situation; o: StrategyOption[] }[] = [];
for (const [n, walls] of [[0, 21, 14, 18], [16, 2, 24, 11], [9, 30, 1, 12], [22, 17, 13, 3]].entries())
  cases.push({ kind: "raid edge", best: EDGES[walls.indexOf(Math.min(...walls))], s: { summary: "A raid forms tonight. Choose the edge to approach from.", facts: EDGES.map((e, i) => `${e} edge: ${walls[i]} wall, gate and tower tiles on that side of the town`) }, o: EDGES.map((e) => ({ id: e, label: `${e} edge` })) });
for (const g of [[6, 0, 3], [4, 5, 0], [8, 2, 7]]) {
  const t = ["the town center", "the farm barn", "the market"].map((x, i) => ({ id: ["towncenter", "farms", "market"][i], label: `${x}, guarded by ${g[i]}` }));
  cases.push({ kind: "raid target", best: t[g.indexOf(Math.min(...g))].id, s: { summary: "Your raiders are about to march. Choose what to strike.", facts: t.map((x) => x.label) }, o: t });
}
const TACTICS = [["pitched", "advance and fight"], ["withdraw", "retreat in good order"], ["flank", "send some round the side"], ["target_archers", "run at their archers"]].map(([id, label]) => ({ id, label }));
for (const f of [["we are 4 (lost 70%), morale 20", "their soldiers near: 14, archers 5", "our strength against theirs: 0.3"], ["we are 18 (lost 5%), morale 85", "their soldiers near: 6, archers 4", "our strength against theirs: 2.6"]])
  cases.push({ kind: "tactic", s: { summary: "Your war band is in a fight. Choose its tactic.", facts: [...f, "it is night", "we are raiders far from home"] }, o: TACTICS });

const tally: Record<string, { asked: number; valid: number; best: number; judged: number; ms: number[] }> = {};
const row = (k: string) => (tally[k] ??= { asked: 0, valid: 0, best: 0, judged: 0, ms: [] });
for (let n = 0; n < runs; n++) {
  for (const c of cases) {
    const t = performance.now(), d = await chooseOption(c.s, c.o, "none", client), r = row(c.kind);
    r.asked++; r.ms.push(performance.now() - t);
    if (d.by !== "model") continue;
    r.valid++;
    if (c.best) { r.judged++; if (d.id === c.best) r.best++; }
  }
  for (const [hero, you] of [["I grew up on the coast. Do you like bread?", "I bake it every morning, and I never tire of the smell."], ["Any news?", "None that I have heard."], ["My brother is a smith.", "I was always afraid of the forge."]]) {
    const t = performance.now(), x = await extractFacts(villager(), hero, you, () => true, client), r = row("extract");
    r.asked++; r.ms.push(performance.now() - t); if (x) r.valid++;
  }
}
for (const [kind, r] of Object.entries(tally)) {
  const ms = r.ms.sort((a, b) => a - b), at = (q: number) => Math.round(ms[Math.min(ms.length - 1, Math.floor(ms.length * q))]);
  console.log(JSON.stringify({ model, kind, asked: r.asked, valid: r.valid, ...(r.judged ? { foundBest: `${r.best}/${r.judged}` } : {}), medianMs: at(0.5), p90Ms: at(0.9), maxMs: at(1) }));
}
console.log(JSON.stringify(client.stats()));
process.exit(0);
