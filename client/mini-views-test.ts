// See mini-views-test.mjs.
import assert from "node:assert/strict";
import { MINI_GAMES, MiniRound, botRound } from "@colony/shared/minigames";
import { MINI_SAMPLES } from "@colony/shared/minigames/samples";
import { MINI_VIEWS } from "./src/minigames/views";
let calls = 0;
const grad = { addColorStop() {} };
// Every number a drawing passes on must be a real one: a NaN draws nothing and says nothing in a browser.
const ctx: any = new Proxy({ globalAlpha: 1 } as any, {
  get: (o, k) => (k in o ? o[k] : k === "measureText" ? (s: string) => ({ width: String(s).length * 8 }) : (...a: any[]) => {
    calls++;
    for (const v of a) assert(typeof v !== "number" || Number.isFinite(v), `${String(k)}(${a.join(", ")})`);
    return /Gradient/.test(String(k)) ? grad : undefined;
  }),
  set: (o, k, v) => { assert(typeof v !== "number" || Number.isFinite(v), String(k)); o[k] = v; return true; },
});
Object.assign(globalThis, {
  Image: class { complete = true; naturalWidth = 32; naturalHeight = 32; src = ""; },
  document: { createElement: () => ({ getContext: () => ctx }) },
});
for (const [id, game] of Object.entries(MINI_GAMES)) {
  const view = MINI_VIEWS[id];
  assert(view, `${id} has a drawing`);
  const cfg = { seed: 11, ease: 1, data: MINI_SAMPLES[id] };
  for (const good of [1, 0.4]) {
    const log = botRound(game, cfg, good).log, r = new MiniRound(game, cfg);
    let i = 0;
    while (!r.over) {
      while (i < log.length && log[i].t <= r.t) { const q = log[i++]; r.push(q.e, q.e === "move" ? undefined : q.k, q.x, q.y); }
      r.step();
      if (r.t % 6 === 0) { calls = 0; view(ctx, r.s, r.io, r.t / 30, 1); assert(calls > 5, `${id} draws something`); }
    }
    view(ctx, r.s, r.io, r.t / 30, 1);
  }
  console.log(`PASS ${id}: drawn from start to end`);
}
console.log("PASS every mini game has a drawing");
