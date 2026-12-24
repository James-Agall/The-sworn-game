// Q7b.4 Bakery: knead to a rhythm, then pull each loaf from the oven when it is golden, each on its own clock.
import { TileType } from "../protocol.js";
import { MINI_DT, clamp, type MiniGame } from "./engine.js";
import { avg, makeRhythm, pressRhythm, rhythmCue, rhythmDone, rhythmScore, stepRhythm, tap, type Rhythm } from "./parts.js";

export const LOAVES = 5;
export interface Loaf { x: number; y: number; golden: number; q?: number }
export interface Bakery { knead: Rhythm; oven: boolean; time: number; loaves: Loaf[]; window: number }
// How far a loaf is baked: 1 = golden.
export const baked = (s: Bakery, l: Loaf) => (s.oven ? s.time / l.golden : 0);
function pull(s: Bakery, l: Loaf | undefined) {
  if (!l || l.q !== undefined) return;
  l.q = clamp(1 - Math.max(0, Math.abs(s.time - l.golden) - s.window * 0.35) / s.window, 0, 1);
}
export const game: MiniGame<Bakery> = {
  id: "bakery", item: "Q7b.4", label: "Kneading and baking", tiles: [TileType.Bakery], skill: "baking", seconds: 75, pays: "grade",
  help: ["Knead: press Space (or click) as each beat meets the line.", "Bake: pull each loaf when its crust is golden. Click it or press its number.", "Every loaf bakes at its own pace. Pale is doughy, dark is burnt.", "Good and Fine bread fills you well: you eat the first slice."],
  init: (rng, cfg) => ({
    knead: makeRhythm(rng, 30, 0.8, 0.2 * cfg.ease), oven: false, time: 0, window: 1.5 * cfg.ease,
    loaves: rng.shuffle([9, 14, 19, 25, 31]).map((g, i) => ({ x: 120 + i * 100, y: 215, golden: g + rng.range(-1, 1) })),
  }),
  step(s) {
    if (!s.oven) { stepRhythm(s.knead); if (rhythmDone(s.knead)) s.oven = true; return; }
    s.time += MINI_DT;
    for (const l of s.loaves) if (l.q === undefined && s.time > l.golden + s.window * 1.4) l.q = 0;
  },
  input(s, i) {
    if (i.e !== "down") return;
    if (!s.oven) { if (i.k === "a") pressRhythm(s.knead); return; }
    pull(s, i.k === "a" ? s.loaves.find((l) => Math.hypot(l.x - i.x, l.y - i.y) < 46) : s.loaves[Number(i.k) - 1]);
  },
  done: (s) => s.oven && s.loaves.every((l) => l.q !== undefined),
  score: (s) => 100 * (0.4 * rhythmScore(s.knead) + 0.6 * avg(s.loaves.map((l) => l.q ?? 0))),
  bot(s, _t, io) {
    if (!s.oven) return tap(io, rhythmCue(s.knead) !== undefined);
    const l = s.loaves.find((q) => q.q === undefined && s.time >= q.golden - 0.05);
    return tap(io, !!l, "a", l?.x, l?.y);
  },
};
