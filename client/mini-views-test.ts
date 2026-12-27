// See mini-views-test.mjs.
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { MINI_GAMES, MINI_SAMPLES, MiniRound, botRound } from "@colony/shared/minigames";
import { MINI_ART, miniUrl } from "./src/minigames/art";
import { MINI_VIEWS } from "./src/minigames/views";
let calls = 0, loaded = false;
const asked = new Set<string>();
const grad = { addColorStop() {} };
// Every number a drawing passes on must be a real one: a NaN draws nothing and says nothing in a browser.
const ctx: any = new Proxy({ globalAlpha: 1 } as any, {
  get: (o, k) => (k in o ? o[k] : k === "measureText" ? (s: string) => ({ width: String(s).length * 8 }) : (...a: any[]) => {
    calls++;
    for (const v of a) assert(typeof v !== "number" || Number.isFinite(v), `${String(k)}(${a.join(", ")})`);
    if (k === "getImageData") return { data: new Uint8ClampedArray(a[2] * a[3] * 4).fill(255) };
    return /Gradient/.test(String(k)) ? grad : undefined;
  }),
  set: (o, k, v) => { assert(typeof v !== "number" || Number.isFinite(v), String(k)); o[k] = v; return true; },
});
Object.assign(globalThis, {
  // Not loaded in the first round of each game, so that the plain shapes are drawn as well.
  Image: class { get complete() { return loaded; } naturalWidth = 32; naturalHeight = 32; set src(v: string) { asked.add(v); } },
  document: { createElement: () => ({ getContext: () => ctx }) },
});
for (const [id, game] of Object.entries(MINI_GAMES)) {
  const view = MINI_VIEWS[id];
  assert(view, `${id} has a drawing`);
  const cfg = { seed: 11, ease: 1, data: MINI_SAMPLES[id] };
  for (const [good, art] of [[0.4, false], [1, true], [0.4, true]] as const) {
    loaded = art;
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
// The painted pieces: every file art.ts names is there, every file there is named, and the drawings ask for no other.
const named = new Set(Object.entries(MINI_ART).flatMap(([k, l]) => l.map((n) => miniUrl(`${k}/${n}`))));
for (const u of named) assert(existsSync(new URL(`./public${u}`, import.meta.url)), `${u} exists`);
for (const k of readdirSync(new URL("./public/sprites/minigames", import.meta.url))) for (const n of readdirSync(new URL(`./public/sprites/minigames/${k}`, import.meta.url))) assert(named.has(miniUrl(`${k}/${n.replace(".png", "")}`)), `${k}/${n} is named in art.ts`);
for (const u of asked) if (u.includes("/minigames/")) assert(named.has(u), `${u} is named in art.ts`);
const idle = [...named].filter((u) => !asked.has(u));
console.log(`PASS every mini game has a drawing; ${named.size} painted pieces, not drawn in these rounds: ${idle.join(", ") || "none"}`);
