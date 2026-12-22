// Q3.9: every trade path records through noteTrade (townLedger.ts), so the "paid" average is the average over all of
// them: town hall / festival market (index.ts), town workers' shops (shops.ts) and caravans (wagons.ts).
import { readFileSync } from "node:fs";
import { noteTrade, paidFor } from "./src/townLedger.js";

let failed = 0;
const check = (ok: boolean, msg: string) => { if (!ok) { failed++; console.error("FAIL " + msg); } };

for (const [file, n] of [["index.ts", 1], ["shops.ts", 2], ["wagons.ts", 2]] as const) {
  const calls = (readFileSync(new URL(`./src/${file}`, import.meta.url), "utf8").match(/\bnoteTrade\(/g) ?? []).length;
  check(calls >= n, `${file} records ${calls} of ${n} trade sites`);
}

// Seeded mix of buys across the paths, with sells that shrink the count but keep the average.
let seed = 12345;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
let qty = 0, gold = 0;
for (let i = 0; i < 60; i++) {
  const q = 1 + Math.floor(rnd() * 20), g = Math.round(q * (2 + rnd() * 3));
  noteTrade(0, "grain", q, g);
  qty += q; gold += g;
  if (i % 4 === 3) { const s = Math.min(qty - 1, 1 + Math.floor(rnd() * 10)); noteTrade(0, "grain", -s, 0); gold = (gold * (qty - s)) / qty; qty -= s; }
  check(Math.abs((paidFor(0, "grain") ?? -1) - Math.round((gold / qty) * 100) / 100) < 0.011, `paid average after trade ${i}`);
}
if (failed) process.exit(1);
console.log("trade-ledger-test: ok");
