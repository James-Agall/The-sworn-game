// Each tool of the Build panel has a number of its own (a shared one leaves a button that picks the wrong building).
import assert from "node:assert/strict";
import { TOOLS } from "./src/tools";

const seen = new Map<number, string>();
for (const t of TOOLS) {
  assert(!seen.has(t.tile), `${t.label} has the number of ${seen.get(t.tile)}`);
  seen.set(t.tile, t.label);
}
console.log(`PASS ${TOOLS.length} tools, each with its own number`);
